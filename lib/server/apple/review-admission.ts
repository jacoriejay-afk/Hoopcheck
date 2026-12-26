import { createAppleReviewContext, readReviewSession, type ReviewContext, type ReviewSession } from "../../auth/apple-review-context";

type ReviewAdmission = Readonly<{ context: ReviewContext; owner: string; expiresAt: number }>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const reviewPaths = new Set(["/api/mobile/purchases/config","/api/mobile/purchases/intent","/api/mobile/purchases/sync","/api/membership","/api/mobile/bootstrap"]);
const MAX_REVIEW_DURATION = 14 * 24 * 60 * 60 * 1000;
const deny = (): never => { throw Error("The isolated review account is unavailable."); };

// Server-owned, default-off enrollment. All four settings must be separately
// configured in the isolated deployment; no value is accepted from the
// request, JWT metadata, email, Apple identity, IP or User-Agent. No alternate
// service role, token exchange, production receipt or tier grant is introduced.
export function reviewAdmission(env: Record<string, string | undefined>, now = Date.now()): ReviewAdmission | null {
  const flag = env.HOOPCHECK_APP_REVIEW_BILLING_ENABLED;
  const owner = env.HOOPCHECK_APP_REVIEW_ACCOUNT_ID;
  const rawExpiry = env.HOOPCHECK_APP_REVIEW_EXPIRES_AT;
  const approvedApi = env.HOOPCHECK_APP_REVIEW_APPROVED_API_ORIGIN;
  const api = env.HOOPCHECK_APP_REVIEW_API_ORIGIN;
  const hasConfig = [owner, rawExpiry, approvedApi, api].some(v => v !== undefined);
  if (flag === undefined || flag === "false") {
    if (hasConfig) return deny(); // partially configured must not silently fall through
    return null;
  }
  if (flag !== "true" || env.APPLE_IAP_ENABLED !== "true" || env.APPLE_IAP_ENVIRONMENT !== "Sandbox" ||
      env.VERCEL_ENV === "production" || env.VERCEL_TARGET_ENV === "production" ||
      typeof owner !== "string" || !uuid.test(owner) || !Number.isSafeInteger(now) ||
      typeof rawExpiry !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(rawExpiry)) return deny();
  const expiresAt = Date.parse(rawExpiry);
  if (!Number.isFinite(expiresAt) || new Date(expiresAt).toISOString() !== rawExpiry ||
      expiresAt <= now || expiresAt > now + MAX_REVIEW_DURATION) return deny();
  const context = createAppleReviewContext({ enabled: true, database: env.NEXT_PUBLIC_SUPABASE_URL, api, approvedApi });
  return Object.freeze({ context, owner, expiresAt });
}

export function reviewRequestSession(admission: ReviewAdmission, requestUrl: string, token: string, now = Date.now()): ReviewSession {
  const url = new URL(requestUrl);
  if (url.origin !== admission.context.api || url.username || url.password || url.hash ||
      url.search || !reviewPaths.has(url.pathname) || admission.expiresAt <= now) return deny();
  const session = readReviewSession(admission.context, token, now);
  if (session.owner !== admission.owner) return deny();
  return session;
}

// Invoked only AFTER Auth.getUser(token), MFA and the signed active-session
// RPC have all succeeded. Re-check the captured owner/session and expiry
// before any privileged data client is constructed. Do not accept a mocked
// tier or claims-only identity in a web route.
export function confirmReviewRequest(admission: ReviewAdmission, anchor: ReviewSession, verifiedOwner: string, token: string, now = Date.now()) {
  const current = readReviewSession(admission.context, token, now);
  if (admission.expiresAt <= now || verifiedOwner !== admission.owner ||
      anchor.owner !== verifiedOwner || current.owner !== verifiedOwner || current.session !== anchor.session) return deny();
}
// Check again before recording any authenticated or provider-verified receipt;
// expiry never grants continued sandbox access. A review account is distinct
// from a production account. This guard never writes any billing data itself.
export function reviewWriteOwner(env: Record<string, string | undefined>, owner: string, environment: string, now = Date.now()) {
  const admission = reviewAdmission(env, now);
  if (admission && (environment !== "Sandbox" || owner !== admission.owner)) return deny();
}

/** Explicit server-owned, read-only approval of one synthetic women's club.
 * Never derive this scope from the requested target or a receipt claim.
 * Separate isolated dataset approval and deployment config are prerequisites.
 */
export function reviewClubReadAdmission(env: Record<string, string | undefined>, now = Date.now()) {
  const admission = reviewAdmission(env, now);
  const entityType = env.HOOPCHECK_APP_REVIEW_REVIEWS_ENTITY_TYPE;
  const entityId = env.HOOPCHECK_APP_REVIEW_REVIEWS_ENTITY_ID;
  const entityName = env.HOOPCHECK_APP_REVIEW_REVIEWS_ENTITY_NAME;
  if (!admission) {
    if (entityType !== undefined || entityId !== undefined || entityName !== undefined) return deny();
    return null;
  }
  if (entityType !== "womens-team" || typeof entityId !== "string" || !uuid.test(entityId) ||
      typeof entityName!=="string" || !entityName.length || entityName.length>100 || entityName.trim()!==entityName || /[\u0000-\u001f\u007f]/.test(entityName)) return deny();
  return Object.freeze({ admission, entityType: "womens-team" as const, entityId, entityName });
}

export function reviewClubReadSession(scope: NonNullable<ReturnType<typeof reviewClubReadAdmission>>, requestUrl: string, token: string, now = Date.now()): ReviewSession {
  const url = new URL(requestUrl);
  const admission = scope.admission;
  if (url.origin !== admission.context.api || url.username || url.password || url.hash ||
      url.pathname !== "/api/review-access" || url.search !== "?entityType=womens-team&entityId=" + scope.entityId ||
      admission.expiresAt <= now) return deny();
  const session = readReviewSession(admission.context, token, now);
  if (session.owner !== admission.owner) return deny();
  return session;
}
