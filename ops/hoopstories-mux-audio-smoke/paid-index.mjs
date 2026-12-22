// Review-only isolated broker; the null checked-in pin must not run.
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@6.1.3';
import postgres from 'npm:postgres@3.4.7';
import {createStoryPaidBroker,createStoryPaidNative,exactStoryPaidReview} from './story-mux-paid-broker.mjs';
import {pin} from './paid-pin.mjs';
const project='oibsppyngtbfaitlxlvl';
if(!pin||Deno.env.get('SUPABASE_URL')!=='https://'+project+'.supabase.co')throw Error('Held');
const url=new URL(Deno.env.get('SUPABASE_DB_URL')??'');
if(!['postgres:','postgresql:'].includes(url.protocol)||url.hostname!=='db.'+project+'.supabase.co'||(url.port!==''&&url.port!=='5432')||url.pathname!=='/postgres'||url.hash||decodeURIComponent(url.username)!=='postgres'||!url.password)throw Error('Held');
const db=postgres({host:url.hostname,port:5432,database:'postgres',user:'postgres',password:decodeURIComponent(url.password),ssl:'verify-full',max:1,prepare:false,connect_timeout:5,idle_timeout:10});
const roles=Object.freeze({
 hoopcheck_story_machine_moderator:'SET LOCAL ROLE hoopcheck_story_machine_moderator',
 hoopcheck_story_mux_audio_test_admitter:'SET LOCAL ROLE hoopcheck_story_mux_audio_test_admitter',
 hoopcheck_story_mux_audio_test_executor:'SET LOCAL ROLE hoopcheck_story_mux_audio_test_executor',
 hoopcheck_story_mux_audio_test_stopper:'SET LOCAL ROLE hoopcheck_story_mux_audio_test_stopper'
});
const native=createStoryPaidNative({transaction:fn=>db.begin(async tx=>{
 await tx.unsafe("SET LOCAL statement_timeout = '4s'");
 return fn({
  async role(name){if(!Object.hasOwn(roles,name))throw Error('Held');await tx.unsafe(roles[name]);const r=await tx.unsafe('SELECT current_user AS effective_role');if(r.length!==1||r[0].effective_role!==name)throw Error('Held');},
  claim:id=>tx.unsafe('SELECT hoopcheck_story_inspection.claim_machine_story_scan($1::uuid) AS claim',[id]),
  arm:args=>tx.unsafe('SELECT hoopcheck_story_inspection.arm_mux_audio_test_permit($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text,$6::text,$7::text,$8::text,$9::integer) AS approval',args),
  reserve:args=>tx.unsafe('SELECT hoopcheck_story_inspection.reserve_mux_audio_test_mutation($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,$6::text,$7::text,$8::text,$9::integer,$10::text,$11::text,$12::text,$13::text) AS reserved',args),
  authorizeMedia:args=>tx.unsafe('SELECT hoopcheck_story_inspection.read_mux_audio_test_media($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,$6::text,$7::text,$8::text,$9::integer) AS allowed',args),
  stop:args=>tx.unsafe('SELECT hoopcheck_story_inspection.stop_mux_audio_test_permit($1::uuid,$2::text,$3::text) AS stopped',args)
 });
})});
// Service signer is confined to this isolated Edge function; never passed
// to GitHub. The pinned exact path is derived, not accepted from the body.
async function readMedia(f,kind){
 const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(typeof key!=='string'||key.length<30||key.length>4096)throw Error('Held');
 const name=kind==='video'?'video.mp4':'thumbnail.jpg',type=kind==='video'?'video/mp4':'image/jpeg',cap=kind==='video'?10485760:1048576;
 const path='story-processed/'+f.owner_id+'/'+f.job_id+'/'+f.fence+'/'+name;
 const target='https://'+project+'.supabase.co/storage/v1/object/authenticated/hoopfeed-private-videos/'+path;
 const r=await fetch(target,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+key,apikey:key,Accept:type}});
 const reader=r.body?.getReader();if(!reader)throw Error('Held');
 try{
  if(r.status!==200||r.redirected||r.url!==target||(r.headers.get('content-type')??'').split(';')[0]!==type)throw Error('Held');
  const len=r.headers.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)>cap))throw Error('Held');
  const parts=[];let n=0;
  for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>cap)throw Error('Held');parts.push(value);}
  const bytes=new Uint8Array(n);let offset=0;for(const b of parts){bytes.set(b,offset);offset+=b.byteLength;}return bytes;
 }finally{void reader.cancel().catch(()=>{});reader.releaseLock();}
}
const jwks=createRemoteJWKSet(new URL('https://token.actions.githubusercontent.com/.well-known/jwks'),{timeoutDuration:6000});
Deno.serve(createStoryPaidBroker({pin,verifyGithub:async(token,options)=>(await jwtVerify(token,jwks,options)).payload,verifyReview:exactStoryPaidReview(),readMedia,...native}));
