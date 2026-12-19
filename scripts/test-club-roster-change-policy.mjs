import {test} from "node:test";
import assert from "node:assert/strict";
import {clubRosterTransition as transition,parseClubRosterIntent as parse} from "../lib/team-hq/club-roster-change-policy.mjs";
const key=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const [teamId,claimId,entryId,requestId,playerId,staffId,other]=[1,2,3,4,5,6,7].map(key);
const i=(action,overrides={})=>({action,directory:"men",teamId,entryId,requestId,...overrides});
const player={id:playerId,role:"player",activeSession:true,mfaSatisfied:true,adult:true,moderationNormal:true,frozen:false,deletionPending:false};
const staff={...player,id:staffId,role:"manager"};
const scope={teamId,claimId,directory:"men",teamActive:true,claimApproved:true,directoryAccepted:true};
const authority={actorId:staffId,claimId,teamId,directory:"men",canManageRoster:true,revoked:false};
const entry={id:entryId,teamId,claimId,directory:"men",playerId,state:"requested",playerConsent:true,requestedAt:100,requestExpiresAt:200};
const context={actor:staff,scope,authority,entry,player,blockedEitherWay:false,now:150};
test("closed request contract does not accept a player, reason, evidence, or verification status",()=>{
 assert.deepEqual(parse(i("staff_confirm")),i("staff_confirm"));
 for(const extra of [{playerId},{reason:"cut"},{evidence:"private"},{verified:true},{state:"current"}])
  assert.equal(parse(i("staff_confirm",extra)),null);
 assert.equal(parse(i("transfer")),null);
});
test("a player can propose only their own valid club association; staff only confirms consent",()=>{
 assert.equal(transition(i("player_request"),{...context,actor:player,entry:null})?.playerId,playerId);
 assert.equal(transition(i("player_request"),{...context,entry:null}),null);
 assert.equal(transition(i("staff_confirm"),context)?.state,"current");
 assert.equal(transition(i("staff_confirm"),{...context,entry:null}),null);
 for(const changed of [{state:"ended"},{playerConsent:false},{requestExpiresAt:150},{playerId:other}])
  assert.equal(transition(i("staff_confirm"),{...context,entry:{...entry,...changed}}),null);
 for(const changed of [{id:other},{adult:false},{frozen:true},{deletionPending:true}])
  assert.equal(transition(i("staff_confirm"),{...context,player:{...player,...changed}}),null);
 assert.equal(transition(i("staff_confirm"),{...context,blockedEitherWay:true}),null);
});
test("exact scope and authority deny another team, wrong same-ID division and departed claims",()=>{
 for(const changed of [{directory:"women"},{teamId:other},{claimId:other},{revoked:true},{canManageRoster:false},{actorId:other}])
  assert.equal(transition(i("staff_confirm"),{...context,authority:{...authority,...changed}}),null);
 for(const changed of [{teamActive:false},{claimApproved:false},{directoryAccepted:false}])
  assert.equal(transition(i("staff_confirm"),{...context,scope:{...scope,...changed}}),null);
 const women={...context,scope:{...scope,directory:"women"},entry:{...entry,directory:"women"},authority:{...authority,directory:"women"}};
 assert.equal(transition(i("staff_confirm",{directory:"women"}),women)?.state,"current");
 assert.equal(transition(i("staff_confirm",{directory:"women"}),context),null);
});
test("ending is audited without creating a verified career claim or recording a reason",()=>{
 const current={...entry,state:"current"};
 const event=transition(i("staff_end"),{...context,entry:current});
 assert.deepEqual(event,{entryId,teamId,directory:"men",requestId,actorId:staffId,at:150,kind:"staff_ended",playerId,claimId,state:"ended"});
 assert.equal(transition(i("staff_confirm"),{...context,entry:{...current,state:"ended"}}),null);
 assert.equal(transition(i("staff_end"),{...context,actor:{...staff,mfaSatisfied:false},entry:current}),null);
 assert.equal(transition(i("player_withdraw"),{...context,actor:player,entry:current,scope:null,authority:null})?.state,"withdrawn");
 assert.equal(transition(i("player_withdraw"),{...context,actor:{...player,id:other},entry:current}),null);
});
