import { NextResponse, type NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { reviewAdmission, reviewCohortFor, requireReviewDatabaseKey, reviewDeploymentGateway, reviewHomeFeedPath } from "./review-admission";

const captchaPath = "/auth/native-captcha";
const denied = () => NextResponse.json({ error: "The isolated review account is unavailable." }, {
  status: 403, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
});

// One bodyless readiness challenge on the EXISTING Home/Feed path. It is
// terminated here, never delegated to a route, Auth, REST or the ordinary
// proxy. Vercel Authentication remains mandatory for the generated URL;
// the protected runner uses a separately approved automation bypass.
// This reveals no config, key, account or credential, just a fresh nonce
// after matching the runner's independently reviewed expected digests.
const reviewAlias = "https://hoopcheck-app-review-isolated-preview-hoopcheck.vercel.app";
const reviewProject = "prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz";
const reviewDatabase = "https://oibsppyngtbfaitlxlvl.supabase.co";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const digestPattern = /^[a-f0-9]{64}$/;
const deploymentPattern = /^dpl_[A-Za-z0-9]{12,64}$/;
const generatedHostPattern = /^hoopcheck-app-review-isolated-[a-z0-9]+-hoopcheck\.vercel\.app$/;
function runtimeAttestation(request: NextRequest, env: Record<string, string | undefined>) {
  const h = request.headers, deploymentId = env.VERCEL_DEPLOYMENT_ID, host = env.VERCEL_URL;
  const challenge = h.get("x-hoopcheck-review-runtime-challenge");
  const expected = h.get("x-hoopcheck-review-runtime-preapproval-sha256");
  const pubDigest = h.get("x-hoopcheck-review-runtime-publishable-sha256");
  const svcDigest = h.get("x-hoopcheck-review-runtime-service-sha256");
  const pub = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, svc = env.SUPABASE_SERVICE_ROLE_KEY;
  if (request.method !== "HEAD" || request.signal.aborted || request.body !== null ||
      env.VERCEL_ENV !== "preview" || env.VERCEL_TARGET_ENV !== "preview" ||
      env.VERCEL_PROJECT_ID !== reviewProject || typeof deploymentId !== "string" ||
      !deploymentPattern.test(deploymentId) || deploymentId === "dpl_HJixjcK6wj4V7JY32i9LtGfCBBA8" ||
      deploymentId !== h.get("x-hoopcheck-review-runtime-deployment-id") ||
      typeof host !== "string" || !generatedHostPattern.test(host) ||
      host === new URL(reviewAlias).hostname || request.url !== "https://" + host + reviewHomeFeedPath ||
      env.NEXT_PUBLIC_SUPABASE_URL !== reviewDatabase || env.APPLE_IAP_ENVIRONMENT !== "Sandbox" ||
      env.HOOPCHECK_APP_REVIEW_API_ORIGIN !== reviewAlias ||
      env.HOOPCHECK_APP_REVIEW_APPROVED_API_ORIGIN !== reviewAlias ||
      !challenge || !digestPattern.test(challenge) || challenge === "0".repeat(64) ||
      !expected || !digestPattern.test(expected) || expected === "0".repeat(64) ||
      env.HOOPCHECK_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256 !== expected ||
      !pubDigest || !digestPattern.test(pubDigest) || !svcDigest || !digestPattern.test(svcDigest) ||
      pubDigest === svcDigest || env.HOOPCHECK_APP_REVIEW_PUBLIC_KEY_SHA256 !== pubDigest ||
      env.HOOPCHECK_APP_REVIEW_SERVICE_KEY_SHA256 !== svcDigest ||
      typeof pub !== "string" || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(pub) || pub.length > 4096 ||
      typeof svc !== "string" || !/^sb_secret_[A-Za-z0-9_-]+$/.test(svc) || svc.length > 4096 ||
      sha256(pub) !== pubDigest || sha256(svc) !== svcDigest ||
      ["authorization","cookie","x-hoopcheck-review-cohort","x-hoopcheck-apple-step6-oidc","x-hoopcheck-dm-oidc"].some(name => h.has(name)))
    return denied();
  return new NextResponse(null, {status: 204, headers: {
    "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
    "x-hoopcheck-review-runtime-challenge": challenge,
  }});
}

// Only the dedicated deployment wrapper uses this gateway. Missing enrollment,
// expiry, incomplete cohort or production configuration never becomes ordinary.
// The exact seven API handlers still execute the existing gateway + MFA proxy
// and their independent signed Auth, active-session and transaction checks.
export async function reviewOnlyProxy(
  request: NextRequest,
  ordinaryProxy: (request: NextRequest) => Promise<NextResponse>,
  env: Record<string, string | undefined> = process.env,
  now = Date.now(),
): Promise<NextResponse> {
  // This artifact has no reason to receive another payment/media provider
  // or the unrelated Sign-In-with-Apple authorization vault. Even a shared
  // production/preview environment inadvertently carrying one fails closed.
  if (["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "MUX_TOKEN_ID", "MUX_TOKEN_SECRET",
       "APPLE_AUTHORIZATION_VAULT_KEY"].some(name => env[name] !== undefined)) return denied();
  const path = request.nextUrl.pathname;
  if (request.method === "HEAD" && path === reviewHomeFeedPath) return runtimeAttestation(request, env);
  if (path !== captchaPath) {
    if (reviewDeploymentGateway(request, path, env, now) !== "review") return denied();
    return ordinaryProxy(request);
  }
  try {
    // A pre-login CAPTCHA must not require a bearer; it also must not accept
    // one, a cohort proof, machine credentials, or cookies. It grants no session.
    const admission = reviewAdmission(env, now);
    if (!admission || request.signal.aborted || request.method !== "GET" ||
        request.body !== null || request.url !== admission.context.api + captchaPath ||
        ["authorization", "cookie", "x-hoopcheck-review-cohort", "x-hoopcheck-apple-step6-oidc",
          "x-hoopcheck-dm-oidc"].some(name => request.headers.has(name))) return denied();
    reviewCohortFor(admission, env);
    requireReviewDatabaseKey(admission, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "", "publishable", env);
    requireReviewDatabaseKey(admission, env.SUPABASE_SERVICE_ROLE_KEY ?? "", "service", env);
    const siteKey = env.NEXT_PUBLIC_APP_REVIEW_TURNSTILE_SITE_KEY?.trim();
    if (env.HOOPCHECK_APP_REVIEW_CAPTCHA_ENABLED !== "true" ||
        !siteKey || !/^[A-Za-z0-9_-]{1,128}$/.test(siteKey) ||
        siteKey === env.NEXT_PUBLIC_AUTH_TURNSTILE_SITE_KEY?.trim()) return denied();
    // The actual challenge handler independently rechecks configuration.
    return NextResponse.next({ request });
  } catch { return denied(); }
}
