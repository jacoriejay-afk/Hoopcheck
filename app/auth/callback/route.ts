import { NextRequest, NextResponse } from "next/server";
import { GOOGLE_RETURN_COOKIE, GOOGLE_RETURN_COOKIE_PATH, GOOGLE_SIGNUP_COOKIE, GOOGLE_SIGNUP_PATH, GOOGLE_SIGNUP_ROLE } from "../../../lib/google-auth";
import { safeLoginReturn } from "../../../lib/auth/login-return";
import { ambassadorDb, getActiveReferral, referralCookie } from "../../../lib/ambassador/server";
import { requestMfaState } from "../../../lib/server/mfa-enforcement";
import { createAuthClient } from "../../../lib/server/supabase-auth";

export async function GET(request: NextRequest) {
  const login = new URL("/login", request.url);
  // Next request cookies are already URL-decoded. Treat this as navigation
  // only, and consume it without changing the provider callback registration.
  const destination = safeLoginReturn(request.cookies.get(GOOGLE_RETURN_COOKIE)?.value ?? null, request.nextUrl.origin);
  if (destination) login.searchParams.set("returnTo", destination);
  const returnTo = destination || "/dashboard";
  const redirect = (url: URL) => {
    const response = NextResponse.redirect(url);
    response.cookies.set(GOOGLE_RETURN_COOKIE, "", {
      path: GOOGLE_RETURN_COOKIE_PATH, maxAge: 0, sameSite: "lax", secure: request.nextUrl.protocol === "https:",
    });
    return response;
  };
  const code = request.nextUrl.searchParams.get("code");
  const failure = request.nextUrl.searchParams.get("error_code") || request.nextUrl.searchParams.get("error");
  if (failure || !code) {
    login.searchParams.set("google_error", failure || "failed");
    return redirect(login);
  }

  const supabase = await createAuthClient(true);
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session) {
    login.searchParams.set("google_error", error?.code || "failed");
    return redirect(login);
  }

  const { data: auth } = await supabase.auth.getClaims(data.session.access_token);
  if (!auth?.claims) {
    await supabase.auth.signOut({ scope: "local" });
    login.searchParams.set("google_error", "failed");
    return redirect(login);
  }

  if (auth.claims.role === GOOGLE_SIGNUP_ROLE) {
    const response = redirect(new URL(GOOGLE_SIGNUP_PATH, request.url));
    response.cookies.set(GOOGLE_SIGNUP_COOKIE, "1", {
      httpOnly: true, path: "/", sameSite: "lax", secure: request.nextUrl.protocol === "https:",
    });
    const referral = await getActiveReferral();
    if (referral) {
      const { error } = await ambassadorDb().rpc("ambassador_capture_google", {
        p_user: data.session.user.id, p_token: referral,
      });
      if (error) {
        console.error("Ambassador Google attribution could not be saved", error.code);
      } else {
        response.cookies.delete(referralCookie);
      }
    }
    return response;
  }

  try {
    const state = await requestMfaState(supabase, data.session.access_token);
    if (state.required) {
      const verify = new URL("/auth/verify", request.url);
      verify.searchParams.set("returnTo", returnTo);
      return redirect(verify);
    }
  } catch {
    await supabase.auth.signOut({ scope: "local" });
    login.searchParams.set("google_error", "verification");
    return redirect(login);
  }

  const { data: profile } = await supabase.from("profiles")
    .select("id").eq("id", auth.claims.sub).maybeSingle();
  if (!profile) {
    await supabase.auth.signOut({ scope: "local" });
    login.searchParams.set("google_error", "failed");
    return redirect(login);
  }

  return redirect(new URL(returnTo, request.url));
}
