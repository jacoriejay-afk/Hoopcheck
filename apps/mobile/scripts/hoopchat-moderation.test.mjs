import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parsePendingAttachment, readAttachmentModerationQueue, moderateAttachment, MODERATION_QUEUE_LIMIT,
} from "../src/native/hoopChatModeration.ts";

const requestId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const senderId = "11111111-1111-4111-8111-111111111111";
const messageId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const row = (overrides = {}) => ({
  id: messageId, request_id: requestId, sender_id: senderId, body: "film",
  created_at: "2026-12-10T12:00:00Z",
  attachment_path: `${requestId}/${messageId}.jpg`, attachment_mime: "image/jpeg",
  attachment_size_bytes: 2048, attachment_kind: "image", attachment_duration_ms: null,
  moderation_status: "pending", ...overrides,
});

test("queue rows are strictly validated as pending attachments", () => {
  const parsed = parsePendingAttachment(row());
  assert.equal(parsed.id, messageId);
  assert.equal(parsed.moderationStatus, "pending");
  assert.equal(parsed.attachmentKind, "image");
  assert.throws(() => parsePendingAttachment(row({ moderation_status: "approved" })), /Invalid moderation queue/);
  assert.throws(() => parsePendingAttachment(row({ attachment_path: null })), /Invalid moderation queue/);
  assert.throws(() => parsePendingAttachment(row({ attachment_path: "other-conversation/x.jpg" })), /Invalid moderation queue/);
  assert.throws(() => parsePendingAttachment(row({ attachment_mime: "video/mp4" })), /Invalid moderation queue/);
  assert.throws(() => parsePendingAttachment(row({ attachment_size_bytes: 26_214_401 })), /Invalid moderation queue/);
  assert.throws(() => parsePendingAttachment(row({ attachment_kind: "voice" })), /Invalid moderation queue/);
  assert.equal(parsePendingAttachment(row({
    attachment_kind: "voice", attachment_mime: "audio/m4a", attachment_duration_ms: 3000,
    attachment_path: `${requestId}/${messageId}.m4a`,
  })).attachmentDurationMs, 3000);
  assert.throws(() => parsePendingAttachment(row({ id: "nope" })), /Invalid moderation queue/);
  assert.throws(() => parsePendingAttachment(null), /Invalid moderation queue/);
});

function fakeClient({ queueData = [], rpcData = null, rpcError = null } = {}) {
  const calls = [];
  return {
    calls,
    from() {
      const chain = {
        select: () => chain, eq: () => chain, not: () => chain, order: () => chain,
        limit: () => chain, setHeader: () => chain,
        abortSignal: async () => ({ data: queueData, error: null }),
      };
      return chain;
    },
    rpc(name, args) {
      calls.push({ name, args });
      const chain = { setHeader: () => chain, abortSignal: async () => ({ data: rpcData, error: rpcError }) };
      return chain;
    },
  };
}

test("queue read refuses while the moderation flag is off", async () => {
  // EXPO_PUBLIC_HOOPCHAT_ATTACHMENT_MODERATION_ENABLED is unset in tests.
  await assert.rejects(
    readAttachmentModerationQueue(fakeClient(), "Bearer token", new AbortController().signal),
    /unavailable/);
  await assert.rejects(
    moderateAttachment(fakeClient(), messageId, "approved", "Bearer token", new AbortController().signal),
    /unavailable/);
});

test("moderation action validates id and decision before the flag gate and any RPC", async () => {
  const client = fakeClient();
  await assert.rejects(
    moderateAttachment(client, "not-a-uuid", "approved", "Bearer token", new AbortController().signal),
    /Invalid moderation action/);
  await assert.rejects(
    moderateAttachment(client, messageId, "removed", "Bearer token", new AbortController().signal),
    /Invalid moderation action/);
  await assert.rejects(
    moderateAttachment(client, messageId, "pending", "Bearer token", new AbortController().signal),
    /Invalid moderation action/);
  assert.equal(client.calls.length, 0);
  assert.ok(MODERATION_QUEUE_LIMIT >= 1 && MODERATION_QUEUE_LIMIT <= 100);
});

test("moderation UI clears queue and aborts mutation on session transition",async()=>{
 const {readFileSync}=await import("node:fs");
 const source=readFileSync(new URL("../components/HoopChatAttachmentModeration.tsx",import.meta.url),"utf8");
 assert.match(source,/sessionGeneration.current\+\+;mutation.current\?\.abort\(\)/);
 assert.match(source,/after.data.session.access_token!==before.data.session.access_token/);
 assert.match(source,/generation===sessionGeneration.current&&mutation.current===controller/);
});
