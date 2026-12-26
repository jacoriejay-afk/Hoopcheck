import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { verifyReviewCohort, type ReviewCohort } from "./review-cohort-proof";
import { createAppleReviewContext, readReviewSession, type ReviewContext, type ReviewSession } from "../../auth/apple-review-context";

export type ReviewAdmission = Readonly<{ context: ReviewContext; owner: string; expiresAt: number }>;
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
  if (admission) {
    if(environment !== "Sandbox" || owner !== admission.owner)return deny();
    reviewCohortFor(admission,env);
  }
}

// Separate readiness switch must remain unset until the complete isolated
// feature baseline/RLS/Storage/Realtime acceptance is done. Secret is a
// dedicated, canonical 32-byte key, not a provider or Auth credential.
export function reviewCohortFor(admission: ReviewAdmission, env:Record<string,string|undefined>): ReviewCohort {
  const generation=env.HOOPCHECK_APP_REVIEW_COHORT_GENERATION;
  const raw=env.HOOPCHECK_APP_REVIEW_COHORT_HMAC_KEY;
  if(env.HOOPCHECK_APP_REVIEW_COHORT_READY!=="true" || typeof generation!=="string" ||
     !/^[A-Za-z0-9_-]{16,128}$/.test(generation) || typeof raw!=="string" ||
     !/^[A-Za-z0-9+/]{43}=$/.test(raw))return deny();
  const key=Buffer.from(raw,"base64");
  if(key.length!==32||key.toString("base64")!==raw)return deny();
  return Object.freeze({ ...admission,generation,key });
}
export function requireReviewRequestProof(admission: ReviewAdmission, request: Request, anchor: ReviewSession, env=process.env, now=Date.now()) {
  const current=reviewAdmission(env,now);
  if(!current||current.owner!==admission.owner||current.context.issuer!==admission.context.issuer||
     current.context.api!==admission.context.api)return deny();
  const cohort=reviewCohortFor(current,env);
  return Object.freeze({...verifyReviewCohort(cohort,anchor,request.headers.get("x-hoopcheck-review-cohort"),now),generation:cohort.generation});
}

// Database-authoritative lease is supplementary to the current HMAC proof.
// Caller supplies the ordinary signed Test client, never the service client.
// Exact generation + proof expiry must already be bound. No direct feature
// access follows from a successful lease check; resource policy is separate.
export async function requireReviewSessionLease(scoped:Pick<SupabaseClient,"rpc">,admission:ReviewAdmission,request:Request,anchor:ReviewSession,env=process.env) {
  if(request.signal.aborted)return deny();
  const proof=requireReviewRequestProof(admission,request,anchor,env);
  const lease=await scoped.rpc("app_review_has_session_lease",{p_generation:proof.generation,p_expires_at_ms:proof.expiresAt});
  if(lease.error||lease.data!==true||request.signal.aborted)return deny();
  const current=requireReviewRequestProof(admission,request,anchor,env);
  if(current.generation!==proof.generation||current.expiresAt!==proof.expiresAt||current.owner!==proof.owner||current.session!==proof.session)return deny();
}

// Pins must be independently obtained from the isolated project in an
// approved protected setup. A provider key never crosses to Test simply
// because the server URL was changed. Opaque keys rely on exact pinned digest;
// legacy JWTs must additionally declare the same project and correct role.
export function requireReviewDatabaseKey(admission:ReviewAdmission, key:string, kind:"publishable"|"service", env=process.env) {
  const pin=kind==="publishable"?env.HOOPCHECK_APP_REVIEW_PUBLIC_KEY_SHA256:env.HOOPCHECK_APP_REVIEW_SERVICE_KEY_SHA256;
  if(typeof pin!=="string"||!/^[0-9a-f]{64}$/.test(pin)||typeof key!=="string"||key.length>4096||
     createHash("sha256").update(key).digest("hex")!==pin)return deny();
  const opaque=kind==="publishable"?/^sb_publishable_[A-Za-z0-9_-]+$/:/^sb_secret_[A-Za-z0-9_-]+$/;
  if(opaque.test(key))return;
  try {
    const parts=key.split(".");
    if(parts.length!==3)throw Error();
    const claims=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));
    if(claims.ref!==new URL(admission.context.database).hostname.split(".")[0]||
       claims.role!==(kind==="publishable"?"anon":"service_role"))throw Error();
  }catch{return deny();}
}
