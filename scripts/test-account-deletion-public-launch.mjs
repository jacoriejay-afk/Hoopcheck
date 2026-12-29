import test from "node:test";
import assert from "node:assert/strict";
import {composePublicLaunchDeletionWorker} from "../lib/server/account-deletion-public-launch.ts";
const fixture=()=>{
 const calls=[];const admin={rpc:async(name)=>{calls.push(name);return {data:[],error:null};}};
 const never=async()=>{throw Error("unexpected effect");};
 const scope={policyVersion:"fixture-v1",approveScope:never,freezeAllWrites:never,preserveBilling:never,removeProviderMedia:never,removeRemainingRows:never,verifyFullErasure:never,storagePlan:never,privatePlan:never,readUser:never,guards:{assertLease:never,assertFrozen:never,readObject:never,assertNoRemainingMedia:never,assertReadyForAuthDeletion:never,assertApprovedCategory:never},apple:{encryptionKey:Buffer.alloc(32).toString("base64"),config:{}},completion:{key:Buffer.alloc(32),apiKey:"fixture",from:"privacy@hoopcheck.online"}};
 return {admin,scope,calls};
};
const keys=["ACCOUNT_DELETION_WORKER_ENABLED","ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED"];
test("public composition refuses missing residual effects or guard functions",()=>{
 const f=fixture();assert.throws(()=>composePublicLaunchDeletionWorker(f.admin,{...f.scope,verifyFullErasure:undefined}),/Incomplete deletion composition/);
 assert.throws(()=>composePublicLaunchDeletionWorker(f.admin,{...f.scope,guards:{...f.scope.guards,assertReadyForAuthDeletion:undefined}}),/Incomplete deletion proof/);
 assert.deepEqual(f.calls,[]);
});
test("public composition remains disabled without both switches",async()=>{
 const f=fixture(),prior=keys.map(k=>process.env[k]);
 try {
  keys.forEach(k=>delete process.env[k]);
  const tick=composePublicLaunchDeletionWorker(f.admin,f.scope,{enabled:true});
  assert.deepEqual(await tick(),{status:"disabled",completed:0});
  process.env[keys[0]]="true";
  // The existing outer worker checks the global switch. A second kill switch
  // must also stop claims, not merely individual effect dispatch.
  assert.deepEqual(await tick(),{status:"disabled",completed:0});
  assert.deepEqual(f.calls,[]);
 }finally{keys.forEach((k,i)=>prior[i]===undefined?delete process.env[k]:process.env[k]=prior[i]);}
});

// Source contract complements synthetic and actual-schema RPC acceptance;
// it is not an end-to-end destructive operation test.
test("preference cleanup is fenced and must succeed before residual erasure",async()=>{
 const {readFileSync}=await import("node:fs");
 const src=readFileSync(new URL("../lib/server/account-deletion-public-launch.ts",import.meta.url),"utf8");
 assert.match(src,/await boundary\(l,true\);\s*const prefs=await admin\.rpc\("erase_approved_deletion_preferences",bindings\(l\)\);\s*if\(prefs\.error\|\|prefs\.data!==true\)throw Error/);
 assert.ok(src.indexOf('admin.rpc("erase_approved_deletion_preferences"')<src.indexOf('await scope.removeRemainingRows(l,k)'));
});

test("reviewed private row scope has a default SQL fallback; a custom plan needs its exact guard",()=>{
 const f=fixture();
 const {privatePlan:discardPlan,...scope}=f.scope;
 const {assertApprovedCategory:discardGuard,...guards}=scope.guards;
 assert.equal(typeof discardPlan,"function");assert.equal(typeof discardGuard,"function");
 assert.equal(typeof composePublicLaunchDeletionWorker(f.admin,{...scope,guards}),"function");
 assert.throws(()=>composePublicLaunchDeletionWorker(f.admin,scope),/Incomplete private row proof registration/);
 assert.deepEqual(f.calls,[]);
});

test("late Storage objects keep verification and completion blocked",async()=>{
 const f=fixture(), names=[...keys,"ACCOUNT_DELETION_ARENA_ERASURE_ENABLED","ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED"];
 const old=names.map(k=>process.env[k]);
 const {deletionSteps}=await import("../lib/server/account-deletion-orchestrator.ts");
 const requestId="11111111-1111-4111-8111-111111111111", ownerId="22222222-2222-4222-8222-222222222222";
 const fence="33333333-3333-4333-8333-333333333333";
 let downstream=0;
 try {
  names.forEach(k=>process.env[k]="true");
  const admin={rpc(name,args){
   f.calls.push(name);
   if(name==="claim_account_deletion_worker")return Promise.resolve({error:null,data:[{request_id:requestId,owner_id:ownerId,fence,policy_version:f.scope.policyVersion,completed:deletionSteps.slice(0,9)}]});
   if(name==="read_approved_deletion_storage"){
    assert.equal(args.p_action,"final_absent");
    return {abortSignal:async()=>({error:null,data:{requestId,ownerId,policyVersion:f.scope.policyVersion,action:"final_absent",absent:false}})};
   }
   return Promise.resolve({error:null,data:true});
  }};
  const tick=composePublicLaunchDeletionWorker(admin,{...f.scope,
   guards:{...f.scope.guards,assertFrozen:async()=>{},assertLease:async()=>{}},
   verifyFullErasure:async()=>{downstream++;return {confirmed:true,receipt:"full_non_arena_erasure_verified"};}
  },{enabled:true});
  assert.deepEqual(await tick(),{status:"retry",completed:0});
  assert.equal(downstream,0);
  assert.ok(f.calls.includes("read_approved_deletion_storage"));
  assert.ok(f.calls.includes("fail_account_deletion_worker"));
  assert.ok(!f.calls.includes("checkpoint_account_deletion_worker"));
  assert.ok(!f.calls.includes("complete_account_deletion_worker"));
 }finally{names.forEach((k,i)=>old[i]===undefined?delete process.env[k]:process.env[k]=old[i]);}
});


test("missing owner residual proof blocks Auth destruction, and a live Auth identity blocks final completion",async()=>{
 const names=[...keys,"ACCOUNT_DELETION_ARENA_ERASURE_ENABLED","ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED"];
 const old=names.map(k=>process.env[k]);
 const {deletionSteps}=await import("../lib/server/account-deletion-orchestrator.ts");
 const requestId="11111111-1111-4111-8111-111111111111", ownerId="22222222-2222-4222-8222-222222222222",
  fence="33333333-3333-4333-8333-333333333333";
 try{
  names.forEach(k=>process.env[k]="true");
  for(const step of [8,9]){
   const f=fixture(),called=f.calls;const live={error:null,data:{user:{id:ownerId}}};
   const admin={auth:{admin:{getUserById:async()=>{called.push("auth-read");return live;},
    deleteUser:async()=>{called.push("auth-delete");throw Error("unexpected deletion");}}},
    rpc(name,args){
     called.push(name);
     if(name==="claim_account_deletion_worker")return Promise.resolve({error:null,data:[{request_id:requestId,owner_id:ownerId,fence,policy_version:f.scope.policyVersion,completed:deletionSteps.slice(0,step)}]});
     if(name==="read_approved_deletion_storage")return {abortSignal:async()=>({error:null,data:{requestId,ownerId,policyVersion:f.scope.policyVersion,action:"final_absent",absent:true}})};
     if(name.startsWith("verify_approved_deletion_owner_residuals_"))assert.deepEqual(args,{p_request:requestId,p_owner:ownerId,p_fence:fence,p_policy:f.scope.policyVersion});
     return Promise.resolve({error:null,data:name!=="verify_approved_deletion_owner_residuals_before_auth"});
    }};
   const tick=composePublicLaunchDeletionWorker(admin,{...f.scope,guards:{...f.scope.guards,assertFrozen:async()=>{},assertLease:async()=>{},assertReadyForAuthDeletion:async()=>{}},
    verifyFullErasure:async()=>{called.push("external-proof");return {confirmed:true,receipt:"full_non_arena_erasure_verified"};}
   },{enabled:true});
   assert.deepEqual(await tick(),{status:"retry",completed:0});
   assert.ok(!called.includes("auth-delete")&&!called.includes("external-proof")&&!called.includes("complete_account_deletion_worker"));
   assert.ok(called.includes(step===8?"verify_approved_deletion_owner_residuals_before_auth":"verify_approved_deletion_owner_residuals_absent"));
   assert.equal(called.includes("auth-read"),step===9);
  }
 }finally{names.forEach((k,i)=>old[i]===undefined?delete process.env[k]:process.env[k]=old[i]);}
});

test("missing shared-group proof blocks both hard Auth deletion and final completion",async()=>{
 const names=[...keys,"ACCOUNT_DELETION_ARENA_ERASURE_ENABLED","ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED"];
 const previous=names.map(k=>process.env[k]);
 const {deletionSteps}=await import("../lib/server/account-deletion-orchestrator.ts");
 const requestId="11111111-1111-4111-8111-111111111111",ownerId="22222222-2222-4222-8222-222222222222",fence="33333333-3333-4333-8333-333333333333";
 try {
  names.forEach(k=>process.env[k]="true");
  for (const step of [8,9]) {
   const f=fixture(), policyVersion=f.scope.policyVersion;
   const shared=step===8?"verify_approved_deletion_shared_groups_before_auth":"verify_approved_deletion_shared_groups_absent";
   const admin={auth:{admin:{getUserById:async()=>{f.calls.push("auth-read");return {data:{user:{id:ownerId}},error:null};},deleteUser:async()=>{f.calls.push("auth-delete");throw Error("unexpected Auth deletion");}}},
    rpc(name,args){
     f.calls.push(name);
     if(name==="claim_account_deletion_worker")return Promise.resolve({error:null,data:[{request_id:requestId,owner_id:ownerId,fence,policy_version:policyVersion,completed:deletionSteps.slice(0,step)}]});
     if(name==="read_approved_deletion_storage")return {abortSignal:async()=>({error:null,data:{requestId,ownerId,policyVersion,action:args.p_action,absent:true}})};
     if(name===shared)assert.deepEqual(args,{p_request:requestId,p_owner:ownerId,p_fence:fence,p_policy:policyVersion});
     return Promise.resolve({error:null,data:name!==shared});
    }};
   const run=composePublicLaunchDeletionWorker(admin,{...f.scope,guards:{...f.scope.guards,assertFrozen:async()=>{},assertLease:async()=>{},assertReadyForAuthDeletion:async()=>{}}},{enabled:true});
   assert.deepEqual(await run(),{status:"retry",completed:0});
   assert.ok(f.calls.includes(shared));
   assert.ok(!f.calls.includes("auth-delete")&&!f.calls.includes("complete_account_deletion_worker"));
  }
 } finally {names.forEach((k,i)=>previous[i]===undefined?delete process.env[k]:process.env[k]=previous[i]);}
});

test("private scheduler runtime gate holds the real composer before claiming",async()=>{
 const f=fixture(),prior=keys.map(k=>process.env[k]);
 let active=false;
 try{
  for(const key of keys)process.env[key]="true";
  const tick=composePublicLaunchDeletionWorker(f.admin,f.scope,{enabled:true,runtimeGate:()=>active});
  assert.deepEqual(await tick(),{status:"disabled",completed:0});assert.deepEqual(f.calls,[]);
  active=true;assert.deepEqual(await tick(),{status:"idle",completed:0});
  active=false;assert.deepEqual(await tick(),{status:"disabled",completed:0});
  assert.deepEqual(f.calls,["claim_account_deletion_worker"]);
 }finally{keys.forEach((k,i)=>prior[i]===undefined?delete process.env[k]:process.env[k]=prior[i]);}
});

test("composed Step8 checks both Native2 assets before Arena, Reel or any erasure",async()=>{
 const names=[...keys,"ACCOUNT_DELETION_ARENA_ERASURE_ENABLED","ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED"];
 const previous=names.map(k=>process.env[k]);
 const {deletionSteps}=await import("../lib/server/account-deletion-orchestrator.ts");
 const requestId="11111111-1111-4111-8111-111111111111",ownerId="22222222-2222-4222-8222-222222222222",fence="33333333-3333-4333-8333-333333333333";
 try{
  names.forEach(k=>process.env[k]="true");
  for(const held of ["nonempty","unknown","denied","stale"]){
   const f=fixture();let lost=false;
   const admin={
    rpc:async(name,args)=>{
     f.calls.push(name);
     if(name==="claim_account_deletion_worker")return {data:[{request_id:requestId,owner_id:ownerId,fence,policy_version:f.scope.policyVersion,completed:deletionSteps.slice(0,7)}],error:null};
     return {data:true,error:null};
    },
    from(table){f.calls.push("head:"+table);return {select(column,options){assert.equal(column,"owner_id");assert.deepEqual(options,{count:"exact",head:true});return {eq:async(field,id)=>{
     assert.equal(field,"owner_id");assert.equal(id,ownerId);
     if(table==="native2_highlight_assets")return {count:0,error:null};
     if(held==="stale")lost=true;
     return {count:held==="nonempty"?1:held==="unknown"?null:0,error:held==="denied"?{code:"42501"}:null};
    }};}};}
   };
   const tick=composePublicLaunchDeletionWorker(admin,{...f.scope,guards:{...f.scope.guards,assertLease:async()=>{if(lost)throw Error("lease lost");},assertFrozen:async()=>{if(lost)throw Error("lease lost");}}},{enabled:true});
   assert.ok(["retry","error"].includes((await tick()).status),held);
   assert.deepEqual(f.calls.filter(name=>name.startsWith("head:")),["head:native2_highlight_assets","head:native2_verification_video_assets"]);
   assert.ok(!f.calls.some(name=>/^(erase_|scrub_|retain_|checkpoint_|complete_)/.test(name)),held);
  }
 }finally{names.forEach((k,i)=>previous[i]===undefined?delete process.env[k]:process.env[k]=previous[i]);}
});

test("ordinary Step6 uses only fenced boolean absence, never reads provider keys or acknowledgement envelopes",async()=>{
 const names=[...keys,"ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED","ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED","ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED","ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED",
  "ACCOUNT_DELETION_ARENA_ERASURE_ENABLED","ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED","ACCOUNT_DELETION_APPLE_REMOTE_ENABLED","ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED"];
 const prior=names.map(k=>process.env[k]);
 const {deletionSteps}=await import("../lib/server/account-deletion-orchestrator.ts");
 const requestId="11111111-1111-4111-8111-111111111111",ownerId="22222222-2222-4222-8222-222222222222",fence="33333333-3333-4333-8333-333333333333";
 try{
  names.forEach(k=>process.env[k]="true");
  process.env.ACCOUNT_DELETION_ARENA_ERASURE_ENABLED="false";
  process.env.ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED="false";
  process.env.ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED="false";
  for(const absent of [false,true]){
   const f=fixture(), calls=f.calls, checkpoints=[];
   let credentialReads=0;
   const scope={...f.scope,guards:{...f.scope.guards,assertLease:async()=>{},assertFrozen:async()=>{}},
     apple:{get encryptionKey(){credentialReads++;throw Error("unexpected key");},get config(){credentialReads++;throw Error("unexpected config");}}};
   const admin={rpc:async(name,args)=>{
    calls.push(name);
    if(name==="claim_account_deletion_worker")return {error:null,data:[{request_id:requestId,owner_id:ownerId,fence,policy_version:scope.policyVersion,completed:deletionSteps.slice(0,5)}]};
    if(name==="deletion_ordinary_apple_absence_guard"){
     assert.deepEqual(args,{p_request:requestId,p_owner:ownerId,p_fence:fence,p_policy:scope.policyVersion,p_step6:true});
     return {error:null,data:absent};
    }
    if(name==="checkpoint_account_deletion_worker"){
     checkpoints.push(args);return {error:null,data:true};
    }
    if(name==="prepare_approved_deletion_reels")return {error:null,data:{ok:false}}; // stop after Step6
    return {error:null,data:true};
   }};
   const tick=composePublicLaunchDeletionWorker(admin,scope,{enabled:true,allowReviewedCatalogRevocation:true});
   assert.deepEqual(await tick(),{status:"retry",completed:0});
   assert.equal(credentialReads,0);
   assert.ok(calls.includes("deletion_ordinary_apple_absence_guard"));
   assert.ok(!calls.includes("list_account_deletion_apple_revocations")&&!calls.includes("ack_account_deletion_apple_revocation"));
   assert.deepEqual(checkpoints,absent?[{p_request:requestId,p_owner:ownerId,p_fence:fence,p_step:"revoke_apple_authorizations",p_receipt:"apple_revocations_verified"}]:[]);
   assert.throws(()=>composePublicLaunchDeletionWorker(admin,{...scope,appleRemote:{}},{enabled:true,allowReviewedCatalogRevocation:true}),/cannot use remote transport/);
  }
 }finally{names.forEach((k,i)=>prior[i]===undefined?delete process.env[k]:process.env[k]=prior[i]);}
});
