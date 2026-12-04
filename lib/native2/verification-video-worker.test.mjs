import assert from "node:assert/strict";
import {test} from "node:test";
import {runVerificationWorkerOnce,runConfiguredVerificationWorkerOnce} from "./verification-video-worker.mjs";
const id="11111111-1111-4111-8111-111111111111";
function fixture({idle=false,denied=false,fail=false}={}){
 let claim;const calls=[];
 const admin={async rpc(name,args){
  calls.push(name);
  if(name==="claim_native2_verification_processing"){claim=args.p_claim;return {data:idle?null:id};}
  assert.equal(args.p_claim,claim);assert.equal(args.p_reservation,id);assert.equal(args.p_success,!fail);
  return {data:!denied};
 }};
 const params={admin,image:"fixture",enabled:true,screenInSandbox:async()=>({cleared:false}),
  sandboxFactory:()=>async()=>({}),processReservation:async(input)=>{
   assert.equal(input.reservationId,id);assert.equal(input.enabled,true);assert.equal(input.screenInSandbox,params.screenInSandbox);
   if(fail)throw Error("private diagnostic");
   return {state:"pending_review",assetId:id};
  }};
 return {params,calls};
}
test("default off and missing screening do not claim jobs",async()=>{
 const f=fixture();
 await assert.rejects(runVerificationWorkerOnce({...f.params,enabled:false}));
 await assert.rejects(runVerificationWorkerOnce({...f.params,screenInSandbox:undefined}));
 assert.equal(f.calls.length,0);
});
test("idle, processed and failed claims are bounded and not retried",async()=>{
 for(const [opts,state,count] of [[{idle:true},"idle",1],[{},"pending_review",2],[{fail:true},"requires_reconciliation",2]]){
  const f=fixture(opts);assert.deepEqual(await runVerificationWorkerOnce(f.params),{state});assert.equal(f.calls.length,count);
 }
 const f=fixture({denied:true});await assert.rejects(runVerificationWorkerOnce(f.params));assert.equal(f.calls.length,2);
});

test("configured worker requires distinct approved digest-pinned image inputs before claiming",async()=>{
 const validationImage="local/validation@sha256:"+"a".repeat(64),safetyImage="local/safety@sha256:"+"b".repeat(64);
 let calls=0;
 const screen=async()=>({cleared:false});
 const params={admin:{},validationImage,safetyImage,enabled:true,safetyFactory:({image,enabled})=>{assert.equal(image,safetyImage);assert.equal(enabled,true);return screen;},worker:async input=>{calls++;assert.equal(input.image,validationImage);assert.equal(input.screenInSandbox,screen);return {state:"idle"};}};
 for(const change of [{enabled:false},{safetyImage:"latest"},{safetyImage:validationImage},{safetyImage:"local/alias@sha256:"+"a".repeat(64)},{safetyImage:undefined}]){
  await assert.rejects(runConfiguredVerificationWorkerOnce({...params,...change}));
 }
 assert.equal(calls,0);
 assert.deepEqual(await runConfiguredVerificationWorkerOnce(params),{state:"idle"});
 assert.equal(calls,1);
});
