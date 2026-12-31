import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, existsSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { resolve, join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as crypto from "node:crypto";
import ts from "typescript";
import { materialize, routes, wrapperSource, nextConfigSource } from "../ops/apple-review-api-only/materialize.mjs";
const require=createRequire(import.meta.url);
const {NextRequest,NextResponse}=require("next/server");
const {unstable_doesMiddlewareMatch}=require("next/experimental/testing/server");
const ownRoot=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const sourceRoot=resolve(process.env.HOOPCHECK_REVIEW_FIXTURE_SOURCE??ownRoot);
function compile(path, imports, root=sourceRoot) {
  const src=path.startsWith("INLINE:")?path.slice(7):readFileSync(resolve(root,path),"utf8");
  const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const out={exports:{}};new Function("require","exports","module",js)(imports,out.exports,out);return out.exports;
}
const core=compile("lib/auth/apple-review-context.ts",require);
const proof=compile("lib/server/apple/review-cohort-proof.ts",n=>n==="node:crypto"?crypto:require(n));
const admission=compile("lib/server/apple/review-admission.ts",n=>n==="../../auth/apple-review-context"?core:n==="./review-cohort-proof"?proof:require(n));
const gateway=compile("lib/server/apple/review-only-proxy.ts",n=>n==="next/server"?{NextResponse}:n==="./review-admission"?admission:require(n),ownRoot);
const now=Date.now(),api="https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app",db=core.REVIEW_SUPABASE_ORIGIN;
const owner="11111111-1111-4111-8111-111111111111",session="22222222-2222-4222-8222-222222222222";
const context=core.createAppleReviewContext({enabled:true,database:db,api,approvedApi:api});
const token=(over={})=>"fixture."+Buffer.from(JSON.stringify({iss:context.issuer,aud:"authenticated",role:"authenticated",is_anonymous:false,sub:owner,session_id:session,exp:Math.floor(now/1000)+3600,iat:Math.floor(now/1000)-1,aal:"aal1",...over})).toString("base64url")+".fixture";
const env={
  HOOPCHECK_APP_REVIEW_BILLING_ENABLED:"true",HOOPCHECK_APP_REVIEW_ACCOUNT_ID:owner,
  HOOPCHECK_APP_REVIEW_EXPIRES_AT:new Date(now+3600000).toISOString(),
  HOOPCHECK_APP_REVIEW_API_ORIGIN_MODE:"vercel-generated-deployment-v1",VERCEL_PROJECT_ID:"prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz",VERCEL_DEPLOYMENT_ID:"dpl_UnitImmutableFixture123456",VERCEL_URL:new URL(api).hostname,
  NEXT_PUBLIC_SUPABASE_URL:db,APPLE_IAP_ENABLED:"true",APPLE_IAP_ENVIRONMENT:"Sandbox",
  VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"preview",HOOPCHECK_APP_REVIEW_COHORT_READY:"true",
  HOOPCHECK_APP_REVIEW_COHORT_GENERATION:"fixture-generation-001",
  HOOPCHECK_APP_REVIEW_COHORT_HMAC_KEY:Buffer.alloc(32,7).toString("base64"),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",SUPABASE_SERVICE_ROLE_KEY:"sb_secret_fixture",
  HOOPCHECK_APP_REVIEW_PUBLIC_KEY_SHA256:crypto.createHash("sha256").update("sb_publishable_fixture").digest("hex"),
  HOOPCHECK_APP_REVIEW_SERVICE_KEY_SHA256:crypto.createHash("sha256").update("sb_secret_fixture").digest("hex"),
  HOOPCHECK_APP_REVIEW_HOME_FEED_ENABLED:"true",HOOPCHECK_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256:"a".repeat(64),
  HOOPCHECK_APP_REVIEW_CAPTCHA_ENABLED:"true",NEXT_PUBLIC_APP_REVIEW_TURNSTILE_SITE_KEY:"review-fixture",
  NEXT_PUBLIC_AUTH_TURNSTILE_SITE_KEY:"ordinary-fixture",
};
const cohort=proof.issueVerifiedReviewCohort(admission.reviewCohortFor(admission.reviewAdmission(env,now),env),core.readReviewSession(context,token(),now),now);
const signed={authorization:"Bearer "+token(),"x-hoopcheck-review-cohort":cohort};
const allowed=[
 ["/api/mobile/review/cohort","POST"],["/api/mobile/review/home-feed","POST"],["/api/mobile/bootstrap","GET"],["/api/membership","GET"],
 ["/api/mobile/purchases/config","GET"],["/api/mobile/purchases/intent","POST"],["/api/mobile/purchases/sync","POST"],
];
const fixture=()=>{
 let calls=0;return {calls:()=>calls,run:(url,method="GET",headers=signed,config=env)=>gateway.reviewOnlyProxy(new NextRequest(url,{method,headers}),async()=>{calls++;return NextResponse.json({ordinaryGuardReached:true});},config,now)};
};
test("actual dedicated gateway is default-deny regardless of caller and admits exactly seven signed method/origin paths",async()=>{
 const f=fixture();
 for(const config of [{},{HOOPCHECK_APP_REVIEW_BILLING_ENABLED:"false"},{...env,HOOPCHECK_APP_REVIEW_COHORT_READY:"false"},{...env,VERCEL_ENV:"production"},{...env,NEXT_PUBLIC_SUPABASE_URL:core.PRODUCTION_SUPABASE_ORIGIN},{...env,STRIPE_SECRET_KEY:"never-read"},{...env,APPLE_AUTHORIZATION_VAULT_KEY:"never-read"},{...env,MUX_TOKEN_ID:"never-read"}])
   for(const [path,method] of allowed)assert.equal((await f.run(api+path,method,signed,config)).status,403);
 assert.equal(f.calls(),0);
 for(const [path,method] of allowed){
  assert.equal((await f.run(api+path,method)).status,200);
  for(const bad of ["GET","POST","HEAD","OPTIONS","DELETE","PATCH"].filter(x=>x!==method))
    assert.equal((await f.run(api+path,bad)).status,403);
  for(const url of [api+path+"/",api+path+"?x=1","https://wrong.example.com"+path])
    assert.equal((await f.run(url,method)).status,403);
  assert.equal((await f.run(api+path,method,{authorization:"Bearer "+token({iss:"https://foreign.supabase.co/auth/v1"}),"x-hoopcheck-review-cohort":cohort})).status,403);
 }
 assert.equal(f.calls(),7);
 for(const p of ["/","/login","/pricing","/alerts","/privacy","/terms","/teams/fixture","/teams/fixture/review",
 "/api/stripe/webhook","/api/stripe/checkout","/api/apple/notifications","/api/mobile/play/purchases/verify",
 "/api/account/deletion","/api/internal/account-deletion-apple-step6","/api/internal/dm-media-machine-backend",
 "/_next/image","/_next/data/fixture/teams.json","/favicon.ico","/robots.txt","/public/file.js","/unknown.with.dot"]){
  const res=await f.run(api+p);assert.equal(res.status,403,p);assert.match(res.headers.get("cache-control"),/no-store/);
 }
 assert.equal(f.calls(),7);
});
test("Home/Feed gateway requires dedicated Preview, exact origin approval, no body or alternate credentials",async()=>{
 const f=fixture(),path="/api/mobile/review/home-feed";
 assert.equal((await f.run(api+path,"POST")).status,200);
 for(const cfg of [{...env,HOOPCHECK_APP_REVIEW_HOME_FEED_ENABLED:"false"},{...env,HOOPCHECK_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256:undefined},{...env,HOOPCHECK_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256:"0".repeat(64)},{...env,VERCEL_ENV:undefined},{...env,VERCEL_TARGET_ENV:undefined},{...env,HOOPCHECK_APP_REVIEW_APPROVED_API_ORIGIN:api+"/"},{...env,SUPABASE_SERVICE_ROLE_KEY:"sb_secret_foreign"}])
  assert.equal((await f.run(api+path,"POST",signed,cfg)).status,403);
 for(const headers of [{...signed,cookie:"fixture=x"},{...signed,"x-hoopcheck-dm-oidc":"fixture"},{...signed,"x-hoopcheck-apple-step6-oidc":"fixture"}])
  assert.equal((await f.run(api+path,"POST",headers)).status,403);
 const res=await gateway.reviewOnlyProxy(new NextRequest(api+path,{method:"POST",headers:signed,body:"{}"}),async()=>{throw Error("body must not reach ordinary proxy");},env,now);
 assert.equal(res.status,403);assert.equal(f.calls(),1);
});
test("protected runtime HEAD matches the real preapproval and Test key fingerprints on the exact immutable deployment without any data access",async()=>{
 const f=fixture(),host="hoopcheck-app-review-isolated-unitfinal-hoopcheck.vercel.app",alias="https://hoopcheck-app-review-isolated-preview-hoopcheck.vercel.app",path="/api/mobile/review/home-feed";
 const did="dpl_UnitFinalFixture1234567890",nonce="b".repeat(64),expected="c".repeat(64);
 const cfg={...env,VERCEL_PROJECT_ID:"prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz",VERCEL_DEPLOYMENT_ID:did,VERCEL_URL:host,
  HOOPCHECK_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256:expected,
  // Readiness must not activate data-path switches or require a live lease.
  HOOPCHECK_APP_REVIEW_BILLING_ENABLED:"false",HOOPCHECK_APP_REVIEW_COHORT_READY:"false",HOOPCHECK_APP_REVIEW_HOME_FEED_ENABLED:"false"};
 const headers={"x-hoopcheck-review-runtime-challenge":nonce,"x-hoopcheck-review-runtime-preapproval-sha256":expected,
  "x-hoopcheck-review-runtime-deployment-id":did,"x-hoopcheck-review-runtime-publishable-sha256":env.HOOPCHECK_APP_REVIEW_PUBLIC_KEY_SHA256,
  "x-hoopcheck-review-runtime-service-sha256":env.HOOPCHECK_APP_REVIEW_SERVICE_KEY_SHA256};
 const url="https://"+host+path;
 const ok=await f.run(url,"HEAD",headers,cfg);
 assert.equal(ok.status,204);assert.equal(ok.headers.get("x-hoopcheck-review-runtime-challenge"),nonce);
 assert.match(ok.headers.get("cache-control"),/no-store/);assert.equal(await ok.text(),"");
 for(const [k,v] of [["VERCEL_ENV","production"],["VERCEL_TARGET_ENV","production"],["VERCEL_PROJECT_ID","prj_foreign"],["VERCEL_DEPLOYMENT_ID","dpl_HJixjcK6wj4V7JY32i9LtGfCBBA8"],
  ["VERCEL_URL","other.vercel.app"],["NEXT_PUBLIC_SUPABASE_URL",core.PRODUCTION_SUPABASE_ORIGIN],["APPLE_IAP_ENVIRONMENT","Production"],
  ["HOOPCHECK_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256","d".repeat(64)],["HOOPCHECK_APP_REVIEW_API_ORIGIN",api],
  ["HOOPCHECK_APP_REVIEW_PUBLIC_KEY_SHA256","d".repeat(64)],["SUPABASE_SERVICE_ROLE_KEY","sb_secret_foreign"],["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY","sb_publishable_other"],["STRIPE_SECRET_KEY","never-read"]]){
  const bad=await f.run(url,"HEAD",headers,{...cfg,[k]:v});assert.equal(bad.status,403,k);assert.equal(bad.headers.get("x-hoopcheck-review-runtime-challenge"),null);
 }
 for(const h of [{}, {...headers,"x-hoopcheck-review-runtime-preapproval-sha256":"d".repeat(64)}, {...headers,"x-hoopcheck-review-runtime-challenge":"0".repeat(64)}, {...headers,authorization:"Bearer fixture"}, {...headers,cookie:"fixture=x"},{...headers,"x-hoopcheck-review-cohort":"fixture"}])
  assert.equal((await f.run(url,"HEAD",h,cfg)).status,403);
 for(const u of [alias+path,url+"?replay=true",url+"/","https://other.vercel.app"+path])
  assert.equal((await f.run(u,"HEAD",headers,cfg)).status,403);
 assert.equal((await f.run(url,"POST",headers,cfg)).status,403);
 assert.equal((await f.run("https://"+host+"/api/membership","HEAD",headers,cfg)).status,403);
 assert.equal(f.calls(),0);
});
test("actual dedicated wrapper delegates admitted calls to unchanged ordinary MFA proxy, never to a substitute grant",async()=>{
 const machine=await import(pathToFileURL(join(sourceRoot,"lib/server/dm-machine-oidc-header.mjs")));
 const appleMachine=await import(pathToFileURL(join(sourceRoot,"lib/server/apple-step6-machine-header.mjs")));
 let clients=0, mfa=0, required=true;
 const ordinary=compile("proxy.ts",n=>({
  "./lib/share-card":{attributedShareCardOpen:()=>{throw Error("not a review page");}},
  "@supabase/supabase-js":{createClient:(url,key)=>{assert.equal(url,db);assert.equal(key,env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);clients++;return {};}},
  "./lib/server/dm-machine-oidc-header.mjs":machine,"./lib/server/apple-step6-machine-header.mjs":appleMachine,
  "./lib/server/mfa-enforcement":{requestMfaState:async()=>{mfa++;return {required};}},
  "./lib/server/apple/review-admission":admission,"@supabase/ssr":{},
  "next/server":{NextResponse},"./lib/google-auth":{GOOGLE_SIGNUP_COOKIE:"fixture_pending",GOOGLE_SIGNUP_PATH:"/setup",GOOGLE_SIGNUP_ROLE:"pending"},
 })[n]??require(n)).proxy;
 const before=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);
 try{
  let res=await gateway.reviewOnlyProxy(new NextRequest(api+"/api/membership",{headers:signed}),ordinary,env,now);
  assert.equal(res.status,403);assert.equal((await res.json()).code,"mfa_required");assert.deepEqual([clients,mfa],[1,1]);
  required=false;res=await gateway.reviewOnlyProxy(new NextRequest(api+"/api/membership",{headers:signed}),ordinary,env,now);
  assert.equal(res.headers.get("x-middleware-next"),"1");assert.deepEqual([clients,mfa],[2,2]);
  res=await gateway.reviewOnlyProxy(new NextRequest(api+"/api/stripe/checkout",{method:"POST",headers:signed}),ordinary,env,now);
  assert.equal(res.status,403);assert.deepEqual([clients,mfa],[2,2]);
  res=await gateway.reviewOnlyProxy(new NextRequest(api+"/api/membership",{headers:{...signed,[appleMachine.APPLE_STEP6_HEADER]:"fixture.payload.signature"}}),ordinary,env,now);
  assert.equal(res.status,401);assert.deepEqual([clients,mfa],[2,2]);
 }finally{for(const [k,v] of Object.entries(before))v===undefined?delete process.env[k]:process.env[k]=v;}
});
test("CAPTCHA remains the sole challenge handler; no ordinary guard or network invocation",async()=>{
 const f=fixture(),p=api+"/auth/native-captcha";
 const ok=await f.run(p,"GET",{});assert.equal(ok.status,200);assert.equal(ok.headers.get("x-middleware-next"),"1");
 for(const [url,method,headers,config] of [
  [p,"POST",{},env],[p+"?x=1","GET",{},env],[p+"/","GET",{},env],
  ["https://wrong.example.com/auth/native-captcha","GET",{},env],
  [p,"GET",signed,env],[p,"GET",{cookie:"fixture=x"},env],
  [p,"GET",{"x-hoopcheck-apple-step6-oidc":"fixture"},env],
  [p,"GET",{"x-hoopcheck-dm-oidc":"fixture"},env],[p,"GET",{},{}],
  [p,"GET",{},{...env,HOOPCHECK_APP_REVIEW_COHORT_READY:"false"}],
  [p,"GET",{},{...env,HOOPCHECK_APP_REVIEW_CAPTCHA_ENABLED:"false"}],
  [p,"GET",{},{...env,NEXT_PUBLIC_APP_REVIEW_TURNSTILE_SITE_KEY:"ordinary-fixture"}],
  [p,"GET",{},{...env,SUPABASE_SERVICE_ROLE_KEY:"sb_secret_foreign"}],
 ])assert.equal((await f.run(url,method,headers,config)).status,403);
 assert.equal(f.calls(),0);
});
test("actual Next matcher covers dynamic, dotted, static and previously unmatched routes; dedicated config removes pre-proxy redirects",()=>{
 const proxy=compile("INLINE:"+wrapperSource,n=>n==="next/server"?{NextResponse}:n==="./review-api-only-ordinary-proxy"?{proxy:()=>{throw Error("not invoked")}}:n==="./lib/server/apple/review-only-proxy"?gateway:require(n));
 const nextConfig=compile("INLINE:"+nextConfigSource,require).default;
 assert.deepEqual(proxy.config,{matcher:["/:path*"]});assert.equal(nextConfig.redirects,undefined);assert.equal(nextConfig.rewrites,undefined);
 assert.equal(nextConfig.skipTrailingSlashRedirect,true);assert.equal(nextConfig.skipMiddlewareUrlNormalize,true);
 for(const url of ["/","/login","/pricing","/alerts","/privacy","/teams/fixture","/auth/native-captcha",
 "/api","/api/stripe/webhook","/api/mobile/bootstrap","/a.b","/favicon.ico","/_next/image","/_next/data/fixture/teams.json","/_next/static/chunks/test.js"])
   assert.equal(unstable_doesMiddlewareMatch({config:proxy.config,url,nextConfig}),true,url);
});
test("materializer creates route-only source, keeps ordinary proxy exact and refuses reuse or wrong source",()=>{
 const temp=mkdtempSync(join(tmpdir(),"hc-review-api-only-"));
 try{
  const output=join(temp,"review");const rev=execFileSync("git",["-C",sourceRoot,"rev-parse","HEAD"],{encoding:"utf8"}).trim();const result=materialize(sourceRoot,output,rev);
  assert.equal(result.deploymentAuthorized,false);assert.equal(result.sourceRevision,rev);assert.deepEqual(result.routes,Object.keys(routes).sort());
  const walk=(p,base="")=>readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(p,e.name),base+e.name+"/"):[base+e.name]);
  assert.deepEqual(walk(join(output,"app"),"app/").sort(),Object.keys(routes).sort());
  for(const dir of ["public","pages","src/app",".env",".vercel","vercel.json"])assert.equal(existsSync(join(output,dir)),false,dir);
  assert.deepEqual(readFileSync(join(output,"review-api-only-ordinary-proxy.ts")),readFileSync(join(sourceRoot,"proxy.ts")));
  assert.equal(readFileSync(join(output,"proxy.ts"),"utf8"),wrapperSource);
  assert.equal(readFileSync(join(output,"next.config.ts"),"utf8"),nextConfigSource);
  assert.throws(()=>materialize(sourceRoot,output,rev),/new directory/);
  assert.throws(()=>materialize(sourceRoot,join(temp,"bad"),"0".repeat(40)),/Exact clean source revision/);
  assert.throws(()=>materialize(temp,join(temp,"bad"),rev));assert.equal(existsSync(join(temp,"bad")),false);
 }finally{rmSync(temp,{recursive:true,force:true});}
});
