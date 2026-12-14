import assert from "node:assert/strict";
import test from "node:test";
import {removeApprovedDeletionReels} from "../lib/server/account-deletion-reel-cleanup.ts";
const id=(n)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const lease={requestId:id(1),ownerId:id(2),fence:id(3),policyVersion:"fixture-v1",completed:[]};
const fixture=()=>{
 const pending=new Set([id(7)]),calls=[];
 let approval=true,hold=false;
 const fail=data=>({data,error:null});
 return {
  pending,calls,
  revoke:()=>{approval=false;},hold:()=>{hold=true;},
  admin:{rpc:async(name,args)=>{
   assert.equal(name,"deletion_reel_cleanup_bridge");
   assert.equal(args.p_request,lease.requestId);assert.equal(args.p_owner,lease.ownerId);
   assert.equal(args.p_fence,lease.fence);assert.equal(args.p_policy,lease.policyVersion);
   calls.push(args.p_action);
   if(!approval)return {error:{code:"42501"},data:null};
   if(args.p_action==="list")return fail([...pending]);
   assert.ok(pending.has(args.p_post));
   if(args.p_action==="claim")return fail(hold?null:{post_id:args.p_post,fence:id(8),upload_id:"upload_fixture",asset_id:"asset_fixture",reason:"withdrawn"});
   assert.equal(args.p_action,"confirm");assert.equal(args.p_cleanup_fence,id(8));
   pending.delete(args.p_post);return fail(true);
  }},
  provider:{remove:async(job,guard)=>{
   assert.equal(job.post_id,id(7));assert.equal(job.asset_id,"asset_fixture");
   await guard();calls.push("provider");return true;
  }},
 };
};
test("confirmed owner-specific cleanup retains both fences and earns final absence receipt",async()=>{
 const f=fixture();
 assert.deepEqual(await removeApprovedDeletionReels(f.admin,lease,f.provider,async()=>{}),{confirmed:true,receipt:"approved_reel_provider_media_absent"});
 assert.deepEqual(f.calls,["list","list","claim","list","list","provider","list","confirm","list"]);
 assert.equal(f.pending.size,0);
});
test("lost provider approval after claim prevents dispatch and no acknowledgement is written",async()=>{
 const f=fixture(),original=f.admin.rpc;
 f.admin.rpc=async(...args)=>{const r=await original(...args);if(args[1].p_action==="claim")f.revoke();return r;};
 await assert.rejects(removeApprovedDeletionReels(f.admin,lease,f.provider,async()=>{}),/proof unavailable/);
 assert.deepEqual(f.calls,["list","list","claim","list"]);
});
test("a prior ambiguous provider claim is held and never replayed",async()=>{
 const f=fixture();f.hold();
 await assert.rejects(removeApprovedDeletionReels(f.admin,lease,f.provider,async()=>{}),/manual reconciliation/);
 assert.ok(!f.calls.includes("provider"));assert.ok(!f.calls.includes("confirm"));
});
test("oversized or malformed list never reaches a provider",async()=>{
 for(const rows of [[id(7),id(7)],Array.from({length:6},(_,i)=>id(i+20)),[null],[id(7),"bad"]]){
  let called=0;
  const admin={rpc:async(_name,params)=>{assert.equal(params.p_action,"list");called++;return{data:rows,error:null};}};
  await assert.rejects(removeApprovedDeletionReels(admin,lease,{remove:async()=>assert.fail("provider call")},async()=>{}),/scope invalid/);
  assert.equal(called,1);
 }
});
