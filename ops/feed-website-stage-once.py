"""Protected one-shot Feed website stage, from exactly the successful readback.
No canonical promotion, automatic dispatch, provider send, new native build, or
activation. The owner must independently confirm the exact pending first run,
the D5/V9 retirement and Feed consent/receipt evidence, shared website lane,
zero additional spend, live environment flags and both current aliases before
arming the short-lived one-use permit. Never run against a replacement alias
or retry an ambiguous stage. Revoke the dedicated stage token at terminal state.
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

CANONICAL = "dpl_8pTcDjBzC4PY7MpSifBVrbUxYCtv"
ARCHIVE_FILE = "017ee26a8d915f87a25db73709f2025c9d4815fe"
ARCHIVE_SHA = "670c06fbfc92481346c5d55bff5229315a32ecb6a45d1d3777c9f2bbf6398b25"
ARCHIVE_SIZE = 25067492
BEFORE_MANIFEST = "904355c99e70e344ed70ac57b45785b59e80fc8ffe6be09caa279251415bbda8"
AFTER_MANIFEST = "2c72d68c0001d9bdd6cd4c20e8bfd2d250b9616300a206d43d03dff9881e7d69"
CLI_VERSION = "69.10.0"
FLAGS = (
    "HOOPCHECK_STRIPE_CHECKOUT_DELETION_FENCE_ENABLED=true",
    "ACCOUNT_EXPORT_FULFILLMENT_ENABLED=true",
    "NEXT_PUBLIC_ACCOUNT_EXPORT_FULFILLMENT_ENABLED=true",
    "ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED=true",
    "NEXT_PUBLIC_ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED=true",
    "ACCOUNT_EXPORT_EXPECTED_PROJECT_REF=ucbdceaieyenljcwlhnj",
    "NEXT_PUBLIC_SUPABASE_URL=https://ucbdceaieyenljcwlhnj.supabase.co",
    "ACCOUNT_DELETION_EXPECTED_PROJECT_REF=ucbdceaieyenljcwlhnj",
    "ACCOUNT_DELETION_APPROVED_POLICY_VERSION=hoopcheck-deletion-v1-owner-approved",
    "NEXT_PUBLIC_HOOPCHECK_FEED_CHECK_ALERTS_ENABLED=true",
    "NEXT_PUBLIC_HOOPCHECK_FEED_COMMENT_ALERTS_ENABLED=true",
    "HOOPCHECK_TEXT_COMMENT_RECEIPTS_ENABLED=true",
)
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
    permit = json.loads(e.get("HC_FEED_STAGE_PERMIT", ""), object_pairs_hook=unique_object)
    need(
        isinstance(permit, dict)
        and set(permit) == {"run_id", "sha", "environment_id", "expires_utc", "protection_confirmed_run_id", "release_prerequisites_confirmed_run_id"}
        and all(isinstance(v, str) for v in permit.values())
        and re.fullmatch(r"[1-9][0-9]{5,}", rid)
        and rid == permit["run_id"] == permit["protection_confirmed_run_id"] == permit["release_prerequisites_confirmed_run_id"]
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
    return workspace, tmp / f"hc-feed-stage-{rid}", env

def canonical_check(prior):
    d = prior.deployment(CANONICAL)
    need(d.get("target") == "production" and d.get("readyState") == "READY", "current_target")
    result = prior.api("/v2/deployments/" + CANONICAL + "/aliases")
    aliases = result.get("aliases") if isinstance(result, dict) else None
    need(isinstance(aliases, list), "alias_shape")
    names = {a.get("alias") for a in aliases if isinstance(a,dict)}
    need({"hoopcheck.online","hoopcheck-hoopcheck.vercel.app"} <= names, "canonical_alias_changed")

def manifest_digest(snapshot):
    return hashlib.sha256(json.dumps(snapshot,sort_keys=True,separators=(",",":")).encode()).hexdigest()

def recover():
    workspace, work, child_env = guard()
    # Import only the exact checked-in predecessor's GET, safe extraction and
    # manifest helpers. Its executable entrypoint is not invoked.
    spec = importlib.util.spec_from_file_location("prior_checkout", workspace / PRECEDENT)
    prior = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(prior)
    p = prior.api("/v9/projects/" + prior.PROJECT)
    need(isinstance(p,dict) and p.get("id") == prior.PROJECT and p.get("accountId") == prior.TEAM and p.get("name") == "hoopcheck", "project_scope")
    protection = p.get("ssoProtection")
    need(isinstance(protection,dict) and protection.get("deploymentType") == "all_except_custom_domains" and ("enabled" not in protection or protection["enabled"] is True), "project_standard_protection")
    canonical_check(prior)
    result = prior.api("/v8/deployments/" + CANONICAL + "/files/" + ARCHIVE_FILE, 40_000_000)
    need(isinstance(result,dict) and isinstance(result.get("data"),str), "archive_shape")
    raw = prior.base64.b64decode(result["data"],validate=True)
    need(len(raw) == ARCHIVE_SIZE and hashlib.sha256(raw).hexdigest() == ARCHIVE_SHA, "archive_digest")
    archive_sha = hashlib.sha256(raw).hexdigest()
    archive_length = len(raw)
    work.mkdir(mode=0o700, exist_ok=False)
    src = work / "source"
    prior.extract(raw,src)
    del raw,result
    before = prior.snapshot(src)
    need(manifest_digest(before) == BEFORE_MANIFEST, "before_manifest")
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
    need(manifest_digest(after) == AFTER_MANIFEST, "after_manifest")
    need(set(after) == set(before) | ADDED, "overlay_file_set")
    need({k for k in before if before[k] != after[k]} == OVERLAY-ADDED, "overlay_changed_paths")
    need(all(after[k][1] == before[k][1] for k in OVERLAY-ADDED), "overlay_mode")
    need(all(after[k][1] == 0o644 for k in ADDED), "overlay_added_mode")
    for name,(_,post) in prior.OVERLAYS.items():
        need(blob((src/name).read_bytes()) == post, "checkout_fence_preserved")
    canonical_check(prior)
    guard()
    (work / "manifest.json").write_text(json.dumps(after,sort_keys=True))
    (src / ".vercel").mkdir(mode=0o700)
    (src / ".vercel/project.json").write_text(json.dumps({"orgId":prior.TEAM,"projectId":prior.PROJECT,"projectName":"hoopcheck"}))
    print("RECOVERED_EXACT_VERIFIED_FEED_OVERLAY",flush=True)

def stage():
    workspace, work, _ = guard()
    spec = importlib.util.spec_from_file_location("prior_checkout", workspace / PRECEDENT)
    prior = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(prior)
    canonical_check(prior)
    p = prior.api("/v9/projects/" + prior.PROJECT)
    need(isinstance(p,dict) and p.get("id") == prior.PROJECT and p.get("accountId") == prior.TEAM and p.get("name") == "hoopcheck","project_scope")
    protection = p.get("ssoProtection")
    need(isinstance(protection,dict) and protection.get("deploymentType") == "all_except_custom_domains" and ("enabled" not in protection or protection["enabled"] is True),"project_standard_protection")
    src=work/"source"
    expected=json.loads((work/"manifest.json").read_text())
    need(manifest_digest(expected) == AFTER_MANIFEST and prior.snapshot(src,linked=True) == expected,"source_manifest_drift")
    link=src/".vercel"
    need(not link.is_symlink() and not (link/"project.json").is_symlink() and {p.name for p in link.iterdir()} == {"project.json"} and json.loads((link/"project.json").read_text()) == {"orgId":prior.TEAM,"projectId":prior.PROJECT,"projectName":"hoopcheck"},"link_scope")
    root=pathlib.Path(os.environ["RUNNER_TEMP"]).resolve()/"hc-feed-stage-cli/node_modules"
    cli=root/".bin/vercel"
    need(json.loads((root/"vercel/package.json").read_text()).get("version")==CLI_VERSION and cli.is_file(),"cli_version")
    home=work/"cli-home"
    home.mkdir(mode=0o700,exist_ok=False)
    env={k:os.environ[k] for k in ("PATH","LANG","LC_ALL","TMPDIR","USER") if k in os.environ}
    env.update({"HOME":str(home),"CI":"1","VERCEL_TELEMETRY_DISABLED":"1","NO_COLOR":"1","VERCEL_ORG_ID":prior.TEAM,"VERCEL_PROJECT_ID":prior.PROJECT,"VERCEL_TOKEN":os.environ["VERCEL_TOKEN"]})
    guard()
    canonical_check(prior)
    with (work/"stage-attempted").open("x") as f:
        f.write("one invocation; do not retry\n")
    result=subprocess.run([str(cli),"deploy","--prod","--skip-domain","--archive=tgz","--no-wait","--yes","--non-interactive","--scope","hoopcheck","--project",prior.PROJECT,*[arg for flag in FLAGS for arg in ("--build-env",flag,"--env",flag)]],cwd=src,env=env,capture_output=True,timeout=300)
    need(result.returncode==0,"stage_invocation_ambiguous")
    j=json.loads(result.stdout.decode("utf-8"))
    need(isinstance(j,dict) and j.get("status")=="ok","stage_output_status")
    dep=j.get("deployment")
    need(isinstance(dep,dict) and dep.get("target")=="production" and "productionUrl" in dep and dep["productionUrl"] is None and dep.get("deploymentProtection")==["vercel_authentication"],"stage_target_or_protection")
    id_=dep.get("id","")
    need(isinstance(id_,str) and re.fullmatch(r"dpl_[A-Za-z0-9]+",id_) and id_!=CANONICAL,"stage_deployment_identity")
    url=prior.immutable_url(dep.get("url"))
    print("STAGE_SUBMITTED "+id_+" "+url,flush=True)
    d=prior.deployment(id_)
    need(d.get("target")=="production" and prior.immutable_url(d.get("url"))==url,"stage_deployment_scope")
    canonical_check(prior)
    aliases=prior.api("/v2/deployments/"+id_+"/aliases").get("aliases")
    need(isinstance(aliases,list) and all(isinstance(a,dict) and isinstance(a.get("alias"),str) for a in aliases),"stage_alias_shape")
    need(not {"hoopcheck.online","hoopcheck-hoopcheck.vercel.app"} & {a["alias"] for a in aliases},"stage_alias_bound")
    print("STAGE_ACKNOWLEDGED "+id_+" BOTH_SERVING_ALIASES_UNCHANGED",flush=True)

if __name__ == "__main__":
    try:
        need(len(sys.argv) == 2 and sys.argv[1] in ("preflight","recover","stage"),"operation")
        if sys.argv[1] == "preflight":
            guard()
            print("FEED_STAGE_PROTECTED_PREFLIGHT_PASS")
        elif sys.argv[1] == "recover":
            recover()
        else:
            stage()
    except Held as e:
        print("HELD " + str(e))
        sys.exit(1)
    except Exception:
        print("HELD unexpected_or_unverified")
        sys.exit(1)
