"""Stage the two reviewed webhook files over the exact currently serving website."""
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import sys
from datetime import datetime, timezone

CANONICAL = "dpl_8pTcDjBzC4PY7MpSifBVrbUxYCtv"
ARCHIVE_FILE = "017ee26a8d915f87a25db73709f2025c9d4815fe"
ARCHIVE_SHA = "670c06fbfc92481346c5d55bff5229315a32ecb6a45d1d3777c9f2bbf6398b25"
ARCHIVE_SIZE = 25067492
BEFORE_MANIFEST = "904355c99e70e344ed70ac57b45785b59e80fc8ffe6be09caa279251415bbda8"
PREDECESSOR = "b4fc449db703c19cfd149b2b266e40ea87625fd3"
ROUTE = "app/api/webhooks/account-deletion-resend/route.ts"
OVERLAY = {
    "lib/server/account-deletion-resend-delivery.mjs": (
        "dbfbd6ca89df5c1320241d2735cdc39cc2e6b383", "459e03b2a02a41e58bbf081e593c4a383f2efcd2",
    ),
    "lib/server/account-deletion-resend-delivery.d.mts": (
        "782c1964af69d808eceffe26d1572da8c21b3c43", "ac545a718ef7739d3c09edbd341a732df4aebea3",
    ),
}


def load_predecessor():
    path = pathlib.Path(__file__).with_name("deletion-email-website-stage-once.py")
    raw = path.read_bytes()
    digest = hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()
    if path.is_symlink() or digest != PREDECESSOR:
        raise ValueError("predecessor_changed")
    spec = importlib.util.spec_from_file_location("deletion_stage", path)
    prior = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(prior)
    return prior


def prepare(prior):
    workspace, _, work = prior.guard()
    fixture = os.environ.get("HC_D5_FIXTURE_ID", "")
    expiry = os.environ.get("HC_D5_FIXTURE_EXPIRY", "")
    prior.need(re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", fixture), "fixture_id")
    prior.need(re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.000Z", expiry), "fixture_expiry")
    seconds = (datetime.fromisoformat(expiry.replace("Z", "+00:00")) - datetime.now(timezone.utc)).total_seconds()
    prior.need(0 < seconds <= 14400, "fixture_window")
    prior.CANONICAL = CANONICAL
    prior.EXACT_ADDITIONS = {
        ROUTE: "00f60d84a9353d36a18025aff0308b7b98ca1036",
        **{path: pins[1] for path, pins in OVERLAY.items()},
    }
    prior.FLAGS += (
        "HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_ENABLED=true",
        "HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_RECIPIENT=delivered+" + fixture + "@resend.dev",
        "HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_EXPIRES_AT=" + expiry,
    )
    return work, prior.checked_updates(workspace)


def recover(prior, work, updates):
    prior.project_check()
    result = prior.api("/v8/deployments/" + CANONICAL + "/files/" + ARCHIVE_FILE, 40_000_000)
    prior.need(isinstance(result, dict) and isinstance(result.get("data"), str), "archive_shape")
    raw = prior.base64.b64decode(result["data"], validate=True)
    prior.need(len(raw) == ARCHIVE_SIZE and hashlib.sha256(raw).hexdigest() == ARCHIVE_SHA, "archive_identity")
    work.mkdir(mode=0o700, exist_ok=False)
    src = work / "source"
    prior.extract(raw, src)
    before = prior.snapshot(src)
    encoded = json.dumps(before, sort_keys=True, separators=(",", ":")).encode()
    prior.need(hashlib.sha256(encoded).hexdigest() == BEFORE_MANIFEST, "archive_manifest")
    for path, (_, post) in prior.CHECKOUT_OVERLAYS.items():
        prior.need(prior.blob((src / path).read_bytes()) == post, "checkout_preservation")
    prior.need((src / ROUTE).read_bytes() == updates[ROUTE], "route_preimage")
    expected = dict(before)
    for path, (pre, _) in OVERLAY.items():
        dest = src / path
        prior.need(before[path][1] == 0o644 and prior.blob(dest.read_bytes()) == pre, "overlay_preimage")
        dest.write_bytes(updates[path])
        expected[path] = [hashlib.sha256(updates[path]).hexdigest(), 0o644]
    prior.need(prior.snapshot(src) == expected, "overlay_manifest")
    prior.project_check()
    (work / "manifest.json").write_text(json.dumps(expected, sort_keys=True))
    link = src / ".vercel"
    link.mkdir(mode=0o700)
    (link / "project.json").write_text(json.dumps({"orgId": prior.TEAM, "projectId": prior.PROJECT, "projectName": "hoopcheck"}))
    print("RECOVERED_EXACT_SERVING_WEBSITE_WITH_TWO_FIXTURE_WEBHOOK_FILES", flush=True)


def main():
    prior = load_predecessor()
    prior.need(len(sys.argv) == 2 and sys.argv[1] in ("preflight", "recover", "stage"), "operation")
    work, updates = prepare(prior)
    if sys.argv[1] == "recover":
        recover(prior, work, updates)
    elif sys.argv[1] == "stage":
        prior.stage()
    else:
        print("PROTECTED_FIXTURE_STAGE_PREFLIGHT_PASS")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        print("HELD: website stage prerequisites or provider response could not be verified", file=sys.stderr)
        sys.exit(1)
