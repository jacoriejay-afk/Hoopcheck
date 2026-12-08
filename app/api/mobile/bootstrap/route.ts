import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { mobileWorkspaceAccess } from "../../../../lib/ambassador/mobile-access";
import { getHoopCheckEntitlements } from "../../../../lib/membership-tier";
export const dynamic = "force-dynamic";
type FailureCode = "AUTH_REQUIRED" | "SESSION_EXPIRED" | "ACCOUNT_PROFILE_MISSING" | "ACCOUNT_PROFILE_UNAVAILABLE" | "ACCOUNT_ENTITLEMENTS_UNAVAILABLE" | "ACCOUNT_ROLE_UNAVAILABLE" | "ACCOUNT_SERVICE_UNAVAILABLE";
function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
function failure(reference: string, stage: string, code: FailureCode, status: number, databaseCode?: unknown) {
  // Log only a request reference, fixed stage/code, and database error code.
  // Never log bearer tokens, user IDs, profile data, or raw database messages.
  const safeDatabaseCode = typeof databaseCode === "string" && /^[A-Z0-9_]{1,16}$/.test(databaseCode) ? databaseCode : undefined;
  console.error("[mobile-bootstrap]", JSON.stringify({ reference, stage, code, ...(safeDatabaseCode ? { databaseCode: safeDatabaseCode } : {}) }));
  return reply({ error: code, code, reference }, status);
}
export async function GET(request: Request) {
  const reference = crypto.randomUUID();
  const match = /^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization") || "");
  if (!match || match[1].length > 16384) return failure(reference, "authorization", "AUTH_REQUIRED", 401);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return failure(reference, "configuration", "ACCOUNT_SERVICE_UNAVAILABLE", 503);
  try {
    const scoped = createClient(url, key, { global: { headers: { Authorization: `Bearer ${match[1]}` } }, auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
    const { data: auth, error: authError } = await scoped.auth.getUser(match[1]);
    if (authError || !auth.user) return failure(reference, "authentication", "SESSION_EXPIRED", 401, authError?.code);
    const [profile, subscription, role] = await Promise.all([
      scoped.from("profiles").select("account_type,display_name,player_verified").eq("id", auth.user.id).maybeSingle(),
      scoped.from("membership_entitlements").select("plan,status,access_status,current_period_end").eq("user_id", auth.user.id).maybeSingle(),
      scoped.rpc("get_current_user_admin_role"),
    ]);
    if (profile.error) return failure(reference, "profile-query", "ACCOUNT_PROFILE_UNAVAILABLE", 503, profile.error.code);
    if (subscription.error) return failure(reference, "membership-query", "ACCOUNT_ENTITLEMENTS_UNAVAILABLE", 503, subscription.error.code);
    if (role.error) return failure(reference, "role-query", "ACCOUNT_ROLE_UNAVAILABLE", 503, role.error.code);
    if (!profile.data) return failure(reference, "profile-missing", "ACCOUNT_PROFILE_MISSING", 409);
    const entitlements = getHoopCheckEntitlements({ accountType: profile.data.account_type, subscription: subscription.data, isAdmin: role.data === "admin", playerVerified: profile.data.player_verified === true });
    const workspaces = await mobileWorkspaceAccess(scoped, match[1], auth.user);
    return reply({ user: { id: auth.user.id, displayName: profile.data.display_name, accountType: profile.data.account_type }, entitlements, workspaces });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? (error as { code?: unknown }).code : undefined;
    return failure(reference, "unexpected", "ACCOUNT_SERVICE_UNAVAILABLE", 503, code);
  }
}
