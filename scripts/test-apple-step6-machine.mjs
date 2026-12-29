import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {generateKeyPairSync,sign} from "node:crypto";
import {ORIGIN,PROJECT,POLICY,serverConfig,verifyAppleStep6,parseAppleStep6Body,step6Hash,createRemoteAppleStep6,remoteAppleStep6Proof,readStep6Body,authenticateRemoteAppleStep6,checkAppleStep6ProductionRemotePreflightOnce,productionReadinessKey,productionReadinessProof,handleAppleStep6ProductionReadiness,checkAppleStep6ProductionReadinessOnce} from "../lib/server/apple-step6-machine.mjs";
import {APPLE_STEP6_HEADER,APPLE_STEP6_PATH,classifyAppleStep6} from "../lib/server/apple-step6-machine-header.mjs";
const rev="a".repeat(40),dep="b".repeat(40),key=[Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url"),Buffer.from(JSON.stringify({iss:"supabase",ref:PROJECT,role:"service_role"})).toString("base64url"),Buffer.alloc(32,7).toString("base64url")].join("."),now=Date.now(),run="123456",owner=336123767,repo=1398296057,environment="hoopcheck-privacy-production",eid=30894603897,wf=".github/workflows/account-deletion-private-worker.yml";
const base={ACCOUNT_DELETION_APPLE_REMOTE_ENABLED:"true",ACCOUNT_DELETION_APPLE_REMOTE_SCHEDULE_POLICY:"owner-reviewed",ACCOUNT_DELETION_APPLE_REMOTE_SCHEDULE_ACTOR_ID:String(owner),ACCOUNT_DELETION_APPLE_REMOTE_WORKER_SHA:rev,ACCOUNT_DELETION_APPLE_REMOTE_DEPLOYMENT_SHA:dep,ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED:"true",VERCEL:"1",VERCEL_PROJECT_ID:"prj_E9zgRLvBt6FcxgwNZ0q9USmrup7s",VERCEL_PROJECT_NAME:"hoopcheck",VERCEL_URL:"hoopcheck-abc123def-hoopcheck.vercel.app",VERCEL_DEPLOYMENT_ID:"dpl_remoteFixture",VERCEL_ENV:"production",VERCEL_TARGET_ENV:"production",VERCEL_GIT_COMMIT_SHA:dep,NEXT_PUBLIC_SUPABASE_URL:"https://"+PROJECT+".supabase.co",SUPABASE_SERVICE_ROLE_KEY:key,APPLE_AUTHORIZATION_VAULT_KEY:Buffer.alloc(32).toString("base64"),APPLE_SIGN_IN_TEAM_ID:"ABCDEFGHIJ",APPLE_SIGN_IN_KEY_ID:"ABCDEFGHIJ",APPLE_SIGN_IN_PRIVATE_KEY:"synthetic-private-key"};
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048}),jwk={...publicKey.export({format:"jwk"}),kid:"fixture",use:"sig",alg:"RS256"};
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
function jwt(event="workflow_dispatch",extra={}){const i=Math.floor(now/1000);const claims={iss:"https://token.actions.githubusercontent.com",aud:ORIGIN+APPLE_STEP6_PATH,sub:"repo:jacoriejay-afk/Hoopcheck:environment:"+environment,repository:"jacoriejay-afk/Hoopcheck",repository_owner:"jacoriejay-afk",repository_id:String(repo),repository_owner_id:String(owner),environment,ref:"refs/heads/main",ref_type:"branch",event_name:event,runner_environment:"github-hosted",actor:"jacoriejay-afk",actor_id:String(owner),run_attempt:"1",run_id:run,workflow_ref:"jacoriejay-afk/Hoopcheck/"+wf+"@refs/heads/main",workflow_sha:rev,sha:rev,jti:"fixture",iat:i-1,nbf:i-1,exp:i+200,...extra};const p=enc({alg:"RS256",kid:"fixture"})+"."+enc(claims);return p+"."+sign("RSA-SHA256",Buffer.from(p),privateKey).toString("base64url");}
const request=token=>new Request(ORIGIN+APPLE_STEP6_PATH,{method:"POST",headers:{[APPLE_STEP6_HEADER]:token}});
function transport(event,drift={}){
 const u={id:owner,type:"User"},rp={id:repo,owner:u},data={
 jwks:{keys:[jwk]},env:{id:eid,name:environment,can_admins_bypass:false,deployment_branch_policy:{custom_branch_policies:true,protected_branches:false},protection_rules:[{type:"branch_policy"},{type:"required_reviewers",prevent_self_review:false,reviewers:[{type:"User",reviewer:u}]}]},
 branches:{total_count:1,branch_policies:[{name:"main",type:"branch"}]},
 run:{id:Number(run),run_attempt:1,status:"in_progress",event,path:wf,head_sha:rev,head_branch:"main",repository:rp,head_repository:rp,actor:u,triggering_actor:u},
 approvals:[{state:"approved",user:u,environments:[{id:eid,name:environment}]}],jobs:{total_count:1,jobs:[{name:"deletion",status:"in_progress",head_sha:rev,run_id:Number(run)}]},...drift};
 return async url=>{const kind=url.endsWith("/jwks")?"jwks":url.endsWith("/deployment-branch-policies")?"branches":url.endsWith("/approvals")?"approvals":url.includes("/jobs?")?"jobs":url.includes("/environments/")?"env":"run";const r=Response.json(data[kind]);Object.defineProperty(r,"url",{value:url});return r;};
}
test("default dark, exact production pins, missing old key never silently falls back",()=>{assert.equal(serverConfig({}),null);assert.ok(serverConfig(base));assert.equal(serverConfig({...base,VERCEL_ENV:"preview"}),null);assert.equal(serverConfig({...base,APPLE_AUTHORIZATION_VAULT_KEY:""}),null);assert.equal(createRemoteAppleStep6({}),null);});
test("actual RSA manual and schedule claims both require live exact human approval",async()=>{for(const event of ["workflow_dispatch","schedule"]){assert.ok(await verifyAppleStep6(request(jwt(event)),base,transport(event),()=>now));assert.equal(await verifyAppleStep6(request(jwt(event)),base,transport(event,{approvals:[]}),()=>now),null);assert.equal(await verifyAppleStep6(request(jwt(event)),base,transport(event,{env:{can_admins_bypass:true}}),()=>now),null);assert.equal(await verifyAppleStep6(request(jwt(event,{run_attempt:"2"})),base,transport(event),()=>now),null);}});
test("route header denies mixed and other paths; body cannot inject Apple subject or envelope; lease hash is exact",()=>{const t=jwt(),r=request(t);assert.equal(classifyAppleStep6(r,APPLE_STEP6_PATH).state,"candidate");assert.equal(classifyAppleStep6(new Request(r.url,{method:"POST",headers:{[APPLE_STEP6_HEADER]:t,Authorization:"Bearer fixture"}}),APPLE_STEP6_PATH).state,"reject");const b={action:"revoke",requestId:"00000000-0000-4000-8000-000000000001",ownerId:"00000000-0000-4000-8000-000000000002",fence:"00000000-0000-4000-8000-000000000003",policyVersion:POLICY};assert.ok(parseAppleStep6Body(b));assert.equal(parseAppleStep6Body({...b,subject:"other"}),null);assert.equal(parseAppleStep6Body({...b,envelope:"other"}),null);assert.notEqual(step6Hash(t,b),step6Hash(t,{...b,fence:b.ownerId}));});

test("worker uses only platform OIDC plus exact one-use lease proof; ambiguous response never verifies or repeats",async()=>{
 const env={...base,ACCOUNT_DELETION_APPLE_REMOTE_DEPLOYMENT_ID:"dpl_remoteFixture",ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:key,ACCOUNT_DELETION_EXPECTED_PROJECT_REF:PROJECT,GITHUB_ACTIONS:"true",GITHUB_REPOSITORY:"jacoriejay-afk/Hoopcheck",GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",GITHUB_ACTOR:"jacoriejay-afk",GITHUB_TRIGGERING_ACTOR:"jacoriejay-afk",GITHUB_WORKFLOW_REF:"jacoriejay-afk/Hoopcheck/"+wf+"@refs/heads/main",GITHUB_SHA:rev,GITHUB_RUN_ID:run,ACTIONS_ID_TOKEN_REQUEST_TOKEN:"synthetic-oidc-request",ACTIONS_ID_TOKEN_REQUEST_URL:"https://token.actions.githubusercontent.com/request"};
 delete env.APPLE_AUTHORIZATION_VAULT_KEY;delete env.APPLE_SIGN_IN_PRIVATE_KEY;delete env.SUPABASE_SERVICE_ROLE_KEY;
 const token=jwt(),events=[];let lost=false;
 const fetchImpl=async(url,init)=>{if(url.startsWith("https://token.actions.githubusercontent.com/")){assert.equal(init.headers.Authorization,"Bearer synthetic-oidc-request");const r=Response.json({value:token});Object.defineProperty(r,"url",{value:url});return r;}
 assert.equal(url,ORIGIN+APPLE_STEP6_PATH);assert.equal(init.headers[APPLE_STEP6_HEADER],token);assert.equal(init.headers.Authorization,undefined);const b=JSON.parse(init.body);events.push(b.action);assert.ok(!("envelope" in b)&&!("subject" in b));const auth=await verifyAppleStep6(new Request(url,{method:"POST",headers:init.headers,body:init.body}),base,transport("workflow_dispatch"),()=>now);assert.ok(auth);assert.ok(await readStep6Body(new Request(url,{method:"POST",headers:init.headers,body:init.body}),auth,serverConfig(base),key));assert.ok(!JSON.stringify(init).includes(key));if(lost&&b.action==="revoke")throw Error("lost");const r=Response.json(b.action==="preflight"?{ready:true}:{confirmed:true,receipt:"apple_revocations_verified"});Object.defineProperty(r,"url",{value:url});return r;};
 const remote=createRemoteAppleStep6(env,fetchImpl),lease={requestId:"00000000-0000-4000-8000-000000000001",ownerId:"00000000-0000-4000-8000-000000000002",fence:"00000000-0000-4000-8000-000000000003",policyVersion:POLICY};const calls=[];const admin={rpc:async(name,args)=>{assert.equal(name,"account_deletion_apple_step6_transport");assert.equal(args.p_hash,step6Hash(token,{action:"revoke",...lease}));calls.push(args.p_action);return {data:true,error:null};}};
 assert.equal(await remote.preflight(),true);assert.deepEqual(await remote.execute(admin,lease,async()=>{}),{confirmed:true,receipt:"apple_revocations_verified"});assert.deepEqual(calls,["reserve","verify"]);assert.deepEqual(events,["preflight","revoke"]);
 lost=true;calls.length=0;events.length=0;await assert.rejects(remote.execute(admin,lease,async()=>{}));assert.deepEqual(calls,["reserve"]);assert.deepEqual(events,["revoke"]);
});

const readinessDep="dpl_fixtureReady1",readinessOrigin="https://hoopcheck-abc123def-hoopcheck.vercel.app",readinessProjectId="prj_E9zgRLvBt6FcxgwNZ0q9USmrup7s",readinessProjectName="hoopcheck";
const readinessJwt=(event="workflow_dispatch",extra={})=>jwt(event,{aud:readinessOrigin+APPLE_STEP6_PATH,...extra});
const serviceKey=(claims={},header={alg:"HS256",typ:"JWT"},sig=Buffer.alloc(32,17))=>enc(header)+"."+enc({iss:"supabase",ref:PROJECT,role:"service_role",iat:1,exp:4102444800,...claims})+"."+sig.toString("base64url");
const prodKey=serviceKey();
const readyCommon={ACCOUNT_DELETION_APPLE_READINESS_ENABLED:"true",ACCOUNT_DELETION_APPLE_READINESS_RUN_ID:run,ACCOUNT_DELETION_APPLE_READINESS_WORKER_SHA:rev,ACCOUNT_DELETION_APPLE_READINESS_DEPLOYMENT_SHA:dep,ACCOUNT_DELETION_APPLE_READINESS_PROJECT_ID:readinessProjectId,ACCOUNT_DELETION_APPLE_READINESS_PROJECT_NAME:readinessProjectName,NEXT_PUBLIC_SUPABASE_URL:"https://"+PROJECT+".supabase.co"};
const readyServer={...readyCommon,VERCEL:"1",VERCEL_ENV:"production",VERCEL_TARGET_ENV:"production",VERCEL_GIT_COMMIT_SHA:dep,VERCEL_DEPLOYMENT_ID:readinessDep,VERCEL_PROJECT_ID:readinessProjectId,VERCEL_PROJECT_NAME:readinessProjectName,VERCEL_URL:readinessOrigin.slice(8),SUPABASE_SERVICE_ROLE_KEY:prodKey,APPLE_AUTHORIZATION_VAULT_KEY:Buffer.alloc(32,3).toString("base64")};
const readyWorker={...readyCommon,ACCOUNT_DELETION_APPLE_READINESS_DEPLOYMENT_ID:readinessDep,ACCOUNT_DELETION_APPLE_READINESS_ORIGIN:readinessOrigin,ACCOUNT_DELETION_APPLE_READINESS_TARGET:"apple-step6-production-readiness",ACCOUNT_DELETION_EXPECTED_PROJECT_REF:PROJECT,ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:prodKey,GITHUB_ACTIONS:"true",GITHUB_REPOSITORY:"jacoriejay-afk/Hoopcheck",GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",GITHUB_ACTOR:"jacoriejay-afk",GITHUB_TRIGGERING_ACTOR:"jacoriejay-afk",GITHUB_WORKFLOW_REF:"jacoriejay-afk/Hoopcheck/"+wf+"@refs/heads/main",GITHUB_SHA:rev,GITHUB_RUN_ID:run,ACTIONS_ID_TOKEN_REQUEST_TOKEN:"fixture-request-token",ACTIONS_ID_TOKEN_REQUEST_URL:"https://token.actions.githubusercontent.com/request"};
const readySettings={revision:rev,deployment:dep,deploymentId:readinessDep,readinessRun:run,projectId:readinessProjectId,projectName:readinessProjectName,origin:readinessOrigin};
const readinessPath=readinessOrigin+APPLE_STEP6_PATH,dbPath="https://"+PROJECT+".supabase.co/rest/v1/rpc/account_deletion_apple_step6_transport";
const wrapResponse=(body,url,status=200)=>{const r=Response.json(body,{status});Object.defineProperty(r,"url",{value:url});return r;};
const readyBody=(token,k=prodKey,settings=readySettings)=>({action:"credential-readiness",keyProof:productionReadinessProof(k,token,settings)});
const readyRequest=(token,b=readyBody(token),headers={})=>new Request(readinessPath,{method:"POST",headers:{[APPLE_STEP6_HEADER]:token,"Content-Type":"application/json",...headers},body:JSON.stringify(b)});
function readyNetwork(event="workflow_dispatch",drift={},rpcValue=true,onRpc=()=>{}){
 const gh=transport(event,drift),events=[];
 const fetchImpl=async(url,init)=>{
 events.push(url);
 if(url===dbPath){assert.equal(init.method,"POST");assert.equal(init.redirect,"error");assert.equal(init.headers.apikey,prodKey);assert.equal(init.headers.Authorization,"Bearer "+prodKey);assert.deepEqual(JSON.parse(init.body),{p_request:null,p_owner:null,p_fence:null,p_policy:null,p_hash:null,p_action:"ready"});onRpc();return wrapResponse(rpcValue,url);}
 assert.ok(url.startsWith("https://token.actions.githubusercontent.com/")||url.startsWith("https://api.github.com/repos/jacoriejay-afk/Hoopcheck/"));return gh(url,init);
 };
 return {fetchImpl,events};
}
test("production readiness is exact legacy key only; opaque, Test, malformed and wrong issuer or role fail",()=>{
 assert.ok(productionReadinessKey(readyCommon.NEXT_PUBLIC_SUPABASE_URL,PROJECT,prodKey));
 for(const k of ["sb_secret_fixture","bad.key.value",serviceKey({ref:"oibsppyngtbfaitlxlvl"}),serviceKey({role:"anon"}),serviceKey({iss:"unexpected"}),serviceKey({}, {alg:"none",typ:"JWT"}),serviceKey({},undefined,Buffer.alloc(31)),prodKey+"="])assert.equal(productionReadinessKey(readyCommon.NEXT_PUBLIC_SUPABASE_URL,PROJECT,k),false);
 assert.equal(productionReadinessKey("https://oibsppyngtbfaitlxlvl.supabase.co",PROJECT,prodKey),false);
});
test("production readiness actual RSA+live exact review+HMAC+read-only RPC yields only three booleans",async()=>{
 const token=readinessJwt(),n=readyNetwork(),calls=[];
 const workerFetch=async(url,init)=>{calls.push(url);
 if(url.startsWith("https://token.actions.githubusercontent.com/request?")){assert.equal(init.headers.Authorization,"Bearer fixture-request-token");assert.equal(new URL(url).searchParams.get("audience"),readinessPath);return wrapResponse({value:token},url);}
 assert.equal(url,readinessPath);assert.equal(init.headers[APPLE_STEP6_HEADER],token);assert.equal(init.headers["x-vercel-trusted-oidc-idp-token"],token);assert.equal(init.headers.Authorization,undefined);assert.ok(!JSON.stringify(init).includes(prodKey));assert.deepEqual(Object.keys(JSON.parse(init.body)).sort(),["action","keyProof"]);
 const appHeaders={...init.headers};delete appHeaders["x-vercel-trusted-oidc-idp-token"]; // Vercel may consume the ingress header.
 const serverResponse=await handleAppleStep6ProductionReadiness(new Request(url,{method:"POST",headers:appHeaders,body:init.body}),readyServer,n.fetchImpl,()=>now);return wrapResponse(await serverResponse.json(),url,serverResponse.status);
 };
 const result=await checkAppleStep6ProductionReadinessOnce(readyWorker,workerFetch,()=>now);
 assert.deepEqual(result,{ready:true,vaultKeyFormat:true,transportReady:true});assert.equal(calls.length,2);assert.equal(n.events.filter(x=>x===dbPath).length,1);
 assert.equal(serverConfig(readyServer),null);assert.equal(createRemoteAppleStep6(readyWorker),null);
});
test("production readiness refuses all incorrect server bindings before any network",async()=>{
 for(const drift of [{ACCOUNT_DELETION_APPLE_READINESS_ENABLED:"false"},{ACCOUNT_DELETION_APPLE_REMOTE_ENABLED:"true"},{VERCEL_ENV:"preview"},{VERCEL_PROJECT_ID:"prj_wrong"},{VERCEL_PROJECT_NAME:"wrong"},{VERCEL_URL:"hoopcheck.online"},{VERCEL_URL:"hoopcheck-hoopcheck.vercel.app"},{VERCEL_DEPLOYMENT_ID:"invalid-deployment"},{VERCEL_GIT_COMMIT_SHA:"c".repeat(40)},{APPLE_AUTHORIZATION_VAULT_KEY:""},{APPLE_AUTHORIZATION_VAULT_KEY:Buffer.alloc(31).toString("base64")},{SUPABASE_SERVICE_ROLE_KEY:serviceKey({ref:"oibsppyngtbfaitlxlvl"})},{SUPABASE_SERVICE_ROLE_KEY:"sb_secret_fixture"}]){
 const n=readyNetwork();const r=await handleAppleStep6ProductionReadiness(readyRequest(readinessJwt()),{...readyServer,...drift},n.fetchImpl,()=>now);assert.equal(r.status,403);assert.equal(n.events.length,0);
 }
});
test("readiness denies schedule, wrong run/attempt/revision, mixed credentials, reviewer drift, wrong or sparse HMAC, caller identity injection before RPC",async()=>{
 const t=readinessJwt(),cases=[
 [readyRequest(readinessJwt("schedule")),"schedule",{}],[readyRequest(readinessJwt("workflow_dispatch",{run_id:"999"})),"workflow_dispatch",{}],[readyRequest(readinessJwt("workflow_dispatch",{run_attempt:"2"})),"workflow_dispatch",{}],
 [readyRequest(readinessJwt("workflow_dispatch",{sha:"c".repeat(40)})),"workflow_dispatch",{}],[readyRequest(t,readyBody(t),{Authorization:"Bearer fixture"}),"workflow_dispatch",{}],[readyRequest(t,readyBody(t),{"x-vercel-trusted-oidc-idp-token":"wrong"}),"workflow_dispatch",{}],
 [readyRequest(t),"workflow_dispatch",{approvals:[]}],[readyRequest(t),"workflow_dispatch",{env:{can_admins_bypass:true}}],[readyRequest(t,readyBody(t,serviceKey({},undefined,Buffer.alloc(32,99)))),"workflow_dispatch",{}],
 [readyRequest(t,{action:"credential-readiness"}),"workflow_dispatch",{}],[readyRequest(t,{...readyBody(t),requestId:"synthetic"}),"workflow_dispatch",{}],[readyRequest(t,readyBody(t,prodKey,{...readySettings,deploymentId:"dpl_other"})),"workflow_dispatch",{}],
 [readyRequest(t,{action:"revoke",keyProof:readyBody(t).keyProof}),"workflow_dispatch",{}]
 ];
 for(const [req,event,drift] of cases){const n=readyNetwork(event,drift);const r=await handleAppleStep6ProductionReadiness(req,readyServer,n.fetchImpl,()=>now);assert.equal(r.status,403);assert.equal(n.events.includes(dbPath),false);}
});
test("wrong worker provenance or old vault/provider credentials never request OIDC; RPC refusal or lost response fail closed",async()=>{
 for(const drift of [{GITHUB_EVENT_NAME:"schedule"},{ACCOUNT_DELETION_APPLE_READINESS_TARGET:"production"},{GITHUB_RUN_ID:"999"},{ACCOUNT_DELETION_APPLE_READINESS_DEPLOYMENT_ID:"invalid"},{ACCOUNT_DELETION_APPLE_READINESS_ORIGIN:ORIGIN},{ACCOUNT_DELETION_APPLE_READINESS_ORIGIN:"https://wrong.example"},{ACCOUNT_DELETION_APPLE_READINESS_ENABLED:"false"},{ACCOUNT_DELETION_APPLE_REMOTE_ENABLED:"true"},{ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:serviceKey({ref:"oibsppyngtbfaitlxlvl"})},{ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:"sb_secret_fixture"},{ACCOUNT_DELETION_APPLE_VAULT_ENCRYPTION_KEY:"forbidden"},{ACCOUNT_DELETION_APPLE_PRIVATE_KEY:"forbidden"}]){
 let calls=0;await assert.rejects(checkAppleStep6ProductionReadinessOnce({...readyWorker,...drift},async()=>{calls++;throw Error("unexpected")},()=>now));assert.equal(calls,0);
 }
 for(const rpcValue of [false,null]){const n=readyNetwork("workflow_dispatch",{},rpcValue);const r=await handleAppleStep6ProductionReadiness(readyRequest(readinessJwt()),readyServer,n.fetchImpl,()=>now);assert.equal(r.status,403);assert.equal(n.events.filter(x=>x===dbPath).length,1);}
 const t=readinessJwt();let posts=0;await assert.rejects(checkAppleStep6ProductionReadinessOnce(readyWorker,async(url)=>{if(url.startsWith("https://token.actions.githubusercontent.com/request?"))return wrapResponse({value:t},url);posts++;throw Error("lost");},()=>now));assert.equal(posts,1);
});

test("actual workflow and route wire readiness only, not ordinary scheduler or new approval path",()=>{
 const workflow=readFileSync(new URL("../.github/workflows/account-deletion-private-worker.yml",import.meta.url),"utf8");
 assert.match(workflow,/inputs.target == 'apple-step6-production-readiness' &&\s+vars.HOOPCHECK_ACCOUNT_DELETION_APPLE_READINESS_RUN_ENABLED == 'true' &&\s+vars.HOOPCHECK_ACCOUNT_DELETION_PRODUCTION_RUN_ENABLED != 'true' &&\s+vars.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED != 'true'/);
 assert.equal(workflow.match(/if: inputs.target != 'apple-step6-qualification' && inputs.target != 'apple-step6-production-readiness' && inputs.target != 'apple-step6-production-remote-preflight'/g)?.length,2);
 const start=workflow.indexOf("      - name: Exact production Apple Step6 credential readiness only"),next=workflow.indexOf("      - name: Exact production canonical Apple Step6 remote preflight only");const step=workflow.slice(start,next);
 assert.match(step,/checkAppleStep6ProductionReadinessOnce/);assert.doesNotMatch(step,/run-account-deletion-worker|VAULT_ENCRYPTION_KEY|APPLE_PRIVATE_KEY|MUX_TOKEN/);
 const route=readFileSync(new URL("../app/api/internal/account-deletion-apple-step6/route.ts",import.meta.url),"utf8");
 const gate=route.indexOf('if(process.env.ACCOUNT_DELETION_APPLE_READINESS_ENABLED==="true")return handleAppleStep6ProductionReadiness');assert.ok(gate>=0&&gate<route.indexOf('const admitted=await authenticateRemoteAppleStep6'));
});

test("server uses actual provider deployment ID not a circular operator env pin; two different actual IDs fail before SQL",async()=>{
 assert.equal(readyServer.ACCOUNT_DELETION_APPLE_READINESS_DEPLOYMENT_ID,undefined);
 const token=readinessJwt();
 const n=readyNetwork(),r=await handleAppleStep6ProductionReadiness(readyRequest(token),{...readyServer,VERCEL_DEPLOYMENT_ID:"dpl_other"},n.fetchImpl,()=>now);
 assert.equal(r.status,403);assert.equal(n.events.includes(dbPath),false);
 const n2=readyNetwork(),r2=await handleAppleStep6ProductionReadiness(readyRequest(token),{...readyServer,ACCOUNT_DELETION_APPLE_READINESS_DEPLOYMENT_ID:"dpl_circularIgnored"},n2.fetchImpl,()=>now);
 assert.equal(r2.status,200);assert.equal(n2.events.filter(x=>x===dbPath).length,1);
});

test("readiness immutable generated origin and exact audience deny production alias, branch alias, wrong project, host and present edge mismatch",async()=>{
 const token=readinessJwt(),n=readyNetwork();
 const aliasReq=new Request(ORIGIN+APPLE_STEP6_PATH,{method:"POST",headers:{[APPLE_STEP6_HEADER]:token,"Content-Type":"application/json"},body:JSON.stringify(readyBody(token))});
 assert.equal((await handleAppleStep6ProductionReadiness(aliasReq,readyServer,n.fetchImpl,()=>now)).status,403);assert.equal(n.events.length,0);
 const n2=readyNetwork();assert.equal((await handleAppleStep6ProductionReadiness(readyRequest(jwt()),readyServer,n2.fetchImpl,()=>now)).status,403);assert.equal(n2.events.length,0);
 const otherOrigin="https://hoopcheck-xyz987abc-hoopcheck.vercel.app",otherToken=readinessJwt("workflow_dispatch",{aud:otherOrigin+APPLE_STEP6_PATH});const n3=readyNetwork();
 assert.equal((await handleAppleStep6ProductionReadiness(readyRequest(otherToken,readyBody(otherToken,prodKey,{...readySettings,origin:otherOrigin})),readyServer,n3.fetchImpl,()=>now)).status,403);assert.equal(n3.events.length,0);
 const n4=readyNetwork(),matched=await handleAppleStep6ProductionReadiness(readyRequest(token,readyBody(token),{"x-vercel-trusted-oidc-idp-token":token}),readyServer,n4.fetchImpl,()=>now);assert.equal(matched.status,200);assert.equal(n4.events.filter(x=>x===dbPath).length,1);
 // Readiness cannot be used as a noncanonical-origin processing credential.
 assert.equal(await verifyAppleStep6(readyRequest(token),base,transport("workflow_dispatch"),()=>now),null);
});

test("matching both configured sides on another Vercel project cannot admit readiness",async()=>{
 const wrong={ACCOUNT_DELETION_APPLE_READINESS_PROJECT_ID:"prj_wrongOther",ACCOUNT_DELETION_APPLE_READINESS_PROJECT_NAME:"other"};
 const n=readyNetwork(),r=await handleAppleStep6ProductionReadiness(readyRequest(readinessJwt()),{...readyServer,...wrong,VERCEL_PROJECT_ID:wrong.ACCOUNT_DELETION_APPLE_READINESS_PROJECT_ID,VERCEL_PROJECT_NAME:wrong.ACCOUNT_DELETION_APPLE_READINESS_PROJECT_NAME,VERCEL_URL:"other-abc123def-hoopcheck.vercel.app"},n.fetchImpl,()=>now);
 assert.equal(r.status,403);assert.equal(n.events.length,0);
 let calls=0;await assert.rejects(checkAppleStep6ProductionReadinessOnce({...readyWorker,...wrong,ACCOUNT_DELETION_APPLE_READINESS_ORIGIN:"https://other-abc123def-hoopcheck.vercel.app"},async()=>{calls++;throw Error("unexpected")},()=>now));assert.equal(calls,0);
});


const remoteLease={requestId:"00000000-0000-4000-8000-000000000001",ownerId:"00000000-0000-4000-8000-000000000002",fence:"00000000-0000-4000-8000-000000000003",policyVersion:POLICY};
const remoteWorkerBase={...base,ACCOUNT_DELETION_APPLE_REMOTE_DEPLOYMENT_ID:"dpl_remoteFixture",ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:key,ACCOUNT_DELETION_EXPECTED_PROJECT_REF:PROJECT,GITHUB_ACTIONS:"true",GITHUB_REPOSITORY:"jacoriejay-afk/Hoopcheck",GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",GITHUB_ACTOR:"jacoriejay-afk",GITHUB_TRIGGERING_ACTOR:"jacoriejay-afk",GITHUB_WORKFLOW_REF:"jacoriejay-afk/Hoopcheck/"+wf+"@refs/heads/main",GITHUB_SHA:rev,GITHUB_RUN_ID:run,ACTIONS_ID_TOKEN_REQUEST_TOKEN:"fixture-request-token",ACTIONS_ID_TOKEN_REQUEST_URL:"https://token.actions.githubusercontent.com/request"};
for(const k of ["APPLE_AUTHORIZATION_VAULT_KEY","SUPABASE_SERVICE_ROLE_KEY","APPLE_SIGN_IN_PRIVATE_KEY"])delete remoteWorkerBase[k];
const remotePreflightWorker={...remoteWorkerBase,ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED:"false",ACCOUNT_DELETION_APPLE_REMOTE_PREFLIGHT_TARGET:"apple-step6-production-remote-preflight",ACCOUNT_DELETION_APPLE_REMOTE_PREFLIGHT_RUN_ID:run};
const remotePreflightServer={...base,ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED:"false"};
const remoteWire=(token,body,cfg=serverConfig(base),k=key,r=run)=>({...body,keyProof:remoteAppleStep6Proof(k,token,cfg,r,body)});
const remoteRequest=(t,b)=>new Request(ORIGIN+APPLE_STEP6_PATH,{method:"POST",headers:{[APPLE_STEP6_HEADER]:t,"Content-Type":"application/json"},body:JSON.stringify(b)});

test("remote same-key HMAC binds actual canonical deployment, run and every lease field; wrong key, role and replay token fail before RPC",async()=>{
 const t=jwt(),body={action:"revoke",...remoteLease},cfg=serverConfig(base),auth=await verifyAppleStep6(request(t),base,transport("workflow_dispatch"),()=>now);assert.ok(auth);assert.deepEqual(await readStep6Body(remoteRequest(t,remoteWire(t,body)),auth,cfg,key),body);
 const good=remoteWire(t,body),wrongKey=serviceKey({},undefined,Buffer.alloc(32,55));
 assert.equal(remoteAppleStep6Proof(key,t,cfg,run,{action:"preflight"}),remoteAppleStep6Proof(key,t,{...cfg,effects:false},run,{action:"preflight"}));assert.notEqual(remoteAppleStep6Proof(key,t,cfg,run,body),remoteAppleStep6Proof(key,t,{...cfg,effects:false},run,body));
 assert.equal(await readStep6Body(remoteRequest(t,remoteWire(t,body,{...cfg,effects:false})),auth,cfg,key),null);
 for(const wire of [{...good,requestId:body.ownerId},{...good,ownerId:body.requestId},{...good,fence:body.ownerId},{...good,policyVersion:"wrong"},{...good,subject:"wrong"},{...good,keyProof:undefined},remoteWire(t,body,{...cfg,deploymentId:"dpl_wrong"}),remoteWire(t,body,{...cfg,deployment:"c".repeat(40)}),remoteWire(t,body,{...cfg,revision:"c".repeat(40)}),remoteWire(t,body,cfg,wrongKey),remoteWire(t,body,cfg,key,"999"),remoteWire(jwt("workflow_dispatch",{jti:"another"}),body),remoteWire(t,{action:"preflight"})].slice(0,-1))assert.equal(await readStep6Body(remoteRequest(t,wire),auth,cfg,key),null);
 assert.equal(await readStep6Body(remoteRequest(t,{...good,action:"preflight"}),auth,cfg,key),null);
 for(const drift of [{SUPABASE_SERVICE_ROLE_KEY:serviceKey({role:"anon"})},{SUPABASE_SERVICE_ROLE_KEY:serviceKey({ref:"oibsppyngtbfaitlxlvl"})},{SUPABASE_SERVICE_ROLE_KEY:"sb_secret_fixture"},{VERCEL_PROJECT_ID:"prj_other"},{VERCEL_PROJECT_NAME:"other"},{VERCEL_GIT_COMMIT_SHA:"a".repeat(40)},{VERCEL_DEPLOYMENT_ID:"bad"}])assert.equal(serverConfig({...base,...drift}),null);
 for(const drift of [{ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:serviceKey({role:"anon"})},{ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:serviceKey({ref:"oibsppyngtbfaitlxlvl"})},{ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:"sb_secret_fixture"},{ACCOUNT_DELETION_APPLE_REMOTE_DEPLOYMENT_ID:"bad"},{ACCOUNT_DELETION_APPLE_VAULT_ENCRYPTION_KEY:"forbidden"},{ACCOUNT_DELETION_APPLE_PRIVATE_KEY:"forbidden"},{APPLE_SIGN_IN_PRIVATE_KEY:"forbidden"}])assert.equal(createRemoteAppleStep6({...remoteWorkerBase,...drift}),null);
});

test("actual canonical manual remote preflight emits exact read-only proof and cannot execute or fall into generic worker",async()=>{
 const t=jwt(),events=[];const fn=async(url,init)=>{if(url.startsWith("https://token.actions.githubusercontent.com/request?")){events.push("oidc");return wrapResponse({value:t},url)}events.push("preflight");assert.equal(url,ORIGIN+APPLE_STEP6_PATH);const auth=await verifyAppleStep6(new Request(url,{method:"POST",headers:init.headers,body:init.body}),remotePreflightServer,transport("workflow_dispatch"),()=>now);assert.ok(auth);assert.deepEqual(await readStep6Body(new Request(url,{method:"POST",headers:init.headers,body:init.body}),auth,serverConfig(remotePreflightServer),key),{action:"preflight"});return wrapResponse({ready:true},url)};
 assert.deepEqual(await checkAppleStep6ProductionRemotePreflightOnce(remotePreflightWorker,fn),{ready:true,transportReady:true});assert.deepEqual(events,["oidc","preflight"]);
 let calls=0;const noEffect=createRemoteAppleStep6(remotePreflightWorker,async()=>{calls++;throw Error("unexpected")});await assert.rejects(noEffect.execute({rpc:()=>{calls++}},remoteLease,async()=>{calls++}));assert.equal(calls,0);
 for(const drift of [{ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED:"true"},{ACCOUNT_DELETION_APPLE_REMOTE_PREFLIGHT_RUN_ID:"999"},{GITHUB_EVENT_NAME:"schedule"},{ACCOUNT_DELETION_WORKER_ENABLED:"true"},{ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED:"true"},{ACCOUNT_DELETION_APPLE_PRIVATE_KEY:"forbidden"}])await assert.rejects(checkAppleStep6ProductionRemotePreflightOnce({...remotePreflightWorker,...drift},async()=>{calls++;throw Error("unexpected")}));assert.equal(calls,0);
 const workflow=readFileSync(new URL("../.github/workflows/account-deletion-private-worker.yml",import.meta.url),"utf8"),step=workflow.slice(workflow.indexOf("      - name: Exact production canonical Apple Step6 remote preflight only"));assert.match(workflow,/inputs.target == 'apple-step6-production-remote-preflight' &&\s+vars.HOOPCHECK_ACCOUNT_DELETION_APPLE_REMOTE_PREFLIGHT_RUN_ENABLED == 'true' &&\s+vars.HOOPCHECK_ACCOUNT_DELETION_PRODUCTION_RUN_ENABLED != 'true' &&\s+vars.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED == 'true' &&\s+vars.ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED != 'true'/);assert.match(step,/checkAppleStep6ProductionRemotePreflightOnce/);assert.doesNotMatch(step,/run-account-deletion-worker|VAULT_ENCRYPTION_KEY|APPLE_PRIVATE_KEY|MUX_TOKEN/);assert.match(workflow,/ACCOUNT_DELETION_APPLE_PRIVATE_KEY: \$\{\{ vars.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED != 'true' && \(inputs.target == 'isolated' \|\| vars.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED != 'true'\) && secrets.ACCOUNT_DELETION_APPLE_PRIVATE_KEY/);assert.match(workflow,/ACCOUNT_DELETION_APPLE_VAULT_ENCRYPTION_KEY: \$\{\{ vars.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED != 'true' && \(inputs.target == 'isolated' \|\| vars.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED != 'true'\) && secrets.ACCOUNT_DELETION_APPLE_VAULT_ENCRYPTION_KEY/);
 const adapter=readFileSync(new URL("../lib/server/account-deletion-production-adapter.ts",import.meta.url),"utf8");assert.match(adapter,/if\(remoteMode\)\{if\(env.ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED!=="true"\)return outcome\("error"\)/);
});

// Execute actual route.ts with isolated synthetic RPC/provider adapters. Only
// dependencies are replaced; actual RSA/approval/HMAC parsing and route guards run.
test("actual remote route preflight reads fixed null RPC; effect path consumes once and preserves exact guarded receipt, replay/mismatch denies",async()=>{
 const url=ORIGIN+APPLE_STEP6_PATH,t=jwt(),events=[],gh=transport("workflow_dispatch"),networkCalls=[],fixture={events,consumed:false,leaseAllowed:true,frozenAllowed:true};
 const tag=Symbol.for("hoopcheck.apple.remote.route.fixture");globalThis[tag]=fixture;
 const data=x=>"data:text/javascript;base64,"+Buffer.from(x).toString("base64");
 const mockClient=data(`export function createClient(){const f=globalThis[Symbol.for("hoopcheck.apple.remote.route.fixture")];return {rpc:async(name,args)=>{f.events.push({name,args});if(name==="assert_account_deletion_worker"&&!f.leaseAllowed)return {data:false,error:null};if(name==="verify_approved_deletion_account_frozen"&&!f.frozenAllowed)return {data:false,error:null};if(name==="account_deletion_apple_step6_transport"&&args.p_action==="consume"){if(f.consumed)return {data:false,error:null};f.consumed=true}return {data:true,error:null}}}}`);
 const mockOrchestrator=data(`export const deletionSteps=["one","two","three","four","five"];export async function revokeDeletionAppleAuthorizations(admin,lease,provider,guard){await guard();globalThis[Symbol.for("hoopcheck.apple.remote.route.fixture")].events.push({effect:lease});return {confirmed:true,receipt:"apple_revocations_verified"}}`);
 const mockApple=data(`export function revokeAppleAuthorization(){throw Error("provider forbidden in synthetic fixture")}`);
 const moduleUrl=new URL("../lib/server/apple-step6-machine.mjs",import.meta.url).href;
 let route=stripTypeScriptTypes(readFileSync(new URL("../app/api/internal/account-deletion-apple-step6/route.ts",import.meta.url),"utf8"),{mode:"transform"});
 for(const [from,to] of [["@supabase/supabase-js",mockClient],["../../../../lib/server/account-deletion-orchestrator",mockOrchestrator],["../../../../lib/server/apple-sign-in-authorization",mockApple],["../../../../lib/server/apple-step6-machine.mjs",moduleUrl]]){assert.ok(route.includes(from));route=route.replace(from,to)}
 const {POST}=await import(data(route)),originalFetch=globalThis.fetch,originalEnv=process.env;
 try{
 globalThis.fetch=async(url,init)=>{networkCalls.push(url);return gh(url,init)};process.env={...remotePreflightServer};const pre={action:"preflight"};let res=await POST(remoteRequest(t,remoteWire(t,pre,serverConfig(process.env))));assert.equal(res.status,200);assert.deepEqual(await res.json(),{ready:true});assert.deepEqual(events,[{name:"account_deletion_apple_step6_transport",args:{p_request:null,p_owner:null,p_fence:null,p_policy:null,p_hash:null,p_action:"ready"}}]);events.length=0;
 const effect={action:"revoke",...remoteLease};res=await POST(remoteRequest(t,remoteWire(t,effect,serverConfig(process.env))));assert.equal(res.status,403);assert.equal(events.length,0);
 process.env={...base};res=await POST(remoteRequest(t,remoteWire(t,pre,serverConfig(remotePreflightServer))));assert.equal(res.status,200);assert.deepEqual(events,[{name:"account_deletion_apple_step6_transport",args:{p_request:null,p_owner:null,p_fence:null,p_policy:null,p_hash:null,p_action:"ready"}}]);events.length=0;
 networkCalls.length=0;res=await POST(remoteRequest(t,{...remoteWire(t,effect),keyProof:"a".repeat(64)}));assert.equal(res.status,403);assert.equal(events.length,0);assert.equal(networkCalls.length,0);
 fixture.leaseAllowed=false;res=await POST(remoteRequest(t,remoteWire(t,effect)));assert.equal(res.status,403);assert.equal(events.filter(x=>x.args?.p_action==="consume"||x.effect).length,0);events.length=0;fixture.leaseAllowed=true;
 fixture.frozenAllowed=false;res=await POST(remoteRequest(t,remoteWire(t,effect)));assert.equal(res.status,403);assert.equal(events.filter(x=>x.args?.p_action==="consume"||x.effect).length,0);events.length=0;fixture.frozenAllowed=true;
 res=await POST(remoteRequest(t,remoteWire(t,effect)));assert.equal(res.status,200);assert.deepEqual(await res.json(),{confirmed:true,receipt:"apple_revocations_verified"});const effectEvents=events.filter(x=>x.effect);assert.equal(effectEvents.length,1);assert.equal(effectEvents[0].effect.requestId,remoteLease.requestId);assert.equal(events.filter(x=>x.args?.p_action==="consume").length,1);assert.equal(events.filter(x=>x.args?.p_action==="verify").length,1);const consume=events.find(x=>x.args?.p_action==="consume");assert.equal(consume.args.p_hash,step6Hash(t,effect));events.length=0;
 res=await POST(remoteRequest(t,remoteWire(t,effect)));assert.equal(res.status,403);assert.equal(events.filter(x=>x.effect).length,0);
 }finally{globalThis.fetch=originalFetch;process.env=originalEnv;delete globalThis[tag]}
});


test("public remote HMAC is a zero-network rejection gate, never a replacement for signed live owner authorization",async()=>{
 const t=jwt(),pre={action:"preflight"},cfg=serverConfig(remotePreflightServer),good=remoteWire(t,pre,cfg),parts=t.split("."),forged=parts[0]+"."+parts[1]+"."+Buffer.alloc(256,23).toString("base64url");let calls=[];
 const gh=transport("workflow_dispatch"),network=async(url,init)=>{calls.push(url);return gh(url,init)};
 for(const req of [remoteRequest(forged,{...good,keyProof:"0".repeat(64)}),remoteRequest(t,{...good,keyProof:"a".repeat(64)}),remoteRequest(t,{...good,extra:"x".repeat(5000)}),remoteRequest(t,{action:"preflight"}),remoteRequest(t,{...good,action:"revoke"}),new Request(ORIGIN+APPLE_STEP6_PATH,{method:"POST",body:"{}"})]){assert.equal(await authenticateRemoteAppleStep6(req,remotePreflightServer,network,()=>now),null);assert.deepEqual(calls,[]);}
 // Deliberately grant a forged JWT the correct *synthetic* HMAC: RSA still
 // rejects it before reading any GitHub approval or contacting the database.
 assert.equal(await authenticateRemoteAppleStep6(remoteRequest(forged,remoteWire(forged,pre,cfg)),remotePreflightServer,network,()=>now),null);assert.equal(calls.length,1);assert.ok(calls[0].endsWith("/jwks"));calls=[];
 const approved=await authenticateRemoteAppleStep6(remoteRequest(t,good),remotePreflightServer,network,()=>now);assert.deepEqual(approved.body,pre);assert.equal(approved.auth.run,run);assert.equal(approved.cfg.effects,false);assert.equal(calls.length,6);calls=[];
 const noReview=transport("workflow_dispatch",{approvals:[]});assert.equal(await authenticateRemoteAppleStep6(remoteRequest(t,good),remotePreflightServer,noReview,()=>now),null);
 const drift={...remotePreflightServer},change=async(url,init)=>{const r=await gh(url,init);if(url.includes("/approvals"))drift.SUPABASE_SERVICE_ROLE_KEY=serviceKey({},undefined,Buffer.alloc(32,92));return r;};assert.equal(await authenticateRemoteAppleStep6(remoteRequest(t,good),drift,change,()=>now),null);
});
