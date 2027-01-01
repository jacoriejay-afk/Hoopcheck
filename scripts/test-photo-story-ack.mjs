import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {acknowledgePhotoStory,schedulePublicationActivity} from "../lib/hoopfeed/photo-story-ack.ts";
const expires="2026-12-21T15:02:14.782Z";
test("confirmed Story responds without waiting for optional activity",async()=>{
 let task,writes=0;
 const receipt=acknowledgePhotoStory(expires,next=>{task=next},async()=>{writes++},()=>assert.fail());
 assert.deepEqual(receipt,{allowed:true,story_expires_at:expires});
 assert.equal(writes,0);
 await task();
 assert.equal(writes,1);
});
test("activity or scheduler failure does not masquerade as a failed post",async()=>{
 let task, warnings=0;
 const result=acknowledgePhotoStory(expires,next=>{task=next},async()=>{throw Error("write failed")},()=>warnings++);
 await task();
 const next=acknowledgePhotoStory(expires,()=>{throw Error("scheduler")},async()=>assert.fail(),()=>warnings++);
 assert.equal(warnings,2);
 assert.deepEqual(result,next);
});
test("existing publication, moderation, insert and cleanup fences remain ahead of the acknowledgement",()=>{
 const src=readFileSync(new URL("../app/api/hoopfeed/moderate/route.ts",import.meta.url),"utf8");
 const route=src.slice(src.indexOf("export async function POST"));
 const ack=route.indexOf("const receipt = acknowledgePhotoStory");
 assert.ok(route.indexOf("if (!result.allowed)")<route.indexOf("Photo upload failed"));
 assert.ok(route.indexOf('await db.from("feed_posts").insert(payload)')<route.indexOf("We couldn't publish your post"));
 assert.ok(route.indexOf("We couldn't publish your post")<ack);
 assert.match(route,/if \(storyExpiresAt\) \{\s*const receipt = acknowledgePhotoStory/);
 assert.match(route,/schedulePublicationActivity\(task => after\(task\), recordActivity,[\s\S]*?return NextResponse\.json\(\{ allowed:true,\.\.\.publishedReceipt \}\)/);
});

test("confirmed Feed and Reel-source posts defer activity without changing acknowledgement",async()=>{
 let task,writes=0,warnings=0;
 schedulePublicationActivity(next=>{task=next},async()=>{writes++},()=>warnings++);
 assert.equal(writes,0);await task();assert.equal(writes,1);assert.equal(warnings,0);
 schedulePublicationActivity(()=>{throw Error("scheduler")},async()=>assert.fail(),()=>warnings++);
 assert.equal(warnings,1);
});
