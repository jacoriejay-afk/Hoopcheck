// Review-only. Exact terminal Test cleanup; no credentials or generic network.
const hold=()=>Error("Held: exact read-only provider reconciliation required");
const terminals=new Set(["completed","errored","cancelled"]);
const objId=/^[A-Za-z0-9_-]{8,120}$/, robot=/^rjob_[A-Za-z0-9_-]{3,115}$/;
const valid=l=>l?.test_asset===true&&l.project_binding==="imgi34"&&l.source_kind==="direct_draft"&&l.withdrawn===true&&
 l.no_new_work===true&&l.excluded_from_catalog===true&&["human_review","flagged"].includes(l.state)&&
 [l.asset_id,l.upload_id,l.playback_id].every(x=>objId.test(x??""))&&robot.test(l.moderation_id??"");
const match=(w,l)=>w?.reel===l.reel_id&&w?.fence===l.fence&&w?.cleanupFence===l.cleanup_fence&&w?.project==="imgi34"&&
 w?.asset===l.asset_id&&w?.upload===l.upload_id&&w?.job===l.moderation_id&&w?.playback===l.playback_id&&terminals.has(w?.status);
const assetMatches=(a,l)=>a?.id===l.asset_id&&a.test===true&&a.passthrough==="hc-reel-direct:"+l.reel_id&&
 ["ready","errored"].includes(a.status)&&Array.isArray(a.playback_ids)&&a.playback_ids.length<=1&&
 a.playback_ids.every(p=>p?.id===l.playback_id&&p.policy==="signed");
async function terminalEvidence(p,l,check){
 if(await check()!==true)return null;
 const u=await p.getUpload(l.upload_id),s=u?.new_asset_settings;
 if(u?.id!==l.upload_id||u.status!=="asset_created"||u.asset_id!==l.asset_id||
  (u.test!==undefined&&u.test!==true)||s?.test!==true||s.passthrough!=="hc-reel-direct:"+l.reel_id||
  s.playback_policies?.length!==1||s.playback_policies[0]!=="signed")return null;
 if(await check()!==true)return null;
 const i=await p.listAllAssetJobs(l.asset_id);
 if(i?.asset_id!==l.asset_id||i.complete!==true||!Array.isArray(i.jobs)||i.jobs.length!==1)return null;
 const [m]=i.jobs;
 if(m.id!==l.moderation_id||m.workflow!=="moderate"||!terminals.has(m.status))return null;
 if(await check()!==true)return null;
 const j=await p.getModeration(l.moderation_id),q=j?.parameters;
 return j?.id===m.id&&j.workflow==="moderate"&&j.status===m.status&&q?.asset_id===l.asset_id&&
 q.sampling_interval===5&&q.max_samples===3&&q.include_transcript===true&&q.thresholds?.sexual===0.3&&
 q.thresholds?.violence===0.4&&q.on_flagged?.action==="delete_playback_ids"?j.status:null;
}
/** Capability submit records the pre-delete witness *once* before HTTP DELETE.
 * An unknown submit or DELETE response is never replayed. */
export async function deleteExactProtectedMux({lease,db,provider}){
 if(!valid(lease)||provider?.projectBinding!=="imgi34"||provider.testAssetsOnly!==true||
   await db.verify(lease)!==true)throw hold();
 const status=await terminalEvidence(provider,lease,()=>db.verify(lease));
 if(!status||await db.verify(lease)!==true||!assetMatches(await provider.getAsset(lease.asset_id),lease)||await db.verify(lease)!==true)throw hold();
 const w=Object.freeze({reel:lease.reel_id,fence:lease.fence,cleanupFence:lease.cleanup_fence,project:"imgi34",
  asset:lease.asset_id,upload:lease.upload_id,job:lease.moderation_id,playback:lease.playback_id,status});
 if(await db.prepareDeleteOnce(lease,w)!==true||await db.verify(lease)!==true)throw hold();
 const r=await provider.deleteAsset(lease.asset_id);
 if(r?.id!==lease.asset_id||r.state!=="delete_acknowledged")throw hold();
 return "delete_acknowledged";
}
/** A separate read-only function; no DELETE/cancel/claim/confirmation interface.
 * If the asset still exists after a lost response, hold without a retry. */
export async function reconcileProtectedMuxAbsence({lease,db,provider}){
 try{
  if(!valid(lease)||provider?.projectBinding!=="imgi34"||provider.testAssetsOnly!==true||await db.verify(lease)!==true)return null;
  const w=await db.readDeleteWitness(lease);
  if(!match(w,lease))return null;
  for(let i=0;i<2;i++){
   if(await db.verify(lease)!==true||(await terminalEvidence(provider,lease,()=>db.verify(lease)))!==w.status||await db.verify(lease)!==true)return null;
   const a=await provider.observePriorAssetAbsence(w.asset);
   if(a?.id!==w.asset||a.state!=="absent_confirmed"||await db.verify(lease)!==true)return null;
   const re=await db.readDeleteWitness(lease);
   if(!match(re,lease)||re.status!==w.status||re.witnessId!==w.witnessId||!w.witnessId)return null;
  }
  return Object.freeze({upload:"asset_created",asset:"absent_confirmed",moderation:"terminal_retained_by_mux",moderation_status:w.status});
 }catch{return null;}
}
