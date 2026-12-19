import {readFileSync} from "node:fs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {studioQueueReply,heldReelStatus} from "../src/native/creatorStudioPhaseOne.ts";
const row={post_id:"22222222-2222-4222-8222-222222222222",caption:"",created_at:"2026-12-19T00:00:00Z",state:"pending_review"};
test("held queue does not turn legacy progress or catalog eligibility into current processing or publication",()=>{
 for(const progress of [undefined,"awaiting_review","processing","moderating","human_review","approved_held","publication_eligible"])
   assert.deepEqual(studioQueueReply({...row,progress}),{label:heldReelStatus});
});
test("actual terminal states stay distinct without inventing a rejected reason",()=>{
 assert.deepEqual(studioQueueReply({...row,state:"withdrawn"}),{label:"Withdrawn"});
 assert.deepEqual(studioQueueReply({...row,progress:"unavailable"}),{label:"Source unavailable"});
 assert.deepEqual(studioQueueReply({...row,progress:"revoked"}),{label:"Approval revoked"});
 const rejected=studioQueueReply({...row,progress:"rejected"});
 assert.equal(rejected.label,"Rejected");
 assert.match(rejected.reason,/specific reason wasn’t provided/);
 assert.equal(studioQueueReply({...row,state:"eligible"}).label,"Ready to submit");
});

test("studio keeps identity anchored and the private work is entered from the profile",()=>{
 const profile=readFileSync(new URL("../app/account.tsx",import.meta.url),"utf8");
 const studio=readFileSync(new URL("../app/account/creator-studio.tsx",import.meta.url),"utf8");
 assert.match(profile,/testID="profile-creator-studio-entrance"[^\n]*router.push\("\/account\/creator-studio"\)/);
 assert.ok(studio.indexOf("<CreatorStudioIdentity owner=")<studio.indexOf("<CreatorStudioContent owner="));
 assert.match(studio,/<CreatorReelDraftShelf key=\{owner\} owner=\{owner\}/);
 assert.match(studio,/<CreatorPublishedReels key=\{owner\} owner=\{owner\} active=\{active\} offline=\{offline\} canRead=\{canRead\}/);
});
