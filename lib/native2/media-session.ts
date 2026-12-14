import type { SupabaseClient, User } from "@supabase/supabase-js";
import { assuranceForVerifiedUser } from "../auth/mfa-core";

/** Call only with the exact bearer verified by Auth.getUser(token).
 * The scoped client must use that bearer for every database read.
 * Never substitute an admin client or a client-supplied owner ID.
 */
export async function native2MediaSessionAllowed(client: SupabaseClient, token: string, user: User): Promise<boolean> {
  try {
    if (!user.email_confirmed_at || user.is_anonymous === true || assuranceForVerifiedUser(token, user).required) return false;
    const claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (claims.role !== "authenticated" || (claims.is_anonymous !== undefined && claims.is_anonymous !== false) || "client_id" in claims) return false;
    const [active, profile] = await Promise.all([
      client.rpc("confirm_active_account_session"),
      client.from("profiles").select("moderation_status").eq("id", user.id).maybeSingle(),
    ]);
    return !active.error && active.data === true && !profile.error && profile.data?.moderation_status === "normal";
  } catch { return false; }
}
