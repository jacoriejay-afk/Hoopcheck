import type { SupabaseClient } from "@supabase/supabase-js";

export type WorkspaceProfileRead = PromiseLike<{ error: unknown; data: { moderation_status?: string | null } | null }>;

/** An optional profile read must be scoped to this exact owner and bearer in the current request. */
export async function workspaceAccountIsActive(scoped: SupabaseClient, owner: string, verifiedOwnerProfile?: WorkspaceProfileRead) {
  const [session, profile] = await Promise.all([
    scoped.rpc("confirm_active_account_session"),
    verifiedOwnerProfile ?? scoped.from("profiles").select("moderation_status").eq("id", owner).maybeSingle(),
  ]);
  return !session.error && session.data === true && !profile.error && Boolean(profile.data) &&
    !["suspended", "banned", "removed"].includes(profile.data?.moderation_status ?? "");
}
