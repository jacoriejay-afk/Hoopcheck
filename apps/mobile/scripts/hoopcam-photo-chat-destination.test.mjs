import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {createCameraChatPhotoHandoff,MAX_CAMERA_CHAT_PHOTO_BYTES} from "../src/native/cameraChatPhotoHandoff.ts";
const owner="00000000-0000-4000-8000-000000000001";
const other="00000000-0000-4000-8000-000000000002";
const ticket="00000000-0000-4000-8000-000000000003";
const jpeg=()=>new Uint8Array([255,216,255,217]).buffer;

test("camera photo handoff is private to the owner, one opaque ticket, and five minutes",()=>{
 let now=1000;
 const h=createCameraChatPhotoHandoff(()=>now);
 const data=jpeg();
 assert.equal(h.stage(owner,ticket,data),true);
 assert.equal(h.read(other,owner),null);
 assert.equal(h.read(ticket,other),null);
 h.clear(ticket,other);
 assert.equal(h.read(ticket,owner),data);
 now+=300_000;
 assert.equal(h.read(ticket,owner),null);
 assert.equal(h.stage(owner,ticket,data),true);
 h.clear(ticket,owner);
 assert.equal(h.read(ticket,owner),null);
});

test("camera photo handoff rejects path-like identifiers, non-JPEG and oversized bytes",()=>{
 const h=createCameraChatPhotoHandoff();
 assert.equal(h.stage(owner,"file:///cache/image.jpeg",jpeg()),false);
 assert.equal(h.stage(owner,ticket,new ArrayBuffer(10)),false);
 const large=new Uint8Array(MAX_CAMERA_CHAT_PHOTO_BYTES+1);
 large.set(new Uint8Array(jpeg()));
 assert.equal(h.stage(owner,ticket,large.buffer),false);
});

test("photo destination opens accepted private threads and never auto-sends",()=>{
 const read=rel=>readFileSync(new URL(rel,import.meta.url),"utf8");
 const studio=read("../components/HoopCamPhotoStudio.tsx");
 const composer=read("../components/MediaPostComposer.tsx");
 const chat=read("../app/messages.tsx");
 const prepare=chat.slice(chat.indexOf("  async function attachHandoffCameraPhoto"),chat.indexOf("  async function sendVoice"));
 assert.match(studio,/params:\{cameraPhoto:ticket\}/);
 assert.match(studio,/cameraPhotoSend=\{hoopChatAttachmentsEnabled&&Platform\.OS!=="web"/);
 assert.match(chat,/!cameraTicket\|\|row\.status==="accepted"/);
 assert.match(prepare,/selected\.status!=="accepted"/);
 assert.match(prepare,/verifyChatPeer[\s\S]*pendingMedia\.current=/);
 assert.match(prepare,/cameraAttachmentScope\.current\.threadScope===threadScope/);
 assert.match(prepare,/cameraAttachmentScope\.current\.cameraTicket===cameraTicket/);
 assert.match(prepare,/if\(!active\(\)\)\{reportExpiry\(\);return;\}/);
 assert.match(prepare,/This photo is no longer available/);
 assert.doesNotMatch(prepare,/sendAttachmentMessage|\.upload\(/);
 assert.match(composer,/Send in HoopChat/);
 assert.match(composer,/Share outside HoopCheck/);
 assert.match(composer,/cameraPosting==="feed"\?nativeFeatureText\(language,"Posting…"\)/);
 assert.match(composer,/const audience:StoryAudience=communityPhotoStoriesEnabled\?storyAudience:"followers"/);
});
