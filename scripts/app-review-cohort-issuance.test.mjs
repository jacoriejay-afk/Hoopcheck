import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as crypto from "node:crypto";
import ts from "typescript";
function compile(path, imports=()=>{throw Error("unexpected import")}) {
  const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const out={exports:{}};new Function("require","exports","module",code)(imports,out.exports,out);return out.exports;
}
const core=compile("../lib/auth/apple-review-context.ts");
const proofs=compile("../lib/server/apple/review-cohort-proof.ts",name=>{assert.equal(name,"node:crypto");return crypto;});
const enrollment=compile("../lib/server/apple/review-admission.ts",name=>name==="../../auth/apple-review-context"?core:name==="./review-cohort-proof"?proofs:name==="node:crypto"?crypto:(()=>{throw Error(name)})());
const authCore=compile("../lib/auth/mfa-core.ts");
const owner="11111111-1111-4111-8111-111111111111",session="22222222-2222-4222-8222-222222222222",other="33333333-3333-4333-8333-333333333333";
const now=Date.now(),api="https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app",url=api+"/api/mobile/review/cohort";
const context=core.createAppleReviewContext({enabled:true,database:core.REVIEW_SUPABASE_ORIGIN,api,approvedApi:api});
const env={HOOPCHECK_APP_REVIEW_BILLING_ENABLED:"true",HOOPCHECK_APP_REVIEW_ACCOUNT_ID:owner,HOOPCHECK_APP_REVIEW_EXPIRES_AT:new Date(now+3600000).toISOString(),
  HOOPCHECK_APP_REVIEW_API_ORIGIN_MODE:"vercel-generated-deployment-v1",VERCEL_PROJECT_ID:"prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz",VERCEL_DEPLOYMENT_ID:"dpl_UnitImmutableFixture123456",VERCEL_URL:new URL(api).hostname,APPLE_IAP_ENABLED:"true",APPLE_IAP_ENVIRONMENT:"Sandbox",
  VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:context.database,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",
  HOOPCHECK_APP_REVIEW_COHORT_READY:"true",HOOPCHECK_APP_REVIEW_COHORT_GENERATION:"fixture-generation-001",HOOPCHECK_APP_REVIEW_COHORT_HMAC_KEY:Buffer.alloc(32,7).toString("base64"),HOOPCHECK_APP_REVIEW_PUBLIC_KEY_SHA256:crypto.createHash("sha256").update("sb_publishable_fixture").digest("hex")};
const jwt=(override={})=>"fixture."+Buffer.from(JSON.stringify({iss:context.issuer,sub:owner,session_id:session,role:"authenticated",aud:"authenticated",is_anonymous:false,aal:"aal1",exp:Math.floor(now/1000)+600,iat:Math.floor(now/1000)-1,...override})).toString("base64url")+".fixture";
test("actual endpoint is default-dark and requires the exact signed ordinary Test session, not a provider or service role",async()=>{
  const before=Object.fromEntries([...Object.keys(env),"VERCEL_TARGET_ENV"].map(k=>[k,process.env[k]]));
  Object.assign(process.env,env);
  let calls=[],active=true,role=null,verified=true,verifiedOwner=owner,email=true,anonymous=false,revokeDuringRead=false,mfa=false,bind=true,lease=true,revokeDuringLease=false,leaseArgs=[];
  const route=compile("../app/api/mobile/review/cohort/route.ts",name=>({
    "@supabase/supabase-js":{createClient:(host,key)=>{calls.push(["client",host,key]);return {auth:{getUser:async token=>{calls.push("auth");return{data:{user:verified?{id:verifiedOwner,email_confirmed_at:email?"confirmed":null,is_anonymous:anonymous,factors:mfa?[{id:other,status:"verified",factor_type:"totp"}]:[]}:null},error:null}}},rpc:async (name,args)=>{calls.push(name);if(revokeDuringRead||revokeDuringLease&&name==="app_review_has_session_lease")process.env.HOOPCHECK_APP_REVIEW_COHORT_GENERATION="fixture-generation-002";if(name==="app_review_bind_session_lease"||name==="app_review_has_session_lease")leaseArgs.push([name,args]);return{data:name==="confirm_active_account_session"?active:name==="app_review_bind_session_lease"?bind:name==="app_review_has_session_lease"?lease:role,error:null}}}}},
    "../../../../../lib/auth/mfa-core":authCore,"../../../../../lib/auth/apple-review-context":core,
    "../../../../../lib/server/apple/review-admission":enrollment,"../../../../../lib/server/apple/review-cohort-proof":proofs
  })[name]??(()=>{throw Error(name)})());
  const req=(token=jwt(),target=url,body)=>new Request(target,{method:"POST",headers:{Authorization:"Bearer "+token},...(body?{body}:{})});
  try {
    for(const changed of [{HOOPCHECK_APP_REVIEW_COHORT_READY:"false"},{VERCEL_ENV:"production"},{HOOPCHECK_APP_REVIEW_COHORT_HMAC_KEY:"invalid"},{APPLE_IAP_ENVIRONMENT:"Production"},{NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_foreign"},{HOOPCHECK_APP_REVIEW_PUBLIC_KEY_SHA256:"0".repeat(64)}]){
      Object.assign(process.env,changed);calls=[];assert.equal((await route.POST(req())).status,403);assert.deepEqual(calls,[]);Object.assign(process.env,env);
    }
    for(const bad of [req(jwt({sub:other})),req(jwt({client_id:null})),req(jwt({client_id:"oauth-fixture"})),req(jwt({iss:core.PRODUCTION_SUPABASE_ORIGIN+"/auth/v1"})),req(jwt(),url+"?owner="+other),req(jwt(),"https://hoopcheck.online/api/mobile/review/cohort"),req(jwt(),url,"{}")]){
      calls=[];assert.equal((await route.POST(bad)).status,403);assert.deepEqual(calls,[]);
    }
    for(const alter of [()=>active=false,()=>role="admin",()=>verified=false,()=>verifiedOwner=other,()=>email=false,()=>anonymous=true,()=>mfa=true,()=>revokeDuringRead=true]){
      active=true;role=null;verified=true;verifiedOwner=owner;email=true;anonymous=false;revokeDuringRead=false;mfa=false;Object.assign(process.env,env);alter();calls=[];
      assert.equal((await route.POST(req())).status,403);
      assert.deepEqual(calls[0],["client",context.database,"sb_publishable_fixture"]);
    }
    active=true;role=null;verified=true;verifiedOwner=owner;email=true;anonymous=false;revokeDuringRead=false;mfa=false;Object.assign(process.env,env);calls=[];
    for(const alter of [()=>bind=false,()=>lease=false,()=>revokeDuringLease=true]){
      bind=true;lease=true;revokeDuringLease=false;Object.assign(process.env,env);calls=[];alter();
      assert.equal((await route.POST(req())).status,403);
      assert.ok(calls.includes("app_review_bind_session_lease"));
    }
    bind=true;lease=true;revokeDuringLease=false;Object.assign(process.env,env);calls=[];leaseArgs=[];
    const res=await route.POST(req());assert.equal(res.status,200);assert.equal(res.headers.get("Cache-Control"),"private, no-store");
    const body=await res.json();assert.equal(body.owner,owner);assert.equal(body.session,session);
    const a=enrollment.reviewAdmission(env);
    const anchor=core.readReviewSession(context,jwt());
    assert.doesNotThrow(()=>enrollment.requireReviewRequestProof(a,new Request(api+"/api/membership",{headers:{"x-hoopcheck-review-cohort":body.proof}}),anchor,env));
    assert.deepEqual(calls,[["client",context.database,"sb_publishable_fixture"],"auth","confirm_active_account_session","get_current_user_admin_role","app_review_bind_session_lease","app_review_has_session_lease"]);
    const verifiedProof=proofs.verifyReviewCohort(enrollment.reviewCohortFor(a,env),anchor,body.proof);
    assert.deepEqual(leaseArgs,[["app_review_bind_session_lease",{p_proof:body.proof}],["app_review_has_session_lease",{p_generation:env.HOOPCHECK_APP_REVIEW_COHORT_GENERATION,p_expires_at_ms:verifiedProof.expiresAt}]]);
  }finally{for(const[k,v]of Object.entries(before))v===undefined?delete process.env[k]:process.env[k]=v;}
});
