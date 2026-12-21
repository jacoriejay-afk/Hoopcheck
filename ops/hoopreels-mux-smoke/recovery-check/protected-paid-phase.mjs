const stop=()=>Error("Protected paid Reel phase held; use authorized cleanup or reconciliation only");
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const sha=/^[a-f0-9]{40}$/;
const runId=/^[1-9][0-9]{0,19}$/;
const exactClip="1ab07d24dcfd776c23afe8ee4c5da43d9bf5177e572dccfe4dcd58e68258e78f";
const project="oibsppyngtbfaitlxlvl";
/** Review-only split orchestration. The callbacks come from the reviewed
 * protected job, not workflow user input. This module can never claim a
 * cleanup lease or decide whether the release has passed. */
export function createProtectedPaidPhase({scope,readPreflight,wiring,stopWorkers,withdrawSigned,inspectUncertain}={}){
 if(scope?.project!==project||!uuid.test(scope.reel??"")||!runId.test(scope.run??"")||
   !sha.test(scope.sha??"")||scope.digest!==exactClip||
   ![readPreflight,wiring,stopWorkers,withdrawSigned,inspectUncertain].every(f=>typeof f==="function"))throw stop();
 const expected=Object.freeze({...scope});
 let issued=false;
 return async()=>{
  if(issued)throw stop();
  issued=true;
  const p=await readPreflight(expected);
  if(p?.run!==expected.run||p.sha!==expected.sha||p.reel!==expected.reel||p.project!==project||p.digest!==exactClip||
   p.maxMicroUsd!==1000000||p.maxDurationMs!==10000||p.actualDurationMs!==1000||p.maxUploads!==1||
   p.reviewed!==true||p.testsOnly!==true||p.publicationDisabled!==true||p.ownerWithdrawalReady!==true||
   p.independentCleanupReady!==true||p.uncertainRecoveryReady!==true)throw stop();
  let stopped=false, stopAttempted=false, closureStarted=false, pending=false, inspection=null;
  async function ensureStopped(){
   if(stopped)return;
   if(stopAttempted)throw stop();
   stopAttempted=true;
   const receipt=await stopWorkers(expected);
   if(receipt?.reel!==expected.reel||receipt.originatingRun!==expected.run||receipt.project!==project||
      receipt.processingOff!==true||receipt.publicationOff!==true||receipt.newWorkOff!==true)throw stop();
   stopped=true;
  }
  try{
   const outcome=await wiring({
    // Paid wiring may hand back known proof; this callback is only a
    // signed withdrawal hand-off, never a provider or Storage deletion.
    async closeExact(close){
      if(closureStarted||close?.pin?.reel!==expected.reel||close.pin.digest!==exactClip||
        close.proof?.reel!==expected.reel||!["human_review","flagged"].includes(close.proof.result))throw stop();
      closureStarted=true;
      await ensureStopped();
      if(await withdrawSigned(close)!==true)throw stop();
      pending=true;
      return true;
    },
    // Store exact uncertainty for one read after the independent worker
    // stop. No provider write or guessing from missing identifiers here.
    async reconcileUncertain(v){
      if(inspection!==null||v?.pin?.reel!==expected.reel||v.pin.digest!==exactClip)throw stop();
      inspection=Object.freeze(v);return true;
    }
   });
   if(outcome!=="withdrawn_cleanup_pending"||!pending||!stopped)throw stop();
   return "withdrawn_cleanup_pending";
  }catch{
   await ensureStopped();
   if(inspection!==null)await inspectUncertain(inspection);
   throw stop();
  }
 };
}
