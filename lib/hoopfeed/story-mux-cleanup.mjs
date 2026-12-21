// Test-only cleanup transport. Separate stopped-permit witness and durable
// one-use cleanup reservation are required; neither may be inferred from an
// expired lease, an upload response, or user-supplied identifiers.
// A successful asset removal is NOT a Robots job-data erasure receipt.
import {boundedJson} from '../hoopreels/mux-ingest.mjs';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/, hex=/^[a-f0-9]{64}$/, id=/^[A-Za-z0-9_-]{8,120}$/;
const fail=()=>Error('Story Mux cleanup held; no automatic retry');
const terminal=new Set(['completed','errored','cancelled']);
export function createStoryMuxCleanup({env=process.env,permit,readStoppedPermit,reserveCleanup,fetcher=fetch}={}){
 const t=env.HOOPCHECK_STORY_MUX_TEST_TOKEN_ID,s=env.HOOPCHECK_STORY_MUX_TEST_TOKEN_SECRET;
 if(env.HOOPCHECK_STORY_MUX_TEST_CLEANUP_ENABLED!=='true'||typeof t!=='string'||typeof s!=='string'||!t||!s||t.length>512||s.length>512||/[:\s]/.test(t)||/\s/.test(s)
 ||typeof readStoppedPermit!=='function'||typeof reserveCleanup!=='function'||typeof fetcher!=='function'
 ||![permit?.permit_id,permit?.job_id,permit?.scan_id].every(x=>typeof x==='string'&&uuid.test(x))||!hex.test(permit.video_sha256??'')
 ||!Number.isInteger(permit.stage)||permit.stage<2||permit.stage>4||permit.project_ref!=='oibsppyngtbfaitlxlvl'||permit.environment_id!=='imgi34'||!id.test(permit.upload_id??'')
 ||((permit.stage>=3)!==(permit.asset_id!==null))||(permit.asset_id!==null&&!id.test(permit.asset_id??'')))throw fail();
 const p=Object.freeze({...permit}),tag='hc-story-test:'+p.job_id+':'+p.scan_id+':'+p.video_sha256;
 const headers={Authorization:'Basic '+Buffer.from(t+':'+s).toString('base64'),Accept:'application/json'};
 const burned=new Set();
 async function stopped(){
  if(env.HOOPCHECK_STORY_MUX_TEST_CLEANUP_ENABLED!=='true'||env.HOOPCHECK_STORY_MUX_TEST_TOKEN_ID!==t||env.HOOPCHECK_STORY_MUX_TEST_TOKEN_SECRET!==s)throw fail();
  const x=await readStoppedPermit(p.permit_id);
  if(!x||!Number.isFinite(Date.parse(x.stopped_at))||x.inflight_settled!==true||
   !['permit_id','job_id','scan_id','video_sha256','project_ref','environment_id','upload_id','asset_id','stage'].every(k=>x[k]===p[k]))throw fail();
 }
 async function request(path,method='GET',status=200){
  await stopped();const url='https://api.mux.com'+path;
  const r=await fetcher(url,{method,headers,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(r.redirected||(r.url&&r.url!==url)||r.status!==status){await r.body?.cancel().catch(()=>{});throw fail();}
  if(status===204||status===404){await r.body?.cancel().catch(()=>{});return null;}
  const data=(await boundedJson(r)).data;if(!data||typeof data!=='object')throw fail();return data;
 }
 async function identity(){
  const d=await request('/system/v1/whoami');
  if(d.organization_name!=='HoopCheck'||d.environment_name!=='HoopCheck Test'||d.environment_type!=='development'||d.environment_id!=='imgi34')throw fail();
 }
 const up='/video/v1/uploads/'+p.upload_id,ap=p.asset_id&&'/video/v1/assets/'+p.asset_id;
 async function upload(){
  const u=await request(up),a=u.new_asset_settings;
  if(u.id!==p.upload_id||a?.passthrough!==tag||a.test!==true||u.test===false||JSON.stringify(a.playback_policies)!=='["signed"]')throw fail();
  return u;
 }
 async function asset(){
  if(!ap)throw fail();const a=await request(ap);
  if(a.id!==p.asset_id||a.passthrough!==tag||a.test!==true||!Array.isArray(a.playback_ids)||a.playback_ids.some(x=>x.policy!=='signed'))throw fail();
  return a;
 }
 async function jobs(){
  // Every job for this asset must be terminal. No provider job output or
  // identifiers are logged. A full page is ambiguous and remains held.
  const j=await request('/robots/v1/jobs?asset_id='+p.asset_id+'&limit=25&page=1');
  if(!Array.isArray(j)||j.length>=25||j.length!==p.stage-2||new Set(j.map(x=>x.workflow)).size!==j.length)throw fail();
  if(p.stage>=3&&!j.some(x=>x.workflow==='moderate'))throw fail();
  if(p.stage===4&&!j.some(x=>x.workflow==='ask-questions'))throw fail();
  for(const x of j){
   if(!id.test(x.id??'')||!['moderate','ask-questions'].includes(x.workflow)||!terminal.has(x.status))throw fail();
   const version=x.workflow==='moderate'?'v1':'v0';
   const v=await request('/robots/'+version+'/jobs/'+x.workflow+'/'+x.id);
   if(v.id!==x.id||v.workflow!==x.workflow||v.status!==x.status||v.parameters?.asset_id!==p.asset_id||(x.workflow==='ask-questions'&&v.passthrough!==tag))throw fail();
  }
  return j.length;
 }
 async function burn(action){
  if(burned.has(action))throw fail();burned.add(action);
  await stopped();await identity();
  if(await reserveCleanup(Object.freeze({permit_id:p.permit_id,job_id:p.job_id,scan_id:p.scan_id,video_sha256:p.video_sha256,upload_id:p.upload_id,asset_id:p.asset_id,action}))!==true)throw fail();
  await stopped();
 }
 return Object.freeze({
  async remove(){
   await identity();const u=await upload();
   if(!p.asset_id){
    if(u.asset_id!=null||u.status!=='waiting')throw fail();
    await burn('cancel_upload');
    const cancelled=await request(up+'/cancel','PUT');
    if(cancelled.id!==p.upload_id||cancelled.status!=='cancelled'||cancelled.asset_id!=null||cancelled.new_asset_settings?.passthrough!==tag)throw fail();
    await identity();const observed=await upload();
    if(observed.status!=='cancelled'||observed.asset_id!=null)throw fail();
    return {state:'upload_cancel_observed',privacy_complete:false};
   }
   if(u.status!=='asset_created'||u.asset_id!==p.asset_id)throw fail();
   await asset();const retainedJobs=await jobs();
   await burn('delete_asset');
   await request(ap,'DELETE',204);
   await identity();await request(ap,'GET',404);
   return {state:'asset_absence_observed',retained_job_count:retainedJobs,privacy_complete:false};
  }
 });
}
