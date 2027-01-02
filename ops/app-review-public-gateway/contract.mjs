import { createHash } from "node:crypto";
import { routes as sourcePins } from "../apple-review-api-only/materialize.mjs";

// The native candidate uses this contract. The two-route #2088 draft is
// intentionally incompatible and cannot authorize the native candidate.
export const gatewayName = "hoopcheck-review-gateway";
const methods = Object.freeze({
  "app/api/mobile/review/cohort/route.ts": "POST",
  "app/api/mobile/review/home-feed/route.ts": "POST",
  "app/api/mobile/bootstrap/route.ts": "GET",
  "app/api/membership/route.ts": "GET",
  "app/api/mobile/purchases/config/route.ts": "GET",
  "app/api/mobile/purchases/intent/route.ts": "POST",
  "app/api/mobile/purchases/sync/route.ts": "POST",
  "app/auth/native-captcha/route.ts": "GET",
});
const ordered = value => Object.fromEntries(Object.entries(value).sort(([a],[b]) => a.localeCompare(b)));
const digest = value => createHash("sha256").update(value).digest("hex");
export const gatewayContract = Object.freeze({
  version: 1,
  projectName: gatewayName,
  requiresServiceRole: true,
  routes: Object.freeze(Object.fromEntries(Object.entries(ordered(methods)).map(([path, method]) =>
    [path, Object.freeze({ method, gitBlob: sourcePins[path] })]))),
});
if (Object.keys(sourcePins).sort().join() !== Object.keys(methods).sort().join() ||
    Object.values(gatewayContract.routes).some(route => !/^[a-f0-9]{40}$/.test(route.gitBlob)))
  throw Error("Gateway route contract changed.");
export const gatewayContractSha256 = digest(JSON.stringify(gatewayContract));
export const gatewayRoutePaths = Object.freeze(Object.keys(gatewayContract.routes).sort());

export function verifyGatewayManifest(raw, pin) {
  const unavailable = () => { throw Error("The exact eight-route gateway manifest is required."); };
  if (typeof raw !== "string" || digest(raw) !== pin.sourceManifestSha256) return unavailable();
  let manifest;
  try { manifest = JSON.parse(raw); } catch { return unavailable(); }
  if (!manifest || manifest.kind !== "isolated-app-authenticated-review-gateway-source" ||
      manifest.projectName !== gatewayName || manifest.projectId !== pin.projectId ||
      manifest.sourceRevision !== pin.sourceRevision || manifest.deploymentAuthorized !== false ||
      manifest.gatewayContractSha256 !== gatewayContractSha256 ||
      !Array.isArray(manifest.routes) || manifest.routes.length !== gatewayRoutePaths.length ||
      [...manifest.routes].sort().join("\n") !== gatewayRoutePaths.join("\n") ||
      !manifest.files || gatewayRoutePaths.some(path => !/^[a-f0-9]{64}$/.test(manifest.files[path] ?? "")))
    return unavailable();
  return manifest;
}
