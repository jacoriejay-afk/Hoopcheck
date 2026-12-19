import assert from "node:assert/strict";
import test from "node:test";
import {deletionSteps, runDeletionCandidate} from "../../../lib/server/account-deletion-orchestrator.ts";

// Review-only, in-memory fault model around the real scheduler state machine.
// The fixture represents the external proofs that production still needs.
test("interrupted media removal resumes with one receipt key and unresolved linked records prevent finalization",async()=>{
 const id=n=>"10000000-0000-4000-8000-"+String(n).padStart(12,"0");
 const requestId=id(1),ownerId=id(2),otherOwner=id(3);
 const completed=[],effectReceipts=new Map(); let fence=id(4);
 let frozen=false,canonicalCompletion=0,mediaRemovals=0,interrupted=false,linked={request:true,receipts:true,delivery:true};
 const oldSessions=new Set([ownerId,otherOwner]);
 const canUseSession=owner=>oldSessions.has(owner)&&!(owner===ownerId&&frozen);
 const media=new Set([ownerId,otherOwner]);
 const hold={clearedForGeneralErasure:true,protectedOriginal:true,expiryReviewed:true};
 const check=(lease)=>{
  assert.equal(lease.requestId,requestId); assert.equal(lease.ownerId,ownerId);
  if(lease.fence!==fence)throw Error("stale fixture lease");
 };
 const adapter={
  enabled:async()=>true,
  claim:async()=>({requestId,ownerId,fence,policyVersion:"fixture_v1",completed:[...completed]}),
  assertLease:async lease=>check(lease),
  execute:async(lease,step,key)=>{
   check(lease);assert.equal(key,requestId+":"+step);
   if(effectReceipts.has(key))return effectReceipts.get(key);
   if(step==="approve_scope")assert.ok(hold.clearedForGeneralErasure&&hold.expiryReviewed);
   if(step==="freeze_account_writes")frozen=true;
   if(step==="revoke_sessions"){assert.equal(canUseSession(ownerId),false);oldSessions.delete(ownerId);}
   if(step==="remove_user_media"){assert.equal(canUseSession(ownerId),false);mediaRemovals++;media.delete(ownerId);}
   if(step==="remove_or_anonymize_user_data")assert.equal(hold.protectedOriginal,true);
   if(step==="verify_erasure"){assert.equal(media.has(ownerId),false);assert.equal(canUseSession(ownerId),false);}
   // Laid-out prerequisite: no linked working copy can be retained by policy.
   // The existing real finalizer does not implement this assertion.
   if(step==="remove_completion_contact") linked.delivery=false;
   const result={confirmed:true,receipt:"fixture_"+step};effectReceipts.set(key,result);return result;
  },
  checkpoint:async(lease,step)=>{
   check(lease);
   if(!interrupted&&step==="remove_user_media"){interrupted=true;fence=id(5);throw Error("fixture checkpoint response lost");}
   assert.equal(step,deletionSteps[completed.length]);completed.push(step);
  },
  fail:async(lease,code)=>{check(lease);assert.equal(code,"step_not_confirmed");},
  complete:async(lease)=>{check(lease);if(Object.values(linked).some(Boolean))throw Error("unremoved working data");canonicalCompletion++;},
 };
 assert.equal(canUseSession(ownerId),true);
 assert.equal(await runDeletionCandidate(adapter),"retry");
 assert.equal(canonicalCompletion,0);assert.equal(canUseSession(ownerId),false);
 assert.equal(canUseSession(otherOwner),true);assert.equal(media.has(otherOwner),true);
 assert.equal(completed.includes("remove_user_media"),false);
 assert.equal(await runDeletionCandidate(adapter),"retry", "all twelve receipts do not substitute for proof of linked cleanup");
 assert.equal(completed.length,deletionSteps.length);assert.equal(canonicalCompletion,0);assert.equal(mediaRemovals,1);
 assert.equal(hold.protectedOriginal,true);assert.deepEqual(linked,{request:true,receipts:true,delivery:false});
});
