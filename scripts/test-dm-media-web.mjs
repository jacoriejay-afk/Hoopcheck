import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const web=()=>read("components/HoopChatDirectMessages.tsx");
const media=()=>read("components/HoopChatDmMedia.tsx");
const contract=()=>read("lib/hoopchat/dm-media-contract.ts");
const mediaClient=()=>read("lib/hoopchat/dm-media-client.ts");
const client=()=>read("lib/hoopchat/dm1-client.ts");

test("DM media flags default OFF and preserve today's text-only behavior",()=>{
 assert.match(web(),/NEXT_PUBLIC_HOOPCHECK_DM_MEDIA_ENABLED==="true"/);
 assert.match(web(),/NEXT_PUBLIC_HOOPCHECK_DM_MEDIA_VIDEO_ENABLED==="true"/);
 // Composer only renders when the media flag is on; nothing media-related is unconditional.
 assert.match(web(),/webDmMediaEnabled&&dm\.thread\.can_send\?<DmMediaComposer/);
 assert.match(web(),/webDmMediaEnabled&&message\.attachments\?\.length\?<DmMessageMedia/);
});

test("Video gate copy is shown at the point of use when the video flag is off",()=>{
 assert.match(contract(),/Video messages aren't available yet — photos and voice work now/);
 assert.match(media(),/DM_VIDEO_GATE_COPY/);
 assert.match(media(),/if\(!videoEnabled\)\{setNotice\(DM_VIDEO_GATE_COPY\);return;\}/);
});

test("Media URLs come only from hoop_dm_media_access + createSignedUrl, never public URLs",()=>{
 assert.match(client(),/hoop_dm_media_access/);
 assert.match(mediaClient(),/createSignedUrl\(path,DM_MEDIA_SIGNED_URL_TTL_SECONDS\)/);
 assert.match(mediaClient(),/DM_MEDIA_BUCKET/);
 for(const source of [media(),mediaClient(),client()])assert.doesNotMatch(source,/getPublicUrl/);
 assert.match(read("lib/hoopchat/dm1-contract.ts"),/storage_path/);
 // Server rows carrying anything that looks like a public URL are rejected by the parser.
 assert.ok(read("lib/hoopchat/dm1-contract.ts").includes("/^https?:"),"attachment parser rejects URL-shaped storage paths");
});

test("Voice recording honors the 5:00 hard cap with a 4:30 warning",()=>{
 assert.match(contract(),/DM_VOICE_MAX_SECONDS=300/);
 assert.match(contract(),/DM_VOICE_WARN_SECONDS=270/);
 assert.match(media(),/DM_VOICE_MAX_SECONDS\)stopRecorder\(true\)/);
 assert.match(media(),/recSeconds>=DM_VOICE_WARN_SECONDS/);
 assert.match(media(),/DM_VOICE_UNAVAILABLE_COPY/);
});

test("Photo renditions cap the long edge at 2048px and storage paths follow the contract",()=>{
 assert.match(contract(),/DM_PHOTO_LONG_EDGE=2048/);
 assert.match(contract(),/DM_MEDIA_BUCKET="hoop-dm-media"/);
 assert.match(contract(),/conversationId\+"\/\"\+senderId\+"\/\"\+attachmentId/);
 assert.match(media(),/resizePhoto\(file,DM_PHOTO_LONG_EDGE\)/);
 assert.match(client(),/hoop_dm_send_media/);
 assert.match(read("lib/hoopchat/dm-media-transport.ts"),/p_message_id:message/);
 assert.match(media(),/const attachmentId=item\.key/);
 assert.match(media(),/ledger\.upload/);
 assert.doesNotMatch(media(),/accessPathCache/);
});

test("Typing + presence parity: private channel, privacy gates, throttled presence touch",()=>{
 assert.match(media(),/hoop-dm-typing:/);
 assert.match(media(),/config:\{private:true\}/);
 assert.match(media(),/typing_visible/);
 assert.match(media(),/typing_allowed/);
 assert.match(client(),/hoop_dm_touch_presence/);
 assert.match(contract(),/DM_PRESENCE_TOUCH_MIN_INTERVAL_MS=60000/);
});

test("DM media is free basic messaging — no paywall anywhere in the media path",()=>{
 for(const source of [media(),mediaClient(),contract()])assert.doesNotMatch(source,/premium|paywall|subscription/i);
});
