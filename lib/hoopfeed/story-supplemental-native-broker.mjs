// Native SQL bridge for the already-composed worker. Service-role HTTP,
// implicit credentials, login-role fallback and arbitrary SQL are forbidden.
// Caller must independently authenticate the dedicated role sessions and bind
// exact private reads/provider evidence. This module never opens connections.
import {createHash} from 'node:crypto';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hex=/^[a-f0-9]{64}$/;
const id=/^[A-Za-z0-9_-]{8,120}$/;
const lang=/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/;
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const STORY_SUPPLEMENTAL_NATIVE_SQL=Object.freeze({
 begin:'select hoopcheck_story_inspection.begin_supplemental_attempt($1::uuid,$2::uuid,$3::uuid,$4::text) as accepted',
 check:'select hoopcheck_story_inspection.check_supplemental_scan($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text,$6::text) as accepted',
 caption:'select hoopcheck_story_inspection.reserve_supplemental_caption($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text) as accepted',
 stop:'select hoopcheck_story_inspection.stop_supplemental_attempt($1::uuid,$2::uuid,$3::uuid,$4::text) as accepted',
 finish:'select hoopcheck_story_inspection.finish_machine_story_scan($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text,$6::text,$7::text,$8::text) as accepted',
 reserve:'select hoopcheck_story_inspection.reserve_supplemental_request($1::uuid,$2::uuid,$3::uuid,$4::text,$5::integer,$6::text,$7::text) as accepted',
 settle:'select hoopcheck_story_inspection.settle_supplemental_request($1::uuid,$2::uuid,$3::uuid,$4::text,$5::integer,$6::text,$7::text,$8::text,$9::text) as accepted'
});
const sql=STORY_SUPPLEMENTAL_NATIVE_SQL;
const confirm=r=>Array.isArray(r?.rows)&&r.rows.length===1&&r.rows[0]?.accepted===true;
const valid=x=>[x?.permit_id,x?.job_id,x?.scan_id,x?.fence].every(v=>uuid.test(v??''))&&[x?.video_sha256,x?.thumbnail_sha256,x?.source_sha256].every(v=>hex.test(v??''));
export function createStorySupplementalNativeBroker({identity,executorQuery,stopperQuery,machineQuery,readExact,readMuxEvidence,readCaption,assertRoleBinding}={}){
 if(!valid(identity)||![executorQuery,stopperQuery,machineQuery,readExact,readMuxEvidence,readCaption,assertRoleBinding].every(v=>typeof v==='function')||
 executorQuery===stopperQuery||executorQuery===machineQuery||stopperQuery===machineQuery)throw Error('Unapproved native Story broker');
 const bound=Object.freeze({...identity}),same=x=>valid(x)&&Object.keys(bound).every(k=>x[k]===bound[k]);
 const base=[bound.permit_id,bound.job_id,bound.scan_id,bound.video_sha256];
 async function run(role,query,statement,params){
  if(await assertRoleBinding(role,bound)!==true)return false;
  return confirm(await query(statement,params));
 }
 const execute=(statement,params)=>run('hoopcheck_story_supplemental_executor',executorQuery,statement,params);
 return Object.freeze({
  begin:x=>same(x)?execute(sql.begin,base):false,
  assertScanCurrent:x=>same(x)?execute(sql.check,[bound.job_id,bound.scan_id,bound.fence,bound.video_sha256,bound.thumbnail_sha256,bound.source_sha256]):false,
  readExact:async c=>c?.job_id===bound.job_id&&c?.scan_id===bound.scan_id&&c?.fence===bound.fence&&c?.video_sha256===bound.video_sha256&&c?.thumbnail_sha256===bound.thumbnail_sha256&&c?.source_sha256===bound.source_sha256&&await assertRoleBinding('hoopcheck_story_supplemental_executor',bound)===true?readExact(c):null,
  readMuxEvidence:async x=>same(x)&&await assertRoleBinding('hoopcheck_story_supplemental_executor',bound)===true?readMuxEvidence(x):null,
  readCaption:async(x,mux)=>same(x)&&mux?.scan_id===bound.scan_id&&mux.video_sha256===bound.video_sha256&&await assertRoleBinding('hoopcheck_story_supplemental_executor',bound)===true?readCaption(x,mux):null,
  reserveCaptionRead:(x,c)=>{
   if(!same(x)||c?.job_id!==bound.job_id||c.scan_id!==bound.scan_id||c.fence!==bound.fence||c.video_sha256!==bound.video_sha256||
    !hex.test(c.mux_evidence_sha256??'')||![c.asset_id,c.track_id,c.playback_id].every(v=>id.test(v??''))||!lang.test(c.language??'')||
    !Number.isSafeInteger(c.duration_ms)||c.duration_ms<1||c.duration_ms>60000||!Number.isFinite(Date.parse(c.expires_at)))return false;
   const read_sha=digest({job_id:c.job_id,scan_id:c.scan_id,fence:c.fence,video_sha256:c.video_sha256,mux_evidence_sha256:c.mux_evidence_sha256,asset_id:c.asset_id,track_id:c.track_id,playback_id:c.playback_id,language:c.language,duration_ms:c.duration_ms,expires_at:c.expires_at});
   return execute(sql.caption,[...base,read_sha]);
  },
  // Only the two exact parameterized reservation statements are allowed
  // across the worker's query interface; no arbitrary query forwarding.
  querySupplemental:async(statement,params)=>{
   if(!Array.isArray(params)||![sql.reserve,sql.settle].includes(statement)||params.length!==(statement===sql.reserve?7:9)||!base.every((v,i)=>v===params[i])||
    !Number.isSafeInteger(params[4])||params[4]<1||params[4]>481||!hex.test(params[5]??'')||!['image_url','text'].includes(params[6])||
    statement===sql.settle&&(!['no_signal','review'].includes(params[7])||!hex.test(params[8]??'')))return {rows:[{accepted:false}]};
   return {rows:[{accepted:await execute(statement,params)}]};
  },
  stop:x=>same(x)?run('hoopcheck_story_supplemental_stopper',stopperQuery,sql.stop,base):false,
  finishMachineScan:x=>{
   if(!same(x)||!hex.test(x.evidence_sha256??'')||!['flagged','incomplete'].includes(x.visual)||!['flagged','incomplete','no_audio'].includes(x.audio))return false;
   return run('hoopcheck_story_machine_moderator',machineQuery,sql.finish,[bound.job_id,bound.scan_id,bound.fence,bound.video_sha256,bound.thumbnail_sha256,x.evidence_sha256,x.visual,x.audio]);
  }
 });
}
