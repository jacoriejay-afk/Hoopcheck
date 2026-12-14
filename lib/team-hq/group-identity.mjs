// SP-3 shared contract: resolve and mutate HoopGroups by their stable UUID
// identity (docs/sp3-group-identity-spec-2026-12-10.md). Mirrors the session
// pinning, timeout, abort and exact-receipt discipline of
// scoped-group-membership.mjs. While `enabled` is not true, no RPC is made.
const uuid = v => typeof v === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const exact = (x, keys) => x !== null && typeof x === "object" && !Array.isArray(x)
  && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const same = (a, b) => uuid(a) && uuid(b) && a.toLowerCase() === b.toLowerCase();
const validSession = (session, userId) => same(session?.userId, userId)
  && typeof session?.token === "string" && session.token.length > 0
  && session.token.length <= 8192 && !/\s/.test(session.token);

export function validGroupIdentityReceipt(value, groupId) {
  return exact(value, ["groupId", "kind", "teamId", "spaceId"])
    && same(value.groupId, groupId)
    && ((value.kind === "team_fan" && uuid(value.teamId) && value.spaceId === null)
      || (value.kind === "community" && uuid(value.spaceId) && value.teamId === null));
}

export function validGroupMembershipReceipt(value, groupId, userId, join) {
  return exact(value, ["groupId", "kind", "userId", "member", "pending"])
    && same(value.groupId, groupId) && same(value.userId, userId)
    && (value.kind === "team_fan" || value.kind === "community")
    && typeof value.member === "boolean" && typeof value.pending === "boolean"
    && (join === undefined || value.member === join || (join === true && value.pending === true && value.member === false));
}

export async function requestGroupById({ enabled, groupId, userId, operation, getSession, rpc, signal }) {
  if (enabled !== true || !uuid(groupId) || !uuid(userId) || signal?.aborted || !operation) {
    throw Error("Group unavailable");
  }
  const resolve = operation.action === "resolve" && exact(operation, ["action"]);
  const mutate = ["join", "leave"].includes(operation.action) && exact(operation, ["action"]);
  if (!resolve && !mutate) throw Error("Invalid group operation");
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal?.addEventListener("abort", stop, { once: true });
  if (signal?.aborted) stop();
  const timeout = setTimeout(stop, 15000);
  let abort;
  try {
    const cancelled = new Promise((_, reject) => {
      abort = () => reject(Error("Group request cancelled"));
      controller.signal.addEventListener("abort", abort, { once: true });
      if (controller.signal.aborted) abort();
    });
    const run = async () => {
      if (controller.signal.aborted) throw Error("Cancelled");
      const before = await getSession();
      if (!validSession(before, userId) || controller.signal.aborted) throw Error("Session changed");
      const name = resolve ? "hoop_group_resolve" : "hoop_group_set_membership_by_id";
      const args = resolve ? { p_group_id: groupId } : { p_group_id: groupId, p_join: operation.action === "join" };
      const result = await rpc(name, args, before.token, controller.signal);
      const after = await getSession();
      if (controller.signal.aborted || !validSession(after, userId) || result?.error) {
        throw Error("Group request not confirmed");
      }
      const ok = resolve
        ? validGroupIdentityReceipt(result?.data, groupId)
        : validGroupMembershipReceipt(result?.data, groupId, userId, operation.action === "join");
      if (!ok) throw Error("Group request not confirmed");
      return result.data;
    };
    return await Promise.race([cancelled, run()]);
  } finally {
    clearTimeout(timeout);
    if (abort) controller.signal.removeEventListener("abort", abort);
    signal?.removeEventListener("abort", stop);
  }
}
