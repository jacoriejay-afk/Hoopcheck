import assert from "node:assert/strict";
import {test} from "node:test";
import {runVerificationWorkerCommand,runVerificationWorkerBatch,boundedStorageResponse} from "./run-verification-video-worker.mjs";
const ref="abcdefghijklmnopqrst",url="https://"+ref+".supabase.co";
const jwt=claims=>"e30."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".fixture";
const validationImage="local/validator@sha256:"+"a".repeat(64),safetyImage="local/safety@sha256:"+"b".repeat(64);
const env={HOOPCHECK_VERIFICATION_WORKER_ENABLED:"true",HOOPCHECK_VERIFICATION_WORKER_PROJECT_REF:ref,
 NEXT_PUBLIC_SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:jwt({role:"service_role",ref}),
 HOOPCHECK_VERIFICATION_VALIDATOR_IMAGE:validationImage,HOOPCHECK_VERIFICATION_SAFETY_IMAGE:safetyImage};
const imageInfo=image=>JSON.stringify({id:"sha256:"+(image===validationImage?"c":"d").repeat(64),digests:[image]});
test("worker fails before creating client or claiming when opt-in or approved local images are missing",async()=>{
 let clients=0,workers=0;
 const base={createAdmin:async()=>{clients++;return {};},worker:async()=>{workers++;return {state:"idle"};},inspect:(_cmd,args)=>imageInfo(args.at(-1))};
 for(const change of [{HOOPCHECK_VERIFICATION_WORKER_ENABLED:"false"},{NEXT_PUBLIC_SUPABASE_URL:"https://other.example"},{SUPABASE_SERVICE_ROLE_KEY:jwt({role:"authenticated",ref})},{SUPABASE_SERVICE_ROLE_KEY:jwt({role:"service_role",ref:"other"})},{HOOPCHECK_VERIFICATION_SAFETY_IMAGE:"latest"},{HOOPCHECK_VERIFICATION_SAFETY_IMAGE:validationImage},{HOOPCHECK_VERIFICATION_SAFETY_IMAGE:"different@sha256:"+"a".repeat(64)}]){
  await assert.rejects(runVerificationWorkerCommand({...base,env:{...env,...change}}));
 }
 await assert.rejects(runVerificationWorkerCommand({...base,env,inspect:()=>JSON.stringify([])}));
 // Distinct registry manifests can point to the same local image configuration.
 await assert.rejects(runVerificationWorkerCommand({...base,env,inspect:(_cmd,args)=>JSON.stringify({id:"sha256:"+"e".repeat(64),digests:[args.at(-1)]})}));
 await assert.rejects(runVerificationWorkerCommand({...base,env,inspect:(_cmd,args)=>JSON.stringify({id:"invalid",digests:[args.at(-1)]})}));
 assert.equal(clients,0);assert.equal(workers,0);
});
test("one invocation verifies both pinned images then processes at most one claim and projects only state",async()=>{
 const calls=[],admin={};
 const result=await runVerificationWorkerCommand({env,inspect:(command,args)=>{assert.equal(command,"docker");assert.deepEqual(args.slice(0,3),["image","inspect","--format"]);calls.push(args.at(-1));return imageInfo(args.at(-1));},createAdmin:async(u,k)=>{assert.equal(u,url);assert.equal(k,env.SUPABASE_SERVICE_ROLE_KEY);calls.push("client");return admin;},worker:async args=>{assert.deepEqual(args,{admin,validationImage,safetyImage,enabled:true});calls.push("worker");return {state:"pending_review",private:"not returned"};}});
 assert.deepEqual(calls,[validationImage,safetyImage,"client","worker"]);
 assert.deepEqual(result,{state:"pending_review"});
});

test("worker transport stays on the approved project, rejects redirects and preserves cancellation",async t=>{
 const transport=t.mock.method(globalThis,"fetch",async()=>new Response("ok"));
 await runVerificationWorkerCommand({
  env,
  inspect:(_cmd,args)=>imageInfo(args.at(-1)),
  createAdmin:async(_url,_key,options)=>options.global,
  worker:async({admin})=>{
   await assert.rejects(admin.fetch("https://other.example/storage/v1/object"),/unavailable/);
   assert.equal(transport.mock.callCount(),0);
   const controller=new AbortController();
   const endpoint=url+"/storage/v1/object";
   await admin.fetch(new Request(endpoint,{signal:controller.signal}),{redirect:"follow"});
   const [,options]=transport.mock.calls[0].arguments;
   assert.equal(options.redirect,"error");
   assert.equal(options.signal.aborted,false);
   controller.abort();
   assert.equal(options.signal.aborted,true);
   return {state:"idle"};
  },
 });
});

test("worker bounds actual download bytes even with absent or misleading content length",async()=>{
 const chunks=parts=>new ReadableStream({start(controller){for(const part of parts)controller.enqueue(new Uint8Array(part));controller.close();}});
 const valid=await boundedStorageResponse(new Response(chunks([[1,2],[3,4]]),{headers:{"content-type":"video/mp4"}}),4);
 assert.deepEqual([...new Uint8Array(await valid.arrayBuffer())],[1,2,3,4]);
 assert.equal(valid.headers.get("content-type"),"video/mp4");
 for(const length of [null,"1","4"]){
  const headers=length===null?{}:{"content-length":length};
  const result=await boundedStorageResponse(new Response(chunks([[1,2],[3,4,5]]),{headers}),4);
  await assert.rejects(result.blob(),/unavailable/);
 }
 for(const length of ["5","invalid","9007199254740993"])await assert.rejects(boundedStorageResponse(new Response("x",{headers:{"content-length":length}}),4),/unavailable/);
 assert.equal((await boundedStorageResponse(new Response(null,{status:204}),4)).status,204);
});
test("actual worker fetch rejects oversized storage response before SDK buffering",async t=>{
 const transport=t.mock.method(globalThis,"fetch",async()=>new Response("small",{headers:{"content-length":String(50*1024*1024+1)}}));
 await runVerificationWorkerCommand({env,inspect:(_cmd,args)=>imageInfo(args.at(-1)),createAdmin:async(_u,_k,options)=>options.global,worker:async({admin})=>{
  await assert.rejects(admin.fetch(url+"/storage/v1/object/authenticated/native2-verification-staging/fixture"),/unavailable/);
  await assert.rejects(admin.fetch(url+"/rest/v1/rpc/fixture",{method:"POST"}),/unavailable/);
  assert.equal(transport.mock.callCount(),2);
  return {state:"idle"};
 }});
});

test("worker control responses and storage errors have a separate small byte ceiling",async t=>{
 const bytes=1024*1024;
 let count=0;
 t.mock.method(globalThis,"fetch",async()=>++count===1?new Response("ok"):new Response(new Uint8Array(bytes+1),{status:count===3?503:200}));
 await runVerificationWorkerCommand({env,inspect:(_cmd,args)=>imageInfo(args.at(-1)),createAdmin:async(_u,_k,options)=>options.global,worker:async({admin})=>{
  const endpoint=url+"/rest/v1/rpc/fixture";
  assert.equal(await (await admin.fetch(endpoint,{method:"POST"})).text(),"ok");
  await assert.rejects((await admin.fetch(endpoint,{method:"POST"})).arrayBuffer(),/unavailable/);
  await assert.rejects((await admin.fetch(url+"/storage/v1/object/fixture")).arrayBuffer(),/unavailable/);
  return {state:"idle"};
 }});
});

test("approved verification host drains distinct claims serially and stops on ambiguous outcomes",async()=>{
 let calls=0,inspections=0,active=false;
 const options={env:{...env,HOOPCHECK_VERIFICATION_WORKER_MAX_JOBS:"5"},inspect:(_cmd,args)=>{inspections++;return imageInfo(args.at(-1));},createAdmin:async()=>({}),worker:async()=>{
  assert.equal(active,false);active=true;await Promise.resolve();active=false;
  return {state:++calls===3?"requires_reconciliation":"pending_review",private:"not exposed"};
 }};
 assert.deepEqual(await runVerificationWorkerBatch(options),{state:"requires_reconciliation",processed:2});
 assert.equal(calls,3);assert.equal(inspections,6);
 calls=0;
 assert.deepEqual(await runVerificationWorkerBatch({...options,worker:async()=>{calls++;return {state:"idle"};}}),{state:"idle",processed:0});
 assert.equal(calls,1);
 calls=0;
 assert.deepEqual(await runVerificationWorkerBatch({...options,env:{...env,HOOPCHECK_VERIFICATION_WORKER_MAX_JOBS:"2"},worker:async()=>{calls++;return {state:"pending_review"};}}),{state:"limit_reached",processed:2});
 assert.equal(calls,2);
 calls=0;
 await assert.rejects(runVerificationWorkerBatch({...options,worker:async()=>{calls++;throw Error("uncertain acknowledgement");}}));
 assert.equal(calls,1);
 for(const raw of ["0","6","1.5","01","true"," 2",""]){
  await assert.rejects(runVerificationWorkerBatch({...options,env:{...env,HOOPCHECK_VERIFICATION_WORKER_MAX_JOBS:raw},worker:async()=>{throw Error("must not claim");}}),/configuration unavailable/);
 }
});
