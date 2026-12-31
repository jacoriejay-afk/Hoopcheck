import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as crypto from "node:crypto";
import ts from "typescript";
function compile(path,imports=()=>{throw Error("unexpected import")}){
 const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const out={exports:{}};new Function("require","exports","module",code)(imports,out.exports,out);return out.exports;
}
const core=compile("../lib/auth/apple-review-context.ts");
const proofs=compile("../lib/server/apple/review-cohort-proof.ts",name=>{assert.equal(name,"node:crypto");return crypto});
const admission=compile("../lib/server/apple/review-admission.ts",name=>({"../../auth/apple-review-context":core,"./review-cohort-proof":proofs,"node:crypto":crypto})[name]??(()=>{throw Error(name)})());
const broker=compile("../lib/server/apple/review-operation.ts",name=>({"server-only":{},"./review-admission":admission,"node:crypto":crypto})[name]??(()=>{throw Error(name)})());
const owner="11111111-1111-4111-8111-111111111111",session="22222222-2222-4222-8222-222222222222";
test("actual server operation broker sends only signed-client, exact domain-separated one-use payloads; no fallback",async()=>{
 const now=Date.now(),api="https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app";
 const context=core.createAppleReviewContext({enabled:true,database:core.REVIEW_SUPABASE_ORIGIN,api,approvedApi:api});
 const env={HOOPCHECK_APP_REVIEW_BILLING_ENABLED:"true",HOOPCHECK_APP_REVIEW_ACCOUNT_ID:owner,HOOPCHECK_APP_REVIEW_EXPIRES_AT:new Date(now+3600000).toISOString(),HOOPCHECK_APP_REVIEW_API_ORIGIN_MODE:"vercel-generated-deployment-v1",VERCEL_PROJECT_ID:"prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz",VERCEL_DEPLOYMENT_ID:"dpl_UnitImmutableFixture123456",VERCEL_URL:new URL(api).hostname,APPLE_IAP_ENABLED:"true",APPLE_IAP_ENVIRONMENT:"Sandbox",VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:context.database,HOOPCHECK_APP_REVIEW_COHORT_READY:"true",HOOPCHECK_APP_REVIEW_COHORT_GENERATION:"fixture-generation-001",HOOPCHECK_APP_REVIEW_COHORT_HMAC_KEY:Buffer.alloc(32,7).toString("base64")};
 const old=Object.fromEntries([...Object.keys(env),"VERCEL_TARGET_ENV"].map(k=>[k,process.env[k]]));
 try{
 Object.assign(process.env,env);
 const a=admission.reviewAdmission(env),c=admission.reviewCohortFor(a,env),anchor={owner,session,expiresAt:now+600000};
 const proof=proofs.issueVerifiedReviewCohort(c,anchor,now),req=new Request(api+"/api/mobile/purchases/sync",{headers:{"x-hoopcheck-review-cohort":proof}});
 let calls=[],denyBegin=false,denyCommit=false,rotate=false;
 const scoped={rpc:async(name,args)=>{calls.push([name,args]);if(rotate)process.env.HOOPCHECK_APP_REVIEW_COHORT_GENERATION="fixture-generation-002";return {error:null,data:name==="app_review_begin_apple_operation"?!denyBegin:name==="app_review_commit_apple_operation"?denyCommit?null:{acknowledged:true}:true}}};
 const writer=broker.reviewWrites(scoped,a,req,anchor);
 assert.equal(broker.requireReviewWriter(writer),writer);assert.throws(()=>broker.requireReviewWriter(undefined));
 const ticket=await writer.begin("record");
 assert.equal(calls[0][0],"app_review_begin_apple_operation");assert.deepEqual(calls[0][1],{p_ticket:ticket.id,p_operation:"record",p_generation:c.generation,p_expires_at_ms:now+300000});
 const receipt={p_user:owner,p_environment:"Sandbox",p_original:"fixture"};
 assert.deepEqual(await writer.commit(ticket,receipt),{acknowledged:true});
 const [,args]=calls[1];
 assert.equal(calls[1][0],"app_review_commit_apple_operation");assert.deepEqual(JSON.parse(args.p_payload),[1,ticket.id,owner,session,c.generation,now+300000,"record",receipt]);
 assert.equal(args.p_mac,crypto.createHmac("sha256",c.key).update("hoopcheck/apple-review/operation/v1\0").update(args.p_payload).digest("hex"));
 await assert.rejects(writer.commit(ticket,receipt));assert.equal(calls.length,2);
 await assert.rejects(writer.commit({...ticket},receipt));assert.equal(calls.length,2);
 denyBegin=true;await assert.rejects(writer.begin("intent"));denyBegin=false;
 const failing=await writer.begin("record");denyCommit=true;await assert.rejects(writer.commit(failing,receipt));denyCommit=false;
 const stale=await writer.begin("record");process.env.HOOPCHECK_APP_REVIEW_COHORT_GENERATION="fixture-generation-002";
 const n=calls.length;await assert.rejects(writer.commit(stale,receipt));assert.equal(calls.length,n);Object.assign(process.env,env);
 rotate=true;await assert.rejects(writer.begin("record"));rotate=false;Object.assign(process.env,env);
 await writer.verify();assert.equal(calls.at(-1)[0],"app_review_has_session_lease");
 for(const k of Object.keys(env))delete process.env[k];
 assert.equal(broker.requireReviewWriter(undefined),undefined);assert.throws(()=>broker.requireReviewWriter(writer));
 }finally{for(const[k,v]of Object.entries(old))v===undefined?delete process.env[k]:process.env[k]=v;}
});
