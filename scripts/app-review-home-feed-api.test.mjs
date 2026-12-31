// Disconnected exact route/guard contract only. No real authentication,
// database connection, provider, deployment or hosted qualification.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
import * as crypto from "node:crypto";
import ts from "typescript";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const require=createRequire(import.meta.url);
function compile(path,imports){
 const out={exports:{}};
 const js=ts.transpileModule(readFileSync(resolve(root,path),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","exports","module",js)(imports,out.exports,out);return out.exports;
}
const core=compile("lib/auth/apple-review-context.ts",require);
const proof=compile("lib/server/apple/review-cohort-proof.ts",n=>n==="node:crypto"?crypto:require(n));
const admission=compile("lib/server/apple/review-admission.ts",n=>n==="../../auth/apple-review-context"?core:n==="./review-cohort-proof"?proof:require(n));
const api="https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app",db=core.REVIEW_SUPABASE_ORIGIN;
const owner="11111111-1111-4111-8111-111111111111",session="22222222-2222-4222-8222-222222222222",peer="33333333-3333-4333-8333-333333333333",post="44444444-4444-4444-8444-444444444444";
const now=Date.now();
const context=core.createAppleReviewContext({enabled:true,database:db,api,approvedApi:api});
const tok="fixture."+Buffer.from(JSON.stringify({iss:context.issuer,aud:"authenticated",role:"authenticated",is_anonymous:false,sub:owner,session_id:session,exp:Math.floor(now/1000)+3600,iat:Math.floor(now/1000)-1,aal:"aal1"})).toString("base64url")+".fixture";
const pub="sb_publishable_fixture",svc="sb_secret_fixture",sha=v=>crypto.createHash("sha256").update(v).digest("hex");
const env={HOOPCHECK_APP_REVIEW_BILLING_ENABLED:"true",HOOPCHECK_APP_REVIEW_ACCOUNT_ID:owner,HOOPCHECK_APP_REVIEW_EXPIRES_AT:new Date(now+3600000).toISOString(),
 HOOPCHECK_APP_REVIEW_API_ORIGIN_MODE:"vercel-generated-deployment-v1",VERCEL_PROJECT_ID:"prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz",VERCEL_DEPLOYMENT_ID:"dpl_UnitImmutableFixture123456",VERCEL_URL:new URL(api).hostname,NEXT_PUBLIC_SUPABASE_URL:db,APPLE_IAP_ENABLED:"true",APPLE_IAP_ENVIRONMENT:"Sandbox",
 VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"preview",HOOPCHECK_APP_REVIEW_COHORT_READY:"true",HOOPCHECK_APP_REVIEW_COHORT_GENERATION:"fixture-generation-001",
 HOOPCHECK_APP_REVIEW_COHORT_HMAC_KEY:Buffer.alloc(32,7).toString("base64"),NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:pub,SUPABASE_SERVICE_ROLE_KEY:svc,HOOPCHECK_APP_REVIEW_PUBLIC_KEY_SHA256:sha(pub),HOOPCHECK_APP_REVIEW_SERVICE_KEY_SHA256:sha(svc),
 HOOPCHECK_APP_REVIEW_HOME_FEED_ENABLED:"true",HOOPCHECK_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256:"a".repeat(64)};
const c=admission.reviewAdmission(env,now),cohort=proof.issueVerifiedReviewCohort(admission.reviewCohortFor(c,env),core.readReviewSession(context,tok,now),now);
const payload={club:null,post:{id:post,author_id:peer,body:"Synthetic post",created_at:new Date(now).toISOString(),expires_at:null,display_name:"Synthetic Peer"}};
test("exact protected Home/Feed route reads only signed scalar; origin, credential, lease, staff, input and data drift deny",async()=>{
 const calls=[];let lease=true,staff=false,data=payload;
 const handler=compile("app/api/mobile/review/home-feed/route.ts",n=>({
  "@supabase/supabase-js":{createClient:(url,key,opts)=>{assert.equal(url,db);assert.equal(key,pub);assert.equal(opts.global.headers.Authorization,"Bearer "+tok);calls.push("client");
   return {auth:{getUser:async t=>{assert.equal(t,tok);calls.push("auth");return {error:null,data:{user:{id:owner,email_confirmed_at:new Date(now).toISOString(),is_anonymous:false}}};}},
   rpc:async (name,args)=>{calls.push(name);if(name==="confirm_active_account_session")return {data:true};
    if(name==="get_current_user_admin_role")return {data:staff?"admin":null};
    if(name==="app_review_has_session_lease")return {data:lease};
    if(name==="app_review_home_text_feed_read"){assert.deepEqual(args,{});return {data};}throw Error("unexpected RPC");}};}},
  "../../../../../lib/auth/mfa-core":{assuranceForVerifiedUser:()=>({required:false})},
  "../../../../../lib/server/apple/review-admission":admission,
 })[n]??require(n));
 const before=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 const headers={authorization:"Bearer "+tok,"x-hoopcheck-review-cohort":cohort},path=api+"/api/mobile/review/home-feed";
 const request=(url=path,extra={})=>new Request(url,{method:"POST",headers,...extra});
 try{
  let res=await handler.POST(request());assert.equal(res.status,200);assert.deepEqual(await res.json(),payload);
  assert.deepEqual(calls,["client","auth","confirm_active_account_session","get_current_user_admin_role","app_review_has_session_lease","app_review_home_text_feed_read","app_review_has_session_lease"]);
  calls.length=0;
  for(const [k,v] of [["HOOPCHECK_APP_REVIEW_HOME_FEED_ENABLED","false"],["HOOPCHECK_APP_REVIEW_APPROVED_API_ORIGIN","https://wrong-origin.vercel.app"],["HOOPCHECK_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256",""],["SUPABASE_SERVICE_ROLE_KEY","sb_secret_other"],["VERCEL_ENV","production"]]){
   process.env[k]=v;assert.equal((await handler.POST(request())).status,403);process.env[k]=env[k];
  }
  for(const req of [request(path+"?owner=other"),request(path,{body:"{}"}),request("https://wrong-origin.vercel.app/api/mobile/review/home-feed")])assert.equal((await handler.POST(req)).status,403);
  assert.deepEqual(calls,[]);
  staff=true;assert.equal((await handler.POST(request())).status,403);assert.ok(!calls.includes("app_review_home_text_feed_read"));staff=false;calls.length=0;
  lease=false;assert.equal((await handler.POST(request())).status,403);assert.ok(!calls.includes("app_review_home_text_feed_read"));lease=true;calls.length=0;
  data={...payload,unapproved:"fixture"};assert.equal((await handler.POST(request())).status,403);
 }finally{for(const [k,v] of Object.entries(before))v===undefined?delete process.env[k]:process.env[k]=v;}
});
