import assert from "node:assert/strict";
import {test} from "node:test";
import {runVerificationWorkerCommand} from "./run-verification-video-worker.mjs";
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
