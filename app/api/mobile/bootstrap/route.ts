import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { mobileWorkspaceAccess } from "../../../../lib/ambassador/mobile-access";
import { getHoopCheckEntitlements } from "../../../../lib/membership-tier";
import { assuranceForVerifiedUser } from "../../../../lib/auth/mfa-core";
import { reviewAdmission, reviewRequestSession, confirmReviewRequest, reviewClubReadAdmission } from "../../../../lib/server/apple/review-admission";
export const dynamic = "force-dynamic";
// Leave room for the native client's 15-second deadline and final session read.
const REQUIRED_READ_LIMIT_MS = 9_000;
const WORKSPACE_GRACE_MS = 1_000;
const deniedWorkspaces = { owner: false, ambassador: false };

async function workspaceWithinGrace<T>(read: Promise<T>, signal: AbortController, onTimeout: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([read, new Promise<typeof deniedWorkspaces>(resolve => {
      timer = setTimeout(() => {
        onTimeout();
        signal.abort();
        resolve(deniedWorkspaces);
      }, WORKSPACE_GRACE_MS);
    })]);
  } finally {
    clearTimeout(timer);
  }
}
type FailureCode = "AUTH_REQUIRED" | "AUTH_INVALID" | "SESSION_EXPIRED" | "ACCOUNT_PROFILE_MISSING" | "ACCOUNT_PROFILE_UNAVAILABLE" | "ACCOUNT_ENTITLEMENTS_UNAVAILABLE" | "ACCOUNT_ROLE_UNAVAILABLE" | "ACCOUNT_SERVICE_UNAVAILABLE";
function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
function failure(
  reference: string,
  stage: string,
  code: FailureCode,
  status: number,
  databaseCode?: unknown,
  diagnostics: Record<string, string | number | boolean | null | undefined> = {},
) {
  // Log only allowlisted, non-identifying diagnostics. Never log bearer tokens,
  // user IDs, profile data, JWT claims beyond coarse classifications, or messages.
  const safeDatabaseCode = typeof databaseCode === "string" && /^[A-Z0-9_]{1,16}$/.test(databaseCode) ? databaseCode : undefined;
  console.error("[mobile-bootstrap]", JSON.stringify({
    reference, stage, code,
    ...(safeDatabaseCode ? { databaseCode: safeDatabaseCode } : {}),
    ...diagnostics,
  }));
  return reply({ error: code, code, reference }, status);
}
function safeTokenDiagnostics(token: string, supabaseUrl: string) {
  try {
    const parts = token.split(".");
    const encodedPayload = parts[1];
    if (parts.length !== 3 || !parts.every(part => /^[A-Za-z0-9_-]+$/.test(part))) return { tokenJwtShape: false };
    const claims = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as {
      iss?: unknown; exp?: unknown; aud?: unknown; role?: unknown;
    };
    const issuer = typeof claims.iss === "string" ? new URL(claims.iss) : null;
    const project = new URL(supabaseUrl);
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    return {
      tokenJwtShape: true,
      tokenIssuerMatchesProject: Boolean(issuer && issuer.origin === project.origin
        && (issuer.pathname.endsWith("/") ? issuer.pathname.slice(0, -1) : issuer.pathname) === "/auth/v1"),
      tokenExpired: typeof claims.exp === "number" ? claims.exp <= Math.floor(Date.now() / 1000) : null,
      tokenAudience: audiences.includes("authenticated") ? "authenticated"
        : audiences.includes("anon") ? "anon" : "other",
      tokenRole: claims.role === "authenticated" ? "authenticated"
        : claims.role === "anon" ? "anon" : "other",
    };
  } catch {
    return { tokenJwtShape: false };
  }
}
function expiredAccountToken(token: string, url: string) {
  const info = safeTokenDiagnostics(token, url);
  return info.tokenExpired === true && info.tokenIssuerMatchesProject === true &&
    info.tokenAudience === "authenticated" && info.tokenRole === "authenticated";
}

function safeAuthErrorDiagnostics(error: unknown) {
  if (!error || typeof error !== "object") return {};
  const value = error as { name?: unknown; status?: unknown; code?: unknown };
  const safeName = typeof value.name === "string" && /^[A-Za-z0-9_.-]{1,48}$/.test(value.name) ? value.name : undefined;
  const safeCode = typeof value.code === "string" && /^[A-Za-z0-9_.-]{1,48}$/.test(value.code) ? value.code : undefined;
  const safeStatus = typeof value.status === "number" && Number.isFinite(value.status) ? value.status : undefined;
  return {
    ...(safeName ? { authErrorName: safeName } : {}),
    ...(safeCode ? { authErrorCode: safeCode } : {}),
    ...(safeStatus !== undefined ? { authErrorStatus: safeStatus } : {}),
  };
}
export async function GET(request: Request) {
  const reference = crypto.randomUUID();
  const match = /^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization") || "");
  if (!match || match[1].length > 16384) return failure(reference, "authorization", "AUTH_REQUIRED", 401);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return failure(reference, "configuration", "ACCOUNT_SERVICE_UNAVAILABLE", 503);
  let review:ReturnType<typeof reviewAdmission>;
  let reviewAnchor:ReturnType<typeof reviewRequestSession>|null=null;
  try {
    review=reviewAdmission(process.env);
    if(review) {
      // No foreign issuer, owner or alternate API host can reach Auth.
      reviewAnchor=reviewRequestSession(review,request.url,match[1]);
      if(url!==review.context.database && url!==review.context.database+"/")throw Error("Wrong review database");
    }
  } catch { return failure(reference,"review-admission","AUTH_INVALID",403); }
  const controller = new AbortController();
  const cancel = () => controller.abort();
  request.signal.addEventListener("abort", cancel, { once: true });
  if (request.signal.aborted) cancel();
  let stage = "authentication-timeout";
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Reject even if an upstream client ignores AbortSignal. Only read-only
  // work runs inside this budget; a late result cannot change the response.
  const requiredDeadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("Account bootstrap upstream deadline"));
    }, REQUIRED_READ_LIMIT_MS);
  });
  try {
    const scoped = createClient(url, key, {
      global: {
        headers: { Authorization: `Bearer ${match[1]}` },
        fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([controller.signal, init.signal]) : controller.signal }),
      },
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data: auth, error: authError } = await Promise.race([scoped.auth.getUser(match[1]), requiredDeadline]);
    if (controller.signal.aborted) return failure(reference, stage, "ACCOUNT_SERVICE_UNAVAILABLE", 503);
    if (authError || !auth.user) {
      const tokenDiagnostics = safeTokenDiagnostics(match[1], url);
      // Temporary Auth failures are not evidence that a user's session is invalid.
      // Fail closed, without prompting a needless sign-in or refreshing the token.
      const authDiagnostics = safeAuthErrorDiagnostics(authError);
      const authStatus = authDiagnostics.authErrorStatus;
      if (authDiagnostics.authErrorName === "AuthRetryableFetchError"
        || authDiagnostics.authErrorCode === "request_timeout"
        || authDiagnostics.authErrorCode === "over_request_rate_limit"
        || authStatus === 408 || authStatus === 429
        || (typeof authStatus === "number" && authStatus >= 500)) {
        return failure(reference, "authentication-service", "ACCOUNT_SERVICE_UNAVAILABLE", 503, undefined, {
          ...tokenDiagnostics,
          ...authDiagnostics,
        });
      }
      // Refresh only when the presented JWT's expiry is confirmed. A bad
      // signature, wrong project issuer/audience, revoked session, or malformed
      // token is not an expiry and must not be disguised as one.
      const expiryCompatible = !authDiagnostics.authErrorCode ||
        ["bad_jwt", "jwt_expired"].includes(authDiagnostics.authErrorCode);
      const code: FailureCode = expiryCompatible && expiredAccountToken(match[1], url) ? "SESSION_EXPIRED" : "AUTH_INVALID";
      return failure(reference, "authentication", code, 401, authError?.code, {
        ...tokenDiagnostics,
        ...safeAuthErrorDiagnostics(authError),
      });
    }
    if(review && reviewAnchor) {
      stage="review-session-verification";
      try {
        confirmReviewRequest(review,reviewAnchor,auth.user.id,match[1]);
        if(!auth.user.email_confirmed_at || auth.user.is_anonymous===true ||
            assuranceForVerifiedUser(match[1],auth.user).required) throw Error("Review account unverified");
        const active=await Promise.race([scoped.rpc("confirm_active_account_session"),requiredDeadline]);
        if(active.error || active.data!==true || controller.signal.aborted) throw Error("Review session unavailable");
        const billing=await Promise.race([scoped.from("apple_billing_config").select("enabled,environment").eq("singleton",true).maybeSingle(),requiredDeadline]);
        if(billing.error || billing.data?.enabled!==true || billing.data.environment!=="Sandbox")throw Error("Review billing environment unavailable");
        confirmReviewRequest(review,reviewAnchor,auth.user.id,match[1]);
      } catch { return failure(reference,"review-session","AUTH_INVALID",403); }
    }
    stage = "entitlement-reads-timeout";
    // Both gates need the same verified owner's profile in this request.
    // Reuse that scoped read; neither account status nor workspace access is cached.
    const profileRead = Promise.resolve(scoped.from("profiles").select("account_type,display_name,player_verified,moderation_status").eq("id", auth.user.id).maybeSingle());
    const workspaceRead = review ? Promise.resolve(deniedWorkspaces) : mobileWorkspaceAccess(scoped, match[1], auth.user, profileRead, controller.signal)
      .catch(() => deniedWorkspaces);
    // Keep the selects separately literal: Supabase's select parser cannot
    // infer a conditional string union. Review alone needs the provider field.
    const subscriptionRead = review
      ? scoped.from("membership_entitlements").select("plan,status,access_status,current_period_end,provider").eq("user_id", auth.user.id).maybeSingle()
      : scoped.from("membership_entitlements").select("plan,status,access_status,current_period_end").eq("user_id", auth.user.id).maybeSingle();
    const [profile, subscription, role] = await Promise.race([Promise.all([
      profileRead,
      subscriptionRead,
      scoped.rpc("get_current_user_admin_role"),
    ]), requiredDeadline]);
    clearTimeout(timer);
    if (controller.signal.aborted) return failure(reference, stage, "ACCOUNT_SERVICE_UNAVAILABLE", 503);
    // A token can expire after Auth admitted the request but before the Data API
    // validates the same bearer. Preserve other permission and outage failures.
    const jwtError = [profile.error, subscription.error, role.error].find(error => error?.code === "PGRST301" || error?.code === "PGRST303");
    if (jwtError && expiredAccountToken(match[1], url)) {
      return failure(reference, "database-session-expiry", "SESSION_EXPIRED", 401, jwtError.code);
    }
    if (profile.error) return failure(reference, "profile-query", "ACCOUNT_PROFILE_UNAVAILABLE", 503, profile.error.code);
    if (subscription.error) return failure(reference, "membership-query", "ACCOUNT_ENTITLEMENTS_UNAVAILABLE", 503, subscription.error.code);
    if (role.error) return failure(reference, "role-query", "ACCOUNT_ROLE_UNAVAILABLE", 503, role.error.code);
    if (!profile.data) return failure(reference, "profile-missing", "ACCOUNT_PROFILE_MISSING", 409);
    if(review && reviewAnchor) {
      // Reviewer must be an ordinary account. No admin/ambassador workspace
      // privilege or fabricated paid tier is available in the isolated entry.
      try {
        confirmReviewRequest(review,reviewAnchor,auth.user.id,match[1]);
        if(role.data!==null || ["suspended","banned","removed"].includes(profile.data.moderation_status||"") || (subscription.data && (!("provider" in subscription.data) || subscription.data.provider!=="apple")))throw Error("Review account restricted");
      } catch { return failure(reference,"review-entitlements","AUTH_INVALID",403); }
    }
    const entitlements = getHoopCheckEntitlements({ accountType: profile.data.account_type, subscription: subscription.data, isAdmin: role.data === "admin", playerVerified: profile.data.player_verified === true });
    const workspaces = await workspaceWithinGrace(workspaceRead, controller, () => {
      console.warn("[mobile-bootstrap]", JSON.stringify({ reference, stage: "workspace-timeout", code: "WORKSPACE_GRANTS_UNAVAILABLE" }));
    });
    // Scope disclosure is optional and only available after authenticating the
    // exact enrolled ordinary Player. It is a target hint, not a membership grant.
    const clubScopeConfigured = process.env.HOOPCHECK_APP_REVIEW_REVIEWS_ENTITY_TYPE !== undefined ||
      process.env.HOOPCHECK_APP_REVIEW_REVIEWS_ENTITY_ID !== undefined || process.env.HOOPCHECK_APP_REVIEW_REVIEWS_ENTITY_NAME !== undefined;
    const clubScope = review && reviewAnchor && clubScopeConfigured ? reviewClubReadAdmission(process.env) : null;
    let reviewClub;
    if (clubScope && reviewAnchor && profile.data.account_type === "player") {
      confirmReviewRequest(clubScope.admission,reviewAnchor,auth.user.id,match[1]);
      reviewClub = {entityType:clubScope.entityType,entityId:clubScope.entityId,entityName:clubScope.entityName,owner:reviewAnchor.owner,
        session:reviewAnchor.session,expiresAt:Math.min(reviewAnchor.expiresAt,clubScope.admission.expiresAt)};
    }
    return reply({ user: { id: auth.user.id, displayName: profile.data.display_name, accountType: profile.data.account_type }, entitlements, workspaces,
      ...(reviewClub ? {reviewClub}: {}) });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? (error as { code?: unknown }).code : undefined;
    return failure(reference, controller.signal.aborted ? stage : "unexpected", "ACCOUNT_SERVICE_UNAVAILABLE", 503, code);
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener("abort", cancel);
    controller.abort();
  }
}
