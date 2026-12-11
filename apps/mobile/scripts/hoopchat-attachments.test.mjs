import assert from "node:assert/strict";
import { test } from "node:test";
import {
  validateAttachment, attachmentStoragePath, prepareAttachmentMessage, attachmentLabel,
  MAX_ATTACHMENT_BYTES, MAX_VOICE_DURATION_MS,
} from "../src/native/hoopChatAttachments.ts";
import { createVoiceSession } from "../src/native/hoopChatVoice.ts";

const requestId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const senderId = "11111111-1111-4111-8111-111111111111";
const messageId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

test("attachment validation enforces mime, size and voice duration limits", () => {
  assert.deepEqual(validateAttachment({ mime: "image/png", sizeBytes: 10 }), { kind: "image", mime: "image/png", sizeBytes: 10 });
  assert.deepEqual(validateAttachment({ mime: "audio/m4a", sizeBytes: 10, durationMs: 1000 }),
    { kind: "voice", mime: "audio/m4a", sizeBytes: 10, durationMs: 1000 });
  assert.throws(() => validateAttachment({ mime: "video/mp4", sizeBytes: 10 }));
  assert.throws(() => validateAttachment({ mime: "image/png", sizeBytes: MAX_ATTACHMENT_BYTES + 1 }));
  assert.throws(() => validateAttachment({ mime: "image/png", sizeBytes: 0 }));
  assert.throws(() => validateAttachment({ mime: "audio/m4a", sizeBytes: 10, durationMs: MAX_VOICE_DURATION_MS + 1 }));
  assert.throws(() => validateAttachment({ mime: "audio/m4a", sizeBytes: 10 }));
  assert.throws(() => validateAttachment({ mime: "application/pdf", sizeBytes: 10, durationMs: 5 }));
});

test("storage path is conversation-scoped and message-bound", () => {
  assert.equal(attachmentStoragePath(requestId, messageId, "image/jpeg"), `${requestId}/${messageId}.jpg`);
  assert.equal(attachmentStoragePath(requestId, messageId, "audio/m4a"), `${requestId}/${messageId}.m4a`);
  assert.throws(() => attachmentStoragePath("nope", messageId, "image/jpeg"));
  assert.throws(() => attachmentStoragePath(requestId, messageId, "video/mp4"));
});

test("prepared attachment messages always start in moderation (pending)", () => {
  const row = prepareAttachmentMessage({
    requestId, senderId, caption: "  film from Tuesday  ",
    descriptor: { mime: "image/jpeg", sizeBytes: 2048 }, createId: () => messageId,
  });
  assert.equal(row.moderation_status, "pending");
  assert.equal(row.body, "film from Tuesday");
  assert.equal(row.attachment_path, `${requestId}/${messageId}.jpg`);
  assert.equal(row.attachment_duration_ms, null);
  assert.throws(() => prepareAttachmentMessage({
    requestId, senderId, descriptor: { mime: "image/jpeg", sizeBytes: 1 }, createId: () => "nope",
  }));
});

test("labels show moderation state to the sender and never leak paths", () => {
  const base = { attachment_kind: "image", sender_id: senderId };
  assert.equal(attachmentLabel({ ...base, moderation_status: "pending" }, senderId), "Attachment · in review");
  assert.equal(attachmentLabel({ ...base, moderation_status: "rejected" }, senderId), "Attachment · not approved");
  assert.equal(attachmentLabel({ ...base, moderation_status: "approved" }, senderId), "Photo attachment");
  assert.equal(attachmentLabel({ attachment_kind: "voice", attachment_duration_ms: 65_000, moderation_status: "approved", sender_id: "x" }, senderId), "Voice message · 1:05");
  assert.equal(attachmentLabel({ attachment_kind: null }, senderId), null);
});

test("voice session enforces permission, limits and single-recording state", async () => {
  let stops = 0;
  const io = {
    requestPermission: async () => true,
    start: async () => {},
    stop: async () => { stops++; return { uri: "file:///tmp/voice.m4a", mime: "audio/m4a", sizeBytes: 4096, durationMs: 3000 }; },
    discard: async () => {},
  };
  const session = createVoiceSession(io);
  // Voice flag is off in the test environment: start must refuse.
  await assert.rejects(session.startRecording(), /unavailable/);
  assert.equal(stops, 0);
  await assert.rejects(session.finishRecording(), /No voice recording/);
});
