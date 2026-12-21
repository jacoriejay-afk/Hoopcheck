// Review-only protected worker adapter. Never run from the application client.
// Real isolated provider acceptance is required before enabling the environment flag.
import { cleanupWithdrawnFeedObject } from './hoopfeed-media-cleanup-core.mjs';
const unavailable=()=>Error('Feed media cleanup requires reconciliation');
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const pathPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const suffix={ 'hoopfeed-private-images':/\.(jpg|jpeg|png|webp)$/, 'hoopfeed-private-videos':/\.(mp4|webm|mov)$/ };
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const missing=e=>{
 const status=Number(e?.status), code=String(e?.statusCode);
 // The pinned Storage SDK can wrap the provider's missing key as HTTP 400.
 // Only the observed 400/404 reply qualifies; inspection also needs independent absence.
 return (status===404&&['404','NoSuchKey','not_found'].includes(code))
  ||(status===400&&code==='404'&&e?.message==='Object not found');
};
function validate(p){
 if(!p||!own(suffix,p.bucket)||typeof p.path!=='string'||p.reference!==p.bucket+'/'+p.path||!uuid.test(p.ownerId)||!uuid.test(p.fence)||!uuid.test(p.objectId))throw unavailable();
 const parts=p.path.split('/');if(parts.length!==2||parts[0]!==p.ownerId||!suffix[p.bucket].test(parts[1])||!pathPattern.test(parts[1].replace(suffix[p.bucket],'')))throw unavailable();
 return parts[1];
}
async function call(client,name,args){
 const r=await client.rpc(name,args);
 if(r?.error||!r||!own(r,'data'))throw unavailable();
 return r.data;
}
export async function runFeedMediaCleanup({env=process.env,createClient}={}){
 if(env.HOOPCHECK_FEED_MEDIA_CLEANUP_ACCEPTED!=='true')return 'disabled';
 // No NEXT_PUBLIC or alternate production credential fallback.
 const origin=env.HOOPCHECK_FEED_MEDIA_CLEANUP_PROJECT_URL;
 const key=env.HOOPCHECK_FEED_MEDIA_CLEANUP_SERVICE_ROLE_KEY;
 if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(origin??'')||origin!==env.HOOPCHECK_APPROVED_FEED_MEDIA_CLEANUP_PROJECT_URL||typeof key!=='string'||key.length<20||/\s/.test(key))throw unavailable();
 try {
  const parts=key.split('.');
  if(key.length>8192||parts.length!==3||!parts.every(x=>/^[A-Za-z0-9_-]+$/.test(x)))throw unavailable();
  const claims=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'));
  if(claims.role!=='service_role'||claims.ref!==new URL(origin).hostname.split('.')[0])throw unavailable();
 } catch {throw unavailable();}
 const factory=createClient??(await import('@supabase/supabase-js')).createClient;
 const client=factory(origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(url,options)=>fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)})}});
 const proof=await call(client,'hoopfeed_media_cleanup_claim');
 if(proof===null)return 'idle';
 const name=validate(proof);
 const args={p_reference:proof.reference,p_fence:proof.fence};
 const storage=client.storage.from(proof.bucket);
 const check=async()=>{
  const bucket=await client.storage.getBucket(proof.bucket);
  if(bucket?.error||bucket?.data?.id!==proof.bucket||bucket.data.public!==false||(bucket.data.versioningStatus??bucket.data.versioning_status)!=='DISABLED')throw unavailable();
  const r=await call(client,'hoopfeed_media_cleanup_check',args);
  if(r?.ok!==true||!['present','absent','unknown'].includes(r.catalogState))return {ok:false,catalogState:'unknown'};
  return r;
 };
 const inspect=async()=>{
  const before=await check();
  if(!before.ok||before.catalogState==='unknown')return {state:'unknown'};
  const info=await storage.info(proof.path);
  const list=await storage.list(proof.ownerId,{search:name,limit:100,offset:0,sortBy:{column:'name',order:'asc'}});
  // Do not interpret failed, incomplete, or ambiguous inventory as absence.
  if(list?.error||!Array.isArray(list?.data)||list.data.length>=100)return {state:'unknown'};
  const exact=list.data.filter(x=>x?.name===name);
  const after=await check();
  if(!after.ok||before.catalogState!==after.catalogState)return {state:'unknown'};
  if(after.catalogState==='absent'&&missing(info?.error)&&exact.length===0)return {state:'absent_confirmed'};
  const i=info?.data;
  if(after.catalogState==='present'&&!info?.error&&i?.bucketId===proof.bucket&&[name,proof.path].includes(i.name)&&i.id===proof.objectId&&i.version===proof.version&&exact.length===1&&exact[0].id===proof.objectId)
   return {state:'present',bucket:proof.bucket,path:proof.path,objectId:proof.objectId,version:proof.version};
  return {state:'unknown'};
 };
 return cleanupWithdrawnFeedObject({enabled:true,proof,storage,guards:{
  verify:async()=>{const c=await check();return c.ok===true&&c.catalogState!=='unknown'},
  inspect,markIssued:()=>call(client,'hoopfeed_media_cleanup_issue',args),
  recordAbsent:async()=>{if((await inspect()).state!=='absent_confirmed')return false;return call(client,'hoopfeed_media_cleanup_settle',args)},
 }});
}
