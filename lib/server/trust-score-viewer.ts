import type { SupabaseClient } from "@supabase/supabase-js";
import { assuranceForVerifiedUser } from "../auth/mfa-core";
import { getHoopCheckEntitlements } from "../membership-tier";

const authOptions = { autoRefreshToken: false, persistSession: false };
export async function readTrustViewer(scoped: SupabaseClient, token: string) {
  // The client is bound to this exact bearer. No service-role fallback.
  try {
    if (!token || token.length > 16384 || /\s/.test(token)) return null;
    const result = await scoped.auth.getUser(token);
    const user = result.data.user;
    if (result.error || !user?.email_confirmed_at || user.is_anonymous === true ||
        assuranceForVerifiedUser(token, user).required) return null;
    const claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (claims.role !== "authenticated" || (claims.is_anonymous !== undefined && claims.is_anonymous !== false) || "client_id" in claims) return null;
    const [active, profile, subscription, role] = await Promise.all([
      scoped.rpc("confirm_active_account_session"),
      scoped.from("profiles").select("account_type,moderation_status").eq("id", user.id).maybeSingle(),
      scoped.from("membership_entitlements").select("plan,status,access_status,current_period_end").eq("user_id", user.id).maybeSingle(),
      scoped.rpc("is_current_user_admin_or_moderator"),
    ]);
    if (active.error || active.data !== true || profile.error || !profile.data ||
        profile.data.moderation_status !== "normal" || subscription.error || role.error) return null;
    const accountType = profile.data.account_type || "";
    const entitlements = getHoopCheckEntitlements({ accountType, subscription: subscription.data, isAdmin: role.data === true });
    return { id: user.id, accountType, entitlements };
  } catch { return null; }
}
export const trustViewerAuthOptions = authOptions;
