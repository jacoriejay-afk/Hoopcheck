import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const MAX = 50 * 1024 * 1024;
const IMAGE = /^[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64}$/;
const NAME = /^hoopcheck-verification-[a-f0-9-]{36}$/;
const failure = () => Error("Isolated verification validator unavailable");

export function verificationSandboxArgs(image, name, type, size) {
  if (!IMAGE.test(image ?? "") || !NAME.test(name ?? "") ||
      !["video/mp4", "video/quicktime"].includes(type) ||
      !Number.isSafeInteger(size) || size < 1 || size > MAX) throw failure();
  return ["run", "--rm", "--pull=never", "--name", name, "--interactive",
    "--network=none", "--read-only", "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=128m",
    "--cap-drop=ALL", "--security-opt=no-new-privileges", "--pids-limit=64",
    "--memory=768m", "--memory-swap=768m", "--cpus=1", "--user=65532:65532",
    "--entrypoint", "node", image,
    "/app/lib/native2/verification-video-validation-cli.mjs", type, String(size)];
}

/** Worker-host adapter only. The operator must provision and review the exact
 * digest-pinned image (patched Node/FFmpeg and the matching repository CLI).
 * No storage credential, network, host mount or user filename enters it.
 * Media safety screening remains a separate required dependency.
 */
export function createVerificationSandbox({image, enabled = false, run = execFileSync} = {}) {
  if (enabled !== true || !IMAGE.test(image ?? "")) throw failure();
  return async function validateInSandbox(bytes, type, size) {
    if (!Buffer.isBuffer(bytes) || bytes.length !== size) throw failure();
    const name = "hoopcheck-verification-" + randomUUID();
    const args = verificationSandboxArgs(image, name, type, size);
    try {
      const output = run("docker", args, {input:bytes, encoding:"utf8",
        timeout:100000, maxBuffer:64*1024, killSignal:"SIGKILL", stdio:["pipe","pipe","pipe"]});
      const parsed = JSON.parse(output);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw failure();
      return parsed;
    } catch {
      throw failure();
    } finally {
      // A killed CLI may leave a container alive; explicitly remove by unique
      // name. An operator-side sweeper is still required for worker crashes.
      try { run("docker", ["rm","-f",name], {timeout:10000, maxBuffer:4096, stdio:"ignore"}); } catch { /* already removed or daemon unavailable */ }
    }
  };
}
