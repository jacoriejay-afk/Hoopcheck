import type { SupabaseClient, User } from "@supabase/supabase-js";
import { assuranceForVerifiedUser } from "../auth/mfa-core";
import { getAmbassadorWorkspace } from "./server";
import { workspaceAccountIsActive, type WorkspaceProfileRead } from "./session-access";

export type WorkspaceAccess = { owner: boolean; ambassador: boolean };
/** Caller must first verify the exact bearer with Auth.getUser(token). */
export async function mobileWorkspaceAccess(scoped: SupabaseClient, token: string, user: User, verifiedOwnerProfile?: WorkspaceProfileRead, signal?: AbortSignal): Promise<WorkspaceAccess> {
  const denied = { owner: false, ambassador: false };
  try {
    if (signal?.aborted || !user.email_confirmed_at) return denied;
    const claims = await scoped.auth.getClaims(token);
    if (claims.error || claims.data?.claims.role !== "authenticated" || claims.data.claims.sub !== user.id ||
        assuranceForVerifiedUser(token, user).required || !await workspaceAccountIsActive(scoped, user.id, verifiedOwnerProfile) || signal?.aborted) return denied;
    const [owner, ambassador] = await Promise.all([
      scoped.rpc("is_approved_claim_owner"),
      getAmbassadorWorkspace(user.id, signal).catch(() => false),
    ]);
    return { owner: !owner.error && owner.data === true, ambassador: ambassador === true };
  } catch { return denied; }
}
