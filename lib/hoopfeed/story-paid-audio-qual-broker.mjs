// Source-only isolated, intended-for-publication Story audio qualification.
// This adapter cannot issue permits, set role, fetch media or contact a provider.
// A future protected isolated runner must supply the exact bound SQL channel
// and independently reviewed single-fixture approval. Never use for private DM.
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hex=/^[0-9a-f]{64}$/;
const model='gpt-6.3-astra',role='hoopcheck_story_paid_audio_qualifier';
const schema='hoopcheck_story_paid_audio_qual';
const fields=['permit_id','job_id','scan_id','fence','source_sha256','video_id','video_version','video_sha256','thumbnail_sha256','authorization_sha256','provider_budget_sha256','fixture_evidence_sha256','duration_ms','max_requests','expires_at'];
const types=['uuid','uuid','uuid','uuid','text','uuid','text','text','text','text','text','text','integer','integer','timestamptz'];
const queryFor=(name,args)=>'select '+schema+'.'+name+'('+args.map((t,i)=>'$'+(i+1)+'::'+t).join(',')+') as accepted';
export const STORY_PAID_AUDIO_QUAL_SQL=Object.freeze({
 current:queryFor('current_bound',types),
 reserve:queryFor('reserve_bound',[...types,'integer','text','integer','integer']),
 settle:queryFor('settle_bound',[...types,'integer','text','integer','integer','text','text','integer','integer','text']),
 reserveTranscript:queryFor('reserve_transcript_bound',[...types,'integer','text','text']),
 settleTranscript:queryFor('settle_transcript_bound',[...types,'integer','text','text','text','text']),
 stop:queryFor('stop_bound',['uuid','text','text','text'])
});
const accepted=r=>Array.isArray(r?.rows)&&r.rows.length===1&&r.rows[0]?.accepted===true;
const validHash=x=>typeof x==='string'&&hex.test(x);
const same=(a,b,keys)=>keys.every(k=>a?.[k]===b?.[k]);
export function createStoryPaidAudioQualificationBroker({claim,approval,query,assertRoleBinding,now=Date.now}={}){
 if(claim?.state!=='claimed'||claim.audio!==true||!Number.isSafeInteger(claim.duration_ms)||claim.duration_ms<1||claim.duration_ms>10000||
 ![claim.job_id,claim.scan_id,claim.fence,claim.video_id,approval?.permit_id].every(v=>uuid.test(v??''))||
 ![claim.source_sha256,claim.video_sha256,claim.thumbnail_sha256,approval?.authorization_sha256,approval?.provider_budget_sha256,approval?.fixture_evidence_sha256].every(validHash)||
 typeof claim.video_version!=='string'||claim.video_version.length<1||claim.video_version.length>1024||
 approval?.scope!=='story-paid-audio-review'||approval.model!==model||approval.qualification_only!==true||
 !same(claim,approval,['job_id','scan_id','fence','video_sha256','video_version','source_sha256'])||
 ![1,2].includes(approval.max_requests)||!Number.isFinite(Date.parse(claim.expires_at))||!Number.isFinite(Date.parse(approval.expires_at))||
 Date.parse(approval.expires_at)>Date.parse(claim.expires_at)||
 typeof query!=='function'||typeof assertRoleBinding!=='function'||typeof now!=='function')throw Error('Unapproved isolated Story audio qualification');
 const c=Object.freeze({...claim}),a=Object.freeze({...approval});
 const id=Object.freeze(Object.fromEntries(fields.map(k=>[k,['permit_id','authorization_sha256','provider_budget_sha256','fixture_evidence_sha256','max_requests','expires_at'].includes(k)?a[k]:c[k]])));
 const args=fields.map(k=>id[k]);
 const currentTime=()=>now()<Date.parse(a.expires_at)&&now()<Date.parse(c.expires_at);
 const reservationKeys=['permit_id','job_id','scan_id','fence','video_sha256','video_version'];
 const validReservation=x=>same(x,id,reservationKeys)&&x.model===model&&Number.isSafeInteger(x.sequence)&&x.sequence>=1&&x.sequence<=a.max_requests&&
  validHash(x.input_sha256)&&Number.isSafeInteger(x.samples)&&x.samples>0&&x.samples<=492000&&x.sample_rate===48000&&Math.abs(x.samples/48-c.duration_ms)<=250;
 const reservationArgs=x=>[x.sequence,x.input_sha256,x.samples,x.sample_rate];
 const transcriptValid=x=>same(x,id,['permit_id','job_id','scan_id','video_sha256'])&&x.input_type==='text'&&Number.isSafeInteger(x.channel_sequence)&&x.channel_sequence>=1&&x.channel_sequence<=a.max_requests&&validHash(x.audio_receipt_sha256)&&validHash(x.input_sha256);
 const transcriptArgs=x=>[x.channel_sequence,x.audio_receipt_sha256,x.input_sha256];
 const roleBound=()=>assertRoleBinding(role,id);
 async function guarded(statement,params,{expired=false}={}){
  if((!expired&&!currentTime())||await roleBound()!==true||(!expired&&!currentTime()))return false;
  try{return accepted(await query(statement,params))&& (expired||currentTime());}catch{return false;}
 }
 return Object.freeze({
  assertCurrent:async (actualClaim,actualApproval)=>same(actualClaim,c,['job_id','scan_id','fence','source_sha256','video_id','video_version','video_sha256','thumbnail_sha256','duration_ms','expires_at','audio','state'])&&same(actualApproval,a,['permit_id','scope','model','qualification_only','max_requests','expires_at','job_id','scan_id','fence','video_sha256','video_version','source_sha256','authorization_sha256','provider_budget_sha256','fixture_evidence_sha256'])&&await guarded(STORY_PAID_AUDIO_QUAL_SQL.current,args),
  reserve:async x=>validReservation(x)&&await guarded(STORY_PAID_AUDIO_QUAL_SQL.reserve,[...args,...reservationArgs(x)]),
  settle:async x=>validReservation(x)&&['audio_candidate','flagged','held'].includes(x.state)&&validHash(x.receipt_sha256)&&
   Number.isSafeInteger(x.usage_input_tokens)&&x.usage_input_tokens>=1&&x.usage_input_tokens<=3000&&
   Number.isSafeInteger(x.usage_output_tokens)&&x.usage_output_tokens>=1&&x.usage_output_tokens<=4096&&
   (x.transcript_sha256===null||x.state==='audio_candidate'&&validHash(x.transcript_sha256))&&
   await guarded(STORY_PAID_AUDIO_QUAL_SQL.settle,[...args,...reservationArgs(x),x.state,x.receipt_sha256,x.usage_input_tokens,x.usage_output_tokens,x.transcript_sha256]),
  reserveTranscript:async x=>transcriptValid(x)&&await guarded(STORY_PAID_AUDIO_QUAL_SQL.reserveTranscript,[...args,...transcriptArgs(x)]),
  settleTranscript:async x=>transcriptValid(x)&&['no_signal','review'].includes(x.state)&&validHash(x.receipt_sha256)&&await guarded(STORY_PAID_AUDIO_QUAL_SQL.settleTranscript,[...args,...transcriptArgs(x),x.state,x.receipt_sha256]),
  stop:async()=>guarded(STORY_PAID_AUDIO_QUAL_SQL.stop,[id.permit_id,id.authorization_sha256,id.provider_budget_sha256,id.fixture_evidence_sha256],{expired:true})
 });
}
