// Server-only configuration preflight. Supabase verifies the actual signature.
// Never log or persist a credential. This only recognizes project-bound legacy service-role JWTs.
// Mirror of isolated-worker-project.mjs for the production project: the
// production worker binds only to this exact project and refuses every other
// origin, including the isolated acceptance project.
export const productionProjectRef = "ucbdceaieyenljcwlhnj";
export const productionProjectOrigin = "https://" + productionProjectRef + ".supabase.co";
export function productionWorkerBindingMatches(origin, approvedRef, key) {
 if (origin !== productionProjectOrigin || approvedRef !== productionProjectRef || typeof key !== "string" || key.length > 8192) return false;
 try {
  const parts = key.split(".");
  if (parts.length !== 3 || !parts.every(p => /^[A-Za-z0-9_-]+$/.test(p))) return false;
  const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  return claims?.role === "service_role" && claims?.ref === productionProjectRef;
 } catch { return false; }
}
