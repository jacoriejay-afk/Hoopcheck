// Exact isolated Story cleanup GitHub OIDC adapter. No database credential is
// accepted here. The existing isolated service-role secret is Storage-only in
// the caller. All four lifecycle operations reach the pinned dedicated relay.
const repo='jacoriejay-afk/Hoopcheck',actor='336123767',repository='1398296057';
const ref='refs/heads/main',workflow='.github/workflows/story-exact-storage-cleanup-once.yml';
const audience='urn:hoopcheck:build32:story-exact-storage-cleanup-once';
const endpoint='https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/story-exact-storage-cleanup-once';
const manifest='500663fed2265117f5b221be95f10b8d288e4b0f7821389205ede446423e49d9';
const schema='hoopcheck_story_inspection';
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,a)=>obj(x)&&Object.keys(x).length===a.length&&a.every(k=>Object.hasOwn(x,k));
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const numeric=x=>typeof x==='string'&&/^[1-9][0-9]{0,19}$/.test(x);
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const held=()=>Error('Exact hosted Story cleanup held');
const deny=()=>({data:null,error:{message:'Exact hosted Story cleanup held'}});
const fn=Object.freeze({
 arm_exact_storage_cleanup_reservation:'arm',
 claim_exact_storage_cleanup_reservation:'claim', // internal key only; old DB claim not exposed
 read_exact_storage_cleanup_reservation:'readback',
 complete_exact_storage_cleanup_reservation:'complete'
});
function assertRunner(e){
 if(e.GITHUB_ACTIONS!=='true'||e.RUNNER_ENVIRONMENT!=='github-hosted'||e.GITHUB_EVENT_NAME!=='workflow_dispatch'||e.GITHUB_REPOSITORY!==repo||e.GITHUB_REPOSITORY_ID!==repository||e.GITHUB_REPOSITORY_OWNER_ID!==actor||e.GITHUB_ACTOR_ID!==actor||e.GITHUB_REF!==ref||e.GITHUB_WORKFLOW_REF!==repo+'/'+workflow+'@'+ref||!sha(e.GITHUB_SHA)||e.GITHUB_WORKFLOW_SHA!==e.GITHUB_SHA||!numeric(e.GITHUB_RUN_ID)||e.GITHUB_RUN_ATTEMPT!=='1'||e.STORY_EXACT_CLEANUP_RUN_ID!==e.GITHUB_RUN_ID||e.STORY_EXACT_CLEANUP_REVISION!==e.GITHUB_SHA)throw held();
}
async function readJson(r,url,cap){
 if(r.status!==200||r.url!==url||r.redirected||!r.body||!/^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')??'')){void r.body?.cancel().catch(()=>{});throw held();}
 const rd=r.body.getReader(),d=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
 try{for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>cap)throw held();s+=d.decode(value,{stream:true});}return JSON.parse(s+d.decode());}
 finally{void rd.cancel().catch(()=>{});rd.releaseLock();}
}
const timeSignal=(signal,ms)=>signal?AbortSignal.any([signal,AbortSignal.timeout(ms)]):AbortSignal.timeout(ms);
export function createHostedStoryCleanupRpc({env=process.env,fetcher=fetch}={}){
 assertRunner(env);
 // Snapshot only the exact fields. Never accept or forward a Storage key.
 const e=Object.freeze(Object.fromEntries(['GITHUB_ACTIONS','RUNNER_ENVIRONMENT','GITHUB_EVENT_NAME','GITHUB_REPOSITORY','GITHUB_REPOSITORY_ID','GITHUB_REPOSITORY_OWNER_ID','GITHUB_ACTOR_ID','GITHUB_REF','GITHUB_WORKFLOW_REF','GITHUB_SHA','GITHUB_WORKFLOW_SHA','GITHUB_RUN_ID','GITHUB_RUN_ATTEMPT','STORY_EXACT_CLEANUP_RUN_ID','STORY_EXACT_CLEANUP_REVISION','ACTIONS_ID_TOKEN_REQUEST_URL','ACTIONS_ID_TOKEN_REQUEST_TOKEN'].map(k=>[k,env[k]])));
 const u=new URL(e.ACTIONS_ID_TOKEN_REQUEST_URL??''),bearer=e.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.searchParams.has('audience')||! /^(?:[a-z0-9-]+\.)+actions\.githubusercontent\.com$/.test(u.hostname)||! /^[A-Za-z0-9_.-]{8,10000}$/.test(bearer??''))throw held();
 u.searchParams.set('audience',audience);
 async function token(signal){
  const j=await readJson(await fetcher(u.href,{redirect:'error',cache:'no-store',signal:timeSignal(signal,12000),method:'GET',headers:{Authorization:'Bearer '+bearer,Accept:'application/json'}}),u.href,12000);
  if(typeof j?.value!=='string'||j.value.length>10000||! /^[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+$/.test(j.value))throw held();return j.value;
 }
 function translate(name,a){
  if(!Object.hasOwn(fn,name)||!obj(a)||a.p_manifest!==manifest)throw held();const op=fn[name];
  if(op==='arm'){
   if(!keys(a,['p_run','p_revision','p_manifest','p_expires_at'])||a.p_run!==e.GITHUB_RUN_ID||a.p_revision!==e.GITHUB_SHA||typeof a.p_expires_at!=='string'||!Number.isFinite(Date.parse(a.p_expires_at)))throw held();return {op,expires_at:a.p_expires_at};
  }
  if(op==='claim'){
   if(!keys(a,['p_run','p_revision','p_manifest','p_claim'])||a.p_run!==e.GITHUB_RUN_ID||a.p_revision!==e.GITHUB_SHA||!uuid(a.p_claim))throw held();return {op,claim:a.p_claim};
  }
  if(op==='readback'){
   if(!keys(a,['p_manifest','p_claim'])||!uuid(a.p_claim))throw held();return {op,claim:a.p_claim};
  }
  if(!keys(a,['p_manifest','p_claim','p_receipt'])||!uuid(a.p_claim)||!obj(a.p_receipt))throw held();return {op,claim:a.p_claim,receipt:a.p_receipt};
 }
 return Object.freeze({schema(name){
  if(name!==schema)throw held();
  return {rpc(name,args){return {abortSignal:async signal=>{try{
   const b=translate(name,args),body=JSON.stringify(b);if(Buffer.byteLength(body)>16384)throw held();
   const jwt=await token(signal),j=await readJson(await fetcher(endpoint,{method:'POST',redirect:'error',cache:'no-store',signal:timeSignal(signal,45000),headers:{Authorization:'Bearer '+jwt,'Content-Type':'application/json',Accept:'application/json'},body}),endpoint,32768);
   if(!keys(j,['data'])||(b.op==='readback'?!(j.data===null||obj(j.data)):typeof j.data!=='boolean'))throw held();
   return {data:j.data,error:null};
  }catch{return deny();}}};}};
 }});
}
