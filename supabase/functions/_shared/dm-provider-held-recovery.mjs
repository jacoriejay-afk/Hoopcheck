// REVIEW ONLY: exact isolated held version recovery. No upload, Auth, actor
// creation, path-only DELETE, caller-provided path, or replay. Trusted Edge only.
import {Buffer} from 'node:buffer';
import {createHash} from 'node:crypto';
const ORIGIN='https://oibsppyngtbfaitlxlvl.supabase.co',BUCKET='hoopcheck-dm-version-proof';
const ORIGINAL='24f85076-fa78-4682-b58a-decf86beff2b';
const OBJECT='107a8c42-8608-4657-b0e2-b4bf9f50ba86',VERSION='f3f6df3c-2fd9-418e-aca5-96f79f326f45';
const DIGEST='2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20';
const ETAG_SHA='68ed15879114a478ca975eba8a90b8136022212bd728c81718177a5ea0b1a0fe';
const WRONG='00000000-0000-4000-8000-000000000000';
const UUID=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const PATH=/^[a-f0-9]{64}\/tiny[.]png$/;
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const must=v=>{if(!v)throw Error('held recovery; no replay')};
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
async function cancel(r){try{await r.body?.cancel()}catch{}}
async function json(r){
 must(r?.body?.getReader);const reader=r.body.getReader(),parts=[];let size=0,all;
 try{for(;;){const x=await reader.read();if(x.done)break;must(x.value.length<=16384-size);parts.push(Buffer.from(x.value));size+=x.value.length}all=Buffer.concat(parts);return JSON.parse(all.toString('utf8'))}
 finally{all?.fill(0);for(const x of parts)x.fill(0);try{await reader.cancel()}catch{}reader.releaseLock()}
}
const exactInfo=(m,s)=>record(m)&&m.id===OBJECT&&m.version===VERSION&&m.name===s.path&&m.bucket_id===BUCKET&&m.size===69&&m.content_type==='image/png'&&m.etag===s.etag&&m.archived_at===null&&m.is_delete_marker===false&&m.is_versioned===false&&[null,'identity'].includes(m.content_encoding);
const knownMissing=e=>record(e)&&( ['NoSuchKey','NoSuchVersion','not_found','Not Found'].includes(e.code)||['NoSuchKey','NoSuchVersion','not_found','Not Found'].includes(e.error))&&(['Object not found','The specified key does not exist','The specified version does not exist'].includes(e.message)||['NoSuchKey','NoSuchVersion'].includes(e.code)||['NoSuchKey','NoSuchVersion'].includes(e.error));
export function createHeldRecovery({enabled=false,pin,proof,secret,rpc,fetchImpl,now=Date.now}={}){
 if(enabled!==true)return null;
 must(UUID.test(pin?.recovery_id??'')&&pin.recovery_id!==ORIGINAL&&/^[1-9][0-9]{0,19}$/.test(pin.run_id??'')&&!['51979857441','51985968736','51993152989'].includes(pin.run_id)&&/^[a-f0-9]{40}$/.test(pin.revision??'')&&/^[a-f0-9]{64}$/.test(proof??'')&&/^sb_secret_[A-Za-z0-9_-]{20,256}$/.test(secret??'')&&typeof rpc==='function'&&typeof fetchImpl==='function');
 let used=false,attempted=false,claimed;
 const common=s=>s&&s.recovery_id===pin.recovery_id&&s.original_permit===ORIGINAL&&s.run_id===pin.run_id&&s.revision===pin.revision&&s.object_id===OBJECT&&s.object_version===VERSION&&s.digest===DIGEST;
 const checked=(s,phase)=>{
  must(common(s)&&s.phase===phase&&s.project_ref==='oibsppyngtbfaitlxlvl'&&s.bucket===BUCKET&&PATH.test(s.path??'')&&s.path_sha256===sha(s.path)&&typeof s.etag==='string'&&sha(s.etag)===ETAG_SHA&&UUID.test(s.owner_id??'')&&Number.isSafeInteger(s.deadline)&&s.deadline>now());
  if(claimed)must(['path','path_sha256','etag','owner_id','deadline'].every(k=>s[k]===claimed[k]));return s;
 };
 const call=async p_action=>rpc('dm_provider_held_recovery_step',{p_recovery:pin.recovery_id,p_run:pin.run_id,p_revision:pin.revision,p_proof:proof,p_action});
 async function request(s,kind,version){
  must(s&&claimed&&['path','path_sha256','etag','owner_id','deadline'].every(k=>s[k]===claimed[k])&&s.deadline>now());
  must(['info','get','delete'].includes(kind));
  const prefix=kind==='info'?'/storage/v1/object/info/authenticated/':kind==='get'?'/storage/v1/object/authenticated/':'/storage/v1/object/';
  const url=new URL(prefix+BUCKET+'/'+s.path,ORIGIN);
  if(version!==undefined){must(version===VERSION||kind==='info'&&version===WRONG);url.searchParams.set('versionId',version)}
  const method=kind==='delete'?'DELETE':'GET';
  if(method==='DELETE')must(s.phase==='delete_started'&&version===VERSION&&!attempted),attempted=true;
  const r=await fetchImpl(url.href,{method,headers:{apikey:secret,Authorization:'Bearer '+secret,'Accept-Encoding':'identity','Cache-Control':'no-cache'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(Math.min(9000,s.deadline-now()))});
  must(r&&r.url===url.href&&!r.redirected);return r;
 }
 async function info(s,version){const r=await request(s,'info',version);must(r.status===200&&r.headers.get('content-type')?.split(';')[0]==='application/json');must(exactInfo(await json(r),s))}
 async function missing(s,kind,version){const r=await request(s,kind,version);if(![400,404].includes(r.status)){await cancel(r);return false}return knownMissing(await json(r))}
 return async()=>{
  must(!used);used=true;let completed=false,started=false;
  try{
   started=true;claimed=checked(await call('claim'),'claimed');
   // Before reserving DELETE, prove the provider truly honors the version
   // selector while the exact current object exists. Wrong version 200,
   // unsupported/error ambiguity or generic denial => HOLD, no DELETE.
   await info(claimed);await info(claimed,VERSION);must(await missing(claimed,'info',WRONG));
   const reserved=checked(await call('beginDelete'),'delete_started');
   const gone=await request(reserved,'delete',VERSION);
   must(gone.status===200&&(await json(gone)).message==='Successfully deleted');
   // No DELETE replay after lost or uncertain success. Independent trusted
   // current GET+INFO and exact-version INFO require known missing object.
   must(await missing(reserved,'get')&&await missing(reserved,'info')&&await missing(reserved,'info',VERSION));
   const done=await call('finish');
   must(common(done)&&done.phase==='finished'&&done.catalog_absent===true&&done.path_disclosed===false&&!Object.hasOwn(done,'path'));
   completed=true;return {status:'recovered-held-synthetic',recovery_id:pin.recovery_id,original_permit:ORIGINAL,run_id:pin.run_id,revision:pin.revision,id:OBJECT,version:VERSION,digest:DIGEST,catalog_absent:true};
  }finally{if(!completed&&started){try{await call('hold')}catch{/* no retry/replay */}}}
 };
}
