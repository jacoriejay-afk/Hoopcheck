import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createProtectedPaidPhase as create} from './protected-paid-phase.mjs';
const scope={project:"oibsppyngtbfaitlxlvl",reel:"00000000-0000-4000-8000-000000000001",run:"123456",sha:"d".repeat(40),
 digest:"1ab07d24dcfd776c23afe8ee4c5da43d9bf5177e572dccfe4dcd58e68258e78f"};
const pin={reel:scope.reel,digest:scope.digest},proof={reel:scope.reel,result:"human_review"};
function fixture(o={}){
 const trace=[];
 const run=create({scope,readPreflight:async()=>({...scope,maxMicroUsd:1000000,maxDurationMs:10000,actualDurationMs:1000,maxUploads:1,reviewed:true,testsOnly:true,
  publicationDisabled:true,ownerWithdrawalReady:true,independentCleanupReady:true,uncertainRecoveryReady:true,...o.preflight}),
  wiring:async({closeExact,reconcileUncertain})=>{
   trace.push("provider-phase");
   if(o.lost){
    await reconcileUncertain({pin,upload:null});
    throw Error("unknown");
   }
   if(o.closeWithoutReceipt)return "withdrawn_cleanup_pending";
   await closeExact({pin,proof});
   if(o.playbackFails)throw Error("not acceptable");
   return "withdrawn_cleanup_pending";
  },
  stopWorkers:async()=>{trace.push("workers-off");if(o.stopLost)throw Error("unknown");
   return {reel:scope.reel,originatingRun:o.stopWrong?"other":scope.run,project:scope.project,processingOff:true,publicationOff:true,newWorkOff:true};},
  withdrawSigned:async()=>{trace.push("owner-withdraw");return !o.withdrawFails;},
  inspectUncertain:async()=>{trace.push("read-only inspection");}
 });
 return {run,trace};
}
test("no provider phase if independent cleanup readiness, owner proof or exact cost is absent",async()=>{
 for(const preflight of [{independentCleanupReady:false},{uncertainRecoveryReady:false},{ownerWithdrawalReady:false},{maxMicroUsd:1000001},{actualDurationMs:1001},{run:"999"}]){
  const f=fixture({preflight});await assert.rejects(f.run());assert.deepEqual(f.trace,[]);
 }
});
test("signs owner withdrawal only after exact stopped-worker receipt and yields pending, never released",async()=>{
 const f=fixture();assert.equal(await f.run(),"withdrawn_cleanup_pending");
 await assert.rejects(f.run());assert.deepEqual(f.trace,["provider-phase","workers-off","owner-withdraw"]);
});
test("uncertain provider result shuts down and then inspects, never reissues",async()=>{
 const f=fixture({lost:true});await assert.rejects(f.run());await assert.rejects(f.run());
 assert.deepEqual(f.trace,["provider-phase","workers-off","read-only inspection"]);
});
test("unknown stop ack or wrong receipt never retries or signs withdrawal",async()=>{
 for(const o of [{stopLost:true},{stopWrong:true}]){
  const f=fixture(o);await assert.rejects(f.run());assert.deepEqual(f.trace,["provider-phase","workers-off"]);
 }
});
test("failed playback still withdraws and fails release evidence; unacknowledged withdrawal remains held",async()=>{
 for(const o of [{playbackFails:true},{withdrawFails:true},{closeWithoutReceipt:true}]){
  const f=fixture(o);await assert.rejects(f.run());assert.equal(f.trace.filter(x=>x==="workers-off").length,1);
  assert.equal(f.trace.includes("owner-withdraw"),!o.closeWithoutReceipt);
 }
});
