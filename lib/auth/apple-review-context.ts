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
  const exp = claims?.exp, iat = claims?.iat;
  if (claims?.iss !== context.issuer || claims.aud !== "authenticated" || claims.role !== "authenticated" ||
      claims.is_anonymous !== false || typeof claims.sub !== "string" || !uuid.test(claims.sub) ||
      typeof claims.session_id !== "string" || !uuid.test(claims.session_id) ||
      typeof exp !== "number" || !Number.isSafeInteger(exp) || exp > Number.MAX_SAFE_INTEGER / 1000 || exp * 1000 <= now ||
      typeof iat !== "number" || !Number.isSafeInteger(iat) || iat <= 0 || iat > (now + 300000) / 1000 || exp <= iat ||
      (claims.aal !== "aal1" && claims.aal !== "aal2")) return unavailable();
  return Object.freeze({ owner: claims.sub, session: claims.session_id, expiresAt: exp * 1000 });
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

/** A scope returned only by signed, isolated bootstrap; this is a client-side
 * routing receipt, not server authorization or membership proof. */
export type ReviewClubScope = Readonly<{entityType:"womens-team";entityId:string;entityName:string;owner:string;session:string;expiresAt:number;api:string;issuer:string}>;
export function acceptReviewClubScope(context:ReviewContext, anchor:ReviewSession, input:unknown, now=Date.now()):ReviewClubScope {
  if(!input || typeof input!=="object")return unavailable();
  const row=input as Record<string,unknown>;
  if(row.entityType!=="womens-team"||typeof row.entityId!=="string"||!uuid.test(row.entityId)||
    typeof row.entityName!=="string"||!row.entityName.length||row.entityName.length>100||row.entityName.trim()!==row.entityName||/[\u0000-\u001f\u007f]/.test(row.entityName)||
    row.owner!==anchor.owner||row.session!==anchor.session||typeof row.expiresAt!=="number"||
    !Number.isSafeInteger(row.expiresAt)||row.expiresAt<=now||row.expiresAt>anchor.expiresAt)return unavailable();
  return Object.freeze({entityType:"womens-team",entityId:row.entityId,entityName:row.entityName,owner:anchor.owner,session:anchor.session,
    expiresAt:row.expiresAt,api:context.api,issuer:context.issuer});
}
export function reviewClubReadUrl(context:ReviewContext,scope:ReviewClubScope,token:string,id:string,now=Date.now()):string {
  const anchor=readReviewSession(context,token,now);
  if(scope.api!==context.api||scope.issuer!==context.issuer||scope.entityType!=="womens-team"||
    !uuid.test(scope.entityId)||scope.entityId!==id||scope.owner!==anchor.owner||scope.session!==anchor.session||
    !Number.isSafeInteger(scope.expiresAt)||scope.expiresAt<=now)return unavailable();
  return reviewApiUrl(context,"/api/review-access?entityType=womens-team&entityId="+scope.entityId);
}

// Navigation selects the existing Reviews tab for the signed bootstrap target,
// never an arbitrary club and never an ordinary/production context.
export function reviewClubNavigation(context:ReviewContext,scope:ReviewClubScope,token:string,now=Date.now()) {
  reviewClubReadUrl(context,scope,token,scope.entityId,now);
  return {pathname:"/womens/[id]" as const,params:{id:scope.entityId,tab:"reviews" as const}};
}
