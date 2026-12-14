import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveGroupChannelLink } from "../src/native/groupAlertLinks.ts";
import { hoopChatGroupDestination, readHoopChatGroupLinks } from "../src/native/hoopChatGroupLinks.ts";

const uid = "11111111-1111-4111-8111-111111111111";
const space = "22222222-2222-4222-8222-222222222222";
const channel = "33333333-3333-4333-8333-333333333333";
const other = "44444444-4444-4444-8444-444444444444";
const group = { id: space, slug: "courtside", name: "Courtside", category: "players", description: "", owner_id: null, accent_color: "orange", icon_key: "basketball" };
const topic = { id: channel, space_id: space, slug: "film", name: "Film", sort_index: 1 };
const signal = () => new AbortController().signal;
const env = name => `EXPO_PUBLIC_HOOPGROUPS_${name}_ENABLED`;

function fixture({ directory = { rows: [{ ...group, joined: true }], channels: [topic], has_more: false }, verifyUser = uid, sessionAfter = uid, member = true } = {}) {
  const calls = [];
  let reads = 0;
  const values = { hoop_group_spaces: group, hoop_group_channels: topic, hoop_group_members: member ? { space_id: space, user_id: uid } : null };
  const client = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: reads++ ? sessionAfter : uid }, access_token: "verified" } }, error: null }),
      getUser: async token => { assert.equal(token, "verified"); return { data: { user: { id: verifyUser } }, error: null }; },
    },
    rpc(name, values) {
      calls.push([name, values]);
      return {
        setHeader(header, token) { assert.equal(header, "Authorization"); assert.equal(token, "Bearer verified"); return this; },
        async abortSignal() { return { data: directory, error: null }; },
      };
    },
    from(table) {
      calls.push([table]);
      return { select() { return this; }, eq() { return this; }, setHeader() { return this; }, abortSignal() { return this; },
        async maybeSingle() { return { data: values[table], error: null }; } };
    },
  };
  return { client, calls };
}

test("HoopChat links only point to the existing group discussion destination and require all capabilities", async () => {
  for (const key of ["CHANNELS", "PRIVATE_ACCESS", "DIRECTORY"]) delete process.env[env(key)];
  const disabled = await import("../src/native/hoopChatGroupLinks.ts?disabled");
  assert.equal(disabled.hoopChatDiscussionHint({ discussion: channel }), null);
  for (const key of ["CHANNELS", "PRIVATE_ACCESS", "DIRECTORY"]) process.env[env(key)] = "true";
  const enabled = await import("../src/native/hoopChatGroupLinks.ts?enabled");
  assert.equal(enabled.hoopChatGroupLinksEnabled, true);
  assert.deepEqual(hoopChatGroupDestination(channel), { pathname: "/hoopgroups", params: { discussion: channel } });
  assert.equal(hoopChatGroupDestination("../messages"), null);
  assert.equal(enabled.hoopChatDiscussionHint({ discussion: channel }), channel);
  assert.equal(enabled.hoopChatDiscussionHint({ discussion: [channel, other] }), null);
  for (const hint of ["channel", "group", "slug", "invitation"]) {
    assert.equal(enabled.hoopChatDiscussionHint({ discussion: channel, [hint]: other }), null);
  }
});

test("signed-in inbox loads only the caller's joined pages with no post reads; opening rechecks membership", async () => {
  const inbox = fixture();
  assert.deepEqual(await readHoopChatGroupLinks(inbox.client, uid, null, signal()), { rows: [{ id: channel, name: "Film", groupName: "Courtside" }], next: null });
  assert.deepEqual(inbox.calls, [["hoop_group_directory_page", { p_mode: "joined", p_query: "", p_after: null, p_slug: null }]]);
  const allowed = fixture();
  assert.deepEqual(await resolveGroupChannelLink(allowed.client, uid, channel, "Bearer verified", signal()), { space: group, channel: topic });
  const revoked = fixture({ member: false });
  assert.equal(await resolveGroupChannelLink(revoked.client, uid, channel, "Bearer verified", signal()), null);
});

test("inbox rejects unjoined data, mismatched channels, account changes, and expired operations", async () => {
  for (const change of [
    { directory: { rows: [{ ...group, joined: false }], channels: [topic], has_more: false } },
    { directory: { rows: [{ ...group, joined: true }], channels: [{ ...topic, space_id: other }], has_more: false } },
    { verifyUser: other }, { sessionAfter: other },
  ]) await assert.rejects(readHoopChatGroupLinks(fixture(change).client, uid, null, signal()));
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(readHoopChatGroupLinks(fixture().client, uid, null, controller.signal));
});
