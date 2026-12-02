import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
const IMAGE = /^[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64}$/;
const HASH = /^[a-f0-9]{64}$/;
const MAX = 50 * 1024 * 1024;
const unavailable = () => Error("Verification safety screening unavailable");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

/** Contract for an independently reviewed, offline screening image.
 * The image must actually inspect the input for malware and disallowed content.
 * No built-in scanner, remote provider, or simulated clearance is supplied.
 * The operator must verify image provenance and policy before enabling it.
 */
export function createVerificationSafetySandbox({image, enabled = false, run = execFileSync} = {}) {
  if (enabled !== true || !IMAGE.test(image ?? "")) throw unavailable();
  return async function screenInSandbox(bytes, sha256) {
    if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > MAX ||
        !HASH.test(sha256 ?? "") || digest(bytes) !== sha256) throw unavailable();
    const name = "hoopcheck-verification-screen-" + randomUUID();
    const args = ["run","--rm","--pull=never","--name",name,"--interactive",
      "--network=none","--read-only","--tmpfs","/tmp:rw,noexec,nosuid,nodev,size=128m",
      "--cap-drop=ALL","--security-opt=no-new-privileges","--pids-limit=64",
      "--memory=1024m","--memory-swap=1024m","--cpus=1","--user=65532:65532",
      "--entrypoint","/app/screen-verification-video",image,sha256,String(bytes.length)];
    try {
      const output = run("docker",args,{input:bytes,encoding:"utf8",timeout:120000,
        maxBuffer:64*1024,killSignal:"SIGKILL",stdio:["pipe","pipe","pipe"]});
      const result = JSON.parse(output);
      if (!result || typeof result !== "object" || Array.isArray(result) ||
          result.sha256 !== sha256 || result.malware !== "clear" ||
          result.content !== "clear" || result.complete !== true) throw unavailable();
      return {cleared:true,sha256};
    } catch { throw unavailable(); }
    finally {
      try { run("docker",["rm","-f",name],{timeout:10000,maxBuffer:4096,stdio:"ignore"}); } catch { /* already removed or host cleanup required */ }
    }
  };
}
