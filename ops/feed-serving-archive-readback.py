"""Read-only origin proof for the exact serving Feed overlay, no deployment.

Owner must independently configure hoopcheck-feed-serving-readback with main-only
deployment policy, sole owner required reviewer, no admin bypass, and separately
scoped expiring Vercel credential. Confirm protection on the exact pending first
attempt before setting HC_FEED_READBACK_PERMIT (five strings matching the
checkout precedent). Remove/revoke the dedicated credential after this run.
Only GETs and runner-local writes. Never print source or credential values.
"""
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import subprocess
import sys
import datetime as dt

CANONICAL = "dpl_3GycceanEkdcm1qMxM35Mwxq8evU"
ARCHIVE_FILE = "8b8dacf4350843aa937536913b30a9c929319095"
PATCH = "docs/review-artifacts/feed-notifications-serving-web-only.patch"
PATCH_BLOB = "8213c42435d162fca596ce95acf4a73d9f66fb37"
PRECEDENT = "ops/checkout-website-stage-once.py"
PRECEDENT_BLOB = "a9fd88444ef9a8281b7df3fe2bb8228d88d465f8"
OVERLAY = {
    "app/api/hoopfeed/moderate/route.ts",
    "app/notifications/page.tsx",
    "apps/mobile/src/native/feedCommentAlertConsent.ts",
    "apps/mobile/src/native/notifications.ts",
    "lib/mobile-copy/feed-check-alert-copy.ts",
    "lib/mobile-copy/feed-comment-alert-copy.ts",
}
ADDED = {
    "apps/mobile/src/native/feedCommentAlertConsent.ts",
    "lib/mobile-copy/feed-check-alert-copy.ts",
    "lib/mobile-copy/feed-comment-alert-copy.ts",
}

class Held(Exception):
    pass

def need(ok, code):
    if not ok:
        raise Held(code)

def unique_object(pairs):
    out = {}
    for key, value in pairs:
        need(key not in out, "permit_duplicate_key")
        out[key] = value
    return out

def blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()

def guard():
    e = os.environ
    rid, sha = e.get("GITHUB_RUN_ID", ""), e.get("GITHUB_SHA", "")
    need(
        e.get("GITHUB_REPOSITORY") == "jacoriejay-afk/Hoopcheck"
        and e.get("GITHUB_REF") == "refs/heads/main"
        and e.get("GITHUB_REF_PROTECTED") == "true"
        and e.get("GITHUB_EVENT_NAME") == "workflow_dispatch"
        and e.get("GITHUB_RUN_ATTEMPT") == "1"
        and e.get("GITHUB_ACTOR") == "jacoriejay-afk"
        and e.get("GITHUB_TRIGGERING_ACTOR") == "jacoriejay-afk"
        and e.get("RUNNER_ENVIRONMENT") == "github-hosted",
        "runner_scope",
    )
    permit = json.loads(e.get("HC_FEED_READBACK_PERMIT", ""), object_pairs_hook=unique_object)
    need(
        isinstance(permit, dict)
        and set(permit) == {"run_id", "sha", "environment_id", "expires_utc", "protection_confirmed_run_id"}
        and all(isinstance(v, str) for v in permit.values())
        and re.fullmatch(r"[1-9][0-9]{5,}", rid)
        and rid == permit["run_id"] == permit["protection_confirmed_run_id"]
        and re.fullmatch(r"[0-9a-f]{40}", sha)
        and sha == permit["sha"]
        and re.fullmatch(r"[1-9][0-9]{5,}", permit["environment_id"]),
        "permit_scope",
    )
    expiry = permit["expires_utc"]
    need(re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", expiry), "permit_expiry_format")
    remaining = (dt.datetime.fromisoformat(expiry.replace("Z", "+00:00")) - dt.datetime.now(dt.timezone.utc)).total_seconds()
    need(0 < remaining <= 900, "permit_expired")
    workspace = pathlib.Path(e["GITHUB_WORKSPACE"]).resolve()
    tmp = pathlib.Path(e["RUNNER_TEMP"]).resolve()
    env = {k:e[k] for k in ("PATH","HOME","LANG","LC_ALL") if k in e}
    head = subprocess.check_output(["git","-C",str(workspace),"rev-parse","HEAD"], text=True, env=env).strip()
    need(head == sha, "checkout_revision")
    for name, expected in ((PATCH,PATCH_BLOB),(PRECEDENT,PRECEDENT_BLOB)):
        p = workspace / name
        need(p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(workspace), "checked_source_path")
        need(blob(p.read_bytes()) == expected, "checked_source_digest")
    return workspace, tmp / f"hc-feed-readback-{rid}", env

def canonical_check(prior):
    d = prior.deployment(CANONICAL)
    need(d.get("target") == "production" and d.get("readyState") == "READY", "current_target")
    result = prior.api("/v2/deployments/" + CANONICAL + "/aliases")
    aliases = result.get("aliases") if isinstance(result, dict) else None
    need(isinstance(aliases, list), "alias_shape")
    need(any(isinstance(x,dict) and x.get("alias") == "hoopcheck.online" for x in aliases), "canonical_alias_changed")

def manifest_digest(snapshot):
    return hashlib.sha256(json.dumps(snapshot,sort_keys=True,separators=(",",":")).encode()).hexdigest()

def inspect():
    workspace, work, child_env = guard()
    # Import only the exact checked-in predecessor's GET, safe extraction and
    # manifest helpers. Its executable entrypoint is not invoked.
    spec = importlib.util.spec_from_file_location("prior_checkout", workspace / PRECEDENT)
    prior = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(prior)
    p = prior.api("/v9/projects/" + prior.PROJECT)
    need(isinstance(p,dict) and p.get("id") == prior.PROJECT and p.get("accountId") == prior.TEAM and p.get("name") == "hoopcheck", "project_scope")
    canonical_check(prior)
    result = prior.api("/v8/deployments/" + CANONICAL + "/files/" + ARCHIVE_FILE, 40_000_000)
    need(isinstance(result,dict) and isinstance(result.get("data"),str), "archive_shape")
    raw = prior.base64.b64decode(result["data"],validate=True)
    need(0 < len(raw) <= 30_000_000, "archive_size_bound")
    archive_sha = hashlib.sha256(raw).hexdigest()
    archive_length = len(raw)
    work.mkdir(mode=0o700, exist_ok=False)
    src = work / "source"
    prior.extract(raw,src)
    del raw,result
    before = prior.snapshot(src)
    need((src/"package.json").is_file() and (src/"vercel.json").is_file(), "source_root")
    # Preserve every checkout successor path and reject an earlier archive.
    for name,(_,post) in prior.OVERLAYS.items():
        dst = src / name
        need(dst.is_file() and blob(dst.read_bytes()) == post,"checkout_fence_source")
    need(set(OVERLAY)&set(before) == OVERLAY-ADDED, "feed_overlay_preimage_paths")
    patch = workspace / PATCH
    headers = set()
    for line in patch.read_text().splitlines():
        if line.startswith("diff --git "):
            m = re.fullmatch(r"diff --git a/(\S+) b/(\S+)",line)
            need(m and m[1] == m[2], "overlay_header")
            need(m[1] not in headers, "overlay_duplicate")
            headers.add(m[1])
    need(headers == OVERLAY, "overlay_scope")
    # No network, build, hooks, or application code. No secrets inherited by Git.
    for opt in (["--check"], []):
        result = subprocess.run(
            ["git","-c","core.hooksPath=/dev/null","apply","--whitespace=nowarn",*opt,str(patch)],
            cwd=src, env=child_env, capture_output=True, timeout=45,
        )
        need(result.returncode == 0,"overlay_cannot_apply_exact_context")
    after = prior.snapshot(src)
    need(set(after) == set(before) | ADDED, "overlay_file_set")
    need({k for k in before if before[k] != after[k]} == OVERLAY-ADDED, "overlay_changed_paths")
    need(all(after[k][1] == before[k][1] for k in OVERLAY-ADDED), "overlay_mode")
    need(all(after[k][1] == 0o644 for k in ADDED), "overlay_added_mode")
    for name,(_,post) in prior.OVERLAYS.items():
        need(blob((src/name).read_bytes()) == post, "checkout_fence_preserved")
    canonical_check(prior)
    guard()
    # Print only provenance metadata and reviewed repository path hashes.
    print(json.dumps({
        "deployment": CANONICAL, "file": ARCHIVE_FILE, "archive_sha256": archive_sha,
        "archive_size": archive_length, "before_manifest_sha256": manifest_digest(before),
        "after_manifest_sha256": manifest_digest(after), "path_digests": {
            k: {"before": before.get(k), "after": after[k]} for k in sorted(OVERLAY)
        }, "patch_blob": PATCH_BLOB, "checkout_source_preserved": True,
        "canonical_alias_unchanged": True, "mutation": False
    },sort_keys=True),flush=True)
    print("FEED_ARCHIVE_READBACK_COMPLETE_NO_DEPLOYMENT",flush=True)

if __name__ == "__main__":
    try:
        need(len(sys.argv) == 2 and sys.argv[1] in ("preflight","inspect"),"operation")
        if sys.argv[1] == "preflight":
            guard()
            print("READ_ONLY_PROTECTED_RUN_PREFLIGHT_PASS")
        else:
            inspect()
    except Held as e:
        print("HELD " + str(e))
        sys.exit(1)
    except Exception:
        print("HELD unexpected_or_unverified")
        sys.exit(1)
