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

test("Studio keeps one Create path and both grids; showcase editing belongs to Profile",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 const profile=read("../app/account.tsx"),studio=read("../app/account/creator-studio.tsx"),edit=read("../app/account/edit.tsx");
 assert.match(profile,/testID="profile-creator-studio-entrance"/);
 assert.match(edit,/router.push\("\/account\/creator-showcase"\)/);
 assert.doesNotMatch(studio,/CreatorStudioIdentity|Reopen Studio|Back to Studio|Create a post/);
 assert.match(studio,/<CreatorReelDraftShelf key=\{localOwner\} owner=\{localOwner\}/);
 assert.match(studio,/<CreatorPublishedReels owner=\{localOwner\} active=\{active\} offline=\{offline\}/);
 assert.match(studio,/security.phase==="ready"\?security.owner:null/);
});
