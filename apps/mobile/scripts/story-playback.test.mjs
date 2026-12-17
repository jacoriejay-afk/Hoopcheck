import test from "node:test";
import assert from "node:assert/strict";
import {classifyStorySwipe,storyFraction,storyPlaybackOrder,STORY_PHOTO_DURATION_MS} from "../src/native/storyPlayback.ts";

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
