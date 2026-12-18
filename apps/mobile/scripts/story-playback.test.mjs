import test from "node:test";
import assert from "node:assert/strict";
import {classifyStorySwipe,storyDragAxis,storyExpiryRemaining,storyFraction,storyPlaybackOrder,STORY_PHOTO_DURATION_MS} from "../src/native/storyPlayback.ts";

test("sequential Stories are grouped without losing author or clip order",()=>{
 const a={id:"1",author_id:"a"},b={id:"2",author_id:"b"},c={id:"3",author_id:"a"};
 assert.deepEqual(storyPlaybackOrder([a,b,c]),[[a,c],[b]]);
});
test("Story gestures ignore ambiguous drags and mirror account direction",()=>{
 assert.equal(classifyStorySwipe(-63,5,false),"next");
 assert.equal(classifyStorySwipe(-63,5,true),"previous");
 assert.equal(classifyStorySwipe(6,84,false),"close");
 assert.equal(classifyStorySwipe(6,-84,false),null);
 assert.equal(classifyStorySwipe(65,62,false),null);
});
test("bounded progress never starts before readiness and supports consumed duration",()=>{
 assert.equal(storyFraction(0,STORY_PHOTO_DURATION_MS),0);
 assert.equal(storyFraction(2100+900,STORY_PHOTO_DURATION_MS),.5);
 assert.equal(storyFraction(12000,STORY_PHOTO_DURATION_MS),1);
 assert.equal(storyFraction(12,0),0);
 assert.equal(storyFraction(NaN,10),0);
});

test("Story drags respond without treating short, diagonal or upwards drags as navigation",()=>{
 assert.equal(storyDragAxis(-20,4),"horizontal");
 assert.equal(classifyStorySwipe(-20,4,false),null);
 assert.equal(storyDragAxis(4,24),"vertical");
 assert.equal(classifyStorySwipe(4,24,false),null);
 assert.equal(storyDragAxis(50,50),null);
 assert.equal(storyDragAxis(4,-70),null);
});
test("protected media expiry uses wall clock and fails closed for malformed expiry",()=>{
 const expiry="2026-12-18T10:00:01Z",now=Date.parse("2026-12-18T10:00:00Z");
 assert.equal(storyExpiryRemaining(expiry,now),1000);
 assert.equal(storyExpiryRemaining(expiry,now+1000),0);
 assert.equal(storyExpiryRemaining(expiry,now+2000),0);
 assert.equal(storyExpiryRemaining("bad",now),0);
});
