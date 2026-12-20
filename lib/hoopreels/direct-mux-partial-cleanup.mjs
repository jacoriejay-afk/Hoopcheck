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

export async function cleanupPartialDirectMux({binding,lease,db,mux}={}) {
 if(db?.partialCleanupV1!==true||mux?.isolatedCleanupV1!==true||
    mux.projectBinding!==binding?.environment)return hold();
 try {
  const frozen=Object.freeze({...lease});
  const plan=await partialPlan({binding,lease:frozen,db,mux});
  if(plan.state===hold().state)return hold();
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
