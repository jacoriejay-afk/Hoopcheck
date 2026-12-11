export type GroupIdentity = { groupId: string; kind: "team_fan" | "community"; teamId: string | null; spaceId: string | null };
export type GroupMembershipById = { groupId: string; kind: "team_fan" | "community"; userId: string; member: boolean; pending: boolean };
export type GroupByIdOperation = { action: "resolve" } | { action: "join" | "leave" };
export function validGroupIdentityReceipt(value: unknown, groupId: string): value is GroupIdentity;
export function validGroupMembershipReceipt(value: unknown, groupId: string, userId: string, join?: boolean): value is GroupMembershipById;
export function requestGroupById(input: {
  enabled: boolean;
  groupId: string;
  userId: string;
  operation: GroupByIdOperation;
  getSession: () => Promise<{ userId: string; token: string } | null>;
  rpc: (name: "hoop_group_resolve" | "hoop_group_set_membership_by_id", args: Record<string, unknown>, token: string, signal: AbortSignal) => PromiseLike<{ data: unknown; error: unknown }>;
  signal?: AbortSignal;
}): Promise<GroupIdentity | GroupMembershipById>;
