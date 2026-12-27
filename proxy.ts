import {attributedShareCardOpen} from "./lib/share-card";
import { createClient } from "@supabase/supabase-js";
import { classifyDmMachineOidcHeader } from "./lib/server/dm-machine-oidc-header.mjs";
import { classifyAppleStep6 } from "./lib/server/apple-step6-machine-header.mjs";
import { requestMfaState } from "./lib/server/mfa-enforcement";
import { reviewDeploymentGateway } from "./lib/server/apple/review-admission";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { GOOGLE_SIGNUP_COOKIE, GOOGLE_SIGNUP_PATH, GOOGLE_SIGNUP_ROLE } from "./lib/google-auth";

const protectedPage = /^\/(?:dashboard|account|settings|profile|feed|messages|admin|owner-hq|ambassador-hq)(?:\/|$)|^\/(?:teams|coaches|leagues)\/[^/]+\/review\/?$/;
const pendingAllowed = new Set([GOOGLE_SIGNUP_PATH, "/auth/callback", "/login", "/terms", "/privacy", "/community-guidelines"]);

function isPendingBearer(header: string | null) {
  // An unverified payload can only trigger a denial. API handlers still verify
  // credentials before granting access.
  const payload = header?.trim().match(/^(?:Bearer\s+)?[\w-]+\.([\w-]+)\.[\w-]+$/i)?.[1];
  if (!payload) return false;
  try {
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))).role === GOOGLE_SIGNUP_ROLE;
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Existing /api matcher includes generic service-role, notification and
  // provider handlers. Deny all non-admitted Review requests before any Auth
  // client, handler, redirect or provider can be invoked. Ordinary deployments
  // keep their exact prior logic; allowed Review routes still run MFA below.
  if(reviewDeploymentGateway(request,path,process.env)==="deny"){
    return NextResponse.json({error:"The isolated review account is unavailable."},
      {status:403,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
  }
  // The DM machine OIDC JWT is not a Supabase user bearer. Only an exact
  // credential-free-cookie POST to its dedicated internal route may reach
  // the broker's own signature/protected-run verifier. All other routes and
  // mixed/duplicate/malformed credentials deny; ordinary user MFA is unchanged.
  const appleStep6=classifyAppleStep6(request,path);
  if(appleStep6.state==="reject")return NextResponse.json({error:"Unauthorized."},{status:401,headers:{"Cache-Control":"no-store"}});
  if(appleStep6.state==="candidate")return NextResponse.next({request});
  const dmMachineOidc=classifyDmMachineOidcHeader(request,path);
  if(dmMachineOidc.state==="reject")return NextResponse.json({error:"Unauthorized."},{status:401,headers:{"Cache-Control":"no-store"}});
  if(dmMachineOidc.state==="candidate")return NextResponse.next({request});
  if (path === "/recover-password" || path === "/reset-password") return NextResponse.next({ request });
  if (path.startsWith("/api/")) {
    // First-time Apple signup must store the verified authorization before
    // the database can finalize onboarding. The endpoint verifies the same
    // bearer, live session, Apple identity and nonce before any vault write.
    const appleAuthorization = path === "/api/auth/apple-authorization" && request.method === "POST";
    if (isPendingBearer(request.headers.get("authorization")) && !appleAuthorization) {
      return NextResponse.json({ error: "Finish setting up your HoopCheck account first." }, { status: 403 });
    }
    // Verify bearer credentials or existing SSR cookies before any authenticated
    // handler can use a privileged database client. Webhooks without user auth
    // continue to their own signature/secret checks.
    const bearer = request.headers.get("authorization")?.match(/^Bearer\s+([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1];
    const hasAuthCookie = request.cookies.getAll().some(cookie => /^sb-.*-auth-token(?:\.\d+)?$/.test(cookie.name));
    if (bearer || hasAuthCookie) {
      let response = NextResponse.next({ request });
      const client = bearer ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } }) : createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
        cookies: { getAll: () => request.cookies.getAll(), setAll(values) { values.forEach(({ name, value }) => request.cookies.set(name, value)); response = NextResponse.next({ request }); values.forEach(({ name, value, options }) => response.cookies.set(name, value, options)); } },
      });
      try {
        const token = bearer ?? (await client.auth.getSession()).data.session?.access_token;
        if (token) {
          const state = await requestMfaState(client, token);
          if (state.required) {
            const denied = NextResponse.json({ error: "Verify your authenticator to continue.", code: "mfa_required" }, { status: 403 });
            response.cookies.getAll().forEach(cookie => denied.cookies.set(cookie));
            denied.headers.set("Cache-Control", "no-store"); return denied;
          }
        }
      } catch {
        const denied = NextResponse.json({ error: "Your session could not be verified. Sign in again.", code: "session_unverified" }, { status: 401 });
        response.cookies.getAll().forEach(cookie => denied.cookies.set(cookie));
        denied.headers.set("Cache-Control", "no-store"); return denied;
      }
      return response;
    }
    return NextResponse.next({ request });
  }

  if(request.method==="GET"&&request.headers.get("purpose")!=="prefetch"&&!request.headers.has("next-router-prefetch")){
    const shareOpen=attributedShareCardOpen(path,request.nextUrl.searchParams);
    if(shareOpen)console.info("sharecard_link_opened",shareOpen);
  }
  let supabaseResponse = NextResponse.next({ request });
  const needsSession = protectedPage.test(path);
  const hasSetupCookie = request.cookies.has(GOOGLE_SIGNUP_COOKIE);
  if (!needsSession && (!hasSetupCookie || path === "/auth/callback")) return supabaseResponse;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // CI-only visual regression uses a synthetic session and mocked Supabase endpoints.
  // The invalid CI URL guard ensures this can never disable auth for a real project.
  if (process.env.HOOPCHECK_THEME_TEST_MODE === "true" && process.env.NEXT_PUBLIC_SUPABASE_URL === "https://ci.invalid") {
    return supabaseResponse;
  }

  const { data } = await supabase.auth.getClaims();

  if (data?.claims?.role === GOOGLE_SIGNUP_ROLE) {
    if (pendingAllowed.has(path)) return supabaseResponse;
    const response = NextResponse.redirect(new URL(GOOGLE_SIGNUP_PATH, request.url));
    for (const cookie of supabaseResponse.cookies.getAll()) response.cookies.set(cookie);
    return response;
  }

  if (hasSetupCookie) supabaseResponse.cookies.delete(GOOGLE_SIGNUP_COOKIE);
  if (!needsSession) return supabaseResponse;

  if (!data?.claims) {
    const url = request.nextUrl.clone();
    const returnTo = request.nextUrl.pathname + request.nextUrl.search;
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("returnTo", returnTo);
    const response = NextResponse.redirect(url);
    for (const cookie of supabaseResponse.cookies.getAll()) response.cookies.set(cookie);
    return response;
  }

  const userId = typeof data.claims.sub === "string" ? data.claims.sub : null;
  if (userId) {
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      if (!token) throw new Error("Missing session");
      const state = await requestMfaState(supabase, token);
      if (state.required) {
        const url = new URL("/auth/verify", request.url);
        url.searchParams.set("returnTo", path + request.nextUrl.search);
        const response = NextResponse.redirect(url);
        supabaseResponse.cookies.getAll().forEach(cookie => response.cookies.set(cookie));
        return response;
      }
    } catch {
      const response = NextResponse.redirect(new URL("/login?session_error=verification", request.url));
      supabaseResponse.cookies.getAll().forEach(cookie => response.cookies.set(cookie));
      return response;
    }
    const [{ data: profile }, { data: preferences }] = await Promise.all([
      supabase.from("profiles").select("preferred_language").eq("id", userId).maybeSingle(),
      supabase.from("user_preferences").select("language").eq("user_id", userId).maybeSingle(),
    ]);
    const language = profile?.preferred_language || preferences?.language;
    const supported = ["en", "es", "fr", "de", "tr", "pt", "it", "el", "ar", "ru", "az", "pl", "zh", "ja", "sr", "fi", "he", "lt", "uk"];
    if (typeof language === "string" && supported.includes(language) && request.cookies.get("hoopcheck-language")?.value !== language) {
      const responseCookies = supabaseResponse.cookies.getAll();
      request.cookies.set("hoopcheck-language", language);
      supabaseResponse = NextResponse.next({ request });
      responseCookies.forEach(({ name, value, ...options }) => supabaseResponse.cookies.set(name, value, options));
      supabaseResponse.cookies.set("hoopcheck-language", language, {
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
        sameSite: "lax",
        secure: request.nextUrl.protocol === "https:",
        httpOnly: false,
      });
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/teams/:id/review",
    "/coaches/:id/review",
    "/leagues/:id/review",
    "/dashboard/:path*",
    "/account/:path*",
    "/settings/:path*",
    "/profile/:path*",
    "/feed/:path*",
    "/messages/:path*",
    "/admin/:path*",
    "/ambassador-hq",
    "/owner-hq",
    "/api/:path*",
    { source: "/((?!_next|api/|.*\\..*).*)", has: [{ type: "cookie", key: "hoopcheck-google-setup" }] },
  ],
};
