// Only the dedicated protected Test job may use this source. Do not log
// credentials, provider IDs, signed URLs, responses, or raw exceptions.
import {createPrivateKey} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createStoryMuxTestAdapter,driveStoryMuxTestAttempt} from '../../lib/hoopfeed/story-mux-moderation.mjs';
const e=process.env,repo='jacoriejay-afk/Hoopcheck',ref='refs/heads/ops/hoopstories-mux-audio-test-20261222';
const reject=()=>Error('Story paid test held');
const brokerUrl='https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/story-mux-audio-native-paid-once';
const audience='urn:hoopcheck:build32:story-mux-audio-paid-once';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,id=/^[A-Za-z0-9_-]{8,120}$/;
function assertRunner(){
 if(e.GITHUB_ACTIONS!=='true'||e.RUNNER_ENVIRONMENT!=='github-hosted'||e.GITHUB_EVENT_NAME!=='workflow_dispatch'||e.GITHUB_REPOSITORY!==repo||e.GITHUB_REPOSITORY_ID!=='1398296057'||e.GITHUB_REPOSITORY_OWNER_ID!=='336123767'||e.GITHUB_ACTOR_ID!=='336123767'||e.GITHUB_REF!==ref||e.GITHUB_WORKFLOW_REF!==repo+'/.github/workflows/story-mux-audio-paid-smoke.yml@'+ref||! /^[a-f0-9]{40}$/.test(e.GITHUB_SHA??'')||e.GITHUB_WORKFLOW_SHA!==e.GITHUB_SHA||e.GITHUB_RUN_ATTEMPT!=='1')throw reject();
}
async function read(r,url,cap,type){
 if(r.status!==200||r.url!==url||r.redirected||!r.body||(r.headers.get('content-type')??'').split(';')[0]!==type){void r.body?.cancel().catch(()=>{});throw reject();}
 const rd=r.body.getReader();let n=0,parts=[];
 try{for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>cap)throw reject();parts.push(Buffer.from(value));}return Buffer.concat(parts,n);}
 finally{void rd.cancel().catch(()=>{});rd.releaseLock();}
}
const opt={redirect:'error',cache:'no-store',signal:undefined};
async function token(){
 assertRunner();const u=new URL(e.ACTIONS_ID_TOKEN_REQUEST_URL),bearer=e.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.searchParams.has('audience')||! /^(?:[a-z0-9-]+\.)+actions\.githubusercontent\.com$/.test(u.hostname)||! /^[A-Za-z0-9_.-]{8,10000}$/.test(bearer??''))throw reject();
 u.searchParams.set('audience',audience);
 const r=await read(await fetch(u.href,{...opt,signal:AbortSignal.timeout(12000),method:'GET',headers:{Authorization:'Bearer '+bearer,Accept:'application/json'}}),u.href,12000,'application/json');
 const j=JSON.parse(r.toString('utf8'));if(typeof j.value!=='string'||j.value.length>10000||! /^[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+$/.test(j.value))throw reject();return j.value;
}
async function broker(b,kind){
 const jwt=await token(),r=await fetch(brokerUrl,{...opt,signal:AbortSignal.timeout(45000),method:'POST',headers:{Authorization:'Bearer '+jwt,'Content-Type':'application/json',Accept:kind?'application/octet-stream':'application/json'},body:JSON.stringify(b)});
 const bytes=await read(r,brokerUrl,kind==='video'?10485760:kind==='thumbnail'?1048576:16384,kind?'application/octet-stream':'application/json');
 return kind?bytes:JSON.parse(bytes.toString('utf8'));
}
async function readProviderPrerequisites(){
 // Fail before consuming a permit if the separate Test credentials or
 // signing key cannot be verified. All preflight calls are GET only.
 const key=e.HOOPCHECK_STORY_MUX_TEST_TOKEN_ID,secret=e.HOOPCHECK_STORY_MUX_TEST_TOKEN_SECRET,kid=e.HOOPCHECK_STORY_MUX_TEST_SIGNING_KEY_ID,raw=e.HOOPCHECK_STORY_MUX_TEST_SIGNING_PRIVATE_KEY;
 if(e.HOOPCHECK_STORY_MUX_TEST_ENABLED!=='true'||e.HOOPCHECK_STORY_MUX_TEST_COST_APPROVED!=='true'||!key||!secret||key.length>512||secret.length>512||/[:\s]/.test(key)||/\s/.test(secret)||!id.test(kid??'')||typeof raw!=='string'||raw.length<200||raw.length>4096)throw reject();
 const k=createPrivateKey(raw.includes('-----BEGIN')?raw.replaceAll('\\n','\n'):Buffer.from(raw,'base64'));
 if(k.asymmetricKeyType!=='rsa'||k.asymmetricKeyDetails?.modulusLength!==2048)throw reject();
 const auth='Basic '+Buffer.from(key+':'+secret).toString('base64');
 async function get(path){const url='https://api.mux.com'+path;const r=await read(await fetch(url,{...opt,signal:AbortSignal.timeout(12000),method:'GET',headers:{Authorization:auth,Accept:'application/json'}}),url,262144,'application/json');return JSON.parse(r.toString('utf8')).data;}
 const who=await get('/system/v1/whoami');
 if(who?.organization_name!=='HoopCheck'||who.environment_name!=='HoopCheck Test'||who.environment_type!=='development'||who.environment_id!=='imgi34')throw reject();
 const signing=await get('/system/v1/signing-keys/'+kid);if(signing?.id!==kid)throw reject();
 const directives=await get('/robots/v1/directives?limit=100&page=1');if(!Array.isArray(directives)||directives.length!==0)throw reject();
 execFileSync('ffmpeg',['-version'],{stdio:'ignore',timeout:5000});execFileSync('ffprobe',['-version'],{stdio:'ignore',timeout:5000});
}
async function main(){
 assertRunner();await readProviderPrerequisites();
 // The broker is not deployed by this source. Its exact synthetic fixture,
 // owner review, DB roles, media, and cleanup settlement must be pinned.
 let permitId=null,stopAttempted=false,active=true;
 const stop=async()=>{if(stopAttempted||!permitId)return false;stopAttempted=true;active=false;
  const r=await broker({op:'stop',permit_id:permitId});return r.state==='stopped';};
 try{
  const arm=await broker({op:'arm'});if(arm?.state!=='armed'||!uuid.test(arm.approval?.permit_id??''))throw reject();
  permitId=arm.approval.permit_id;const {claim,approval}=arm;
  if(claim?.audio!==true||claim.job_id!=="6a2b35de-5e8a-495e-bf9f-d7c366661d24"||claim.video_sha256!=="a321de481cfd7e65136d2b9b60b3829d446bfb0ce74242b92595af5f99e061a4"||claim.duration_ms!==4345||!uuid.test(claim?.scan_id??'')||approval.max_us_cents!==100||approval.job_id!==claim.job_id||approval.scan_id!==claim.scan_id)throw reject();
  const deadline=Math.min(Date.parse(approval.expires_at),Date.parse(claim.expires_at));
  if(!Number.isSafeInteger(deadline)||deadline<=Date.now()||deadline>Date.now()+300000)throw reject();
  const getMedia=kind=>broker({op:'media',permit_id:permitId,scan_id:claim.scan_id,kind},kind);
  const video=await getMedia('video'),thumbnail=await getMedia('thumbnail');
  const adapter=createStoryMuxTestAdapter({env:e,claim,approval,expectedCaptionWords:['basketball','practice'],assertCurrent:()=>active&&Date.now()<deadline,
   reserveMutation:async x=>{
    if(!active||x.permit_id!==permitId||x.scan_id!==claim.scan_id||x.job_id!==claim.job_id||x.fence!==claim.fence||x.video_sha256!==claim.video_sha256||x.max_us_cents!==100||x.environment!=='imgi34')return false;
    const r=await broker({op:'reserve',permit_id:permitId,scan_id:claim.scan_id,stage:x.stage,upload_id:x.upload_id??null,asset_id:x.asset_id??null,moderation_id:x.moderation_id??null});
    return r.state==='reserved';
   }});
  const r=await driveStoryMuxTestAttempt({adapter,video,thumbnail,deadlineMs:deadline,stop});
  if(r.state!=='stopped_signed_candidate'||r.publication_authorized!==false||r.privacy_complete!==false)throw reject();
  console.log('Story synthetic signed candidate stopped; provider units='+r.units_consumed+'; independent cleanup required.');
 }finally{if(permitId&&!stopAttempted){try{await stop();}catch{}}}
}
main().catch(()=>{console.error('Story paid test held; no replay; reconcile exact permit and provider history.');process.exitCode=1;});
