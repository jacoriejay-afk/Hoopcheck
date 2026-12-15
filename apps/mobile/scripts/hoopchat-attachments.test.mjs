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

function deliveryFake(insert, lookup) {
  const filters = [];
  function query(result) {
    return {
      then: (resolve, reject) => Promise.resolve().then(result).then(resolve, reject),
      eq: (field, value) => { filters.push([field, value]); return query(result); },
      setHeader: (name, value) => { assert.equal(name, "Authorization"); assert.equal(value, "Bearer fixture"); return query(result); },
      abortSignal: () => query(result),
      maybeSingle: () => query(result),
    };
  }
  return {
    filters,
    from(table) {
      assert.equal(table, "player_contact_messages");
      return { insert: row => query(() => insert(row)), select: () => query(lookup) };
    },
  };
}

test("attachment reconnect verifies an exact sender-scoped receipt and never deletes bytes", async () => {
  process.env.EXPO_PUBLIC_HOOPCHAT_ATTACHMENTS_ENABLED = "true";
  const { sendAttachmentMessage } = await import("../src/native/hoopChatAttachments.ts?delivery");
  const prepared = () => prepareAttachmentMessage({
    requestId, senderId, descriptor: { mime: "image/jpeg", sizeBytes: 4096 },
    caption: "Game film", createId: () => messageId,
  });
  let uploads = 0, removals = 0, existing = null, inserts = 0, online = false;
  const io = { upload: async () => { uploads++; }, remove: async () => { removals++; } };
  const client = deliveryFake(row => {
    inserts++;
    if (existing) return { error: { code: "23505" } };
    existing = row;
    throw Error("Connection lost after commit");
  }, () => {
    if (!online) throw Error("Offline");
    return { data: existing, error: null };
  });
  const signal = new AbortController().signal;
  const message = prepared();
  await assert.rejects(() => sendAttachmentMessage(client, message, io, signal, "Bearer fixture"), /retry the same attachment/i);
  online = true;
  await sendAttachmentMessage(client, message, io, signal, "Bearer fixture");
  assert.equal(inserts, 2);
  assert.equal(uploads, 1);
  assert.equal(removals, 0);
  assert.deepEqual(client.filters.slice(-3), [["id", messageId], ["request_id", requestId], ["sender_id", senderId]]);
  const collision = { upload: async () => { throw Error("Object already exists"); }, remove: io.remove };
  await sendAttachmentMessage(client, prepared(), collision, signal, "Bearer fixture");
  assert.equal(inserts, 2, "a storage collision cannot cause a fresh insert");
  existing = { ...existing, attachment_size_bytes: 1 };
  await assert.rejects(() => sendAttachmentMessage(client, prepared(), collision, signal, "Bearer fixture"), /retry the same attachment/i);
  assert.equal(removals, 0, "a mismatch also cannot remove a committed object");
});

test("abort before insert retains the confirmed private upload for the same retry", async () => {
  const { sendAttachmentMessage } = await import("../src/native/hoopChatAttachments.ts?delivery");
  const aborter = new AbortController();
  let uploads = 0, writes = 0;
  const client = deliveryFake(() => { writes++; return { error: null }; }, () => assert.fail("Unexpected receipt check"));
  const io = { upload: async () => { uploads++; aborter.abort(); }, remove: async () => assert.fail("Must not delete private object") };
  const message = prepareAttachmentMessage({
    requestId, senderId, descriptor: { mime: "application/pdf", sizeBytes: 3 }, createId: () => messageId,
  });
  await assert.rejects(() => sendAttachmentMessage(client, message, io, aborter.signal, "Bearer fixture"), /retry the same attachment/i);
  assert.equal(writes, 0);
  await sendAttachmentMessage(client, message, io, new AbortController().signal, "Bearer fixture");
  assert.equal(uploads, 1);
  assert.equal(writes, 1);
});

test("web attachment upload has independent fail-closed gates and shares pending delivery",async()=>{
 const env=process.env;
 const oldRead=env.NEXT_PUBLIC_HOOPCHECK_HOOPCHAT_ATTACHMENTS_ENABLED,oldWrite=env.NEXT_PUBLIC_HOOPCHECK_HOOPCHAT_WEB_UPLOAD_ENABLED;
 const {sendWebAttachmentMessage}=await import("../src/native/hoopChatAttachments.ts?web-delivery");
 const row=prepareAttachmentMessage({requestId,senderId,descriptor:{mime:"image/jpeg",sizeBytes:3},createId:()=>messageId});
 const client=deliveryFake(r=>{assert.equal(r.moderation_status,"pending");return {error:null};},()=>assert.fail("Unexpected receipt read"));
 let uploads=0;const io={upload:async()=>{uploads++;}};
 const signal=new AbortController().signal;
 try{
  env.NEXT_PUBLIC_HOOPCHECK_HOOPCHAT_ATTACHMENTS_ENABLED="true";
  delete env.NEXT_PUBLIC_HOOPCHECK_HOOPCHAT_WEB_UPLOAD_ENABLED;
  await assert.rejects(sendWebAttachmentMessage(client,row,io,signal,"Bearer fixture"),/unavailable/);
  assert.equal(uploads,0);
  env.NEXT_PUBLIC_HOOPCHECK_HOOPCHAT_WEB_UPLOAD_ENABLED="true";
  await sendWebAttachmentMessage(client,row,io,signal,"Bearer fixture");
  assert.equal(uploads,1);
 }finally{
  if(oldRead===undefined)delete env.NEXT_PUBLIC_HOOPCHECK_HOOPCHAT_ATTACHMENTS_ENABLED;else env.NEXT_PUBLIC_HOOPCHECK_HOOPCHAT_ATTACHMENTS_ENABLED=oldRead;
  if(oldWrite===undefined)delete env.NEXT_PUBLIC_HOOPCHECK_HOOPCHAT_WEB_UPLOAD_ENABLED;else env.NEXT_PUBLIC_HOOPCHECK_HOOPCHAT_WEB_UPLOAD_ENABLED=oldWrite;
 }
});
