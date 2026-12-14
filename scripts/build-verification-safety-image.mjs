/** CANDIDATE - NOT APPROVED.
 * Local packaging for the verification safety scanner image. Mirrors
 * scripts/build-verification-validator-image.mjs, with the differences the
 * scanner's contract requires:
 *  - The build DOES need network (npm ci + freshclam). The validator build
 *    uses --network=none; this script does not, and says so. All fetched
 *    artifacts are pinned by version (package-lock.json) or are a
 *    build-time snapshot (ClamAV signatures) recorded in the build log.
 *  - The smoke test runs the safety sandbox invocation
 *    (--entrypoint /app/screen-verification-video <sha256> <size>) and
 *    expects {"sha256","malware":"clear","content":"clear","complete":true}.
 *  - The base is digest-pinned and verified against local RepoDigests, but
 *    BuildKit cannot resolve a locally built digest-pinned base from a
 *    remote registry, so the docker build step uses a local tag of the same
 *    image after asserting the tag's image Id equals the pinned digest.
 * Local packaging only. Never pull, push, download dependencies outside the
 * build, provision a registry, claim a processing job, call Supabase, or
 * configure production. A local tag is NOT an approved worker digest. */
import {createHash, randomUUID} from "node:crypto";
import {execFileSync} from "node:child_process";
import {copyFileSync, mkdtempSync, readFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pinned = /^[a-z0-9][a-z0-9\/._-]*@sha256:[a-f0-9]{64}$/;
const localTag = /^hoopcheck\/verification-safety-scanner:local-[a-f0-9-]{36}$/;
const failure = () => Error("Local safety scanner packaging failed; inspect approved Docker runtime and cleanup. No approval or activation recorded.");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

function docker(args, options = {}) {
  return execFileSync("docker", args, {encoding: "utf8", timeout: 180000, maxBuffer: 1024 * 1024, ...options});
}

function runScreened(image, sha, size, input) {
  const name = "hoopcheck-verification-screen-" + randomUUID();
  try {
    return execFileSync("docker", ["run", "--rm", "--pull=never", "--name", name, "--interactive", "--network=none", "--read-only", "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=128m", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--pids-limit=64", "--memory=1024m", "--memory-swap=1024m", "--cpus=1", "--user=65532:65532", "--entrypoint", "/app/screen-verification-video", image, sha, String(size)], {input, encoding: "utf8", timeout: 120000, maxBuffer: 64 * 1024, killSignal: "SIGKILL", stdio: ["pipe", "pipe", "pipe"]});
  } finally {
    try { docker(["rm", "-f", name], {timeout: 10000, maxBuffer: 4096, stdio: "ignore"}); } catch {}
  }
}

function expectScreenFailure(image, sha, size, input) {
  try {
    runScreened(image, sha, size, input);
  } catch (error) {
    const output = `${error?.stdout ?? ""}${error?.stderr ?? ""}${error?.message ?? ""}`;
    if (typeof error?.status === "number" && error.status !== 0 && output.includes("Verification safety screening unavailable")) return;
    throw failure();
  }
  throw failure();
}

export function buildAndSmokeSafety({base, enabled = false, run = execFileSync} = {}) {
  if (enabled !== true || !pinned.test(base ?? "")) throw failure();
  const digests = JSON.parse(docker(["image", "inspect", "--format", "{{json .RepoDigests}}", base], {timeout: 10000, maxBuffer: 4096}));
  if (!Array.isArray(digests) || !digests.includes(base)) throw failure();
  const inspected = JSON.parse(docker(["image", "inspect", "--format", "{\"id\":{{json .Id}},\"tags\":{{json .RepoTags}}}", base], {timeout: 10000, maxBuffer: 4096}));
  const digest = base.split("@")[1];
  if (inspected?.id !== digest || !Array.isArray(inspected?.tags) || inspected.tags.length < 1) throw failure();
  const buildBase = inspected.tags[0];
  const tag = `hoopcheck/verification-safety-scanner:local-${randomUUID()}`;
  if (!localTag.test(tag)) throw failure();
  const dir = mkdtempSync(join(tmpdir(), "hoopcheck-safety-"));
  try {
    copyFileSync(join(root, "deploy/verification-safety-scanner/Dockerfile"), join(dir, "Dockerfile"));
    copyFileSync(join(root, "lib/native2/verification-video-safety-screen-cli.mjs"), join(dir, "verification-video-safety-screen-cli.mjs"));
    copyFileSync(join(root, "deploy/verification-safety-scanner/package.json"), join(dir, "package.json"));
    copyFileSync(join(root, "deploy/verification-safety-scanner/package-lock.json"), join(dir, "package-lock.json"));
    docker(["build", "--pull=false", "--no-cache", "--build-arg", `SAFETY_BASE=${buildBase}`, "--tag", tag, dir], {timeout: 600000, maxBuffer: 64 * 1024 * 1024});
    const packaged = JSON.parse(docker(["run", "--rm", "--pull=never", "--name", "hoopcheck-verification-package-" + randomUUID(), "--interactive", "--network=none", "--read-only", "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=128m", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--pids-limit=64", "--memory=1024m", "--memory-swap=1024m", "--cpus=1", "--user=65532:65532", "--entrypoint", "node", tag, "--input-type=module", "-e", "import {createHash} from 'node:crypto'; import {readFileSync} from 'node:fs'; const h=f=>createHash('sha256').update(readFileSync(f)).digest('hex'); console.log(JSON.stringify({cli:h('/app/screen-verification-video'),pkg:h('/app/package.json'),lock:h('/app/package-lock.json')}));"], {timeout: 60000, maxBuffer: 64 * 1024}));
    const checkout = {
      cli: hash(readFileSync(join(root, "lib/native2/verification-video-safety-screen-cli.mjs"))),
      pkg: hash(readFileSync(join(root, "deploy/verification-safety-scanner/package.json"))),
      lock: hash(readFileSync(join(root, "deploy/verification-safety-scanner/package-lock.json"))),
    };
    if (packaged?.cli !== checkout.cli || packaged?.pkg !== checkout.pkg || packaged?.lock !== checkout.lock) throw failure();
    const fixturePath = join(dir, "fixture.mp4");
    run("ffmpeg", ["-nostdin", "-v", "error", "-f", "lavfi", "-i", "color=c=black:s=64x64:r=10:d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-threads", "1", "-movflags", "+faststart", fixturePath], {timeout: 60000, maxBuffer: 64 * 1024});
    const fixture = readFileSync(fixturePath);
    const screened = JSON.parse(runScreened(tag, hash(fixture), fixture.length, fixture));
    if (!screened || typeof screened !== "object" || Array.isArray(screened) || screened.sha256 !== hash(fixture) || screened.malware !== "clear" || screened.content !== "clear" || screened.complete !== true) throw failure();
    expectScreenFailure(tag, hash(fixture), fixture.length, Buffer.from("not a video"));
    expectScreenFailure(tag, "0".repeat(64), fixture.length, fixture);
    expectScreenFailure(tag, hash(fixture), fixture.length + 1, fixture);
    return {state: "local_safety_smoke_passed", tag};
  } catch (error) {
    try { docker(["image", "rm", tag], {timeout: 30000, maxBuffer: 4096, stdio: "ignore"}); } catch {}
    if (error?.message === failure().message) throw error;
    throw failure();
  } finally {
    try { rmSync(dir, {recursive: true, force: true}); } catch {}
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    if (process.env.HOOPCHECK_SAFETY_LOCAL_BUILD !== "true") throw failure();
    const base = process.argv[2] ?? process.env.HOOPCHECK_SAFETY_APPROVED_BASE;
    const result = buildAndSmokeSafety({base, enabled: true});
    process.stdout.write(JSON.stringify(result) + "\n");
  } catch (error) {
    process.stderr.write((error?.message ?? failure().message) + "\n");
    process.exit(1);
  }
}
