import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { feedDetailStackMotion } from "../src/native/feedDetailNavigation.ts";
import { postDestinationState } from "../src/native/postDestination.ts";
const gates={active:true,canWriteFeed:true,canWriteStory:true,storyEnabled:true,reelViewerEnabled:true,reelSubmissionsEnabled:true,player:true};
test("destination sheet keeps Feed usable while media releases are held",()=>{
 const held={...gates,storyEnabled:false,reelViewerEnabled:false};
 assert.equal(postDestinationState("feed",held),"ready");
 assert.equal(postDestinationState("story",held),"held");
 assert.equal(postDestinationState("reel",held),"held");
 assert.equal(postDestinationState("reel",{...gates,reelSubmissionsEnabled:false}),"held");
});
test("destination sheet preserves the eligibility boundaries",()=>{
 for(const destination of ["feed","story","reel"]){
  assert.equal(postDestinationState(destination,gates),"ready");
  assert.equal(postDestinationState(destination,{...gates,active:false}),"restricted");
  assert.equal(postDestinationState(destination,{...gates,canWriteFeed:false}),"restricted");
 }
 assert.equal(postDestinationState("story",{...gates,canWriteStory:false}),"restricted");
 assert.equal(postDestinationState("reel",{...gates,player:false}),"restricted");
});
test("the native chooser starts the existing workflows without sending a request or overwriting a draft",()=>{
 const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
 const choose=feed.slice(feed.indexOf("function choosePostTarget"),feed.indexOf("async function shareComment"));
 assert.match(choose,/request.scope!==scope/);
 assert.match(choose,/postDestinationState\(destination,destinationAccess\)!=="ready"/);
 assert.match(choose,/closePostTarget\(\);/);
 assert.match(choose,/openFeedComposer\(request.media\)/);
 assert.match(choose,/if\(Platform\.OS==="web"\)\{setStoryResume\(null\);setInitialStoryId\(undefined\);setStoryOwner\(uid\);return;\}/);
 assert.match(choose,/highlight-camera[\s\S]*story:"1"/);
 assert.match(choose,/router.push\("\/account\/creator-studio"\)/);
 assert.doesNotMatch(choose,/publish|upload|setDraft/);
});

test("iOS feed routes allow native edge-back; only exact details animate",()=>{
 const post="01234567-89ab-4cde-8fab-0123456789ab";
 for(const params of [undefined,{focus:"1"},{post},{post,focus:"0"},{post:["bogus"],focus:"1"}])
  assert.deepEqual(feedDetailStackMotion(params,"ios",false),{gestureEnabled:true,animation:"none"});
 assert.deepEqual(feedDetailStackMotion({post,focus:"1"},"ios",false),{gestureEnabled:true,animation:"default"});
 assert.deepEqual(feedDetailStackMotion({post,focus:"1"},"ios",true),{gestureEnabled:true,animation:"none"});
 assert.deepEqual(feedDetailStackMotion({post,focus:"1"},"android",false),{gestureEnabled:false,animation:"none"});
});
