import test from "node:test";
import assert from "node:assert/strict";
import {createHash,generateKeyPairSync,sign} from "node:crypto";
import {serverConfig,PROJECT,POLICY,PROJECT_ID,verifyQualification,qualificationHash,keyProof,matchesKeyProof,parseAppleStep6Body,testServiceRoleKey} from "./oidc.mjs";
import {handleQualification,syntheticSameKey} from "./handler.mjs";
import {qualifyOnce} from "./runner.mjs";
import {APPLE_STEP6_HEADER,APPLE_STEP6_PATH} from "../../lib/server/apple-step6-machine-header.mjs";
const legacyKey=(ref=PROJECT,role="service_role",byte=7,header={alg:"HS256",typ:"JWT"},iss="supabase")=>[Buffer.from(JSON.stringify(header)).toString("base64url"),Buffer.from(JSON.stringify({iss,ref,role,iat:1,exp:2147483647})).toString("base64url"),Buffer.alloc(32,byte).toString("base64url")].join(".");
const owner=336123767,repo=1398296057,environment="hoopcheck-privacy-isolated",eid=30864089267,wf=".github/workflows/account-deletion-private-worker.yml",origin="https://hoopcheck-apple-sandbox-abcdef123-hoopcheck.vercel.app",deploymentId="dpl_fixture",serverKey=legacyKey(),workerKey=serverKey;
const sha=x=>createHash("sha256").update(x).digest("hex");
const p={revision:"a".repeat(40),runId:"12345",requestId:"00000000-0000-4000-8000-000000000001",ownerId:"00000000-0000-4000-8000-000000000002",fence:"00000000-0000-4000-8000-000000000003",target:"apple-step6-qualification"};
const env={VERCEL:"1",VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"apple-step6-qualification",VERCEL_PROJECT_ID:PROJECT_ID,VERCEL_PROJECT_NAME:"hoopcheck-apple-sandbox",VERCEL_URL:origin.slice(8),VERCEL_DEPLOYMENT_ID:deploymentId,NEXT_PUBLIC_SUPABASE_URL:"https://"+PROJECT+".supabase.co",SUPABASE_SERVICE_ROLE_KEY:serverKey};
const worker={ACCOUNT_DELETION_APPLE_QUALIFICATION_ENABLED:"true",ACCOUNT_DELETION_EXPECTED_PROJECT_REF:PROJECT,NEXT_PUBLIC_SUPABASE_URL:env.NEXT_PUBLIC_SUPABASE_URL,ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:workerKey,ACCOUNT_DELETION_APPLE_QUALIFICATION_REVISION:p.revision,ACCOUNT_DELETION_APPLE_QUALIFICATION_RUN_ID:p.runId,ACCOUNT_DELETION_APPLE_QUALIFICATION_REQUEST:p.requestId,ACCOUNT_DELETION_APPLE_QUALIFICATION_OWNER:p.ownerId,ACCOUNT_DELETION_APPLE_QUALIFICATION_FENCE:p.fence,ACCOUNT_DELETION_APPLE_QUALIFICATION_TARGET:p.target,ACCOUNT_DELETION_APPLE_QUALIFICATION_ORIGIN:origin,ACCOUNT_DELETION_APPLE_QUALIFICATION_DEPLOYMENT_ID:deploymentId,GITHUB_ACTIONS:"true",GITHUB_REPOSITORY:"jacoriejay-afk/Hoopcheck",GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",GITHUB_ACTOR:"jacoriejay-afk",GITHUB_TRIGGERING_ACTOR:"jacoriejay-afk",GITHUB_WORKFLOW_REF:"jacoriejay-afk/Hoopcheck/"+wf+"@refs/heads/main",GITHUB_SHA:p.revision,GITHUB_RUN_ID:p.runId,ACTIONS_ID_TOKEN_REQUEST_URL:"https://token.actions.githubusercontent.com/request",ACTIONS_ID_TOKEN_REQUEST_TOKEN:"synthetic-platform-token"};
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048}),jwk={...publicKey.export({format:"jwk"}),kid:"fixture",use:"sig",alg:"RS256"};
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
function jwt(extra={}){const i=Math.floor(Date.now()/1000);const claims={iss:"https://token.actions.githubusercontent.com",aud:origin+APPLE_STEP6_PATH,sub:"repo:jacoriejay-afk/Hoopcheck:environment:"+environment,repository:"jacoriejay-afk/Hoopcheck",repository_owner:"jacoriejay-afk",repository_id:String(repo),repository_owner_id:String(owner),environment,ref:"refs/heads/main",ref_type:"branch",event_name:"workflow_dispatch",runner_environment:"github-hosted",actor:"jacoriejay-afk",actor_id:String(owner),run_attempt:"1",run_id:p.runId,workflow_ref:"jacoriejay-afk/Hoopcheck/"+wf+"@refs/heads/main",workflow_sha:p.revision,sha:p.revision,jti:"fixture",iat:i-1,nbf:i-1,exp:i+200,...extra};const v=enc({alg:"RS256",kid:"fixture"})+"."+enc(claims);return v+"."+sign("RSA-SHA256",Buffer.from(v),privateKey).toString("base64url");}
const b={action:"qualify",requestId:p.requestId,ownerId:p.ownerId,fence:p.fence,policyVersion:POLICY};
const ctx={...p,origin,deploymentId};
const signed=(token,body=b,key=serverKey,scope=ctx)=>({...body,keyProof:keyProof(key,token,body,scope)});
const req=(token,extra={},body=signed(token))=>new Request(origin+APPLE_STEP6_PATH,{method:"POST",headers:{[APPLE_STEP6_HEADER]:token,"x-vercel-trusted-oidc-idp-token":token,"Content-Type":"application/json",...extra},body:JSON.stringify(body)});
function mocked({token=jwt(),empty=true,lose=false,loseClaim=false,denyClaim=false,approval=true}={}){
 const calls=[];let reserved=false,consumed=false;
 const u={id:owner,type:"User"},rp={id:repo,owner:u},data={jwks:{keys:[jwk]},env:{id:eid,name:environment,can_admins_bypass:false,deployment_branch_policy:{custom_branch_policies:true,protected_branches:false},protection_rules:[{type:"branch_policy"},{type:"required_reviewers",prevent_self_review:false,reviewers:[{type:"User",reviewer:u}]}]},branches:{total_count:1,branch_policies:[{name:"main",type:"branch"}]},run:{id:Number(p.runId),run_attempt:1,status:"in_progress",event:"workflow_dispatch",path:wf,head_sha:p.revision,head_branch:"main",repository:rp,head_repository:rp,actor:u,triggering_actor:u},approvals:approval?[{state:"approved",user:u,environments:[{id:eid,name:environment}]}]:[],jobs:{total_count:1,jobs:[{name:"deletion",status:"in_progress",head_sha:p.revision,run_id:Number(p.runId)}]}};
 const wrap=(r,url)=>{Object.defineProperty(r,"url",{value:url});return r;};
 const f=async(url,init)=>{
 if(url.startsWith("https://token.actions.githubusercontent.com/request?")){assert.equal(init.headers.Authorization,"Bearer synthetic-platform-token");assert.equal(new URL(url).searchParams.get("audience"),origin+APPLE_STEP6_PATH);return wrap(Response.json({value:token}),url);}
 if(url===origin+APPLE_STEP6_PATH){const action=JSON.parse(init.body).action;calls.push(action);assert.equal(init.headers[APPLE_STEP6_HEADER],token);assert.equal(init.headers["x-vercel-trusted-oidc-idp-token"],token);if(lose&&action==="qualify")throw Error("lost");return wrap(await handleQualification(new Request(url,init),env,p,f),url);}
 if(url===env.NEXT_PUBLIC_SUPABASE_URL+"/rest/v1/rpc/claim_exact_apple_step6_qualification"){
 const args=JSON.parse(init.body),a=args.p_action;calls.push(a==="ready"?"claim-ready":"claim-and-reserve");
 assert.equal(args.p_hash,qualificationHash(token,signed(token),ctx));assert.equal(args.p_request,p.requestId);assert.equal(args.p_owner,p.ownerId);assert.equal(args.p_fence,p.fence);
 assert.equal(args.p_run_id,p.runId);assert.equal(args.p_revision,p.revision);assert.equal(args.p_origin,origin);assert.equal(args.p_deployment_id,deploymentId);assert.equal(args.p_target,p.target);
 assert.equal(init.headers.Authorization,"Bearer "+(a==="ready"?serverKey:workerKey));
 if(a==="ready")return wrap(Response.json(!reserved&&empty),url);
 assert.equal(a,"claim_and_reserve");if(denyClaim||reserved||!empty)return wrap(Response.json(false),url);
 reserved=true;if(loseClaim)throw Error("lost claim response");return wrap(Response.json(true),url);
 }
 if(url===env.NEXT_PUBLIC_SUPABASE_URL+"/rest/v1/rpc/account_deletion_apple_step6_transport"){const args=JSON.parse(init.body),a=args.p_action;calls.push(a);if(a==="ready")return wrap(Response.json(Object.values(args).filter(x=>x!==a).every(x=>x===null)),url);assert.equal(args.p_hash,qualificationHash(token,signed(token),ctx));assert.equal(args.p_request,p.requestId);assert.equal(args.p_owner,p.ownerId);assert.equal(args.p_fence,p.fence);assert.equal(init.headers.Authorization,"Bearer "+(a==="reserve"?workerKey:a==="consume"?serverKey:init.headers.apikey));let result=false;assert.notEqual(a,"reserve");if(a==="consume"&&reserved&&!consumed){consumed=true;result=true;}if(a==="verify"&&consumed)result=empty;return wrap(Response.json(result),url);}
 if(url.startsWith("https://api.github.com/")||url.endsWith("/jwks")){const kind=url.endsWith("/jwks")?"jwks":url.endsWith("/deployment-branch-policies")?"branches":url.endsWith("/approvals")?"approvals":url.includes("/jobs?")?"jobs":url.includes("/environments/")?"env":"run";return wrap(Response.json(data[kind]),url);}
 throw Error("Unexpected network: qualification must never make Apple/provider requests");
 };
 return {f,calls,token};
}
test("hard isolated Preview identity, exact project, no inherited provider configuration, default dark",()=>{assert.ok(serverConfig(env,p));for(const drift of [{VERCEL_ENV:"production"},{VERCEL_TARGET_ENV:"production"},{VERCEL_TARGET_ENV:"preview"},{VERCEL_PROJECT_ID:"other"},{VERCEL_URL:"hoopcheck-apple-sandbox-qa-03c7380a.vercel.app"},{NEXT_PUBLIC_SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co"},{APPLE_IAP_ENABLED:"true"},{APPLE_AUTHORIZATION_VAULT_KEY:"not-read"},{VERCEL_AUTOMATION_BYPASS_SECRET:"not-read"}])assert.equal(serverConfig({...env,...drift},p),null);assert.equal(serverConfig(env,null),null);assert.equal(serverConfig(env,{...p,serviceDigest:sha(serverKey)}),null);assert.equal(serverConfig({...env,VERCEL_TARGET_ENV:"preview"},{...p,target:"preview"}),null);});
test("actual RSA protected approval, exact manual and identical trusted-source header",async()=>{const m=mocked();assert.ok(await verifyQualification(req(m.token),env,p,m.f));for(const extra of [{event_name:"schedule"},{run_attempt:"2"},{run_id:"12346"},{environment:"hoopcheck-privacy-production"}])assert.equal(await verifyQualification(req(jwt(extra)),env,p,m.f),null);for(const extra of [{"x-vercel-trusted-oidc-idp-token":"different"},{Authorization:"Bearer fixture"},{Cookie:"fixture=x"}])assert.equal(await verifyQualification(req(m.token,extra),env,p,m.f),null);const no=mocked({approval:false});assert.equal(await verifyQualification(req(no.token),env,p,no.f),null);});
test("actual worker+handler exact protected preflight, reserve, consume and independent empty proof; no checkpoint or provider",async()=>{const m=mocked();assert.deepEqual(await qualifyOnce(worker,m.f),{qualified:true,receipt:"isolated_apple_step6_transport_only"});assert.deepEqual(m.calls,["qualification-preflight","claim-ready","claim-and-reserve","qualify","consume","verify","verify","verify"]);const r=await handleQualification(req(m.token),env,p,m.f);assert.equal(r.status,403);assert.equal(m.calls.at(-1),"consume");});
test("wrong scope, uncertain response and nonempty vault fail without extra side effect",async()=>{const m=mocked();assert.equal((await handleQualification(req(m.token,{}, signed(m.token,{...b,ownerId:p.requestId})),env,p,m.f)).status,403);assert.equal(m.calls.length,0);const lost=mocked({lose:true});await assert.rejects(qualifyOnce(worker,lost.f));assert.deepEqual(lost.calls,["qualification-preflight","claim-ready","claim-and-reserve","qualify"]);const nonempty=mocked({empty:false});await assert.rejects(qualifyOnce(worker,nonempty.f));assert.deepEqual(nonempty.calls,["qualification-preflight","claim-ready"]);assert.equal(await syntheticSameKey(),true);});

test("phase-specific constant-time proof: mismatched key, sparse, invalid, wrong context and copied proof refuse before SQL",async()=>{
 const m=mocked(),t=m.token,proof=signed(t);
 assert.ok(parseAppleStep6Body(proof));assert.ok(matchesKeyProof(serverKey,t,proof,ctx));
 for(const wrong of [signed(t,b,legacyKey(PROJECT,"service_role",8)),{...proof,keyProof:""},{...proof,keyProof:"g".repeat(64)},{...b},{...proof,action:"qualification-preflight"},{...proof,keyProof:keyProof(serverKey,t,b,{...ctx,deploymentId:"dpl_other"})},{...proof,keyProof:keyProof(serverKey,t,b,{...ctx,runId:"12346"})},{...proof,keyProof:keyProof(serverKey,jwt({jti:"other"}),b,ctx)},{...proof,keyProof:keyProof(serverKey,t,{...b,fence:p.ownerId},ctx)}]){
  const r=await handleQualification(req(t,{},wrong),env,p,m.f);assert.equal(r.status,403);assert.deepEqual(await r.json(),{error:"held"});
 }
 assert.equal(m.calls.length,0);
 const mismatch=mocked();await assert.rejects(qualifyOnce({...worker,ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:legacyKey(PROJECT,"service_role",8)},mismatch.f));assert.deepEqual(mismatch.calls,["qualification-preflight"]);
 const pre=signed(t,{...b,action:"qualification-preflight"});
 assert.notEqual(pre.keyProof,proof.keyProof);assert.notEqual(proof.keyProof,sha(serverKey));
 const scoped={...b,action:"qualify"};
 for(const context of [{...ctx,origin:"https://hoopcheck-apple-sandbox-abcdef124-hoopcheck.vercel.app"},{...ctx,revision:"b".repeat(40)}])assert.notEqual(keyProof(serverKey,t,scoped,context),proof.keyProof);
 assert.notEqual(keyProof(serverKey,t,{...scoped,requestId:p.ownerId},ctx),proof.keyProof);
 assert.notEqual(keyProof(serverKey,t,{...scoped,ownerId:p.requestId},ctx),proof.keyProof);
 const good=mocked(),result=await qualifyOnce(worker,good.f);assert.deepEqual(result,{qualified:true,receipt:"isolated_apple_step6_transport_only"});const json=JSON.stringify(result);assert.ok(!json.includes(serverKey)&&!json.includes(sha(serverKey))&&!json.includes(keyProof(serverKey,good.token,b,ctx)));
});

test("both endpoints reject identical misbound production, wrong role/ref, opaque or malformed keys before any network",async()=>{
 const legit=legacyKey(),prod=legacyKey("ucbdceaieyenljcwlhnj"),badKeys=[prod,legacyKey("unknown"),legacyKey(PROJECT,"authenticated"),legacyKey(PROJECT,"anon"),legacyKey(PROJECT,"service_role",7,{alg:"none",typ:"JWT"}),legacyKey(PROJECT,"service_role",7,{alg:"HS256",typ:"OTHER"}),legacyKey(PROJECT,"service_role",7,{alg:"HS256",typ:"JWT"},"wrong"),legit+"=",legit.split(".").slice(0,2).join("."),legit.split(".").slice(0,2).join(".")+".YQ","sb_secret_synthetic_opaque","not-a-jwt",""];
 assert.equal(testServiceRoleKey(env.NEXT_PUBLIC_SUPABASE_URL,PROJECT,legit),true);
 let calls=0;const denyNetwork=async()=>{calls++;throw Error("unexpected network");};
 const token=jwt(),body={...b,keyProof:"a".repeat(64)};
 for(const key of badKeys){
  assert.equal(testServiceRoleKey(env.NEXT_PUBLIC_SUPABASE_URL,PROJECT,key),false);
  assert.equal(serverConfig({...env,SUPABASE_SERVICE_ROLE_KEY:key},p),null);
  const r=await handleQualification(req(token,{},body),{...env,SUPABASE_SERVICE_ROLE_KEY:key},p,denyNetwork);
  assert.equal(r.status,403);assert.deepEqual(await r.json(),{error:"held"});
  await assert.rejects(qualifyOnce({...worker,ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:key},denyNetwork));
 }
 assert.equal(calls,0);
});

test("JIT exact permit not ready, claim refused or ambiguous claim receipt never sends qualify or retries",async()=>{
 const early=mocked({empty:false});await assert.rejects(qualifyOnce(worker,early.f));assert.deepEqual(early.calls,["qualification-preflight","claim-ready"]);
 const denied=mocked({denyClaim:true});await assert.rejects(qualifyOnce(worker,denied.f));assert.deepEqual(denied.calls,["qualification-preflight","claim-ready","claim-and-reserve"]);
 const lost=mocked({loseClaim:true});await assert.rejects(qualifyOnce(worker,lost.f));assert.deepEqual(lost.calls,["qualification-preflight","claim-ready","claim-and-reserve"]);
});
