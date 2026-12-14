import { test } from "node:test";
import assert from "node:assert/strict";
import { requestGroupById, validGroupIdentityReceipt, validGroupMembershipReceipt } from "../lib/team-hq/group-identity.mjs";

const groupId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const teamId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const userId = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const identity = { groupId, kind: "team_fan", teamId, spaceId: null };
const membership = { groupId, kind: "team_fan", userId, member: true, pending: false };
const session = async () => ({ userId, token: "fixture" });
const run = (changes = {}) => requestGroupById({
  enabled: true, groupId, userId, operation: { action: "resolve" },
  getSession: session, rpc: async () => ({ data: identity, error: null }), ...changes,
});

test("flag-off performs zero RPC calls", async () => {
  let calls = 0;
  await assert.rejects(run({ enabled: false, rpc: async () => { calls++; throw Error("unexpected"); } }));
  assert.equal(calls, 0);
});

test("resolve validates the exact identity receipt; no fallback", async () => {
  assert.deepEqual(await run({
    rpc: async (name, args, token) => {
      assert.equal(name, "hoop_group_resolve");
      assert.deepEqual(args, { p_group_id: groupId });
      assert.equal(token, "fixture");
      return { data: identity, error: null };
    },
  }), identity);
  for (const data of [
    { ...identity, groupId: other },
    { ...identity, kind: "community" },
    { ...identity, spaceId: teamId },
    { ...identity, teamId: null },
    { ...identity, extra: true },
  ]) await assert.rejects(run({ rpc: async () => ({ data, error: null }) }));
  assert.equal(validGroupIdentityReceipt({ groupId, kind: "community", teamId: null, spaceId: teamId }, groupId), true);
  assert.equal(validGroupIdentityReceipt(identity, other), false);
});

test("join/leave validate membership receipts incl. approval-pending join", async () => {
  assert.deepEqual(await run({
    operation: { action: "join" },
    rpc: async (name, args) => {
      assert.equal(name, "hoop_group_set_membership_by_id");
      assert.deepEqual(args, { p_group_id: groupId, p_join: true });
      return { data: membership, error: null };
    },
  }), membership);
  const pending = { ...membership, member: false, pending: true };
  assert.deepEqual(await run({ operation: { action: "join" }, rpc: async () => ({ data: pending, error: null }) }), pending);
  await assert.rejects(run({ operation: { action: "join" }, rpc: async () => ({ data: { ...membership, member: false }, error: null }) }));
  await assert.rejects(run({ operation: { action: "leave" }, rpc: async () => ({ data: membership, error: null }) }));
  assert.equal(validGroupMembershipReceipt(membership, groupId, userId, true), true);
  assert.equal(validGroupMembershipReceipt(membership, groupId, other, true), false);
});

test("session rotation or abort rejects without confirming", async () => {
  let sessions = 0;
  await assert.rejects(run({ getSession: async () => ({ userId: ++sessions === 1 ? userId : other, token: "fixture" }) }));
  const c = new AbortController(); c.abort();
  await assert.rejects(run({ signal: c.signal }));
  await assert.rejects(run({ operation: { action: "remove_member" } }));
});
