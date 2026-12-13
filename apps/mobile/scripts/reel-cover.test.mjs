import test from "node:test";import assert from "node:assert/strict";import {parseReelDraft,validReelCover,reelCoverCandidates} from "../src/native/reelDraftPolicy.ts";
const owner="11111111-1111-4111-8111-111111111111",metadata={version:1,owner,caption:"Game day",type:"video/mp4",size:1024,durationMs:60000,createdAt:"2026-12-13T00:00:00Z"};
test("cover frames are bounded and legacy drafts still load",()=>{
 assert.deepEqual(parseReelDraft(metadata,owner),metadata);
 assert.deepEqual(parseReelDraft({...metadata,coverMs:30000},owner),{...metadata,coverMs:30000});
 for(const coverMs of [-1,60000,NaN,1.25,"30000"])assert.throws(()=>parseReelDraft({...metadata,coverMs},owner));
 assert.deepEqual(reelCoverCandidates(60000),[0,12000,24000,36000,48000,57000]);assert.deepEqual(reelCoverCandidates(1),[0]);assert.equal(validReelCover(0,0),false);
});
