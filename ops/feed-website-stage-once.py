"""Protected one-shot Feed website stage, from exactly the successful readback.
The verified six-file overlay has one exact reviewed successor: the #1934
ordinary video publication safety hold. Preserve the signed D5 delivery route
and its deployment-local enable flag. No canonical promotion, automatic dispatch,
provider send, new native build, or activation. The owner must independently confirm the exact pending first run,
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
    "HOOPCHECK_D5_SIGNED_DELIVERY_WEBHOOK_ENABLED=true",
    "NEXT_PUBLIC_HOOPCHECK_FEED_CHECK_ALERTS_ENABLED=true",
    "NEXT_PUBLIC_HOOPCHECK_FEED_COMMENT_ALERTS_ENABLED=true",
    "HOOPCHECK_TEXT_COMMENT_RECEIPTS_ENABLED=true",
)
PATCH = "docs/review-artifacts/feed-notifications-serving-web-only.patch"
PATCH_BLOB = "8213c42435d162fca596ce95acf4a73d9f66fb37"
PRECEDENT = "ops/checkout-website-stage-once.py"
PRECEDENT_BLOB = "a9fd88444ef9a8281b7df3fe2bb8228d88d465f8"
D5_PRECEDENT = "ops/deletion-email-website-stage-once.py"
D5_PRECEDENT_BLOB = "b4fc449db703c19cfd149b2b266e40ea87625fd3"
D5_ADDITIONS = {
    "app/api/webhooks/account-deletion-resend/route.ts": "00f60d84a9353d36a18025aff0308b7b98ca1036",
    "lib/server/account-deletion-resend-delivery.mjs": "dbfbd6ca89df5c1320241d2735cdc39cc2e6b383",
    "lib/server/account-deletion-resend-delivery.d.mts": "782c1964af69d808eceffe26d1572da8c21b3c43",
}
VIDEO_ROUTE = "app/api/hoopfeed/moderate/route.ts"
VIDEO_PREIMAGE = ("db2b376ae115a4bc277c4dd66ddcb322b5abb1a7",
                  "e5e3247ece854baab30ea71c8bb5b3fbd4a3fa12109e87f4ef7d8a57ad5486e9", 52762)
VIDEO_POSTIMAGE = ("5b1bb508011df4fff1cc2c37ec3818fe0010a8b3",
                   "b2aae6de0136511ac091c94df67a8fd08b86f0052371a48ff8aa36cfc38cb396", 53201)
VIDEO_ANCHOR = b'    if (!isStory && !isReplay) {\n'
VIDEO_HOLD = (
    b"    // Caption and container metadata checks are not actual video/audio moderation.\n"
    b"    // Reject before any publication while preserving already-published receipt replay.\n"
    b"    if (kind === \"post\" && videoPath && !isStory && !isReplay) {\n"
    b"      return NextResponse.json({allowed:false,message:\"Video posts are temporarily unavailable until visual and audio safety moderation is verified. Your draft was not published.\"},{status:422});\n"
    b"    }\n"
)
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
    for name, expected in ((PATCH,PATCH_BLOB),(PRECEDENT,PRECEDENT_BLOB),(D5_PRECEDENT,D5_PRECEDENT_BLOB),(VIDEO_ROUTE,VIDEO_POSTIMAGE[0])):
        p = workspace / name
        need(p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(workspace), "checked_source_path")
        need(blob(p.read_bytes()) == expected, "checked_source_digest")
    need(source_identity((workspace/VIDEO_ROUTE).read_bytes()) == VIDEO_POSTIMAGE, "reviewed_video_hold_postimage")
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

def source_identity(data):
    return (blob(data), hashlib.sha256(data).hexdigest(), len(data))

def check_preserved(prior, src):
    # Both earlier production successors remain byte-exact.
    for name, (_, post) in prior.OVERLAYS.items():
        dst = src / name
        need(dst.is_file() and not dst.is_symlink() and blob(dst.read_bytes()) == post,
             "checkout_fence_preserved")
    for name, post in D5_ADDITIONS.items():
        dst = src / name
        need(dst.is_file() and not dst.is_symlink() and blob(dst.read_bytes()) == post,
             "signed_delivery_source_preserved")

def successor_manifest(reviewed):
    # The previously signed/read-back six-file manifest is the trust anchor.
    # prior.snapshot encodes each file as [SHA-256, mode]; sizes are checked
    # independently against the exact reviewed pre/post route bytes.
    need(manifest_digest(reviewed) == AFTER_MANIFEST, "reviewed_overlay_manifest")
    entry = reviewed.get(VIDEO_ROUTE)
    need(isinstance(entry,list) and len(entry)==2 and entry[0]==VIDEO_PREIMAGE[1]
         and entry[1]==0o644, "video_hold_manifest_preimage")
    expected = dict(reviewed)
    expected[VIDEO_ROUTE] = [VIDEO_POSTIMAGE[1], entry[1]]
    return expected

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
    # Preserve every checkout and signed delivery successor path; reject an earlier archive.
    check_preserved(prior, src)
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
    check_preserved(prior, src)
    # Add only the exact reviewed #1934 five-line hold to the checked overlay.
    # The original signed overlay is retained for an independent stage recheck.
    expected = successor_manifest(after)
    dst = src / VIDEO_ROUTE
    old = dst.read_bytes()
    need(source_identity(old)==VIDEO_PREIMAGE and old.count(VIDEO_ANCHOR)==1,
         "video_hold_route_preimage")
    new = old.replace(VIDEO_ANCHOR, VIDEO_HOLD+VIDEO_ANCHOR, 1)
    need(source_identity(new)==VIDEO_POSTIMAGE
         and new == (workspace/VIDEO_ROUTE).read_bytes(), "video_hold_route_postimage")
    dst.write_bytes(new)
    successor = prior.snapshot(src)
    need(successor == expected and set(successor)==set(after)
         and {k for k in after if after[k]!=successor[k]}=={VIDEO_ROUTE},
         "video_hold_exact_successor")
    check_preserved(prior, src)
    canonical_check(prior)
    guard()
    (work / "reviewed-manifest.json").write_text(json.dumps(after,sort_keys=True))
    (work / "manifest.json").write_text(json.dumps(successor,sort_keys=True))
    (src / ".vercel").mkdir(mode=0o700)
    (src / ".vercel/project.json").write_text(json.dumps({"orgId":prior.TEAM,"projectId":prior.PROJECT,"projectName":"hoopcheck"}))
    print("RECOVERED_EXACT_VERIFIED_FEED_OVERLAY_WITH_VIDEO_HOLD_AND_SIGNED_DELIVERY",flush=True)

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
    reviewed=json.loads((work/"reviewed-manifest.json").read_text(), object_pairs_hook=unique_object)
    expected=successor_manifest(reviewed)
    need(json.loads((work/"manifest.json").read_text(), object_pairs_hook=unique_object)==expected
         and prior.snapshot(src,linked=True)==expected, "source_manifest_drift")
    need(source_identity((src/VIDEO_ROUTE).read_bytes())==VIDEO_POSTIMAGE
         and (src/VIDEO_ROUTE).read_bytes()==(workspace/VIDEO_ROUTE).read_bytes(),
         "stage_video_hold_drift")
    check_preserved(prior, src)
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
