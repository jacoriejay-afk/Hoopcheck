import { createHash } from "node:crypto";
import { gatewayContractSha256, gatewayRoutePaths } from "../app-review-public-gateway/contract.mjs";
import { validWorkerIdentity } from "./materialize.mjs";

export function verifyCloudflareManifest(raw, pin) {
  const fail = () => { throw Error("Exact reviewed Cloudflare manifest required."); };
  if (typeof raw !== "string" || createHash("sha256").update(raw).digest("hex") !== pin.sourceManifestSha256) return fail();
  let manifest;
  try { manifest = JSON.parse(raw); } catch { return fail(); }
  if (!manifest || manifest.kind !== "isolated-cloudflare-review-source" ||
      !validWorkerIdentity(manifest.workerIdentity) || manifest.workerIdentity.accountId !== pin.projectId ||
      manifest.sourceRevision !== pin.sourceRevision || manifest.deploymentAuthorized !== false ||
      manifest.gatewayContractSha256 !== gatewayContractSha256 ||
      pin.origin !== "https://" + pin.deploymentId.slice(0,8) + "-hoopcheck-review-gateway." +
        manifest.workerIdentity.subdomain + ".workers.dev" ||
      !Array.isArray(manifest.routes) || [...manifest.routes].sort().join("\n") !== gatewayRoutePaths.join("\n") ||
      !manifest.files || gatewayRoutePaths.some(path => !/^[a-f0-9]{64}$/.test(manifest.files[path] ?? "")) ||
      ["cloudflare-review-worker.ts","lib/server/apple/cloudflare-review-runtime.ts","wrangler.jsonc"].some(
        path => !/^[a-f0-9]{64}$/.test(manifest.files[path] ?? "")))
    return fail();
  return manifest;
}
