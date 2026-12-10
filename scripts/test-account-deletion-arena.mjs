import {test} from "node:test";
import assert from "node:assert/strict";
import {eraseApprovedUnverifiedAttendance} from "../lib/server/account-deletion-arena.ts";
const lease={requestId:"11111111-1111-4111-8111-111111111111",ownerId:"22222222-2222-4222-8222-222222222222",fence:"33333333-3333-4333-8333-333333333333",policyVersion:"fixture",completed:[]};
test("attendance erasure requires both gates, copy cleanup, frozen lease and scoped receipt",async()=>{
 const keys=["ACCOUNT_DELETION_WORKER_ENABLED","ACCOUNT_DELETION_ARENA_ERASURE_ENABLED"];
 const old=keys.map(k=>process.env[k]);const calls=[];let rejectCopies=false,invalidReceipt=false;
 const admin={rpc:async(name,args)=>{
  calls.push(name);assert.equal(args.p_owner,lease.ownerId);assert.equal(args.p_request,lease.requestId);assert.equal(args.p_fence,lease.fence);
  if(name==="assert_account_deletion_worker")return {data:true};
  if(name==="scrub_approved_deletion_exports")return {data:{ok:!rejectCopies,removed_jobs:1}};
  return {data:{ok:true,removed_records:2,removed_quota_rows:2,venue_attendance_included:invalidReceipt}};
 }};
 try{
  for(const k of keys)delete process.env[k];
  await assert.rejects(eraseApprovedUnverifiedAttendance(admin,lease,async()=>{}));assert.equal(calls.length,0);
  for(const k of keys)process.env[k]="true";
  rejectCopies=true;await assert.rejects(eraseApprovedUnverifiedAttendance(admin,lease,async()=>{}));
  assert.ok(!calls.includes("erase_approved_deletion_arena_unverified"));
  rejectCopies=false;invalidReceipt=true;await assert.rejects(eraseApprovedUnverifiedAttendance(admin,lease,async()=>{}));
  invalidReceipt=false;calls.length=0;
  const receipt=await eraseApprovedUnverifiedAttendance(admin,lease,async()=>{});
  assert.equal(receipt.fullStep8Complete,false);
  assert.deepEqual(calls.filter(n=>n!=="assert_account_deletion_worker"),["scrub_approved_deletion_exports","erase_approved_deletion_arena_unverified"]);
 }finally{keys.forEach((k,i)=>{if(old[i]===undefined)delete process.env[k];else process.env[k]=old[i];});}
});
