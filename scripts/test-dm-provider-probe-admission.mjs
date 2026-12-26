import assert from "node:assert/strict";import {test} from "node:test";
import {createDmProviderProbeAdmission as create} from "../lib/server/dm-provider-probe-admission-review-only.mjs";
const t=1766750400000,u=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),A="2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20";
const scope=()=>({project_ref:"oibsppyngtbfaitlxlvl",origin:"https://oibsppyngtbfaitlxlvl.supabase.co",bucket:"hoopcheck-dm-version-proof",path:u(1)+"/"+u(3)+"/tiny.png",owner_id:u(1),session_id:u(2),approval_id:u(3),window_id:u(4),run_id:"51999999",revision:"a".repeat(40),not_before_ms:t-10,expires_ms:t+60000,initial_sha256:A,replacement_sha256:"b".repeat(64),initial_size:69,replacement_size:69,provider_capability:"storage-v1-authenticated-versionId-info-get",max_writes:2,max_cost_usd:0,replacement_authorized:true,cleanup_authorized:true});
const proof=s=>({scope:{...s},decision:"consumed",receipt_id:u(5),consumed_at_ms:t,synthetic_owner:true,active_owner_id:s.owner_id,active_session_id:s.session_id,exclusive_window_id:s.window_id,window_exclusive:true,bucket_public:false,bucket_versioning:"DISABLED",catalog_all_versions_absent:true,provider_contract_reviewed:true,max_cost_usd:0});
const setup=(opts={})=>create({enabled:true,operatorScope:scope(),now:()=>t,consumeVerifiedApproval:async s=>proof(s),...opts});
test("default deny",()=>{assert.equal(create(),null);assert.equal(create({operatorScope:scope(),consumeVerifiedApproval:async()=>null}),null)});
test("wrong origin/project, actual DM, path, approval, session, hash, write budget, intent or capability deny before callback",async()=>{
 for(const patch of [{project_ref:"production"},{origin:"https://evil.invalid"},{bucket:"hoop-dm-media"},{path:"../tiny.png"},{owner_id:u(7)},{session_id:u(8)},{approval_id:u(9)},{window_id:u(7)},{revision:"b".repeat(40)},{expires_ms:t},{initial_sha256:"c".repeat(64)},{replacement_sha256:A},{replacement_sha256:"c".repeat(64)},{replacement_size:70},{max_writes:3},{max_cost_usd:1},{provider_capability:"arbitrary"},{replacement_authorized:false},{cleanup_authorized:false},{provider_url:"https://evil.invalid"}]){
 let calls=0;const admit=setup({consumeVerifiedApproval:async s=>{calls++;return proof(s)}});assert.equal(await admit({...scope(),...patch}),null);assert.equal(calls,0);
 }
});
test("matched one-use approval returns immutable non-acceptance scope",async()=>{
 let calls=0;const pinned=scope(),admit=setup({operatorScope:pinned,consumeVerifiedApproval:async s=>{calls++;return proof(s)}});pinned.bucket="hoop-dm-media";
 const r=await admit(scope());assert.equal(r.scope.bucket,"hoopcheck-dm-version-proof");assert.equal(Object.isFrozen(r.scope),true);assert.equal(r.provider_acceptance_proven,false);assert.equal(r.provider_absence_recheck_required,true);assert.equal(await admit(scope()),null);assert.equal(calls,1);
});
test("uncertain/unconsumed/non-synthetic/foreign or nonempty/public/versioned approval fails permanently",async()=>{
 for(const p of [{decision:"prepared"},{synthetic_owner:false},{active_owner_id:u(9)},{active_session_id:u(9)},{window_exclusive:false},{exclusive_window_id:u(9)},{bucket_public:true},{bucket_versioning:"ENABLED"},{catalog_all_versions_absent:false},{provider_contract_reviewed:false},{max_cost_usd:1},{scope:{...scope(),replacement_sha256:"c".repeat(64)}}]){
 let calls=0;const admit=setup({consumeVerifiedApproval:async s=>{calls++;return {...proof(s),...p}}});assert.equal(await admit(scope()),null);assert.equal(await admit(scope()),null);assert.equal(calls,1);
 }
});
test("concurrent attempts, callback errors and expiry during consume remain held",async()=>{
 let resolve,calls=0;const admit=setup({consumeVerifiedApproval:()=>{calls++;return new Promise(r=>resolve=r)}});const f=admit(scope());assert.equal(await admit(scope()),null);resolve(null);assert.equal(await f,null);assert.equal(calls,1);
 const failed=setup({consumeVerifiedApproval:async()=>{throw Error("ambiguous")}});assert.equal(await failed(scope()),null);
 let now=t;const expired=setup({now:()=>now,consumeVerifiedApproval:async s=>{now=s.expires_ms;return proof(s)}});assert.equal(await expired(scope()),null);
});
