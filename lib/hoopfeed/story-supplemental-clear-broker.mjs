// Clear-capable native broker for the Story supplemental seam. Wraps the
// existing capped native broker (every pre-existing method keeps its
// exact capped behavior — its finishMachineScan still rejects `clear`)
// and adds exactly ONE new method, finishMachineScanClear, which submits
// a `clear` verdict pair to the same finish_machine_story_scan contract
// through the same machine-moderator role channel.
//
// The clear method enforces the pair invariant structurally: visual
// `clear` requires audio `clear` or `no_audio`; audio `clear` requires
// visual `clear`. It accepts no other new vocabulary. Whether a clear
// may be asserted at all is decided upstream by
// decideStoryClearFinish (story-supplemental-clear-adapter.mjs) on the
// complete receipt-bound coverage set; this broker only refuses
// malformed or inconsistent receipts and binds them to the exact
// permit/job/scan identity, like the capped broker.
import {createStorySupplementalNativeBroker,STORY_SUPPLEMENTAL_NATIVE_SQL as sql} from './story-supplemental-native-broker.mjs';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hex=/^[a-f0-9]{64}$/;
const valid=x=>[x?.permit_id,x?.job_id,x?.scan_id,x?.fence].every(v=>uuid.test(v??''))&&[x?.video_sha256,x?.thumbnail_sha256,x?.source_sha256].every(v=>hex.test(v??''));
export function createStorySupplementalClearBroker({identity,executorQuery,stopperQuery,machineQuery,readExact,readTranscript,assertRoleBinding}={}){
 if(!valid(identity)||typeof readTranscript!=='function')throw Error('Unapproved clear Story broker');
 // The capped broker requires Mux-evidence callbacks at construction;
 // the clear composition never calls them (its coverage set is the
 // OpenAI frame/transcript set, not Mux evidence), so they are bound to
 // a permanent null. readExact is forwarded unchanged.
 const base=createStorySupplementalNativeBroker({identity,executorQuery,stopperQuery,machineQuery,readExact,readMuxEvidence:async()=>null,readCaption:async()=>null,assertRoleBinding});
 const bound=Object.freeze({...identity});
 const same=x=>valid(x)&&Object.keys(bound).every(k=>x[k]===bound[k]);
 const confirm=r=>Array.isArray(r?.rows)&&r.rows.length===1&&r.rows[0]?.accepted===true;
 return Object.freeze({
  ...base,
  readTranscript:async x=>same(x)&&await assertRoleBinding('hoopcheck_story_supplemental_executor',bound)===true?readTranscript(x):null,
  finishMachineScanClear:async x=>{
   if(!same(x)||!hex.test(x.evidence_sha256??''))return false;
   // This method exists only for clear finishes; every other verdict
   // pair must travel the pre-existing capped finishMachineScan.
   if(x.visual!=='clear'||!['clear','no_audio'].includes(x.audio))return false;
   if(await assertRoleBinding('hoopcheck_story_machine_moderator',bound)!==true)return false;
   return confirm(await machineQuery(sql.finish,[bound.job_id,bound.scan_id,bound.fence,bound.video_sha256,bound.thumbnail_sha256,x.evidence_sha256,x.visual,x.audio]));
  }
 });
}
