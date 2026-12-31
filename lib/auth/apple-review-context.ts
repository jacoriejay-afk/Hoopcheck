// Pure, shared App Review context boundary. It does NOT select a mutable
// project, authenticate a user, grant membership or enable review mode.
// Call before importing any account/API/cache singleton in a future reviewed
// native bootstrap; use the same pinned context on the isolated API.
export const REVIEW_SUPABASE_ORIGIN = "https://oibsppyngtbfaitlxlvl.supabase.co";
export const PRODUCTION_SUPABASE_ORIGIN = "https://ucbdceaieyenljcwlhnj.supabase.co";
const productionAliases = new Set(["hoopcheck-nine.vercel.app","hoopcheck-hoopcheck.vercel.app","hoopcheck-git-main-hoopcheck.vercel.app"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const jwt = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
type Context = Readonly<{ mode: "apple-review"; database: string; api: string; issuer: string; storageNamespace: string }>;
export type ReviewContext = Context;
export type ReviewSession = Readonly<{ owner: string; session: string; expiresAt: number }>;

function unavailable(): never { throw Error("The isolated review environment is unavailable."); }
function canonicalOrigin(input: unknown): string {
  if (typeof input !== "string" || !/^https:\/\/[a-z0-9.-]+\/?$/.test(input)) return unavailable();
  let url: URL;
  try { url = new URL(input); } catch { return unavailable(); }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.pathname !== "/" ||
      url.search || url.hash || input !== url.origin && input !== url.origin + "/") return unavailable();
  if (!url.hostname.includes(".") || /(?:^|\.)(?:localhost|local|internal)$/.test(url.hostname) ||
      /^[0-9.]+$/.test(url.hostname) || url.hostname.endsWith(".")) return unavailable();
  return url.origin;
}
// An isolated generated URL is still only an admissible shape. The exact
// independently attested URL must also match approvedApi; never infer it
// from a request, a mutable branch alias, or a URL supplied by a user.
export const REVIEW_IMMUTABLE_ORIGIN_MODE="vercel-generated-deployment-v1";
export function requireImmutableReviewOrigin(value:unknown):string {
  if(typeof value!=="string" ||
     !/^https:\/\/hoopcheck-app-review-isolated-[a-z0-9]+-hoopcheck\.vercel\.app$/.test(value) ||
     value==="https://hoopcheck-app-review-isolated-preview-hoopcheck.vercel.app")return unavailable();
  return value;
}
export function createAppleReviewContext(input: { enabled: boolean; database: unknown; api: unknown; approvedApi: unknown }): ReviewContext {
  if (input.enabled !== true) return unavailable();
  const database = canonicalOrigin(input.database), api = canonicalOrigin(input.api), approved = canonicalOrigin(input.approvedApi);
  const host = new URL(api).hostname;
  if (database !== REVIEW_SUPABASE_ORIGIN || api !== approved || api === database ||
      /(^|\.)hoopcheck\.online$/.test(host) || host.endsWith(".supabase.co") ||
      productionAliases.has(host)) return unavailable();
  return Object.freeze({ mode: "apple-review", database, api, issuer: database + "/auth/v1", storageNamespace: "hoopcheck.apple-review.oibsppyngtbfaitlxlvl." + host });
}

// Client-side routing/continuity ONLY. Server MUST independently verify this
// exact token with the isolated Auth issuer, MFA and active session RPC.
export function readReviewSession(context: ReviewContext, token: unknown, now = Date.now()): ReviewSession {
  if (!Number.isSafeInteger(now) || typeof token !== "string" || token.length > 16384 || !jwt.test(token)) return unavailable();
  let claims: Record<string, unknown>;
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    claims = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "=")));
  } catch { return unavailable(); }
  // Review requires an ordinary isolated Auth session, not an OAuth client
  // token. Match the authoritative broker's presence-based client_id denial.
  if (!claims || typeof claims !== "object" || Array.isArray(claims) || Object.prototype.hasOwnProperty.call(claims, "client_id")) return unavailable();
  const exp = claims.exp, iat = claims.iat;
  if (claims?.iss !== context.issuer || claims.aud !== "authenticated" || claims.role !== "authenticated" ||
      claims.is_anonymous !== false || typeof claims.sub !== "string" || !uuid.test(claims.sub) ||
      typeof claims.session_id !== "string" || !uuid.test(claims.session_id) ||
      typeof exp !== "number" || !Number.isSafeInteger(exp) || exp > Number.MAX_SAFE_INTEGER / 1000 || exp * 1000 <= now ||
      typeof iat !== "number" || !Number.isSafeInteger(iat) || iat <= 0 || iat > (now + 300000) / 1000 || exp <= iat ||
      (claims.aal !== "aal1" && claims.aal !== "aal2")) return unavailable();
  return Object.freeze({ owner: claims.sub, session: claims.session_id, expiresAt: exp * 1000 });
}

/** Validate only the canonical envelope and captured client session continuity.
 * The HMAC is NOT verified here; the dedicated server and live database lease
 * must still authorize every operation. Never persist or grant access from it.
 */
export function readReviewCohortEnvelope(context: ReviewContext, session: ReviewSession, proof: unknown, now = Date.now()) {
  if (context.mode !== "apple-review" || !uuid.test(session.owner) || !uuid.test(session.session) ||
      !Number.isSafeInteger(now) || !Number.isSafeInteger(session.expiresAt) ||
      session.expiresAt <= now || typeof proof !== "string" || proof.length > 2048 ||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(proof)) return unavailable();
  const decode = (encoded: string) => {
    try {
      const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
      // A canonical unpadded base64url encoding has no unused nonzero bits.
      // Use the existing atob runtime dependency; no extra native polyfill.
      const remainder = encoded.length % 4;
      const last = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_".indexOf(encoded.slice(-1));
      if (remainder === 1 || last < 0 || (remainder === 2 && last % 16 !== 0) ||
          (remainder === 3 && last % 4 !== 0)) return unavailable();
      return atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
    } catch { return unavailable(); }
  };
  const [encoded, mac] = proof.split(".");
  if (decode(mac).length !== 32) return unavailable();
  const raw = decode(encoded);
  let fields: unknown;
  try { fields = JSON.parse(raw); } catch { return unavailable(); }
  if (!Array.isArray(fields) || fields.length !== 7) return unavailable();
  const [version, issuer, api, owner, sessionId, generation, expiresAt] = fields;
  // Allow modest device/server clock skew here only. Server TTL remains its
  // own strict five minutes; no client envelope check can extend a lease.
  const maxFutureMs = 5 * 60 * 1000 + 60_000;
  if (version !== 1 || issuer !== context.issuer || api !== context.api ||
      owner !== session.owner || sessionId !== session.session ||
      typeof generation !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(generation) ||
      typeof expiresAt !== "number" || !Number.isSafeInteger(expiresAt) ||
      expiresAt <= now || expiresAt > session.expiresAt || expiresAt > now + maxFutureMs ||
      JSON.stringify([1, context.issuer, context.api, session.owner, session.session, generation, expiresAt]) !== raw)
    return unavailable();
  return Object.freeze({ owner: session.owner, session: session.session, expiresAt });
}

export function sameReviewSession(a: ReviewSession, b: ReviewSession) {
  return a.owner === b.owner && a.session === b.session;
}

// Fully qualified URLs are disallowed. Never rewrite a prod URL; reject it.
// Keep credentials on the selected isolated origin and use no-store, no redirect.
export function reviewApiUrl(context: ReviewContext, path: string): string {
  if (typeof path !== "string" || !path.startsWith("/api/") || path.length > 4096 ||
      /[\\\u0000-\u0020\u007f#]/.test(path)) return unavailable();
  // No percent-encoded path separators, traversal, or double encoding.
  const pathname = path.split("?")[0];
  if (/%|\/\//.test(pathname) || pathname.split("/").some(s => s === "." || s === "..")) return unavailable();
  const target = new URL(path, context.api);
  if (target.origin !== context.api || !target.pathname.startsWith("/api/")) return unavailable();
  return target.toString();
}
export function reviewStorageKey(context: ReviewContext, key: string): string {
  // SecureStore accepts alphanumeric, dot, dash and underscore only.
  if (typeof key !== "string" || !/^[A-Za-z0-9._-]{1,256}$/.test(key)) return unavailable();
  return context.storageNamespace + "." + key;
}
