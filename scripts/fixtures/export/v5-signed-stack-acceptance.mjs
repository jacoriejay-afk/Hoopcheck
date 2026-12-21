// Ephemeral runner only, not a production operator command. Contains no real
// tokens, projects, fixture passwords, endpoints or customer data.
import assert from "node:assert/strict";
import {randomBytes,randomUUID} from "node:crypto";
import {constants} from "node:fs";
import {open} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import {pathToFileURL} from "node:url";
import {join} from "node:path";

let stage="input", safeStatus="none", safeCode="none", safeWorkerState="none";
try{
 const [workspace,statusPath,projectId,mode="export"]=process.argv.slice(2);
 assert.ok(mode==="export"||mode==="deletion-bearer"||mode==="dm2");
 assert.ok(workspace?.startsWith("/")&&statusPath?.startsWith("/")&&/^hc-v5-fixture-[0-9]{1,24}$/.test(projectId??""));
 const validate=await import(pathToFileURL(join(workspace,"apps/mobile/src/native/accountExport.ts")));
 const fd=await open(statusPath,constants.O_RDONLY|constants.O_NOFOLLOW);
 let status;
 try {
  const file=await fd.stat();
  assert.ok(file.isFile()&&file.uid===process.getuid()&&(file.mode&0o777)===0o600&&file.size>0&&file.size<16000);
  status=JSON.parse(await fd.readFile("utf8"));
 } finally {await fd.close();}
 const origin=status.API_URL??status.api?.url;
 const pub=status.ANON_KEY??status.auth?.anon_key;
 const svc=status.SERVICE_ROLE_KEY??status.auth?.service_role_key;
 assert.equal(origin,"http://127.0.0.1:54321");
 assert.ok(typeof pub==="string"&&typeof svc==="string"&&pub!==svc&&pub.length<4096&&svc.length<4096);
 const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
 const auth=token=>({Authorization:"Bearer "+token});
 const routes=new Map([
  ["/auth/v1/admin/users","POST"],["/auth/v1/token?grant_type=password","POST"],["/auth/v1/user","GET"],["/auth/v1/logout?scope=global","POST"],
  ...["confirm_active_account_session","account_export_job","run_account_export_worker"].map(x=>["/rest/v1/rpc/"+x,"POST"]),
  ...(mode==="dm2"?["hoop_dm_decline","hoop_dm_inbox_v2","hoop_dm_unread","hoop_dm_read","hoop_dm_open","hoop_dm_request_count","hoop_dm_history","hoop_dm_accept","hoop_dm_send","hoop_dm_pending_conversations","hoop_dm_requests"].map(x=>["/rest/v1/rpc/"+x,"POST"]):[]),
  ["/storage/v1/bucket","POST"]
 ]);
 const objectPath=new RegExp("^/storage/v1/object/(authenticated/)?v5-private-fixture/"+uuid.source.slice(1,-1)+"/scope\\.txt$");
 const ordinary=(token=pub)=>({apikey:pub,...auth(token)});
 const service=()=>({apikey:svc,...auth(svc)});
 const sql=(source)=>{
  const r=spawnSync("docker",["exec","-i","supabase_db_"+projectId,"psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres"],
   {input:source,encoding:"utf8",timeout:25000,maxBuffer:300000});
  if(r.status!==0)throw Error("local SQL did not pass");
  return r.stdout;
 };
 const json=async r=>{
  const reader=r.body?.getReader();if(!reader)throw Error("missing JSON");
  const chunks=[];let size=0;
  try{for(;;){const n=await reader.read();if(n.done)break;if((size+=n.value.byteLength)>95000)throw Error("body limit");chunks.push(n.value);}}
  finally{void reader.cancel().catch(()=>{});}
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
 };
 const call=async (path,{token,admin=false,anonymous=false,method="POST",data,bytes}={})=>{
  const stored=objectPath.exec(path);
  assert.ok(routes.get(path)===method||(stored&&(stored[1]?method==="GET":method==="POST")));
  const administrative = path==="/auth/v1/admin/users"||path==="/storage/v1/bucket"||path==="/rest/v1/rpc/run_account_export_worker";
  assert.ok(!admin||administrative);
  assert.ok(!anonymous||(!admin&&token===undefined));
  const u=new URL(path,origin);assert.equal(u.origin,origin);
  assert.equal(u.pathname+u.search,path);assert.ok(!u.hash&&!u.username&&!u.password);
  const response=await fetch(u,{method,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000),
   headers:{...(admin?service():anonymous?{apikey:pub}:ordinary(token)),Accept:"application/json",
    ...(bytes?{"Content-Type":"text/plain","x-upsert":"false"}:data!==undefined?{"Content-Type":"application/json"}:{})},
   ...(bytes?{body:bytes}:data!==undefined?{body:JSON.stringify(data)}:{})});
  assert.equal(response.url,u.href);return response;
 };
 const expectJson=async(r,code=200)=>{assert.equal(r.status,code);return json(r);};
 const denied=async(r,allowed)=>{await r.body?.cancel();assert.ok(allowed.includes(r.status));};
 const create=async label=>{
  const email=label+"."+randomBytes(8).toString("hex")+"@fixture.invalid";
  const password="V5!"+randomBytes(22).toString("base64url")+"Z9";
  const res=await call("/auth/v1/admin/users",{admin:true,data:{email,password,email_confirm:true}});
  assert.ok([200,201].includes(res.status));
  const user=await json(res);
  const id=user.id??user.user?.id;assert.ok(uuid.test(id??""));
  const signIn=await expectJson(await call("/auth/v1/token?grant_type=password",{data:{email,password}}));
  assert.ok(typeof signIn.access_token==="string"&&signIn.user?.id===id);
  const signed=await expectJson(await call("/auth/v1/user",{method:"GET",token:signIn.access_token}));
  assert.equal(signed.id,id);assert.ok(signed.email_confirmed_at);
  return Object.freeze({id,token:signIn.access_token});
 };
 const rpc=(name,data,opts={})=>call("/rest/v1/rpc/"+name,{...opts,data});
 stage="auth";
 assert.match(sql("SHOW server_version_num;").trim(),/^17[0-9]{4}$/);
 assert.equal(sql("SELECT count(*) FROM auth.users;").trim(),"0");
 const owner=await create("owner"),outside=await create("outsider");assert.notEqual(owner.id,outside.id);
 if (mode==="dm2") {
  const {verifyDm2}=await import("./dm2-signed-acceptance.mjs");
  await verifyDm2({workspace,owner,outside,create,sql,rpc,json,expectJson,markStage:name=>{stage=name;}});
 } else if (mode==="deletion-bearer") {
  const {verifyDeletionBearer}=await import("./deletion-bearer-acceptance.mjs");
  await verifyDeletionBearer({workspace,owner,outside,sql,rpc,call,json,expectJson,markStage:name=>{stage=name;}});
 } else {
 stage="packet";
 const pre=spawnSync(process.execPath,[join(import.meta.dirname,"prepare-v5-stack.mjs"),workspace,owner.id,outside.id],
  {encoding:"utf8",timeout:8000,maxBuffer:180000});
 if(pre.status!==0)throw Error("packet generation held");
 sql(pre.stdout);
 stage="export RPC catalog";
 assert.equal(sql(`
  SELECT count(*)
  FROM pg_catalog.pg_proc AS owner_rpc
  CROSS JOIN pg_catalog.pg_proc AS worker_rpc
  WHERE owner_rpc.oid=to_regprocedure('public.account_export_job(text,uuid,bigint)')
    AND owner_rpc.proargnames=ARRAY['p_action','p_job','p_after']
    AND worker_rpc.oid=to_regprocedure('public.run_account_export_worker()')
    AND has_schema_privilege('authenticated','public','USAGE')
    AND has_schema_privilege('service_role','public','USAGE')
    AND has_function_privilege('authenticated',owner_rpc.oid,'EXECUTE')
    AND NOT has_function_privilege('anon',owner_rpc.oid,'EXECUTE')
    AND NOT has_function_privilege('service_role',owner_rpc.oid,'EXECUTE')
    AND has_function_privilege('service_role',worker_rpc.oid,'EXECUTE')
    AND NOT has_function_privilege('authenticated',worker_rpc.oid,'EXECUTE')
    AND NOT has_function_privilege('anon',worker_rpc.oid,'EXECUTE');
 `).trim(),"1");
 sql("NOTIFY pgrst, 'reload schema';");
 stage="active signed sessions";
 // Allow the real PostgREST schema cache notification to settle; this is a
 // read-only readiness retry, not a replay of a mutation or work dispatch.
 let ready=false;
 for(let i=0;i<12;i++){
  const res=await rpc("confirm_active_account_session",{},{token:owner.token});
  if(res.status===200&&await json(res)===true){ready=true;break;}
  void res.body?.cancel().catch(()=>{});
  await new Promise(resolve=>setTimeout(resolve,750));
 }
 assert.equal(ready,true);
 assert.equal(await expectJson(await rpc("confirm_active_account_session",{},{token:outside.token})),true);
 const job=randomUUID(),body=(action,after=0)=>({p_action:action,p_job:job,p_after:after});
 const jobCall=(action,token=owner.token,after=0)=>rpc("account_export_job",body(action,after),{token});
 const safeStatuses=new Set([200,201,204,400,401,403,404,409,422,429,500,502,503]);
 const safeCodes=new Set(["42501","PGRST202","PGRST203","PGRST301","PGRST302","PGRST303","22P02","42883","42P01","42703"]);
 const safeStates=new Set(["disabled","idle","ready","retry","failed"]);
 const offResponse=async res=>{
  safeStatus=safeStatuses.has(res.status)?String(res.status):"other";
  let data;
  try { data=await json(res); }
  catch {safeCode="unreadable";return {actualStatus:res.status,data:undefined};}
  safeCode=safeCodes.has(data?.code)?data.code:"other";
  return {actualStatus:res.status,data};
 };
 const beginOff=name=>{stage=name;safeStatus="none";safeCode="none";safeWorkerState="none";};
 beginOff("default_off_owner_route");
 // Read-only proof the exact export RPC is loaded, not just the older session helper.
 // An unresolved route is retryable but never counts as a privacy pass.
 let ownerRouteReady=false;
 for(let i=0;i<12;i++){
  const probe=await offResponse(await jobCall("status"));
  if(probe.actualStatus===403&&probe.data?.code==="42501"){ownerRouteReady=true;break;}
  if(probe.actualStatus!==404||probe.data?.code!=="PGRST202")break;
  if(i<11)await new Promise(resolve=>setTimeout(resolve,750));
 }
 assert.equal(ownerRouteReady,true);
 beginOff("default_off_owner");
 const heldOwner=await offResponse(await jobCall("request"));
 assert.equal(heldOwner.actualStatus,403);
 assert.equal(heldOwner.data?.code,"42501");
 beginOff("default_off_worker");
 const heldWorker=await offResponse(await rpc("run_account_export_worker",{},{admin:true}));
 safeWorkerState=safeStates.has(heldWorker.data)?heldWorker.data:"other";
 assert.equal(heldWorker.actualStatus,200);
 assert.equal(heldWorker.data,"disabled");
 assert.equal(sql("SELECT count(*) FROM hoopcheck_export_private.jobs;").trim(),"0");
 safeStatus="none";safeCode="none";safeWorkerState="none";
 stage="private Storage";
 const bucket=await call("/storage/v1/bucket",{admin:true,data:{id:"v5-private-fixture",name:"v5-private-fixture",public:false}});
 assert.ok([200,201].includes(bucket.status));await bucket.body?.cancel();
 const object="/storage/v1/object/v5-private-fixture/"+owner.id+"/scope.txt",authenticated=object.replace("/object/","/object/authenticated/");
 const marker="V5-SYNTHETIC-PRIVATE-ORIGINAL";
 const put=await call(object,{token:owner.token,bytes:Buffer.from(marker)});
 assert.ok([200,201].includes(put.status));await put.body?.cancel();
 const ownRead=await call(authenticated,{token:owner.token,method:"GET"});assert.equal(ownRead.status,200);
 const expected=Buffer.from(marker);
 const stream=ownRead.body?.getReader();
 assert.ok(stream);
 const parts=[];
 let observed=0;
 try {
  while(true) {
   const {done,value}=await stream.read();
   if(done)break;
   observed+=value.byteLength;
   assert.ok(observed<=expected.length);
   parts.push(value);
  }
 } finally {await stream.cancel().catch(()=>{});}
 assert.deepEqual(Buffer.concat(parts),expected);
 await denied(await call(authenticated,{token:outside.token,method:"GET"}),[400,401,403,404]);
 await denied(await call(authenticated,{method:"GET",anonymous:true}),[400,401,403,404]);
 stage="enable synthetic scope only";
 sql(`DO $f$ BEGIN
 IF (SELECT count(*) FROM hoopcheck_export_private.jobs)<>0 OR (SELECT count(*) FROM auth.users)<>2
 THEN RAISE EXCEPTION 'Fixture scope is not fresh'; END IF;
 END $f$;
 UPDATE hoopcheck_export_private.policy SET enabled=true,scope_version='owned-records-v5-comment-checks',
 download_ttl=interval '7 days',max_attempts=1,retry_delay=interval '1 second',request_interval=interval '1 day',max_rows=1000 WHERE singleton;`);
 stage="reject malformed and unsigned requests before any job";
 for(const data of [{...body("bad-action")},{...body("request"),p_job:"invalid"},{...body("request"),p_after:-1},{...body("request"),p_owner:outside.id}])
  await denied(await rpc("account_export_job",data,{token:owner.token}),[400,401,403,404,422]);
 await denied(await rpc("account_export_job",body("request"),{token:"not.a.valid-token"}),[401,403]);
 await denied(await rpc("account_export_job",body("request"),{anonymous:true}),[401,403,404]);
 assert.equal(sql("SELECT count(*) FROM hoopcheck_export_private.jobs;").trim(),"0");
 stage="one signed job";
 const first=await expectJson(await jobCall("request"));
 assert.equal(first.state,"queued");
 assert.equal(validate.validateExportResponse(first,"request",job,0).value.id,job);
 assert.deepEqual(first,await expectJson(await jobCall("request")));
 await denied(await jobCall("status",outside.token),[403]);
 await denied(await jobCall("download",outside.token),[403]);
 await denied(await jobCall("download"),[403]);
 await denied(await rpc("run_account_export_worker",{},{token:owner.token}),[403]);
 assert.equal(sql("SELECT count(*) FROM hoopcheck_export_private.jobs WHERE state='queued';").trim(),"1");
 assert.equal(await expectJson(await rpc("run_account_export_worker",{},{admin:true})),"ready");
 const state=await expectJson(await jobCall("status"));
 assert.equal(state.state,"ready");assert.equal(state.scope,"owned-records-v5-comment-checks");
 assert.ok(Date.parse(state.expires_at)-Date.now()>7*86400000-15000);
 stage="scope and pages";
 const rows=[];
 for(let offset=0;;){
  const b=await expectJson(await jobCall("download",owner.token,offset));
  const p=validate.validateExportResponse(b,"download",job,offset).value;
  assert.equal(p.complete,false);assert.equal(p.scope,state.scope);rows.push(...p.rows);
  assert.ok(rows.length<=1000);
  if(p.next_after===null)break;
  assert.ok(p.next_after>offset);offset=p.next_after;
 }
 assert.equal(rows.length,state.row_count);assert.ok(rows.length>50);
 const encoded=JSON.stringify(rows);
 assert.ok(encoded.includes("fixture-owner-")&&!encoded.includes("DO_NOT_INCLUDE_FOREIGN_FIXTURE")&&
  !encoded.includes(marker)&&!encoded.includes("v5-private-fixture")&&!encoded.includes("scope.txt"));
 assert.equal(rows.filter(r=>r.section==="comment_checks").length,4);
 await denied(await jobCall("download",outside.token),[403]);
 stage="expiry and revocation";
 assert.ok(uuid.test(job)&&uuid.test(owner.id));
 sql(`DO $f$ BEGIN
 UPDATE hoopcheck_export_private.jobs SET expires_at=clock_timestamp()-interval '1 second'
 WHERE id='${job}' AND owner_id='${owner.id}' AND state='ready';
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing exact fixture'; END IF;
 END $f$;`);
 await denied(await jobCall("download"),[403]);
 assert.equal((await expectJson(await jobCall("status"))).state,"expired");
 assert.equal(sql("SELECT count(*) FROM hoopcheck_export_private.records;").trim(),"0");
 const logout=await call("/auth/v1/logout?scope=global",{token:owner.token});
 assert.ok([200,204].includes(logout.status));await logout.body?.cancel();
 await denied(await jobCall("status"),[401,403]);
 assert.equal(await expectJson(await rpc("confirm_active_account_session",{},{token:outside.token})),true);
 console.log("isolated_signed_v5_go_true_postgrest_storage_pass");
 }
} catch {
 console.error("Synthetic signed V5 stack held at reviewed stage: "+stage+"; HTTP "+safeStatus+"; code "+safeCode+"; worker "+safeWorkerState);
 process.exitCode=2;
}
