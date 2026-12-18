import type { SupabaseClient, User } from "@supabase/supabase-js";
import { assuranceForVerifiedUser } from "../auth/mfa-core";

/** Call only with the exact bearer verified by Auth.getUser(token).
 * The scoped client must use that bearer for every database read.
 * Never substitute an admin client or a client-supplied owner ID.
 */
export async function verifiedMediaSessionState(client: SupabaseClient, token: string, user: User): Promise<"allowed"|"sign-in"|"verify"|"restricted"|"unavailable"> {
  try {
    if (user.is_anonymous === true) return "sign-in";
    if (!user.email_confirmed_at || assuranceForVerifiedUser(token, user).required) return "verify";
    const claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (claims.role !== "authenticated" || (claims.is_anonymous !== undefined && claims.is_anonymous !== false) || "client_id" in claims) return "sign-in";
    const [active, profile] = await Promise.all([
      client.rpc("confirm_active_account_session"),
      client.from("profiles").select("moderation_status").eq("id", user.id).maybeSingle(),
    ]);
    if (active.error || profile.error || typeof active.data !== "boolean" || !profile.data) return "unavailable";
    if (!active.data) return "sign-in";
    return profile.data.moderation_status === "normal" ? "allowed" : "restricted";
  } catch { return "unavailable"; }
}

export async function native2MediaSessionAllowed(client: SupabaseClient, token: string, user: User): Promise<boolean> {
  return (await verifiedMediaSessionState(client, token, user)) === "allowed";
}
