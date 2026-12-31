import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { verifyReviewCohort, type ReviewCohort } from "./review-cohort-proof";
import { createAppleReviewContext, readReviewSession, requireImmutableReviewOrigin, REVIEW_IMMUTABLE_ORIGIN_MODE, type ReviewContext, type ReviewSession } from "../../auth/apple-review-context";

export type ReviewAdmission = Readonly<{ context: ReviewContext; owner: string; expiresAt: number }>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const reviewHomeFeedPath = "/api/mobile/review/home-feed";
const reviewPaths = new Set(["/api/mobile/purchases/config","/api/mobile/purchases/intent","/api/mobile/purchases/sync","/api/membership","/api/mobile/bootstrap",reviewHomeFeedPath]);
const MAX_REVIEW_DURATION = 14 * 24 * 60 * 60 * 1000;

// Review is an API-only dedicated nonproduction deployment at this stage.
// Exact methods match the existing route exports; no wildcard, webhook,
// provider, account-management or generic service-role endpoint is admitted.
// This is only an early denial gate; route handlers must still check live
// Auth, MFA, active session, cohort proof/lease and the exact resource owner.
const reviewGatewayMethods = new Map([
  ["/api/mobile/review/cohort","POST"],
  [reviewHomeFeedPath,"POST"],
  ["/api/mobile/bootstrap","GET"],
  ["/api/membership","GET"],
  ["/api/mobile/purchases/config","GET"],
  ["/api/mobile/purchases/intent","POST"],
  ["/api/mobile/purchases/sync","POST"],
]);
const partialCohortSettings = [
  "HOOPCHECK_APP_REVIEW_COHORT_GENERATION","HOOPCHECK_APP_REVIEW_COHORT_HMAC_KEY",
  "HOOPCHECK_APP_REVIEW_PUBLIC_KEY_SHA256","HOOPCHECK_APP_REVIEW_SERVICE_KEY_SHA256",
] as const;
export function reviewDeploymentGateway(request: Request, routedPath: string, env: Record<string,string|undefined>, now = Date.now()): "ordinary"|"review"|"deny" {
  try {
    const admission=reviewAdmission(env,now);
    if(!admission) {
      // An explicitly off/absent flag by itself is ordinary. A partial
      // protected Review setup must never silently become an ordinary lane.
      if((env.HOOPCHECK_APP_REVIEW_COHORT_READY!==undefined && env.HOOPCHECK_APP_REVIEW_COHORT_READY!=="false") ||
         partialCohortSettings.some(name=>env[name]!==undefined))return "deny";
      return "ordinary";
    }
    reviewCohortFor(admission,env);
    if(request.signal.aborted || !reviewGatewayMethods.has(routedPath) ||
       request.method!==reviewGatewayMethods.get(routedPath) ||
       request.url!==admission.context.api+routedPath) return "deny";
    const key=env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, secret=env.SUPABASE_SERVICE_ROLE_KEY;
    if(!key || !secret)return "deny";
    requireReviewDatabaseKey(admission,key,"publishable",env);
    requireReviewDatabaseKey(admission,secret,"service",env);
    const token=request.headers.get("authorization")?.match(/^Bearer ([^\s]{1,16384})$/i)?.[1];
    if(!token)return "deny";
    const session=readReviewSession(admission.context,token,now);
    if(session.owner!==admission.owner)return "deny";
    if(routedPath===reviewHomeFeedPath) requireReviewHomeFeedOrigin(admission,request,env,now);
    if(routedPath==="/api/mobile/review/cohort") {
      if(request.body!==null)return "deny";
    } else {
      // A verified HMAC is supplementary to the caller's JWT and never
      // authorizes this request without the handler's real Auth/lease check.
      reviewRequestSession(admission,request.url,token,now);
      requireReviewRequestProof(admission,request,session,env,now);
    }
    return "review";
  } catch { return "deny"; }
}

const deny = (): never => { throw Error("The isolated review account is unavailable."); };

// Vercel supplies the immutable URL and deployment ID only after creating
// the artifact. No mutable alias or caller-configured URL is accepted in v2.
export function immutableReviewRuntimeOrigin(env:Record<string,string|undefined>) {
  const host=env.VERCEL_URL, deploymentId=env.VERCEL_DEPLOYMENT_ID;
  if(env.HOOPCHECK_APP_REVIEW_API_ORIGIN_MODE!==REVIEW_IMMUTABLE_ORIGIN_MODE ||
     env.HOOPCHECK_APP_REVIEW_API_ORIGIN!==undefined || env.HOOPCHECK_APP_REVIEW_APPROVED_API_ORIGIN!==undefined ||
     env.VERCEL_ENV!=="preview" || env.VERCEL_TARGET_ENV!=="preview" ||
     env.VERCEL_PROJECT_ID!=="prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz" ||
     typeof deploymentId!=="string" || !/^dpl_[A-Za-z0-9]{12,64}$/.test(deploymentId) ||
     ["dpl_HJixjcK6wj4V7JY32i9LtGfCBBA8","dpl_GpQv7GPwv4mDfTcGrzGFqikq6Fvt"].includes(deploymentId) ||
     typeof host!=="string")return deny();
  return requireImmutableReviewOrigin("https://"+host);
}

// Home/Feed is an explicitly forward-gated, read-only isolated API slice,
// not a generic public REST proxy. These server-owned values are populated
// only from the independently reviewed #1995 origin approval packet; the
// signed database lease independently binds that same origin/generation.
export function requireReviewHomeFeedOrigin(admission: ReviewAdmission, request: Request,
  env: Record<string,string|undefined> = process.env, now = Date.now()) {
  const current=reviewAdmission(env,now);
  const approval=env.HOOPCHECK_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256;
  if(!current || current.owner!==admission.owner || current.expiresAt!==admission.expiresAt ||
     current.context.api!==admission.context.api || current.context.issuer!==admission.context.issuer ||
     env.HOOPCHECK_APP_REVIEW_HOME_FEED_ENABLED!=="true" ||
     env.VERCEL_ENV!=="preview" || env.VERCEL_TARGET_ENV!=="preview" ||
     ["STRIPE_SECRET_KEY","STRIPE_WEBHOOK_SECRET","MUX_TOKEN_ID","MUX_TOKEN_SECRET","APPLE_AUTHORIZATION_VAULT_KEY"].some(name=>env[name]!==undefined) ||
     immutableReviewRuntimeOrigin(env)!==current.context.api ||
     typeof approval!=="string" || !/^[a-f0-9]{64}$/.test(approval) || approval==="0".repeat(64) ||
     request.url!==current.context.api+reviewHomeFeedPath || request.method!=="POST" ||
     request.body!==null || request.signal.aborted ||
     ["cookie","x-hoopcheck-apple-step6-oidc","x-hoopcheck-dm-oidc"].some(name=>request.headers.has(name)))
    return deny();
  // Both required keys must match the independent exact Test project pins;
  // a service key is never passed to the Home/Feed read handler.
  requireReviewDatabaseKey(current,env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY??"","publishable",env);
  requireReviewDatabaseKey(current,env.SUPABASE_SERVICE_ROLE_KEY??"","service",env);
  return approval;
}

// Server-owned, default-off enrollment. All four settings must be separately
// configured in the isolated deployment; no value is accepted from the
// request, JWT metadata, email, Apple identity, IP or User-Agent. No alternate
// service role, token exchange, production receipt or tier grant is introduced.
export function reviewAdmission(env: Record<string, string | undefined>, now = Date.now()): ReviewAdmission | null {
  const flag = env.HOOPCHECK_APP_REVIEW_BILLING_ENABLED;
  const owner = env.HOOPCHECK_APP_REVIEW_ACCOUNT_ID;
  const rawExpiry = env.HOOPCHECK_APP_REVIEW_EXPIRES_AT;
  const hasConfig = [owner,rawExpiry,env.HOOPCHECK_APP_REVIEW_API_ORIGIN,env.HOOPCHECK_APP_REVIEW_APPROVED_API_ORIGIN,env.HOOPCHECK_APP_REVIEW_API_ORIGIN_MODE].some(v => v !== undefined);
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
  const api=immutableReviewRuntimeOrigin(env);
  const context = createAppleReviewContext({ enabled: true, database: env.NEXT_PUBLIC_SUPABASE_URL, api, approvedApi:api });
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
export function requireReviewRequestProof(admission: ReviewAdmission, request: Request, anchor: ReviewSession, env:Record<string,string|undefined>=process.env, now=Date.now()) {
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
export async function requireReviewSessionLease(scoped:Pick<SupabaseClient,"rpc">,admission:ReviewAdmission,request:Request,anchor:ReviewSession,env:Record<string,string|undefined>=process.env) {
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
export function requireReviewDatabaseKey(admission:ReviewAdmission, key:string, kind:"publishable"|"service", env:Record<string,string|undefined>=process.env) {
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

// Scalar, owner-only projections for the isolated path. Do not fall back to
// raw PostgREST relations (embedding can traverse unrelated resources).
// The dormant SQL candidate is separately gated; absence is a hard failure
// from the RPC, never a substitute for the existing signed identity/lease.
export type ReviewBillingReadKind = "profile"|"membership"|"config"|"deletion"|"stripe";
export async function reviewBillingRead(scoped:Pick<SupabaseClient,"rpc">,kind:ReviewBillingReadKind) {
  if(!["profile","membership","config","deletion","stripe"].includes(kind))return deny();
  return await scoped.rpc("app_review_own_billing_read",{p_kind:kind});
}
