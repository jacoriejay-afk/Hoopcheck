// Structural contracts keep this shared policy independent of either app's
// package installation and React/runtime dependency tree.
export type VerifiedMfaUser = { id: string; factors?: { id: string; friendly_name?: string; factor_type: string; status: string }[] };
type MfaClient = { auth: {
  getSession: () => Promise<{ data: { session: { user: VerifiedMfaUser; access_token: string } | null }; error?: unknown }>;
  getUser: (token: string) => Promise<{ data: { user: VerifiedMfaUser | null }; error?: unknown }>;
  refreshSession: () => Promise<{ data: { user: VerifiedMfaUser | null }; error?: unknown }>;
} };
type MfaActions = {
  enroll: { args: { factorType: "totp"; friendlyName: string; issuer: string }; response: { data: { id: string; type: string; totp?: { secret: string; qr_code: string } } | null; error?: unknown } };
  unenroll: { args: { factorId: string }; response: { error?: unknown } };
  challengeAndVerify: { args: { factorId: string; code: string }; response: { data: { user: { id: string } } | null; error?: unknown } };
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type MfaFactor = { id: string; name: string; type: string; verified: boolean };
export type MfaState = { owner: string; required: boolean; level: "aal1" | "aal2"; expiresAt: number; factors: MfaFactor[] };
export function assuranceForVerifiedUser(token: string, user: VerifiedMfaUser, now = Date.now()): MfaState {
  // The caller MUST first verify this exact token with Auth.getUser(token).
  // Decoding a token alone is not authorization.
  let claims: Record<string, unknown>;
  try { claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch { throw new Error("Your session could not be verified. Sign in again."); }
  if (!uuid.test(user.id) || claims.sub !== user.id || typeof claims.exp !== "number" || claims.exp * 1000 <= now || (claims.aal !== undefined && claims.aal !== "aal1" && claims.aal !== "aal2")) throw new Error("Your session could not be verified. Sign in again.");
  const factors = (user.factors ?? []).map(factor => ({ id: factor.id, name: factor.friendly_name?.slice(0, 50) || "Authenticator", type: factor.factor_type, verified: factor.status === "verified" }));
  if (factors.some(factor => !uuid.test(factor.id))) throw new Error("Security settings could not be verified.");
  const level = claims.aal === "aal2" ? "aal2" : "aal1";
  return { owner: user.id, required: factors.some(factor => factor.verified) && level !== "aal2", level, expiresAt: claims.exp * 1000, factors };
}
async function boundedRead<T>(read: () => PromiseLike<T>) {
  let timer: ReturnType<typeof setTimeout>;
  try { return await Promise.race([Promise.resolve().then(read), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Security verification did not finish. Please try again.")), 15000); })]); }
  finally { clearTimeout(timer!); }
}
// Extract session identity only after Auth has verified the exact JWT.
function verifiedSessionId(token: string): string | null {
  try {
    const value: unknown = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).session_id;
    return typeof value === "string" && uuid.test(value) ? value : null;
  } catch { return null; }
}
// Client-side continuity comparison only; decoding never verifies identity,
// grants access, or substitutes for Auth.getUser. Preserve this branch's
// stricter UUID parser and stable verified-session implementation.
export function sessionIdOf(token: string): string | null {
  return verifiedSessionId(token);
}
// Same-session rotation proof: the exact token, or two tokens whose
// strictly parsed (UUID) session_id is identical. Decoding never verifies
// identity; a rotated token is always re-verified with Auth.getUser and
// re-checked for assurance before it is used.
function isSameSessionRotation(before: string, after: string): boolean {
  if (before === after) return true;
  const sessionId = sessionIdOf(before);
  return sessionId !== null && sessionIdOf(after) === sessionId;
}
export type StableMfaSession = { token: string; assurance: MfaState; sessionId: string | null };
export function sameVerifiedSession(a: StableMfaSession, b: StableMfaSession) {
  return a.assurance.owner === b.assurance.owner &&
    (a.token === b.token || (a.sessionId !== null && a.sessionId === b.sessionId));
}
export async function readStableMfaSession(client: MfaClient, owner: string): Promise<StableMfaSession> {
  let session = await boundedRead(() => client.auth.getSession());
  let anchor: StableMfaSession | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (session.error || session.data.session?.user.id !== owner || !session.data.session.access_token) throw new Error("Your account changed. Sign in again.");
    const token = session.data.session.access_token;
    const verified = await boundedRead(() => client.auth.getUser(token));
    if (verified.error || verified.data.user?.id !== owner) {
      // The presented token may have expired while the SDK rotated it
      // (main's accepted readMfaState fallback, restored in reconciliation):
      // fall back only to the same auth session's current token — proven by
      // the strict UUID session_id — and verify it the same way on the next
      // pass. A different session, an unprovable session, or an unchanged
      // token keeps the original rejection; once a session is anchored, no
      // fallback is attempted.
      if (anchor) throw new Error("Your session could not be verified. Sign in again.");
      const fallback = await boundedRead(() => client.auth.getSession());
      if (fallback.error || fallback.data.session?.user.id !== owner || !fallback.data.session.access_token || fallback.data.session.access_token === token || !isSameSessionRotation(token, fallback.data.session.access_token)) throw new Error("Your session could not be verified. Sign in again.");
      session = fallback;
      continue;
    }
    const assurance = assuranceForVerifiedUser(token, verified.data.user);
    const snapshot = { token, assurance, sessionId: verifiedSessionId(token) };
    if (anchor && !sameVerifiedSession(anchor, snapshot)) throw new Error("Your account changed. Sign in again.");
    anchor = anchor || snapshot;
    const current = await boundedRead(() => client.auth.getSession());
    if (current.error || current.data.session?.user.id !== owner || !current.data.session.access_token) throw new Error("Your account changed. Sign in again.");
    if (current.data.session.access_token === token) {
      if (assurance.expiresAt <= Date.now()) throw new Error("Your session could not be verified. Sign in again.");
      return snapshot;
    }
    // Preserve exact-token-only behavior if a legacy JWT has no session_id.
    if (!snapshot.sessionId) throw new Error("Your account changed. Sign in again.");
    session = current;
  }
  throw new Error("Security verification did not finish. Please try again.");
}
export async function readMfaState(client: MfaClient, owner: string): Promise<MfaState> {
  return (await readStableMfaSession(client, owner)).assurance;
}
function ownedMfa<K extends keyof MfaActions>(client: MfaClient, owner: string, name: K, args: MfaActions[K]["args"]): Promise<MfaActions[K]["response"]> {
  const execute = (client.auth as unknown as Record<symbol, unknown>)[Symbol.for("hoopcheck.owned-mfa")];
  if (typeof execute !== "function") throw new Error("Security actions are unavailable. Refresh or sign in again.");
  return execute(owner, name, [args]);
}
export async function verifyTotp(client: MfaClient, owner: string, factorId: string, code: string) {
  if (!/^\d{6}$/.test(code) || !uuid.test(factorId)) throw new Error("Enter a six-digit authenticator code.");
  const before = await readMfaState(client, owner);
  if (!before.factors.some(factor => factor.id === factorId && factor.type === "totp")) throw new Error("Choose an authenticator registered to this account.");
  const result = await ownedMfa(client, owner, "challengeAndVerify", { factorId, code });
  if (result.error || result.data?.user.id !== owner) throw new Error("The code was not accepted. Use a fresh code and try again.");
  const after = await readMfaState(client, owner);
  if (after.required || after.level !== "aal2") throw new Error("Authenticator verification could not be confirmed. Try again.");
  return after;
}
export async function enrollTotp(client: MfaClient, owner: string, name: string) {
  const before = await readMfaState(client, owner);
  if (before.required) throw new Error("Verify your existing authenticator before adding another.");
  const result = await ownedMfa(client, owner, "enroll", { factorType: "totp", friendlyName: name.trim().slice(0, 50) || "HoopCheck authenticator", issuer: "HoopCheck" });
  if (result.error || !result.data || result.data.type !== "totp" || !result.data.totp || !uuid.test(result.data.id) || !/^[A-Z2-7]{16,128}$/i.test(result.data.totp.secret) || !result.data.totp.qr_code.startsWith("data:image/svg+xml")) throw new Error("Authenticator setup could not be started. Refresh and try again.");
  return { id: result.data.id, qr: result.data.totp.qr_code, secret: result.data.totp.secret };
}
export async function cancelTotpEnrollment(client: MfaClient, owner: string, factorId: string) {
  const before = await readMfaState(client, owner);
  if (!before.factors.some(factor => factor.id === factorId && !factor.verified)) throw new Error("Only incomplete setup can be cancelled here.");
  const result = await ownedMfa(client, owner, "unenroll", { factorId });
  if (result.error) throw new Error("Setup cancellation could not be confirmed. Refresh and try again.");
}
export async function removeTotp(client: MfaClient, owner: string, factorId: string, verifyWith: string, code: string, confirmDisable: boolean) {
  const before = await readMfaState(client, owner);
  if (!before.factors.some(factor => factor.id === factorId && factor.verified && factor.type === "totp") || !before.factors.some(factor => factor.id === verifyWith && factor.verified && factor.type === "totp")) throw new Error("Choose a registered authenticator for removal and verification.");
  if (before.factors.filter(factor => factor.verified && factor.type === "totp").length === 1 && before.factors.some(factor => factor.verified && factor.type !== "totp")) throw new Error("Keep a supported backup authenticator before removing your last authenticator here.");
  if (before.factors.filter(factor => factor.verified).length === 1 && !confirmDisable) throw new Error("Confirm that you want to disable two-factor protection before removing your last authenticator.");
  await verifyTotp(client, owner, verifyWith, code);
  const result = await ownedMfa(client, owner, "unenroll", { factorId });
  if (result.error) throw new Error("Authenticator removal could not be confirmed. Refresh before trying again.");
  const refreshed = await client.auth.refreshSession();
  if (refreshed.error || refreshed.data.user?.id !== owner) throw new Error("Sign in again to refresh your security settings.");
  return readMfaState(client, owner);
}

/** Revoke other refresh sessions for the verified owner, retaining this session.
 * Previously issued access JWTs can remain usable until their own expiration.
 * The fixed token prevents mutable client state from redirecting this request.
 */
export async function revokeOtherSessions(client: MfaClient, owner: string, projectOrigin: string, publishableKey: string, request: typeof fetch = fetch) {
  const url = new URL(projectOrigin);
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash || !publishableKey) throw new Error("Invalid security service configuration.");
  if (!uuid.test(owner)) throw new Error("Your account could not be verified.");
  const before = await boundedRead(() => client.auth.getSession());
  if (before.error || before.data.session?.user.id !== owner) throw new Error("Your account changed. Sign in again.");
  const token = before.data.session.access_token;
  const verified = await boundedRead(() => client.auth.getUser(token));
  if (verified.error || verified.data.user?.id !== owner) throw new Error("Your session could not be verified. Sign in again.");
  const assurance = assuranceForVerifiedUser(token, verified.data.user);
  if (assurance.required) throw new Error("Verify your authenticator before signing out other sessions.");
  const current = await boundedRead(() => client.auth.getSession());
  if (current.error || current.data.session?.user.id !== owner || !current.data.session.access_token) throw new Error("Your account changed. Refresh security settings.");
  // Same-session rotation is not an account change (main's accepted
  // behavior, restored in reconciliation): re-verify the current token,
  // re-check assurance against it, and send the revocation with it.
  // Rotation is proven only by the strict UUID session_id; a different
  // session or an unprovable one still aborts the revocation.
  let activeToken = token;
  if (current.data.session.access_token !== token) {
    if (!isSameSessionRotation(token, current.data.session.access_token)) throw new Error("Your account changed. Refresh security settings.");
    const reverified = await boundedRead(() => client.auth.getUser(current.data.session.access_token));
    if (reverified.error || reverified.data.user?.id !== owner) throw new Error("Your session could not be verified. Sign in again.");
    const activeAssurance = assuranceForVerifiedUser(current.data.session.access_token, reverified.data.user);
    if (activeAssurance.required) throw new Error("Verify your authenticator before signing out other sessions.");
    activeToken = current.data.session.access_token;
  }
  url.pathname = "/auth/v1/logout";
  url.searchParams.set("scope", "others");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await request(url.toString(), { method: "POST", headers: { Authorization: `Bearer ${activeToken}`, apikey: publishableKey }, redirect: "error", cache: "no-store", signal: controller.signal });
    if (!response.ok) throw new Error("Other sessions could not be signed out. Please try again.");
  } finally { clearTimeout(timer); }
}
