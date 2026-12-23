import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as contract from "../../../lib/hoopchat/dm1-contract.ts";
import * as mediaTransport from "../../../lib/hoopchat/dm-media-transport.ts";
import { sameAuthSessionToken } from "../../../lib/auth/mfa-core.ts";
import { previewLabel } from "../../../lib/hoopchat/dm-presentation.ts";
import {
  DM_MEDIA_BUCKET, VIDEO_GATE_COPY, VOICE_MAX_SECONDS, VOICE_WARNING_SECONDS,
  buildSendMediaArgs, createVoicePlaybackMemory, dmMediaEnabled,
  dmMediaPreviewLabel, dmMediaRenditionPath, dmMediaStoragePath,
  dmMediaVideoEnabled, formatMediaDuration, nextPlaybackRate,
  normalizeWaveform, resolveDmMediaSignedUrl, voiceTiming,
} from "../src/native/dmMedia.ts";

const owner = "00000000-0000-4000-8000-000000000010";
const peer = "00000000-0000-4000-8000-000000000020";
const thread = "00000000-0000-4000-8000-000000000030";
const message = "00000000-0000-4000-8000-000000000040";
const attachmentId = "00000000-0000-4000-8000-000000000050";
const date = "2026-12-23T12:00:00.010001Z";

const conversationSource = readFileSync(
  new URL("../components/chat/DmConversation.tsx", import.meta.url), "utf8");
const dmMediaSource = readFileSync(
  new URL("../src/native/dmMedia.ts", import.meta.url), "utf8");
const presenceSource = readFileSync(
  new URL("../src/native/useDmPresence.ts", import.meta.url), "utf8");
const nativeSource = readFileSync(
  new URL("../components/NativeDirectMessages.tsx", import.meta.url), "utf8");

const clientSource = readFileSync(
  new URL("../../../lib/hoopchat/dm1-client.ts", import.meta.url), "utf8");
const clientJs = ts.transpileModule(clientSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const clientExports = {};
new Function("require", "exports", clientJs)(
  (name) => name.endsWith("dm1-contract") ? contract : name.endsWith("dm-media-transport") ? mediaTransport : { sameAuthSessionToken },
  clientExports);

function fixture() {
  const observed = [];
  let response = null;
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: owner }, access_token: "session-token" } }, error: null }) },
    rpc: (name, args) => ({
      setHeader: () => ({
        abortSignal: async () => { observed.push([name, args]); return { data: response, error: null }; },
      }),
    }),
  };
  return { observed, client, setResponse: (value) => { response = value; } };
}

test("media flags default OFF and the flags-off text-only notice path is intact", () => {
  // The test runner sets neither switch, so both must read false.
  assert.equal(dmMediaEnabled, false);
  assert.equal(dmMediaVideoEnabled, false);
  assert.match(nativeSource, /EXPO_PUBLIC_HOOPCHECK_DM_MEDIA_ENABLED==="true"/);
  assert.match(nativeSource, /EXPO_PUBLIC_HOOPCHECK_DM_MEDIA_VIDEO_ENABLED==="true"/);
  // Honesty path: the notice still exists and only renders with media off.
  assert.match(conversationSource, /TEXT_ONLY_NOTICE="Direct messages are text-only right now/);
  assert.match(conversationSource, /!dmMediaEnabled&&showTextOnly/);
  assert.match(conversationSource, /onPress=\{\(\)=>setShowTextOnly\(true\)\}/);
});

test("video gate copy shows at the point of use when the video flag is off", () => {
  assert.equal(VIDEO_GATE_COPY, "Video messages aren't available yet — photos and voice work now");
  assert.match(conversationSource, /if\(!dmMediaVideoEnabled\)\{setVideoGate\(true\);return;\}/);
  assert.match(conversationSource, /\{VIDEO_GATE_COPY\}/);
});

test("voice cap and warning constants are 300s and 270s", () => {
  assert.equal(VOICE_MAX_SECONDS, 300);
  assert.equal(VOICE_WARNING_SECONDS, 270);
  assert.deepEqual(voiceTiming(269), { elapsedSeconds: 269, warning: false, capped: false, remainingSeconds: 31 });
  assert.equal(voiceTiming(270).warning, true);
  assert.equal(voiceTiming(299).capped, false);
  assert.equal(voiceTiming(300).capped, true);
  assert.equal(voiceTiming(999).remainingSeconds, 0);
});

test("storage paths are conversation/sender/attachment scoped and validated", () => {
  const path = dmMediaStoragePath(thread, owner, attachmentId, "photo.jpg");
  assert.equal(path, `${thread}/${owner}/${attachmentId}/photo.jpg`);
  assert.equal(dmMediaRenditionPath(path), `${thread}/${owner}/${attachmentId}/rendition.jpg`);
  assert.throws(() => dmMediaStoragePath("nope", owner, attachmentId, "photo.jpg"));
  assert.throws(() => dmMediaStoragePath(thread, owner, attachmentId, "../secret.jpg"));
  assert.equal(DM_MEDIA_BUCKET, "hoop-dm-media");
});

test("send-media args follow the WS9-A contract (client message id idempotency)", () => {
  const descriptor = {
    id: attachmentId, kind: "photo", storage_path: dmMediaStoragePath(thread, owner, attachmentId, "photo.jpg"),
    rendition_path: dmMediaRenditionPath(dmMediaStoragePath(thread, owner, attachmentId, "photo.jpg")),
    duration_seconds: null, width: 2048, height: 1024, size_bytes: 12345,
  };
  assert.deepEqual(buildSendMediaArgs({
    conversationId: thread, owner, clientMessageId: message, body: "", attachments: [descriptor],
  }), {
    p_conversation_id: thread, p_message_id: message, p_body: "", p_reply_to_id: null,
    p_attachments: [descriptor],
  });
  assert.throws(() => buildSendMediaArgs({
    conversationId: thread, owner, clientMessageId: message, body: "", attachments: [],
  }));
});

test("sendMedia calls hoop_dm_send_media and verifies the returned row", async () => {
  const f = fixture();
  const api = clientExports.directMessagesClient(f.client, owner);
  const descriptor = {
    id: attachmentId, kind: "voice", storage_path: `${thread}/${owner}/${attachmentId}/voice.m4a`,
    rendition_path: null, duration_seconds: 42, width: null, height: null, size_bytes: 999,
  };
  f.setResponse({
    id: message, conversation_id: thread, sender_id: owner, body: "", created_at: date,
    reply_to_id: null, check_count: 0, checked_by_me: false,
    attachments: [descriptor],
  });
  const sent = await api.sendMedia(thread, message, "", [descriptor]);
  assert.equal(sent.id, message);
  assert.equal(sent.attachments[0].kind, "voice");
  assert.deepEqual(f.observed[0], ["hoop_dm_send_media", {
    p_conversation_id: thread, p_message_id: message, p_body: "", p_reply_to_id: null,
    p_attachments: [descriptor],
  }]);
});

test("zero-second media duration is a valid exact receipt, null and malformed durations remain distinct", async () => {
  const f = fixture(), api = clientExports.directMessagesClient(f.client, owner);
  const descriptor = {
    id: attachmentId, kind: "video", storage_path: `${thread}/${owner}/${attachmentId}/video.mp4`,
    rendition_path: null, duration_seconds: 0, width: 160, height: 90, size_bytes: 999,
  };
  const response = {id: message, conversation_id: thread, sender_id: owner, body: "", created_at: date,
    reply_to_id: null, check_count: 0, checked_by_me: false};
  f.setResponse({...response, attachments:[descriptor]});
  assert.equal((await api.sendMedia(thread, message, "", [descriptor])).attachments[0].duration_seconds, 0);
  assert.equal(contract.dmMediaAttachment({...descriptor,duration_seconds:null}).duration_seconds,null);
  assert.equal(contract.dmMediaAttachment({...descriptor,duration_seconds:-1}).duration_seconds,null);
  assert.equal(contract.dmMediaAttachment({...descriptor,duration_seconds:NaN}).duration_seconds,null);
  assert.equal(contract.dmMediaAttachment({...descriptor,width:0,height:0}).width,null);
  assert.equal(contract.dmMediaAttachment({...descriptor,width:0,height:0}).height,null);
  assert.equal(contract.dmAttachment(descriptor).duration_seconds,0);
  assert.equal(contract.dmAttachment({...descriptor,duration_seconds:null}).duration_seconds,null);
  assert.equal(contract.dmAttachment({...descriptor,duration_seconds:-1}).duration_seconds,null);
  // An invalid or missing returned duration must not masquerade as the expected valid zero.
  f.setResponse({...response,attachments:[{...descriptor,duration_seconds:-1}]});
  await assert.rejects(()=>api.sendMedia(thread,message,"",[descriptor]),/Delivery could not be verified/);
});

test("media access goes through hoop_dm_media_access and never builds a public URL", async () => {
  const calls = [];
  const path = `${thread}/${owner}/${attachmentId}/photo.jpg`;
  const fakeClient = {
    rpc: async (name, args) => {
      calls.push(["rpc", name, args]);
      return { data: [{ storage_path: path, rendition_path: null }], error: null };
    },
    storage: {
      from: (bucket) => ({
        createSignedUrl: async (objectPath, ttl) => {
          calls.push(["signed", bucket, objectPath, ttl]);
          return { data: { signedUrl: "https://example.invalid/signed" }, error: null };
        },
        getPublicUrl: () => { throw Error("public URLs are forbidden"); },
      }),
    },
  };
  const url = await resolveDmMediaSignedUrl(fakeClient, {
    id: attachmentId, kind: "photo", storage_path: path, rendition_path: null,
    duration_seconds: null, width: null, height: null, size_bytes: null, waveform: null,
  });
  assert.equal(url, "https://example.invalid/signed");
  assert.deepEqual(calls[0], ["rpc", "hoop_dm_media_access", { p_attachment_id: attachmentId }]);
  assert.deepEqual(calls[1], ["signed", "hoop-dm-media", path, 120]);
  assert.doesNotMatch(dmMediaSource, /getPublicUrl/);
  // The dm1-client access helper parses the same RPC's path answer.
  const f = fixture();
  const api = clientExports.directMessagesClient(f.client, owner);
  f.setResponse([{ storage_path: path, rendition_path: null }]);
  assert.equal(await api.mediaAccessPath(attachmentId), path);
  assert.deepEqual(f.observed[0], ["hoop_dm_media_access", { p_attachment_id: attachmentId }]);
});

test("typing is accepted AND still requires both privacy toggles", () => {
  assert.match(conversationSource, /const typingRealtimeAccepted=true;/);
  // Broadcast gate: my typing_visible.
  assert.match(conversationSource, /if\(!typingRealtimeAccepted\|\|!dm\.privacy\?\.typing_visible\)return;/);
  // Render gate: the peer's typing_allowed.
  assert.match(conversationSource, /typingVisible=Boolean\(typingRealtimeAccepted&&dm\.peerState\?\.typing_allowed&&peerTypingAt\)/);
  // Subscribe gate still checks both sides before joining the private channel.
  assert.match(conversationSource, /!dm\.peerState\?\.typing_allowed&&!dm\.privacy\?\.typing_visible/);
  assert.match(conversationSource, /client\.channel\("hoop-dm-typing:"\+thread\.id,\{config:\{private:true\}\}\)/);
});

test("presence hook touches on foreground only, throttled to 60s, no polling", async () => {
  assert.match(presenceSource, /DM_PRESENCE_MIN_INTERVAL_MS = 60_000/);
  assert.match(presenceSource, /AppState\.addEventListener\("change"/);
  assert.doesNotMatch(presenceSource, /setInterval/);
  const f = fixture();
  const api = clientExports.directMessagesClient(f.client, owner);
  f.setResponse(null);
  await api.touchPresence();
  assert.deepEqual(f.observed[0], ["hoop_dm_touch_presence", {}]);
});

test("inbox previews use typed media labels from RPC-exposed fields only", () => {
  assert.equal(dmMediaPreviewLabel("photo"), "Photo");
  assert.equal(dmMediaPreviewLabel("video"), "Video");
  assert.equal(dmMediaPreviewLabel("voice", 42), "Voice message · 0:42");
  assert.equal(formatMediaDuration(42), "0:42");
  const base = {
    id: thread, peer: {
      id: peer, display_name: "Pro Hooper", avatar_url: null, account_type: null,
      role_class: "player", verified: false, team_label: null, is_club: false,
    },
    last_message_preview: "ignored raw text", last_message_at: date,
    last_message_sender_id: peer, unread_count: 0, can_send: true,
  };
  const withKind = contract.dmThread({
    conversation_id: thread, member_id: peer, display_name: "Pro Hooper", avatar_url: null,
    last_message_preview: "ignored raw text", last_message_at: date,
    last_message_sender_id: peer, unread_count: 0, can_send: true,
    last_message_kind: "voice", last_message_duration_seconds: 42,
  });
  assert.equal(withKind.last_message_kind, "voice");
  assert.equal(previewLabel(withKind), "Voice message · 0:42");
  // Without the RPC fields the shape stays exactly the v1 shape (no fabrication).
  const v1 = contract.dmThread({
    conversation_id: thread, member_id: peer, display_name: "Pro Hooper", avatar_url: null,
    last_message_preview: "Hello", last_message_at: date,
    last_message_sender_id: peer, unread_count: 0, can_send: true,
  });
  assert.equal("last_message_kind" in v1, false);
  assert.equal(previewLabel({ ...base, last_message_preview: "Hello" }), "Hello");
});

test("media-only messages parse with an empty body; text-only still requires a body", () => {
  const mediaRow = {
    id: message, conversation_id: thread, sender_id: owner, body: "", created_at: date,
    attachments: [{
      id: attachmentId, kind: "photo",
      storage_path: `${thread}/${owner}/${attachmentId}/photo.jpg`,
      rendition_path: `${thread}/${owner}/${attachmentId}/rendition.jpg`,
      duration_seconds: null, width: 2048, height: 1024, size_bytes: 12345,
    }],
  };
  const parsed = contract.dmMessage(mediaRow);
  assert.equal(parsed.body, "");
  assert.equal(parsed.attachments.length, 1);
  assert.equal(parsed.attachments[0].kind, "photo");
  assert.throws(() => contract.dmMessage({
    id: message, conversation_id: thread, sender_id: owner, body: "", created_at: date,
  }), /could not be verified/);
  // v1 rows keep their exact shape: no attachments key is invented.
  const v1 = contract.dmMessage({
    id: message, conversation_id: thread, sender_id: owner, body: "Hello", created_at: date,
  });
  assert.equal("attachments" in v1, false);
});

test("waveform normalization, playback rates and position memory", () => {
  const bars = normalizeWaveform([-60, -30, 0, -45], 4);
  assert.equal(bars.length, 4);
  assert.ok(bars.every((b) => b >= 0.08 && b <= 1));
  assert.ok(bars[2] > bars[0]);
  assert.equal(nextPlaybackRate(1), 1.5);
  assert.equal(nextPlaybackRate(1.5), 2);
  assert.equal(nextPlaybackRate(2), 1);
  const memory = createVoicePlaybackMemory();
  assert.equal(memory.get(message), 0);
  memory.set(message, 12.5);
  assert.equal(memory.get(message), 12.5);
  memory.clear(message);
  assert.equal(memory.get(message), 0);
});

test("live media contract rejects malformed descriptors and preserves receipt-bound retry",async()=>{
 const path=dmMediaStoragePath(thread,owner,attachmentId,"photo.jpg");
 const descriptor={id:attachmentId,kind:"photo",storage_path:path,rendition_path:null,duration_seconds:null,width:200,height:200,size_bytes:512};
 const f=fixture(),api=clientExports.directMessagesClient(f.client,owner);
 await assert.rejects(()=>api.sendMedia(thread,message,"",[{...descriptor,id:null}]));
 f.setResponse({id:message,conversation_id:thread,sender_id:owner,body:"",created_at:date,reply_to_id:null,attachments:[{...descriptor,size_bytes:513}]});
 await assert.rejects(()=>api.sendMedia(thread,message,"",[descriptor]));
 assert.equal(mediaTransport.checkedDmBytes(104857600,104857600,"video","video/mp4"),104857600);
 assert.throws(()=>mediaTransport.checkedDmBytes(104857601,104857601,"video","video/mp4"));
 assert.throws(()=>mediaTransport.checkedDmBytes(513,512,"photo","image/jpeg"));
 assert.throws(()=>mediaTransport.checkedDmBytes(512,512,"video","image/jpeg"));
 assert.throws(()=>mediaTransport.dmMediaGrant([{storage_path:path,rendition_path:"https://invalid"}]));
 const ledger=mediaTransport.createDmUploadLedger();let sends=0;
 await ledger.upload(path,async()=>{sends++});await ledger.upload(path,async()=>{sends++});
 const rendition=dmMediaRenditionPath(path);
 await assert.rejects(()=>ledger.upload(rendition,async()=>{sends++;throw Error("unknown");}),mediaTransport.DmMediaUploadUnconfirmed);
 await assert.rejects(()=>ledger.upload(rendition,async()=>{sends++}),mediaTransport.DmMediaUploadUnconfirmed);
 assert.equal(sends,2);assert.equal(ledger.uncertain(),true);
});
