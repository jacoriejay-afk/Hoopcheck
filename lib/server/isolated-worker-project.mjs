// Server-only configuration preflight. Supabase verifies the actual signature.
// Never log or persist a credential. This only recognizes project-bound legacy service-role JWTs.
export const isolatedProjectRef = "oibsppyngtbfaitlxlvl";
export const isolatedProjectOrigin = "https://" + isolatedProjectRef + ".supabase.co";
export function isolatedWorkerBindingMatches(origin, approvedRef, key) {
 if (origin !== isolatedProjectOrigin || approvedRef !== isolatedProjectRef || typeof key !== "string" || key.length > 8192) return false;
 try {
  const parts = key.split(".");
  if (parts.length !== 3 || !parts.every(p => /^[A-Za-z0-9_-]+$/.test(p))) return false;
  const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  return claims?.role === "service_role" && claims?.ref === isolatedProjectRef;
 } catch { return false; }
}
