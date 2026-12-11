import type { SupabaseClient } from "@supabase/supabase-js";

/** SP-3: stable UUID group identity (docs/sp3-group-identity-spec-2026-12-10.md).
 * Default-off at two layers: this EXPO_PUBLIC flag, and the database
 * hoop_group_identity_config.membership_by_uuid_enabled row, which the RPC
 * itself enforces — a stale client cannot force membership operations on. */
export const groupUuidIdentityEnabled =
  process.env.EXPO_PUBLIC_HOOPCHECK_GROUP_UUID_IDENTITY_ENABLED === "true";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type GroupIdentity = {
  groupId: string;
  kind: "team_fan" | "community";
  teamId: string | null;
  spaceId: string | null;
};

export type GroupMembershipById = {
  groupId: string;
  kind: "team_fan" | "community";
  userId: string;
  member: boolean;
  pending: boolean;
};

async function pinnedSession(client: SupabaseClient, uid: string, signal: AbortSignal) {
  const session = await client.auth.getSession();
  const token = session.data.session?.access_token;
  if (signal.aborted || session.error || session.data.session?.user.id !== uid || !token) {
    throw Error("Verify your account.");
  }
  return token;
}

function rpcCall(client: SupabaseClient, name: string, args: Record<string, unknown>, token: string, signal: AbortSignal) {
  return client.rpc(name, args).setHeader("Authorization", "Bearer " + token).abortSignal(signal);
}

export async function resolveGroupById(
  client: SupabaseClient, uid: string, groupId: string, signal: AbortSignal,
): Promise<GroupIdentity> {
  if (!groupUuidIdentityEnabled) throw Error("Group identity is unavailable in this app version.");
  if (!uuid.test(uid) || !uuid.test(groupId) || signal.aborted) throw Error("Invalid group request.");
  const token = await pinnedSession(client, uid, signal);
  const result = await rpcCall(client, "hoop_group_resolve", { p_group_id: groupId }, token, signal);
  if (signal.aborted || result.error) throw Error("Group could not be verified.");
  const data = result.data as GroupIdentity | null;
  if (!data || data.groupId?.toLowerCase() !== groupId.toLowerCase()
    || !((data.kind === "team_fan" && data.teamId && !data.spaceId)
      || (data.kind === "community" && data.spaceId && !data.teamId))) {
    throw Error("Group could not be verified.");
  }
  const after = await pinnedSession(client, uid, signal);
  if (after !== token) throw Error("Account changed.");
  return data;
}

/** Join/leave by stable group UUID. Only reachable when both flags are on;
 * the database flag is enforced inside hoop_group_set_membership_by_id. */
export async function setGroupMembershipById(
  client: SupabaseClient, uid: string, groupId: string, join: boolean, signal: AbortSignal,
): Promise<GroupMembershipById> {
  if (!groupUuidIdentityEnabled) throw Error("Group membership is unavailable in this app version.");
  if (!uuid.test(uid) || !uuid.test(groupId) || signal.aborted) throw Error("Invalid group membership request.");
  const token = await pinnedSession(client, uid, signal);
  const result = await rpcCall(client, "hoop_group_set_membership_by_id",
    { p_group_id: groupId, p_join: join }, token, signal);
  if (signal.aborted || result.error) throw Error("Group membership change could not be confirmed. Refresh before retrying.");
  const data = result.data as GroupMembershipById | null;
  if (!data || data.groupId?.toLowerCase() !== groupId.toLowerCase()
    || data.userId?.toLowerCase() !== uid.toLowerCase()
    || typeof data.member !== "boolean" || typeof data.pending !== "boolean"
    || (data.member !== join && !(join && data.pending && !data.member))) {
    throw Error("Group membership change could not be confirmed. Refresh before retrying.");
  }
  const after = await pinnedSession(client, uid, signal);
  if (after !== token) throw Error("Account changed.");
  return data;
}
