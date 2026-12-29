"""Exact one-shot reviewed serving archive successor. No provider clients or promotion.

Operator: protected environment hoopcheck-checkout-stage-once (32509401191),
sole owner review, main only, bypass off; exact project-scoped short-lived token
in VERCEL_TOKEN, never in chat, arguments or logs. Arm the exact pending first
attempt with its reviewed main sha and numeric run ID, independent protection,
project/budget/V9 source/alias preflight confirmed run ID, environment ID, and
UTC expiry <=15 min in one strict JSON HC_CHECKOUT_STAGE_PERMIT variable (all
five values strings). Remove the exact secret and revoke token after terminal
outcome. Never rerun or rearm an ambiguous stage. Existing canonical custom
domain must stay on prior V9; Vercel generated production alias may move per
documented staging semantics already approved. No alias/promote command here.
"""
import base64
import datetime as dt
import hashlib
import io
import json
import os
import pathlib
import re
import stat
import subprocess
import sys
import tarfile
import urllib.request

TEAM = "team_0qCKtROqKm5CDZQcPw2IKPUt"
PROJECT = "prj_E9zgRLvBt6FcxgwNZ0q9USmrup7s"
ORIGINAL = "dpl_9y81YGUK2Nejr4hMBK27S1EHGQ8k"
CANONICAL = "dpl_9Rov3QP7ufqEbSgM4i7oSpv1Ncvb"
FILE = "b1a98ee3da2ee0f5ed14bd67988ee42bbcd8b258"
ARCHIVE_SHA = "810f4ec7148893d2ac30de6ddc84ac7c46d8a36d12f0689a12f534c7c799a1f9"
ARCHIVE_SIZE = 25066193
CLI_VERSION = "69.10.0"
FLAG = "HOOPCHECK_STRIPE_CHECKOUT_DELETION_FENCE_ENABLED=true"
OVERLAYS = {
    "app/api/stripe/webhook/create-checkout/route.ts": (
        "52696b4088d00f5b4e3269ed5fbe19bbdec0a991",
        "973d7e97ff1244bea1eed77cd3ce5d1d1b5a118f",
    ),
    "app/api/stripe/webhook/route.ts": (
        "ddcb48424f25450d7341506a1eb545e0d4b02240",
        "9a43f2d849ec231d2f7c96bf63daa0b885ede40b",
    ),
    "scripts/test-checkout-membership-policy.mjs": (
        "3b6dbe6dc59d11db0971c85b7eadc5d1b4227020",
        "48eadd6066f402279154aac66ac48b2fce61f5e6",
    ),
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
    permit = json.loads(e.get("HC_STAGE_PERMIT", ""), object_pairs_hook=unique_object)
    need(
        isinstance(permit, dict)
        and set(permit) == {"run_id", "sha", "environment_id", "expires_utc", "protection_confirmed_run_id"}
        and all(isinstance(v, str) for v in permit.values())
        and re.fullmatch(r"[1-9][0-9]{5,}", rid)
        and rid == permit["run_id"] == permit["protection_confirmed_run_id"]
        and re.fullmatch(r"[0-9a-f]{40}", sha)
        and sha == permit["sha"]
        and permit["environment_id"] == "32509401191",
        "permit_scope",
    )
    expiry = permit["expires_utc"]
    need(re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", expiry), "permit_expiry_format")
    remaining = (
        dt.datetime.fromisoformat(expiry.replace("Z", "+00:00"))
        - dt.datetime.now(dt.timezone.utc)
    ).total_seconds()
    need(0 < remaining <= 900, "permit_expired")
    workspace = pathlib.Path(e["GITHUB_WORKSPACE"]).resolve()
    tmp = pathlib.Path(e["RUNNER_TEMP"]).resolve()
    head = subprocess.check_output(
        ["git", "-C", str(workspace), "rev-parse", "HEAD"], text=True,
        env={k: e[k] for k in ("PATH", "HOME", "LANG", "LC_ALL") if k in e}
    ).strip()
    need(head == sha, "checkout_revision")
    return workspace, tmp, tmp / f"hc-checkout-stage-{rid}"


def blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()


def checked_updates(workspace):
    out = {}
    for name, (_, post) in OVERLAYS.items():
        p = workspace / name
        need(
            p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(workspace),
            "source_path",
        )
        data = p.read_bytes()
        need(blob(data) == post, "source_postimage")
        out[name] = data
    return out


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **kw):
        return None


def api(path, limit=4_000_000):
    # Fixed exact-project reads only; never enumerate team resources.
    token = os.environ.get("VERCEL_TOKEN", "")
    need(bool(token) and "\n" not in token and "\r" not in token, "token_absent")
    need(path.startswith("/") and "?" not in path and "\n" not in path, "api_path")
    url = "https://api.vercel.com" + path + "?teamId=" + TEAM
    rq = urllib.request.Request(
        url,
        headers={"Authorization": "Bearer " + token, "Accept": "application/json"},
        method="GET",
    )
    with urllib.request.build_opener(NoRedirect()).open(rq, timeout=75) as res:
        need(res.status == 200, "api_status")
        data = res.read(limit + 1)
        need(len(data) <= limit, "api_response_size")
        return json.loads(data)


def deployment(id_):
    need(re.fullmatch(r"dpl_[A-Za-z0-9]+", id_), "deployment_selector")
    d = api("/v13/deployments/" + id_)
    need(
        isinstance(d, dict) and d.get("projectId") == PROJECT and d.get("id") == id_,
        "deployment_project",
    )
    return d


def canonical_unchanged(before=False):
    deployment(CANONICAL)
    result = api("/v2/deployments/" + CANONICAL + "/aliases")
    aliases = result.get("aliases") if isinstance(result, dict) else None
    need(isinstance(aliases, list), "alias_shape")
    names = {a.get("alias") for a in aliases if isinstance(a, dict)}
    need("hoopcheck.online" in names, "canonical_alias_changed")
    if before:
        need("hoopcheck-hoopcheck.vercel.app" in names, "generated_alias_preimage")


def project_check():
    p = api("/v9/projects/" + PROJECT)
    need(
        isinstance(p, dict)
        and p.get("id") == PROJECT
        and p.get("accountId") == TEAM
        and p.get("name") == "hoopcheck",
        "project_scope",
    )
    canonical_unchanged(before=True)


def extract(raw, root):
    # No extractall, links, devices, traversal, special modes or duplicate paths.
    root.mkdir(mode=0o700)
    seen, total = set(), 0
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:gz") as tar:
        for item in tar:
            name = item.name
            need(
                not name.startswith("/")
                and "\\" not in name
                and "\0" not in name
                and ".." not in name.split("/"),
                "archive_path",
            )
            p = pathlib.PurePosixPath(name)
            parts = p.parts
            if not parts or str(p) == ".":
                need(item.isdir(), "archive_root")
                continue
            need(not any(k in (".git", ".vercel") for k in parts), "archive_link_metadata")
            key = p.as_posix()
            need(key not in seen, "archive_duplicate")
            seen.add(key)
            need(
                len(seen) <= 100_000
                and (item.isdir() or item.isfile())
                and not (item.mode & 0o7000),
                "archive_member_type",
            )
            dst = root.joinpath(*parts)
            need(dst.resolve().is_relative_to(root.resolve()), "archive_escape")
            if item.isdir():
                dst.mkdir(parents=True, exist_ok=True)
                continue
            total += item.size
            need(total <= 1_000_000_000 and item.size >= 0, "archive_expanded_size")
            dst.parent.mkdir(parents=True, exist_ok=True)
            need(not dst.exists(), "archive_collision")
            f = tar.extractfile(item)
            need(f is not None, "archive_member_read")
            data = f.read(item.size + 1)
            need(len(data) == item.size, "archive_member_length")
            with dst.open("xb") as out:
                out.write(data)
            dst.chmod(item.mode & 0o777)


def snapshot(root, linked=False):
    out = {}
    for p in root.rglob("*"):
        key = p.relative_to(root).as_posix()
        if linked and key in (".vercel", ".vercel/project.json"):
            continue
        need(not p.is_symlink(), "snapshot_symbolic_link")
        if p.is_dir():
            continue
        need(p.is_file(), "snapshot_nonregular")
        out[key] = [hashlib.sha256(p.read_bytes()).hexdigest(), stat.S_IMODE(p.stat().st_mode)]
    return out


def recover():
    workspace, _, work = guard()
    updates = checked_updates(workspace)
    project_check()
    deployment(ORIGINAL)
    # The reviewed source file ID and exact compressed byte count/digest bind the
    # previously recovered single-part archive. No team-wide or source-tree list.
    result = api("/v8/deployments/" + ORIGINAL + "/files/" + FILE, 40_000_000)
    need(isinstance(result, dict) and isinstance(result.get("data"), str), "archive_content_shape")
    raw = base64.b64decode(result["data"], validate=True)
    need(len(raw) == ARCHIVE_SIZE and hashlib.sha256(raw).hexdigest() == ARCHIVE_SHA, "archive_digest")
    work.mkdir(mode=0o700, exist_ok=False)
    src = work / "source"
    extract(raw, src)
    del raw, result
    before = snapshot(src)
    for name, (pre, post) in OVERLAYS.items():
        dst = src / name
        need(dst.is_file() and blob(dst.read_bytes()) == pre, "archive_preimage")
        dst.write_bytes(updates[name])
        need(blob(dst.read_bytes()) == post, "overlay_postimage")
    after = snapshot(src)
    need(
        set(before) == set(after)
        and {k for k in before if before[k] != after[k]} == set(OVERLAYS),
        "overlay_exact_changes",
    )
    need((src / "package.json").is_file() and (src / "vercel.json").is_file(), "source_root")
    (work / "manifest.json").write_text(json.dumps(after, sort_keys=True))
    (src / ".vercel").mkdir(mode=0o700)
    (src / ".vercel/project.json").write_text(
        json.dumps({"orgId": TEAM, "projectId": PROJECT, "projectName": "hoopcheck"})
    )
    print("RECOVERED_EXACT_ARCHIVE_AND_THREE_OVERLAYS")


def immutable_url(value):
    need(isinstance(value, str), "stage_url_type")
    if re.fullmatch(r"hoopcheck-[a-z0-9]+-hoopcheck\.vercel\.app", value):
        value = "https://" + value
    need(
        re.fullmatch(r"https://hoopcheck-[a-z0-9]+-hoopcheck\.vercel\.app", value),
        "stage_url_shape",
    )
    return value


def stage():
    workspace, tmp, work = guard()
    checked_updates(workspace)
    project_check()
    src = work / "source"
    expected = json.loads((work / "manifest.json").read_text())
    need(snapshot(src, linked=True) == expected, "source_manifest_drift")
    need(
        not (src / ".vercel").is_symlink()
        and not (src / ".vercel/project.json").is_symlink()
        and {p.name for p in (src / ".vercel").iterdir()} == {"project.json"}
        and json.loads((src / ".vercel/project.json").read_text())
        == {"orgId": TEAM, "projectId": PROJECT, "projectName": "hoopcheck"},
        "link_scope",
    )
    for name, (_, post) in OVERLAYS.items():
        need(blob((src / name).read_bytes()) == post, "stage_postimage")
    cli_root = tmp / "hc-checkout-cli/node_modules"
    cli = cli_root / ".bin/vercel"
    need(
        json.loads((cli_root / "vercel/package.json").read_text()).get("version") == CLI_VERSION
        and cli.is_file(),
        "cli_version",
    )
    home = work / "cli-home"
    home.mkdir(mode=0o700, exist_ok=False)
    env = {k: os.environ[k] for k in ("PATH", "LANG", "LC_ALL", "TMPDIR", "USER") if k in os.environ}
    env.update(
        {
            "HOME": str(home),
            "CI": "1",
            "VERCEL_TELEMETRY_DISABLED": "1",
            "NO_COLOR": "1",
            "VERCEL_ORG_ID": TEAM,
            "VERCEL_PROJECT_ID": PROJECT,
            "VERCEL_TOKEN": os.environ["VERCEL_TOKEN"],
        }
    )
    guard()
    canonical_unchanged(before=True)
    # Burn the local attempt before invoking the one stage command. Failed,
    # timed-out or malformed output is ambiguous; no retry or promotion.
    with (work / "stage-attempted").open("x") as f:
        f.write("one invocation; do not retry\n")
    result = subprocess.run(
        [
            str(cli), "deploy", "--prod", "--skip-domain", "--archive=tgz",
            "--no-wait", "--yes", "--non-interactive", "--scope", "hoopcheck",
            "--project", PROJECT, "--build-env", FLAG, "--env", FLAG,
        ],
        cwd=src, env=env, capture_output=True, timeout=300,
    )
    need(result.returncode == 0, "stage_invocation_ambiguous")
    # Exact prior CLI structured result. Never dump stdout/stderr because it may
    # contain sensitive provider context. Require protection and no production URL.
    j = json.loads(result.stdout.decode("utf-8"))
    need(isinstance(j, dict) and j.get("status") == "ok", "stage_output_status")
    dep = j.get("deployment")
    need(
        isinstance(dep, dict)
        and dep.get("target") == "production"
        and "productionUrl" in dep
        and dep["productionUrl"] is None
        and dep.get("deploymentProtection") == ["vercel_authentication"],
        "stage_target_or_protection",
    )
    id_ = dep.get("id", "")
    need(
        isinstance(id_, str) and re.fullmatch(r"dpl_[A-Za-z0-9]+", id_)
        and id_ not in (ORIGINAL, CANONICAL),
        "stage_deployment_identity",
    )
    url = immutable_url(dep.get("url"))
    print("STAGE_SUBMITTED " + id_ + " " + url, flush=True)
    d = deployment(id_)
    need(d.get("target") == "production" and immutable_url(d.get("url")) == url, "stage_deployment_scope")
    canonical_unchanged()
    print("STAGE_ACKNOWLEDGED " + id_ + " CANONICAL_CUSTOM_ALIAS_UNCHANGED")


def main():
    need(len(sys.argv) == 2 and sys.argv[1] in ("preflight", "recover", "stage"), "operation")
    if sys.argv[1] == "preflight":
        workspace, _, _ = guard()
        checked_updates(workspace)
        print("PROTECTED_RUN_PREFLIGHT_PASS")
    elif sys.argv[1] == "recover":
        recover()
    else:
        stage()


if __name__ == "__main__":
    try:
        main()
    except Held as e:
        print("HELD " + str(e))
        sys.exit(1)
    except Exception:
        print("HELD unexpected_or_ambiguous")
        sys.exit(1)
