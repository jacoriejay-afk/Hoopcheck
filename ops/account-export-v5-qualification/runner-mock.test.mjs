import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
const require=createRequire(import.meta.url);
const sdk=pathToFileURL(require.resolve("@supabase/supabase-js")).href;
const REF="oibsppyngtbfaitlxlvl",URL0="https://"+REF+".supabase.co",owner="aaaaaaaa-aaaa-4aaa-8aaa-000000000900",sid="aaaaaaaa-aaaa-4aaa-8aaa-000000000901",permit="aaaaaaaa-aaaa-4aaa-8aaa-000000000902",job="aaaaaaaa-aaaa-4aaa-8aaa-000000000903",scope="owned-records-v5-comment-checks",email="export-v5-"+permit+"@example.invalid";
const now=Math.floor(Date.now()/1000),epoch=new Date().toISOString(),jwt=(role,more={})=>Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url")+"."+Buffer.from(JSON.stringify({iss:"supabase",ref:REF,role,iat:now,exp:now+3600,...more})).toString("base64url")+".AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const anon=jwt("anon"),service=jwt("service_role"),token=jwt("authenticated",{sub:owner,session_id:sid,aal:"aal1",is_anonymous:false});
Object.assign(process.env,{V5_QUALIFICATION_ENABLED:"true",V5_QUALIFICATION_PERMIT:permit,V5_QUALIFICATION_PROJECT_REF:REF,NEXT_PUBLIC_SUPABASE_URL:URL0,GITHUB_REPOSITORY_ID:"1398296057",GITHUB_ACTOR_ID:"336123767",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",GITHUB_REF:"refs/heads/main",GITHUB_RUN_ID:"1000",GITHUB_SHA:"1".repeat(40),ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY:service,V5_QUALIFICATION_ANON_KEY:anon});
const historyHeld=process.argv.includes("--history-held"),oldPermit=process.argv.includes("--old-permit"),oldRun=process.argv.includes("--old-run"),oldRevision=process.argv.includes("--old-revision"),failReserve=process.argv.includes("--fail-reserve"),failWorker=process.argv.includes("--fail-worker"),wrongKey=process.argv.includes("--wrong-key"),ordinaryIsolated=process.argv.includes("--ordinary-isolated"),ordinaryMedia=process.argv.includes("--ordinary-media"),ordinaryNotUnset=process.argv.includes("--ordinary-false");
const workflow=readFileSync(new URL("../../.github/workflows/account-export-v5-isolated-qualification.yml",import.meta.url),"utf8");
assert.match(workflow,/group: account-export-private-isolated/);
assert.match(workflow,/vars\.HOOPCHECK_ACCOUNT_EXPORT_ISOLATED_RUN_ENABLED == ''/);
assert.match(workflow,/vars\.ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED == ''/);
if(ordinaryIsolated)process.env.V5_QUALIFICATION_ORDINARY_ISOLATED_FLAG="true";
if(ordinaryMedia)process.env.V5_QUALIFICATION_ORDINARY_MEDIA_FLAG="true";
if(ordinaryNotUnset)process.env.V5_QUALIFICATION_ORDINARY_ISOLATED_FLAG="false";
if(wrongKey)process.env.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY="not-a-key";
if(oldPermit)process.env.V5_QUALIFICATION_PERMIT="2f6f1704-589b-43bc-857b-05dd94b7ecf6";
if(oldRun)process.env.GITHUB_RUN_ID="52136583568";
if(oldRevision)process.env.GITHUB_SHA="a4091db906216a6f4851fb7115929beaa5ba0fdc";
const calls=[],u={id:owner,email,aud:"authenticated",role:"authenticated",created_at:epoch,updated_at:epoch,app_metadata:{provider:"email",providers:["email"]},user_metadata:{},identities:[],email_confirmed_at:epoch,is_anonymous:false};
const response=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{"content-type":"application/json"}});
let password,logged=false,banned=false,mode="prepared",jobState=null;
globalThis.fetch=async(input,init={})=>{
 const url=new URL(typeof input==="string"||input instanceof URL?input:input.url),m=(init.method??input.method??"GET").toUpperCase(),h=new Headers(init.headers),b=init.body?JSON.parse(init.body):{};
 assert.equal(url.origin,URL0);calls.push([m,url.pathname,b.p_action??null]);
 if(url.pathname==="/rest/v1/rpc/account_export_v5_qualification_once"){
  assert.equal(h.get("authorization"),"Bearer "+service);assert.equal(b.p_permit,permit);assert.equal(b.p_run,1000);
  if(b.p_action==="reserve"){assert.equal(mode,"prepared");if(failReserve)return response({code:"PGRST202",message:"private-untrusted-reserve-detail"},404);if(historyHeld)return response({code:"42501",message:"private-untrusted-historical-detail"},403);mode="reserved";return response({state:mode,job_id:job});}
  if(b.p_action==="bind"){assert.equal(mode,"reserved");assert.equal(b.p_owner,owner);assert.equal(b.p_session,sid);mode="bound";return response({state:mode,job_id:job});}
  if(b.p_action==="work"){assert.equal(mode,"bound");assert.equal(jobState,"queued");if(failWorker)return response({code:"55000",message:"held"},409);jobState="ready";mode="worked";return response({state:mode,job_id:job,row_count:2});}
  if(b.p_action==="finish"){assert.equal(mode,"worked");assert.equal(jobState,"cancelled");assert.equal(logged,false);assert.equal(banned,true);mode="qualified";return response({state:mode,job_id:job,ready_ttl_checked:true});}
  if(b.p_action==="abort"){mode="failed";return response({state:mode,job_id:job});}
 }
 if(url.pathname==="/auth/v1/admin/users"){assert.equal(m,"POST");assert.equal(h.get("authorization"),"Bearer "+service);assert.equal(b.email,email);assert.equal(b.email_confirm,true);password=b.password;return response(u);}
 if(url.pathname==="/auth/v1/token"){assert.equal(b.email,email);assert.equal(b.password,password);logged=true;return response({access_token:token,token_type:"bearer",expires_in:3600,refresh_token:"mock-refresh",user:u});}
 if(url.pathname==="/auth/v1/user"){assert.equal(logged,true);assert.equal(h.get("authorization"),"Bearer "+token);return response(u);}
 if(url.pathname==="/rest/v1/rpc/account_export_job"){
  if(h.get("authorization")!=="Bearer "+token||b.p_job!==job)return response({code:"42501",message:"denied"},403);
  if(b.p_action==="request"){assert.equal(mode,"bound");jobState="queued";}
  if(b.p_action==="download"){assert.equal(jobState,"ready");return response({id:job,scope,complete:false,row_count:2,rows:[{section:"profile",data:{id:owner}},{section:"chat_attachment_scope_receipt",data:{owned_dm_count:0,owned_group_count:0,attachment_metadata_complete:true,original_media_included:false,account_wide_complete:false}}],next_after:null});}
  if(b.p_action==="cancel")jobState="cancelled";
  return response({id:job,scope,complete:false,state:jobState,row_count:jobState==="ready"?2:0});
 }
 if(url.pathname==="/auth/v1/logout"){assert.equal(h.get("authorization"),"Bearer "+token);logged=false;return new Response(null,{status:204});}
 if(url.pathname==="/auth/v1/admin/users/"+owner){assert.equal(m,"PUT");assert.equal(h.get("authorization"),"Bearer "+service);assert.equal(b.ban_duration,"8760h");assert.notEqual(b.password,password);banned=true;return response(u);}
 throw Error("unexpected mock endpoint");
};
const runner=readFileSync(new URL("./runner.mjs",import.meta.url),"utf8");
const errorLines=[],origError=console.error;
if(failReserve||historyHeld||oldPermit||oldRun||oldRevision)console.error=(...args)=>errorLines.push(args.join(" "));
await import("data:text/javascript;base64,"+Buffer.from(runner.replace('"@supabase/supabase-js"',JSON.stringify(sdk)).replace('"./admission.mjs"',JSON.stringify(new URL("./admission.mjs",import.meta.url).href))).toString("base64"));
if(oldPermit||oldRun||oldRevision){console.error=origError;assert.equal(mode,"prepared");assert.equal(calls.length,0);assert.equal(process.exitCode,1);assert.ok(errorLines.includes("V5 admission historical-replay"));process.exitCode=0;console.log("PASS sealed historical ID/run/revision refused before network");process.exit(0);}
if(failReserve||historyHeld){console.error=origError;assert.equal(mode,"prepared");assert.deepEqual(calls,[["POST","/rest/v1/rpc/account_export_v5_qualification_once","reserve"]]);assert.equal(process.exitCode,1);assert.ok(errorLines.includes(historyHeld?"V5 reserve authorization":"V5 reserve route"));assert.ok(!errorLines.join("").includes("private-untrusted-"));process.exitCode=0;console.log("PASS real SDK reserve route/history error sanitized; no actor or retry");process.exit(0);}
if(wrongKey||ordinaryIsolated||ordinaryMedia||ordinaryNotUnset){assert.equal(mode,"prepared");assert.equal(calls.length,0);assert.equal(process.exitCode,1);process.exitCode=0;console.log("PASS wrong credential or nonempty ordinary runner opt-in refused before network");process.exit(0);}
if(failWorker){assert.equal(mode,"failed");assert.equal(logged,false);assert.equal(banned,true);assert.equal(calls.filter(x=>x[2]==="work").length,1);assert.equal(calls.filter(x=>x[2]==="abort").length,1);assert.equal(process.exitCode,1);process.exitCode=0;console.log("PASS ambiguous/failed worker stops and aborts");process.exit(0);}
assert.equal(mode,"qualified");assert.equal(process.exitCode??0,0);
assert.equal(calls.filter(x=>x[1]==="/auth/v1/admin/users").length,1);
assert.equal(calls.filter(x=>x[2]==="work").length,1);
assert.equal(calls.filter(x=>x[2]==="request").length,1);
assert.equal(calls.filter(x=>x[2]==="download").length,1);
console.log("PASS real SDK mock transport",calls.map(x=>x.join(":")).join(" "));
