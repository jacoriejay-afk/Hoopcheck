// Isolated review-only orchestration. Only a durable one-shot permit can
// authorize a provider write. Never creates a provider resource or sends bytes.
import {partialPlan} from "./direct-mux-partial-plan.mjs";

const hold=()=>({state:"held_requires_reconciliation"});
const more=()=>({state:"readback_pending"});
const actions=Object.freeze({
 cancel_exact_upload_then_recheck:["cancel_upload","cancelUpload","uploadId"],
 cancel_exact_job_then_recheck:["cancel_job","cancelJob","jobId"],
 delete_exact_asset_after_recheck:["delete_asset","deleteAsset","assetId"],
});

// Recover a prior DELETE acknowledgement without issuing a second DELETE.
// Only the durable witness can name the subject, and the provider must give
// two consistent positive upload/job readbacks and structured exact absences.
async function closeLostDelete({binding,lease,db,mux}) {
 if(typeof db.witness!=="function"||typeof db.confirmPriorAbsence!=="function"||
   typeof mux.observePriorAssetAbsence!=="function")return hold();
 const witness=await db.witness(lease),id=/^[A-Za-z0-9_-]{8,120}$/;
 if(witness?.state!=="delete_exact_asset_after_recheck"||
   !id.test(witness.uploadId??"")||!id.test(witness.assetId??"")||
   witness.uploadId!==lease.upload_id||(lease.asset_id!==null&&witness.assetId!==lease.asset_id)||
   !["transferring","transferred","moderation_creating"].includes(lease.state))return hold();
 const same=async()=>await db.verify(lease)===true&&
  JSON.stringify(await db.witness(lease))===JSON.stringify(witness);
 const terminal=new Set(["completed","cancelled","errored"]);
 const read=async()=> {
  if(!await same())return false;
  const upload=await mux.getUpload(witness.uploadId), settings=upload?.new_asset_settings;
  if(upload?.id!==witness.uploadId||upload?.status!=="asset_created"||upload?.asset_id!==witness.assetId||
     settings?.passthrough!=="hc-reel-direct:"+binding.reel||settings.test!==true||
     (upload.test!==undefined&&upload.test!==true)||!Array.isArray(settings.playback_policies)||
     settings.playback_policies.length!==1||settings.playback_policies[0]!=="signed")return false;
  if(!await same())return false;
  const inventory=await mux.listAllAssetJobs(witness.assetId),jobs=inventory?.jobs;
  if(inventory?.asset_id!==witness.assetId||inventory.complete!==true||!Array.isArray(jobs)||
     jobs.length!==(witness.jobId===null?0:1))return false;
  if(witness.jobId!==null){
   if(lease.state!=="moderation_creating"||!/^rjob_[A-Za-z0-9_-]{3,115}$/.test(witness.jobId)||
     jobs[0]?.id!==witness.jobId||jobs[0]?.workflow!=="moderate"||!terminal.has(jobs[0].status)||
     !await same())return false;
   const job=await mux.getModeration(witness.jobId), q=job?.parameters;
   if(job?.id!==witness.jobId||job.workflow!=="moderate"||job.status!==jobs[0].status||
      q?.asset_id!==witness.assetId||q.sampling_interval!==5||q.max_samples!==3||q.include_transcript!==true||
      q.thresholds?.sexual!==0.3||q.thresholds?.violence!==0.4||q.on_flagged?.action!=="delete_playback_ids")return false;
  }else if(lease.state==="moderation_creating")return false;
  if(!await same())return false;
  const absent=await mux.observePriorAssetAbsence(witness.assetId);
  return absent?.id===witness.assetId&&absent.state==="absent_confirmed"&&await same();
 };
 return await read()&&await read()&&await db.confirmPriorAbsence(lease,witness)===true ?
  {state:"provider_cleanup_confirmed"}:hold();
}

export async function cleanupPartialDirectMux({binding,lease,db,mux}={}) {
 if(db?.partialCleanupV1!==true||mux?.isolatedCleanupV1!==true||
    mux.projectBinding!==binding?.environment)return hold();
 try {
  const frozen=Object.freeze({...lease});
  const plan=await partialPlan({binding,lease:frozen,db,mux});
  if(plan.state===hold().state)
   return await closeLostDelete({binding,lease:frozen,db,mux});
  if(plan.state==="verify_no_linked_asset"){
   // An exact, positively known terminal upload is not an empty-list inference.
   const repeated=await partialPlan({binding,lease:frozen,db,mux});
   if(JSON.stringify(plan)!==JSON.stringify(repeated))return hold();
   return await db.finish(frozen,plan)===true?{state:"provider_cleanup_confirmed"}:hold();
  }
  const [op,method,field]=actions[plan.state]??[];
  if(!op)return hold();
  const repeat=await partialPlan({binding,lease:frozen,db,mux});
  if(JSON.stringify(plan)!==JSON.stringify(repeat))return hold();
  const permit=await db.reserve(frozen,op,plan);
  if(!permit||permit.action!==op||permit.target!==plan[field]||
     await db.verifyPermit(frozen,op,plan,permit)!==true)return hold();
  // reserve consumes the unique action before the request. Do not retry even
  // after a timeout, exception, crash or a lost reply.
  const result=await mux[method](plan[field]);
  if(await db.verifyPermit(frozen,op,plan,permit)!==true)return hold();
  if(op==="delete_asset"){
   if(result?.id!==plan.assetId||result.state!=="delete_acknowledged")return hold();
   const gone=await mux.getAsset(plan.assetId);
   if(gone?.id!==plan.assetId||gone.state!=="absent_confirmed"||
      await db.verifyPermit(frozen,op,plan,permit)!==true)return hold();
   return await db.finish(frozen,plan,permit)===true?{state:"provider_cleanup_confirmed"}:hold();
  }
  // Cancellation receipts are not closure. The next invocation only advances
  // if the exact positive readback for this upload/job permits a new action.
  return result?.id===plan[field]?more():hold();
 }catch{return hold();}
}
