import {Buffer} from 'node:buffer';
import {createHash,randomBytes} from 'node:crypto';
// REVIEW ONLY. Existing dedicated isolated Edge host adapter; no caller URL,
// no public upload/delete authority, no new credentials or global configuration.
import {createWriteOnce} from './dm-provider-write-once-core.mjs';
const ORIGIN='https://oibsppyngtbfaitlxlvl.supabase.co',BUCKET='hoopcheck-dm-version-proof';
const UUID=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const VERSION=/^[A-Za-z0-9._:-]{1,256}$/;
const must=v=>{if(!v)throw Error('held')};
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const token=t=>typeof t==='string'&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t)&&t.length<=14000;
async function bounded(response,max){
 must(response?.body?.getReader);const reader=response.body.getReader(),parts=[];let n=0;
 try{for(;;){const r=await reader.read();if(r.done)break;must(r.value.length<=max-n);parts.push(Buffer.from(r.value));n+=r.value.length}return Buffer.concat(parts)}
 finally{for(const p of parts)p.fill(0);try{await reader.cancel()}catch{}reader.releaseLock()}
}
async function json(r){const b=await bounded(r,16384);try{return JSON.parse(b.toString('utf8'))}finally{b.fill(0)}}
async function cancel(r){try{await r.body?.cancel()}catch{}}
const shape=(r,o)=>r.id===o.id&&r.name===o.path&&r.version===o.version&&r.bucket_id===BUCKET&&r.size===69&&r.content_type==='image/png'&&r.etag===o.etag&&r.archived_at===null&&r.is_delete_marker===false&&r.is_versioned===false&&[null,'identity'].includes(r.content_encoding);
export function makeWriteOnceEntry({enabled=false,pin,proof,keys,owner,peer,verifyActor,rpc,fetchImpl,now=Date.now}={}){
 if(enabled!==true)return null;
 must(UUID.test(pin?.permit_id??'')&&/^[1-9][0-9]{0,19}$/.test(pin.run_id??'')&&/^[a-f0-9]{40}$/.test(pin.revision??'')&&/^[a-f0-9]{64}$/.test(proof??'')&&/^sb_secret_[A-Za-z0-9_-]{20,256}$/.test(keys?.secret??'')&&/^sb_publishable_[A-Za-z0-9_-]{20,256}$/.test(keys?.publishable??'')&&token(owner?.token)&&token(peer?.token)&&owner.token!==peer.token&&[owner.id,owner.session,peer.id,peer.session].every(x=>UUID.test(x??''))&&owner.id!==peer.id&&owner.session!==peer.session&&typeof rpc==='function'&&typeof fetchImpl==='function'&&typeof verifyActor==='function');
 // The path IS the opaque allocation, never returned to the protected runner.
 const opaque=randomBytes(32),path=opaque.toString('hex')+'/tiny.png';opaque.fill(0);
 const pathDigest=createHash('sha256').update(path,'utf8').digest('hex');
 let used=false,uploadAttempt=false,deleteAttempt=false;
 const checkScope=s=>{must(s&&s.permit_id===pin.permit_id&&s.run_id===pin.run_id&&s.revision===pin.revision&&s.path===path&&s.path_sha256===pathDigest&&s.bucket===BUCKET&&s.project_ref==='oibsppyngtbfaitlxlvl'&&s.owner_id===owner.id&&s.owner_session_id===owner.session&&s.peer_id===peer.id&&s.peer_session_id===peer.session&&s.deadline>now());return s};
 const act=async(action,o=null,version=null,digest=null,allocation=null)=>{
  const result=await rpc('dm_provider_write_once_step',{p_permit:pin.permit_id,p_run:pin.run_id,p_revision:pin.revision,p_proof:proof,p_action:action,p_object:o,p_version:version,p_digest:digest,p_path:allocation});
  if(action==='hold')return result;return checkScope(result);
 };
 const ledger={begin:()=>act('begin',null,null,null,path),fence:(_p,id)=>act('fence',id),verify:(_p,o,digest)=>act('verify',o.id,o.version,digest),beginCleanup:(_p,o)=>act('beginCleanup',o.id,o.version),finish:(_p,o)=>act('finish',o.id,o.version),hold:()=>act('hold')};
 const request=async(s,kind,actor,version,body)=>{
  checkScope(s);must(['owner','peer','anon','trusted'].includes(actor));
  const prefix=kind==='info'?'/storage/v1/object/info/authenticated/':kind==='get'?'/storage/v1/object/authenticated/':'/storage/v1/object/';
  const u=new URL(prefix+BUCKET+'/'+path,ORIGIN);
  if(version!==undefined){must(actor==='trusted'&&VERSION.test(version));u.searchParams.set('versionId',version)}
  const method=kind==='upload'?'POST':kind==='delete'?'DELETE':'GET';
  if(kind==='upload')must(actor==='owner'&&version===undefined&&body instanceof Uint8Array&&body.length===69);
  else if(kind==='delete')must(actor==='trusted'&&VERSION.test(version??'')&&body===undefined);
  else must(['get','info'].includes(kind)&&body===undefined);
  if(actor==='owner'||actor==='peer')must(await verifyActor(actor==='owner'?owner:peer)===true);
  checkScope(s);
  // Same server-only key convention already used by existing Supabase admin
  // client. This key never accompanies the physical owner POST.
  const key=actor==='trusted'?keys.secret:keys.publishable;
  const headers={'apikey':key,'Accept-Encoding':'identity','Cache-Control':'no-cache'};
  if(actor==='trusted')headers.Authorization='Bearer '+key;
  if(actor==='owner'||actor==='peer')headers.Authorization='Bearer '+(actor==='owner'?owner.token:peer.token);
  if(kind==='upload'){headers['Content-Type']='image/png';headers['x-upsert']='false';headers['Cache-Control']='no-store'}
  const r=await fetchImpl(u.href,{method,headers,body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(Math.min(9000,s.deadline-now()))});
  must(r&&r.url===u.href&&!r.redirected);return r;
 };
 const info=async(s,o)=>{const r=await request(s,'info','trusted');must(r.status===200&&r.headers.get('content-type')?.split(';')[0]==='application/json');must(shape(await json(r),o));};
 // Storage may report an underlying not-found as HTTP 400 to an ordinary
 // authenticated or anonymous reader. Admit only the explicit missing-object
 // envelope; a generic malformed request, unauthorized error, or unsupported
 // selector is not a negative access proof. Keep trusted absence separate.
 const denied=async(s,kind,actor)=>{
  const r=await request(s,kind,actor);
  if(r.status!==400){const good=actor==='peer'?[403,404].includes(r.status):[401,403,404].includes(r.status);await cancel(r);return good}
  if(r.headers.get('content-type')?.split(';')[0]!=='application/json'){await cancel(r);return false}
  const e=await json(r);
  return record(e)&&[404,'404'].includes(e.statusCode)&&
   (['NoSuchKey','not_found','Not Found'].includes(e.code)||['NoSuchKey','not_found','Not Found'].includes(e.error))&&
   ['Object not found','The specified key does not exist'].includes(e.message);
 };
 const absent=async(s,kind,version)=>{
  const r=await request(s,kind,'trusted',version);
  // Auth failure, policy denial, unsupported version and unknown error are not
  // absence. A provider missing-object error is required, not status alone.
  if(![400,404].includes(r.status)){await cancel(r);return false}
  const e=await json(r);return record(e)&&
   (['NoSuchKey','NoSuchVersion','not_found','Not Found'].includes(e.code)||['NoSuchKey','NoSuchVersion','not_found','Not Found'].includes(e.error))&&
   (['Object not found','The specified key does not exist','The specified version does not exist'].includes(e.message)||['NoSuchKey','NoSuchVersion'].includes(e.code)||['NoSuchKey','NoSuchVersion'].includes(e.error));
 };
 const provider={
  async upload(s,bytes){must(!uploadAttempt);uploadAttempt=true;const r=await request(s,'upload','owner',undefined,bytes);must([200,201].includes(r.status));const v=await json(r);must(v.Key===BUCKET+'/'+path&&UUID.test(v.Id??'')&&(v.version===undefined||VERSION.test(v.version)));return {terminal:true,ok:true,id:v.Id,version:v.version}},
  async read(s,o){await info(s,o);const g=await request(s,'get','trusted');must(g.status===200&&g.headers.get('content-type')==='image/png'&&g.headers.get('content-length')==='69'&&g.headers.get('etag')===o.etag&&[null,'identity'].includes(g.headers.get('content-encoding')));return {object:o,bytes:await bounded(g,69)}},
  async negatives(s,o){must(await verifyActor(peer)===true);return {peer_verified:true,peer_read_denied:await denied(s,'get','peer')&&await denied(s,'info','peer'),anon_read_denied:await denied(s,'get','anon')&&await denied(s,'info','anon')}},
  async remove(s,o){must(!deleteAttempt);deleteAttempt=true;await info(s,o);const r=await request(s,'delete','trusted',o.version);must(r.status===200&&(await json(r)).message==='Successfully deleted');return {terminal:true,ok:true,object:o}},
  async absence(s,o){return {trusted_authenticated_absence:true,get_absent:await absent(s,'get'),info_absent:await absent(s,'info'),version_absent:await absent(s,'info',o.version)}}
 };
 return async()=>{must(!used);used=true;must(await verifyActor(owner)===true&&await verifyActor(peer)===true);return createWriteOnce({enabled:true,ledger,provider,now})(pin)};
}
