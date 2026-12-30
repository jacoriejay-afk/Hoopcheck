import { NextResponse, type NextRequest } from "next/server";
import { reviewAdmission, reviewCohortFor, requireReviewDatabaseKey, reviewDeploymentGateway } from "./review-admission";

const captchaPath = "/auth/native-captcha";
const denied = () => NextResponse.json({ error: "The isolated review account is unavailable." }, {
  status: 403, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
});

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
