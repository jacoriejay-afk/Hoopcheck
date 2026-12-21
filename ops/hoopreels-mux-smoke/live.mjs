import {createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {runReviewedReelUpload,createReviewedReelProvider,advanceReviewedReelModeration} from '../../verified/lib/hoopreels/reviewed-media-worker.mjs';
import {inspectVideoBytes} from '../../verified/scripts/run-story-video-inspection.mjs';
import {protectedHostedReelCoordinator} from './reviewed/resume-claimed.mjs';
import {runProtectedExistingDirectUpload} from './reviewed/protected-direct-upload-driver.mjs';
import {protectedMuxBrokerClient} from './reviewed/protected-mux-broker-client.mjs';
import {createProtectedHostedCleanupClient} from './recovery-check/protected-hosted-cleanup-client.mjs';
import {deleteExactProtectedMux,reconcileProtectedMuxAbsence} from './recovery-check/protected-mux-delete-boundary.mjs';

const env=process.env,run=env.GITHUB_RUN_ID,workflowSha=env.GITHUB_SHA;
const ref='refs/heads/ops/hoopreels-mux-smoke-20261215',repo='jacoriejay-afk/Hoopcheck';
const reel='54acd730-37b6-4cc8-8843-3a6c78204ef6',project='oibsppyngtbfaitlxlvl';
const digest='1ab07d24dcfd776c23afe8ee4c5da43d9bf5177e572dccfe4dcd58e68258e78f';
const check=ok=>{if(!ok)throw Error('held')};
const started=Date.now();
let phase='runner';
const current=()=>env.GITHUB_ACTIONS==='true'&&env.RUNNER_ENVIRONMENT==='github-hosted'&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&
 env.GITHUB_REPOSITORY_ID==='1398296057'&&env.GITHUB_ACTOR_ID==='336123767'&&env.GITHUB_REPOSITORY_OWNER_ID==='336123767'&&
 env.GITHUB_WORKFLOW_REF===repo+'/.github/workflows/reviewed-reel-isolated-worker.yml@'+ref&&env.GITHUB_REF===ref&&
 env.GITHUB_REPOSITORY===repo&&env.GITHUB_WORKFLOW_SHA===workflowSha&&/^[a-f0-9]{40}$/.test(workflowSha)&&
 env.GITHUB_RUN_ATTEMPT==='1'&&/^[1-9]\d+$/.test(run)&&env.GITHUB_RUN_ID===run;
const active=()=>current()&&Date.now()-started<360000;
const safe={redirect:'error',cache:'no-store'};
const request=(url,opts)=>fetch(url,{...safe,signal:AbortSignal.timeout(12000),...opts});
async function freshGithubOidc(){
 check(current());
 const u=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
 check(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!u.hash&&!u.searchParams.has('audience')&&/^(?:[a-z0-9-]+\.)+actions\.githubusercontent\.com$/.test(u.hostname));
 u.searchParams.set('audience','urn:hoopcheck:build32:mux-acceptance');
 const r=await request(u,{headers:{Authorization:'Bearer '+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}});
 check(r.ok);const {value}=await r.json();check(value?.length<9800&&/^[\w-]+\.[\w-]+\.[\w-]+$/.test(value));return value;
}
async function relay(route,body){
 const token=await freshGithubOidc();
 const r=await request('https://'+project+'.supabase.co/functions/v1/reel-mux-protected-'+route,
 {method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({reel,...body}),signal:AbortSignal.timeout(35000)});
 check(r.status===200&&current());return r.json();
}
const id=x=>typeof x==='string'&&/^[\w-]{8,120}$/.test(x);
async function mux(path,method='GET'){
 check(current()&&env.MUX_TOKEN_ID&&env.MUX_TOKEN_SECRET);
 const r=await request('https://api.mux.com/'+path,{method,headers:{Authorization:'Basic '+Buffer.from(env.MUX_TOKEN_ID+':'+env.MUX_TOKEN_SECRET).toString('base64')}});
 return r;
}
async function get(path){
 const r=await mux(path);check(r.status===200);const v=await r.json();check(v.data);return v.data;
}
async function identity(){
 phase='test-identity';const me=await get('system/v1/whoami');
 check(me.organization_name==='HoopCheck'&&me.environment_name==='HoopCheck Test'&&me.environment_type==='development'&&me.environment_id==='imgi34');
}
async function signer(){
 phase='signer-format';const kid=env.MUX_SIGNING_KEY_ID,pem=env.MUX_SIGNING_PRIVATE_KEY;
 check(id(kid)&&pem);
 const key=createPrivateKey(pem.includes('-----BEGIN')?pem.replaceAll('\\n','\n'):Buffer.from(pem,'base64'));
 check(key.asymmetricKeyType==='rsa'&&key.asymmetricKeyDetails.modulusLength>=2048);
 phase='test-signing-record';const record=await get('system/v1/signing-keys/'+kid);
 check(record.id===kid);
 // Mux returns key metadata only. Remote acceptance is checked against signed HLS below.
 const external=createPublicKey(key),probe=Buffer.from(run+workflowSha);
 check(verify('RSA-SHA256',probe,external,sign('RSA-SHA256',probe,key)));
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 return (sub,exp)=>{
  check(id(sub));
  const p=enc({typ:'JWT',alg:'RS256',kid})+'.'+enc({sub,exp,kid,aud:'v'});
  return p+'.'+sign('RSA-SHA256',Buffer.from(p),key).toString('base64url');
 };
}
async function playback(playbackId,token){
 const now=Math.floor(Date.now()/1000);
 const url='https://stream.mux.com/'+playbackId+'.m3u8';
 for(const suffix of ['', '?token='+token(playbackId,now-3600)]){
  const denied=await request(url+suffix);await denied.body?.cancel();check([401,403].includes(denied.status));
 }
 const r=await request(url+'?token='+token(playbackId,now+90));
 check(r.ok);const manifest=await r.text();check(manifest.startsWith('#EXTM3U')&&manifest.includes('#EXT-X-STREAM-INF'));
}
async function stop(){
 const v=await relay('stop',{});
 check(v.reel===reel&&v.originatingRun===run&&v.project===project&&v.processingOff&&v.publicationOff&&v.newWorkOff);
 console.log('Worker stop confirmed');
}
async function launch(){
 // The single-use broker checks the exact approved run, cost, asset and sample caps before create.
 const token=await signer();
 phase='isolated-sessions';check((await relay('sessions',{operation:'sessions'})).state==='sessions_verified');
 const c=protectedHostedReelCoordinator({reel,approvedRunId:run,assertCurrent:active,freshGithubOidc,request});
 phase='resume-unspent';const {fence}=c.resumeClaim();
 phase='fixture-read';const {binding:b,bytes}=await c.readFixture();
 check(b.version==='78b451d1-7414-4b8a-959f-65db19f1bb52'&&b.path==='efd4133f-bf5f-4d86-9ab5-f3e8b503831e/a4afd916-cc0d-4206-96d9-870d01159379.mp4'&&b.approvedSha===digest);
 const [owner,draft]=b.path.slice(0,-4).split('/');
 const pin={reel,owner,draft,fence,objectId:b.objectId,version:b.version,digest};
 const row={post_id:reel,fence,state:'claimed',owner_id:owner,draft_id:draft,source_kind:'direct_draft',source_id:b.objectId,source_bytes:2207,approved_sha256:digest,storage_version:b.version,storage_updated_at:b.updatedAt};
 async function advance(args){
  check(active()&&args.p_fence===fence&&args.p_expected===row.state);
  const {p_expected:from,p_next:to,p_value:value,p_extra:extra}=args;
  await c.advance(from,to,value,extra);
  row.state=to;
  if(to==='issued')row.upload_id=value;
  if(to==='moderation_creating'){row.asset_id=value;row.playback_id=extra;}
  if(to==='moderation_submitted')row.moderation_id=value;
  console.log('Confirmed state',to);
  return {data:true,error:null};
 }
 const serviceRpc=async(name,a)=>{
  check(a.p_reel===reel&&active());
  if(name==='read_reviewed_direct_reel_work')return {data:{...row},error:null};
  if(name==='bind_direct_reel_mux_test_environment'){
   check(a.p_fence===fence&&a.p_project==='imgi34'&&b.fence===fence&&b.holder===run);
   return {data:true,error:null}; // atomic prepare already bound the work and the broker witnessed it
  }
  check(name==='advance_reviewed_direct_reel_work');return advance(a);
 };
 const provider=createReviewedReelProvider({subjectKind:'direct_draft',env:{MUX_TOKEN_ID:env.MUX_TOKEN_ID,MUX_TOKEN_SECRET:env.MUX_TOKEN_SECRET,
 HOOPREELS_DIRECT_MUX_BUDGET_APPROVED:'true',HOOPREELS_ISOLATED_APPROVED_DIRECT_REEL_ID:reel,HOOPREELS_ISOLATED_AUTO_PUBLISH:'false',
 HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED:'true',HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED:'true'}});
 const state=()=>relay('run-state',{operation:'read_state',fence});
 try{
  phase='one-use-upload';const result=await runProtectedExistingDirectUpload({worker:runReviewedReelUpload,pin,assertCurrent:active,serviceRpc,
   claimLaunch:async args=>{
    phase='permit-broker';
    const result=await protectedMuxBrokerClient({env,run,workflowSha,reel,fence,assertCurrent:active})(args);
    phase='permit-committed';return result;
   },provider,download:async()=>bytes,
   inspectVideoBytes:async(...args)=>{const v=await inspectVideoBytes(...args);check(v.duration_ms===1000&&v.audio===false);return v;}});
  check(result==='transferred');
  const client={rpc:async(name,a)=>{
   check(active()&&a.p_post===reel);
   if(name==='read_reviewed_reel_work')return {data:{...row},error:null};
   check(name==='advance_reviewed_reel_work');return advance(a);
  }};
  while(active()){
   phase='moderation';const next=await advanceReviewedReelModeration({client,postId:reel,provider,allowAutomation:false,assertCurrent:()=>check(active())});
   if(next==='flagged')return false;
   if(next==='human_review'){
    const s=await state();check(s.state==='read'&&s.work.reel===reel&&s.work.fence===fence&&s.work.state===next);
    phase='signed-playback';await playback(row.playback_id,token);
    const v=await relay('run-state',{operation:'verify_playback',fence,expectedAt:s.work.updatedAt,upload:row.upload_id,asset:row.asset_id,playback:row.playback_id,moderation:row.moderation_id});
    check(v.state==='verified');console.log('Signed manifest verified and unsigned and expired access denied');return true;
   }
   check(['processing','moderation_submitted'].includes(next));await delay(4000);
  }
  throw Error('held');
 }catch{
  const s=await state().catch(()=>null);
  if(s?.work?.reel===reel&&s.work.fence===fence&&/^[a-z_]{3,32}$/.test(s.work.state))console.log('Read-only reconciliation',s.work.state);
  throw Error('held');
 }
}

async function cleanup(fence){
 const {db,finishRaw}=createProtectedHostedCleanupClient({env,reel,fence});
 if(env.MODE==='live-raw'){
  check(await finishRaw());console.log('Exact storage closure verified');return;
 }
 const lease=await db.claim(reel);
 check(lease.owner_id==='efd4133f-bf5f-4d86-9ab5-f3e8b503831e'&&lease.draft_id==='a4afd916-cc0d-4206-96d9-870d01159379');
 const asset=x=>{check(id(x)&&x===lease.asset_id);return 'video/v1/assets/'+x;};
 let sent=false;
 const provider={
  projectBinding:'imgi34',testAssetsOnly:true,
  getUpload:x=>{check(id(x)&&x===lease.upload_id);return get('video/v1/uploads/'+x);},
  getAsset:x=>get(asset(x)),
  getModeration:x=>{check(id(x)&&x===lease.moderation_id);return get('robots/v1/jobs/moderate/'+x);},
  async listAllAssetJobs(x){
   asset(x);const r=await mux('robots/v1/jobs?asset_id='+x+'&limit=2');
   check(r.ok);const v=await r.json();
   check(Array.isArray(v.data)&&v.data.length===1&&!v.next_cursor&&!v.next_page&&!v.has_more);
   return {asset_id:x,jobs:v.data,complete:true};
  },
  async deleteAsset(x){
   check(!sent&&active());sent=true;
   const r=await mux(asset(x),'DELETE');check(r.status===204||r.status===200);
   return {id:x,state:'delete_acknowledged'};
  },
  async observePriorAssetAbsence(x){
   const r=await mux(asset(x));check(r.status===404);
   const v=await r.json();check(v.error?.type==='not_found');
   return {id:x,state:'absent_confirmed'};
  }
 };
 try{await deleteExactProtectedMux({lease,db,provider});}
 catch{if(!sent)throw Error('held');}
 const proof=await reconcileProtectedMuxAbsence({lease,db,provider});
 check(proof&&await db.confirm(lease,proof));console.log('Exact Test asset absent twice; terminal moderation retained');
}
async function main(){
 check(current());
 if(env.MODE==='live-upload'){
  let result;
  try{await identity();result=await launch();}
  finally{await stop();}
  phase='withdrawal';check((await relay('sessions',{operation:'withdraw'})).state==='withdrawn');
  console.log('Owner withdrawal confirmed; independent closure required');check(result===true);
 }else{
  check(['live-cleanup','live-raw'].includes(env.MODE));
  if(env.MODE==='live-cleanup')await identity();
  await cleanup(env.WORK_FENCE);
 }
}
main().catch(()=>{console.error(phase,'Held. Reconcile the pinned state; never replay a mutation.');process.exitCode=1;});
