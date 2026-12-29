import assert from "node:assert/strict";
import {test} from "node:test";
import {createPrivateDeletionScheduler} from "../lib/server/account-deletion-private-scheduler.ts";
const policy="reviewed-fixture-v1";
const ref="abcdefghijklmnopqrst";
const url="https://"+ref+".supabase.co";
const full={
 ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED:"true",
 ACCOUNT_DELETION_WORKER_ENABLED:"true",
 ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED:"true",
 ACCOUNT_DELETION_EXPECTED_PROJECT_REF:ref,
 ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:"fixture-private-binding",
 ACCOUNT_DELETION_APPROVED_POLICY_VERSION:policy,
 NEXT_PUBLIC_SUPABASE_URL:url,
};
const idle={status:"idle",completed:0};
test("unapproved or mismatched worker bindings register nothing",async()=>{
 let registrations=0;let env={};
 const tick=createPrivateDeletionScheduler(policy,()=>{registrations++;return async()=>idle;},()=>env);
 assert.deepEqual(await tick(),{status:"disabled",completed:0});
 for(const conf of [{ACCOUNT_DELETION_APPROVED_POLICY_VERSION:"other"},{NEXT_PUBLIC_SUPABASE_URL:url+".invalid"},{ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:""},{ACCOUNT_DELETION_EXPECTED_PROJECT_REF:"bad"}]){
  env={...full,...conf};assert.deepEqual(await tick(),{status:"error",completed:0});
 }
 assert.equal(registrations,0);
});
test("same project private requests use the native redirect and credential guard; kill switch blocks later requests",async()=>{
 let env={...full},requests=0;
 const tick=createPrivateDeletionScheduler(policy,b=>async()=>{
  assert.equal(b.url,url);assert.equal(b.policyVersion,policy);
  assert.throws(()=>b.databaseFetch("https://other.invalid/rest/v1/rpc"));
  await b.databaseFetch(url+"/rest/v1/rpc/claim",{redirect:"follow",credentials:"include"});
  env={...env,ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED:"false"};
  assert.equal(b.stillEnabled(),false);
  assert.throws(()=>b.databaseFetch(url+"/rest/v1/rpc/checkpoint"));
  return idle;
 },()=>env,async(input,init)=>{
  requests++;assert.equal(String(input),url+"/rest/v1/rpc/claim");
  assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");assert.equal(init.cache,"no-store");assert.ok(init.signal instanceof AbortSignal);
  return new Response(null);
 });
 assert.deepEqual(await tick(),idle);assert.equal(requests,1);
 assert.deepEqual(await tick(),{status:"disabled",completed:0});
});
test("only one invocation runs and provider or registration errors are not exposed",async()=>{
 let finish;
 const tick=createPrivateDeletionScheduler(policy,()=>()=>new Promise(resolve=>{finish=resolve;}),()=>full);
 const first=tick();
 assert.deepEqual(await tick(),{status:"busy",completed:0});finish(idle);assert.deepEqual(await first,idle);
 const broken=createPrivateDeletionScheduler(policy,()=>{throw Error("fixture-private-error");},()=>full);
 assert.deepEqual(await broken(),{status:"error",completed:0});
 assert.deepEqual(await tick(AbortSignal.abort()),{status:"aborted",completed:0});
});


test("remote preflight-only mode cannot register; changing pinned deployment or effect switch blocks later database requests",async()=>{
 let registrations=0,calls=0,env={...full,ACCOUNT_DELETION_APPLE_REMOTE_ENABLED:"true",ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED:"false",ACCOUNT_DELETION_APPLE_REMOTE_DEPLOYMENT_ID:"dpl_fixture"};
 const tick=createPrivateDeletionScheduler(policy,b=>{registrations++;return async()=>{await b.databaseFetch(url+"/rest/v1/rpc/claim");env={...env,ACCOUNT_DELETION_APPLE_REMOTE_DEPLOYMENT_ID:"dpl_other"};assert.equal(b.stillEnabled(),false);assert.throws(()=>b.databaseFetch(url+"/rest/v1/rpc/checkpoint"));return idle;}},()=>env,async()=>{calls++;return new Response(null)});
 assert.deepEqual(await tick(),{status:"error",completed:0});assert.equal(registrations,0);assert.equal(calls,0);env={...env,ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED:"true"};assert.deepEqual(await tick(),idle);assert.equal(registrations,1);assert.equal(calls,1);
});

test("ordinary scheduler binding allows only dormant Apple transport and stops on mode drift",async()=>{
 const ordinaryRef="ucbdceaieyenljcwlhnj",ordinaryUrl="https://"+ordinaryRef+".supabase.co",ordinaryPolicy="hoopcheck-deletion-v1-owner-approved";
 const exact={...full,ACCOUNT_DELETION_EXPECTED_PROJECT_REF:ordinaryRef,NEXT_PUBLIC_SUPABASE_URL:ordinaryUrl,
  ACCOUNT_DELETION_APPROVED_POLICY_VERSION:ordinaryPolicy,ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED:"true",
  ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED:"true",ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED:"true",
  ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED:"true",ACCOUNT_DELETION_APPLE_REMOTE_ENABLED:"true",
  ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED:"false"};
 let env={...exact},registrations=0,calls=0;
 const tick=createPrivateDeletionScheduler(ordinaryPolicy,b=>{registrations++;return async()=>{
  await b.databaseFetch(ordinaryUrl+"/rest/v1/rpc/claim");
  env={...env,ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED:"true"};
  assert.equal(b.stillEnabled(),false);
  assert.throws(()=>b.databaseFetch(ordinaryUrl+"/rest/v1/rpc/checkpoint"));
  return idle;
 }},()=>env,async()=>{calls++;return new Response(null)},{ordinaryAppleAbsenceOnly:true});
 for(const drift of [{ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED:"true"},{ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED:"false"},{ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED:"false"}]){
  env={...exact,...drift};assert.deepEqual(await tick(),{status:"error",completed:0});
 }
 assert.equal(registrations,0);assert.equal(calls,0);
 env={...exact};
 const unregistered=createPrivateDeletionScheduler(ordinaryPolicy,()=>{throw Error("unexpected registration");},()=>env);
 assert.deepEqual(await unregistered(),{status:"error",completed:0});
 assert.deepEqual(await tick(),idle);assert.equal(registrations,1);assert.equal(calls,1);
});
