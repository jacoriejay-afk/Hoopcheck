import {test} from "node:test";
import assert from "node:assert/strict";
import {composeArenaDeletionEffects} from "../lib/server/account-deletion-arena-composition.ts";
const keys=["ACCOUNT_DELETION_WORKER_ENABLED","ACCOUNT_DELETION_ARENA_ERASURE_ENABLED","ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED"];
const lease={requestId:"11111111-1111-4111-8111-111111111111",ownerId:"22222222-2222-4222-8222-222222222222",fence:"33333333-3333-4333-8333-333333333333",policyVersion:"approved-fixture",completed:[]};
const step="remove_or_anonymize_user_data",verify="verify_erasure";
test("Arena composition blocks partial receipts and requires independent erasure and absence checks",async()=>{
 const prior=keys.map(k=>process.env[k]);const calls=[];let failArena=false,failVerify=false,partialOther=false;
 const admin={rpc:async(name,args)=>{
  calls.push(name);assert.equal(args.p_owner,lease.ownerId);assert.equal(args.p_request,lease.requestId);assert.equal(args.p_fence,lease.fence);
  if(name==="assert_account_deletion_worker")return {data:true};
  if(name==="scrub_approved_deletion_exports")return {data:{ok:true,removed_jobs:1}};
  if(name==="erase_approved_deletion_arena_unverified")return {data:{ok:true,removed_records:1,removed_quota_rows:1,venue_attendance_included:false}};
  if(name==="erase_approved_deletion_arena_venue")return {data:{ok:!failArena,removed_checkins:1,removed_attestations:1,removed_decisions:1,cleared_reviewer_links:0,replay_registry_preserved:true}};
  if(name==="verify_approved_deletion_arena_absence")return {data:!failVerify};
  throw Error("Unexpected RPC");
 }};
 const base={
  [step]:async()=>{calls.push("other_erasure");return {confirmed:true,receipt:partialOther?"arena_attendance_erasure_verified":"other_approved_erasure"};},
  [verify]:async()=>{calls.push("other_verification");return {confirmed:true,receipt:"other_approved_absence"};}
 };
 const composed=composeArenaDeletionEffects(admin,base,async()=>{},"approved-fixture");
 try{
  keys.forEach(k=>delete process.env[k]);
  await assert.rejects(composed[step](lease,lease.requestId+":"+step));assert.deepEqual(calls,[]);
  keys.forEach(k=>process.env[k]="true");
  await assert.rejects(composed[step]({...lease,policyVersion:"wrong"},lease.requestId+":"+step));assert.deepEqual(calls,[]);
  failArena=true;await assert.rejects(composed[step](lease,lease.requestId+":"+step));assert.ok(!calls.includes("other_erasure"));
  failArena=false;partialOther=true;await assert.rejects(composed[step](lease,lease.requestId+":"+step));
  partialOther=false;calls.length=0;
  assert.equal((await composed[step](lease,lease.requestId+":"+step)).receipt,"arena_and_approved_relational_erasure_verified");
  assert.deepEqual(calls.filter(n=>n!=="assert_account_deletion_worker"),["scrub_approved_deletion_exports","erase_approved_deletion_arena_unverified","erase_approved_deletion_arena_venue","other_erasure"]);
  failVerify=true;await assert.rejects(composed[verify](lease,lease.requestId+":"+verify));assert.ok(!calls.includes("other_verification"));
  failVerify=false;assert.equal((await composed[verify](lease,lease.requestId+":"+verify)).receipt,"arena_and_approved_account_absence_verified");
 }finally{keys.forEach((k,i)=>{if(prior[i]===undefined)delete process.env[k];else process.env[k]=prior[i];});}
});

test("ordinary zero-Arena mode is exclusive, proof-bound and never calls full Arena erasure",async()=>{
 const names=[...keys,"ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED","ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED"];
 const prior=names.map(k=>process.env[k]);
 const calls=[];let allow=true,afterBase=false;
 const admin={rpc:async(name,args)=>{
  calls.push(name);assert.equal(args.p_owner,lease.ownerId);assert.equal(args.p_request,lease.requestId);assert.equal(args.p_fence,lease.fence);
  if(name==="assert_account_deletion_worker")return {data:true};
  if(name==="deletion_ordinary_zero_arena_guard"){
   assert.equal(args.p_policy,lease.policyVersion);return {data:allow&&!afterBase};
  }
  throw Error("Unexpected full Arena effect");
 }};
 const base={
  [step]:async()=>{calls.push("other_erasure");return {confirmed:true,receipt:"other_approved_erasure"};},
  [verify]:async()=>{calls.push("other_verification");return {confirmed:true,receipt:"other_approved_absence"};}
 };
 const composed=composeArenaDeletionEffects(admin,base,async()=>{},"approved-fixture");
 try{
  names.forEach(k=>delete process.env[k]);process.env.ACCOUNT_DELETION_WORKER_ENABLED="true";
  process.env.ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED="true";
  await assert.rejects(composed[step](lease,lease.requestId+":"+step));assert.deepEqual(calls,[]);
  process.env.ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED="true";
  process.env.ACCOUNT_DELETION_ARENA_ERASURE_ENABLED="true";
  await assert.rejects(composed[step](lease,lease.requestId+":"+step));assert.deepEqual(calls,[]);
  delete process.env.ACCOUNT_DELETION_ARENA_ERASURE_ENABLED;
  allow=false;await assert.rejects(composed[step](lease,lease.requestId+":"+step));assert.ok(!calls.includes("other_erasure"));
  allow=true;calls.length=0;
  assert.equal((await composed[step](lease,lease.requestId+":"+step)).receipt,"arena_and_approved_relational_erasure_verified");
  assert.deepEqual(calls.filter(n=>n!=="assert_account_deletion_worker"),["deletion_ordinary_zero_arena_guard","other_erasure","deletion_ordinary_zero_arena_guard"]);
  calls.length=0;
  assert.equal((await composed[verify](lease,lease.requestId+":"+verify)).receipt,"arena_and_approved_account_absence_verified");
  assert.deepEqual(calls.filter(n=>n!=="assert_account_deletion_worker"),["deletion_ordinary_zero_arena_guard","other_verification","deletion_ordinary_zero_arena_guard"]);
  const late=composeArenaDeletionEffects(admin,{...base,[step]:async()=>{afterBase=true;return {confirmed:true,receipt:"other_approved_erasure"};}},async()=>{},"approved-fixture");
  await assert.rejects(late[step](lease,lease.requestId+":"+step));
 }finally{names.forEach((k,i)=>{if(prior[i]===undefined)delete process.env[k];else process.env[k]=prior[i];});}
});
