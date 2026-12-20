// Review-only direct Reel provider cleanup protocol. This is NOT a runtime
// entry point. No transport, secrets, process/env access or legacy cleanup.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const id=/^[A-Za-z0-9_-]{8,120}$/;
const robot=/^rjob_[A-Za-z0-9_-]{3,115}$/;
const terminal=new Set(["completed","errored","cancelled"]);
const active=new Set(["pending","processing"]);
const uploadTerminal=new Set(["cancelled","timed_out"]);
const withAsset=new Set(["moderation_submitted","human_review","flagged"]);
const hold=()=>({state:"held_requires_reconciliation"});
function valid(lease,reel){
 if(!lease||lease.reel_id!==reel||lease.source_kind!=="direct_draft"||
  ![lease.reel_id,lease.owner_id,lease.draft_id,lease.fence,lease.cleanup_fence].every(v=>typeof v==="string"&&uuid.test(v))||
  !lease.withdrawn||lease.withdrawn!==true||lease.no_new_work!==true||lease.excluded_from_catalog!==true||
  typeof lease.test_asset!=="boolean")return false;
 const {state,upload_id:u,asset_id:a,playback_id:p,moderation_id:r}=lease;
 if(state==="claimed")return [u,a,p,r].every(v=>v===null);
 if(state==="issued")return typeof u==="string"&&id.test(u)&&[a,p,r].every(v=>v===null);
 return withAsset.has(state)&&[u,a,p].every(v=>typeof v==="string"&&id.test(v))&&typeof r==="string"&&robot.test(r);
}
const matchesTest=(actual,expected)=>expected?actual===true:actual===false||actual===undefined;
function matchingUpload(u,j){
 const settings=u?.new_asset_settings;
 return u?.id===j.upload_id&&settings?.passthrough==="hc-reel-direct:"+j.reel_id&&
  matchesTest(settings.test,j.test_asset)&&
  (u.test===undefined||u.test===j.test_asset)&&
  Array.isArray(settings.playback_policies)&&settings.playback_policies.length===1&&settings.playback_policies[0]==="signed";
}
function matchingJob(r,j){
 return r?.id===j.moderation_id&&r.workflow==="moderate"&&r.parameters?.asset_id===j.asset_id&&
  r.parameters.on_flagged?.action==="delete_playback_ids";
}
function matchingAsset(a,j){
 return a?.id===j.asset_id&&a.passthrough==="hc-reel-direct:"+j.reel_id&&matchesTest(a.test,j.test_asset)&&
  ["ready","errored"].includes(a.status)&&
  Array.isArray(a.playback_ids)&&a.playback_ids.length<=1&&
  a.playback_ids.every(p=>p?.id===j.playback_id&&p.policy==="signed");
}
function terminalInventory(result,j){
 // The adapter must prove the whole asset-scoped list and attach its exact
 // filter. Unknown/unrelated jobs are never auto-cancelled or assumed terminal.
 return result?.asset_id===j.asset_id&&result.complete===true&&Array.isArray(result.jobs)&&
  result.jobs.length===1&&result.jobs[0]?.id===j.moderation_id&&result.jobs[0]?.workflow==="moderate"&&
  terminal.has(result.jobs[0].status);
}
/**
 * Contract: db.claim/verify/confirm transactionally fence a withdrawn direct
 * draft (see the review plan). mux is an injected operator adapter that returns
 * validated provider receipts, no simulated provider in a production caller.
 * Never consider an HTTP error or a missing Robot job confirmation of cleanup.
 */
export async function cleanupWithdrawnDirectReelMux({reelId,db,mux}={}){
 if(typeof reelId!=="string"||!uuid.test(reelId)||db?.withdrawalFenceV1!==true||mux?.exactIdentityV1!==true)return hold();
 const issued=await db.claim(reelId);
 if(!valid(issued,reelId)||(mux.testAssetsOnly===true&&(issued.test_asset!==true||typeof mux.projectBinding!=="string"||issued.project_binding!==mux.projectBinding)))return hold();
 const j=Object.freeze({...issued});
 const boundary=async()=>await db.verify(j)===true;
 const provider=async(call,...args)=>{
  if(!await boundary())return {trusted:false};
  let result;
  try { result=await mux[call](...args); } catch { return {trusted:false}; }
  return await boundary()?{trusted:true,result}:{trusted:false};
 };
 const finish=async proof=>await boundary()&&await db.confirm(j,Object.freeze(proof))===true
  ?{state:"provider_cleanup_confirmed",...proof}:hold();
 if(j.state==="claimed")return finish({upload:"not_issued",asset:"not_created",moderation:"not_submitted"});
 const first=await provider("getUpload",j.upload_id);
 if(!first.trusted||!matchingUpload(first.result,j))return hold();
 if(j.asset_id===null){
  let upload=first.result;
  if(upload.asset_id!=null)return hold();
  if(upload.status==="waiting"){
   const changed=await provider("cancelUpload",j.upload_id);
   if(!changed.trusted||!matchingUpload(changed.result,j)||changed.result.status!=="cancelled"||changed.result.asset_id!=null)return hold();
   const verified=await provider("getUpload",j.upload_id);
   if(!verified.trusted||!matchingUpload(verified.result,j))return hold();
   upload=verified.result;
  }
  if(!uploadTerminal.has(upload.status)||upload.asset_id!=null)return hold();
  return finish({upload:upload.status,asset:"not_created",moderation:"not_submitted"});
 }
 if(first.result.status!=="asset_created"||first.result.asset_id!==j.asset_id)return hold();
 let checked=await provider("getModeration",j.moderation_id);
 if(!checked.trusted||!matchingJob(checked.result,j))return hold();
 if(active.has(checked.result.status)){
  const cancelled=await provider("cancelJob",j.moderation_id);
  if(!cancelled.trusted||cancelled.result?.id!==j.moderation_id||cancelled.result?.workflow!=="moderate")return hold();
  checked=await provider("getModeration",j.moderation_id);
  if(!checked.trusted||!matchingJob(checked.result,j))return hold();
 }
 if(!terminal.has(checked.result.status))return hold();
 const inventory=await provider("listAllAssetJobs",j.asset_id);
 if(!inventory.trusted||!terminalInventory(inventory.result,j))return hold();
 const observed=await provider("getAsset",j.asset_id);
 if(!observed.trusted)return hold();
 if(!(observed.result?.state==="absent_confirmed"&&observed.result.id===j.asset_id)){
  if(!matchingAsset(observed.result,j))return hold();
  const removed=await provider("deleteAsset",j.asset_id);
  if(!removed.trusted||removed.result?.id!==j.asset_id||removed.result.state!=="delete_acknowledged")return hold();
  const gone=await provider("getAsset",j.asset_id);
  if(!gone.trusted||gone.result?.state!=="absent_confirmed"||gone.result.id!==j.asset_id)return hold();
 }
 return finish({upload:"asset_created",asset:"absent_confirmed",moderation:"terminal_retained_by_mux",moderation_status:checked.result.status});
}
