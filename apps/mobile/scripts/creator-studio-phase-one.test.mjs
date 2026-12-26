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

test("Studio keeps one HoopCam create path, both grids, and reuses the existing Profile showcase editor",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 const profile=read("../app/account.tsx"),studio=read("../app/account/creator-studio.tsx"),edit=read("../app/account/edit.tsx");
 assert.match(profile,/testID="profile-creator-studio-entrance"/);
 assert.match(edit,/router.push\("\/account\/creator-showcase"\)/);
 assert.match(read("../components/CreatorShowcasePreview.tsx"),/router.push\("\/account\/creator-showcase"\)/);
 assert.doesNotMatch(studio,/CreatorStudioIdentity|Reopen Studio|Back to Studio|Create a post/);
 assert.match(studio,/<CreatorReelDraftShelf key=\{localOwner\} owner=\{localOwner\}/);
 assert.match(studio,/<CreatorPublishedReels owner=\{localOwner\} active=\{active\} offline=\{offline\}/);
 assert.match(studio,/security.phase==="ready"\?security.owner:null/);
});

test("Reel consent is the one plain line everywhere, and the queue copy states the gate once",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 const native=read("../app/account/reel-submissions.tsx");
 const web=read("../../../app/reel-submissions/ReelWorkspace.tsx");
 for(const surface of [native,web]){
  assert.match(surface,/I own this video or have permission to post it\./);
  assert.doesNotMatch(surface,/Confirm media rights and processing consent|necessary rights and consent to video processing|approved permanent HoopFeed videos|does not guarantee playback/);
 }
 // Web states the live gate: processing and automated moderation publish a
 // cleared Reel automatically. The native mirror still carries the held copy
 // until its own copy update ships (see PR #1778).
 assert.match(web,/Submitting sends it for automated review/);
 assert.match(web,/published automatically/);
 assert.doesNotMatch(web,/Video processing isn’t live yet/);
 assert.match(native,/Video processing isn’t live yet/);
 // The queue's primary action carries primary styling; loading the library does not.
 assert.match(native,/<Button disabled=\{busy\|\|creating\|\|draftBusy\} onPress=\{\(\)=>\{setDraft\(null\)/);
 assert.match(native,/<Button secondary disabled=\{!canRead\|\|busy\|\|creating\}/);
});
