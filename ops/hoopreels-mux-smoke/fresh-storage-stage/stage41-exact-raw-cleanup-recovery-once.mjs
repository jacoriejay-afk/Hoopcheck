import {readFileSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {createIsolatedReelStorageTransport} from '../../../verified/lib/hoopreels/direct-reel-storage-transport.mjs';
import {sameStorageTimestamp} from '../../../verified/lib/hoopreels/direct-reel-versioned-storage.mjs';
import {createStage41BoundStorage} from './stage41-versioned-storage-recovery.mjs';
import {cleanupDirectReelRaw} from '../../../verified/lib/hoopreels/direct-draft-raw-cleanup.mjs';
const ORIGIN='https://oibsppyngtbfaitlxlvl.supabase.co',project='oibsppyngtbfaitlxlvl',fixture='b4832c4d-b67b-4f69-b242-d21052adb74e',broker=ORIGIN+'/functions/v1/reel-fresh-storage-stage';
const repo='jacoriejay-afk/Hoopcheck',ref='refs/heads/ops/hoopreels-mux-smoke-20261215',workflow=repo+'/.github/workflows/reviewed-reel-isolated-worker.yml@'+ref,uid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,jwt=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/,number=/^[1-9][0-9]{0,19}$/,sha=/^[a-f0-9]{40}$/;
const retired=new Set(['efd4133f-bf5f-4d86-9ab5-f3e8b503831e','baf7eb20-660e-4cdb-8c3c-552af3e9ec62','54acd730-37b6-4cc8-8843-3a6c78204ef6','78b451d1-7414-4b8a-959f-65db19f1bb52']);
const now=()=>Math.floor(Date.now()/1000),held=()=>Error('Held; reconcile exact Test stage reservation, never replay'), E=process.env,run=E.GITHUB_RUN_ID,revision=E.GITHUB_SHA, validUUID=x=>typeof x==='string'&&uid.test(x)&&!retired.has(x);
function checkRunner(){
 if(E.GITHUB_ACTIONS!=='true'||E.RUNNER_ENVIRONMENT!=='github-hosted'||E.GITHUB_EVENT_NAME!=='workflow_dispatch'||(JSON.parse(readFileSync(E.GITHUB_EVENT_PATH,'utf8')).inputs?.mode!=='protected-fresh-stage41-exact-cleanup-recovery'||(JSON.parse(readFileSync(E.GITHUB_EVENT_PATH,'utf8')).inputs?.fence??'')!==''||E.GITHUB_REF_PROTECTED!=='true')||E.GITHUB_REPOSITORY!==repo||E.GITHUB_REPOSITORY_ID!=='1398296057'||E.GITHUB_REPOSITORY_OWNER_ID!=='336123767'||E.GITHUB_ACTOR_ID!=='336123767'||E.GITHUB_REF!==ref||E.GITHUB_WORKFLOW_REF!==workflow||revision!==E.GITHUB_WORKFLOW_SHA||!sha.test(revision??'')||!number.test(run??'')||['50767546674','50769235169','50770362496','51127441071','51408222501'].includes(run)||E.GITHUB_RUN_ATTEMPT!=='1')throw held();
}
async function bounded(response,url,cap=8192){
 if(response.url!==url||response.redirected||!/^application\/json\b/i.test(response.headers.get('content-type')??'')||!response.body)throw held();
 let chunks=[],n=0;const rd=response.body.getReader();
 try{for(;;){const x=await rd.read();if(x.done)break;n+=x.value.byteLength;if(n>cap)throw held();chunks.push(x.value)}return JSON.parse(Buffer.concat(chunks).toString('utf8'))}
 finally{await rd.cancel().catch(()=>{});rd.releaseLock()}
}
async function githubToken(timeoutMs=12000){
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>12000)throw held();
 const u=new URL(E.ACTIONS_ID_TOKEN_REQUEST_URL);
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.searchParams.has('audience')||!/^(?:[a-z0-9-]+\.)+actions\.githubusercontent\.com$/.test(u.hostname)||!/^[-A-Za-z0-9_.]{8,10000}$/.test(E.ACTIONS_ID_TOKEN_REQUEST_TOKEN??''))throw held();
 u.searchParams.set('audience','urn:hoopcheck:build32:reel-fresh-storage-stage');
 const r=await fetch(u.href,{headers:{Authorization:'Bearer '+E.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeoutMs)});
 if(r.status!==200)throw held();const token=await bounded(r,u.href,12000);
 if(!jwt.test(token?.value??'')||token.value.length>10000)throw held();return token.value;
}
// A held pin is a read-only readiness outcome. This symbol never escapes a
// mutating call and does not mean a request was accepted.
const awaitingPin=Symbol('awaiting exact independently reviewed pin');
async function call(op,args={},readiness){
 const isReadyRead=readiness!==undefined;
 if(isReadyRead&&(op!=='read-stage41-recovery-pin'||Object.keys(args).length!==0||!jwt.test(readiness.token??'')||!Number.isSafeInteger(readiness.timeoutMs)||readiness.timeoutMs<1||readiness.timeoutMs>12000))throw held();
 const token=isReadyRead?readiness.token:await githubToken();
 const r=await fetch(broker,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({op,fixture,run,head:revision,...args}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(isReadyRead?readiness.timeoutMs:12000)});
 if(isReadyRead&&r.status===403){
  const denial=await bounded(r,broker,512);
  if(denial&&Object.keys(denial).length===1&&denial.error==='held')return awaitingPin;
  throw held();
 }
 if(r.status!==200)throw held();const v=await bounded(r,broker);
 if(v?.fixture!==fixture||v.run!==run||v.head!==revision||v.project!==project||v.mode!=='stage41-exact-cleanup-recovery-only'||v.providerAuthority!==false)throw held();return v;
}
async function pollHeldStagePin(read,clock,nap,maxMs){
 const end=clock()+maxMs;
 for(;;){
  const left=Math.floor(end-clock());if(left<=0)throw held();
  const v=await read(left);
  // Only explicit held response allows another read. Any network, malformed
  // response, other HTTP status or token acquisition exception is fatal.
  if(v!==awaitingPin)return v;
  const remaining=Math.floor(end-clock());if(remaining<=0)throw held();
  await nap(Math.min(3000,remaining));
 }
}
function makeReadinessReader({mint,brokerRead,clock,wall,decode}){
 let token=null,refreshAfter=0,tokenSafeUntil=0;
 return async remaining=>{
  const readDeadline=clock()+remaining;
  const left=()=>Math.floor(readDeadline-clock());
  if(!token||clock()>=refreshAfter){
   // New issuance on a scheduled interval only, never a retry of a failed
   // acquisition or a mutation. The old token is discarded immediately.
   token=null;
   const budget=Math.min(12000,left());if(budget<1)throw held();
   const fresh=await mint(budget),claims=decode(fresh),observedWall=wall();
   if(!Number.isSafeInteger(claims.iat)||!Number.isSafeInteger(claims.exp)||claims.iat*1000>observedWall+5000||claims.iat*1000<observedWall-20000)throw held();
   const usable=Math.floor(Math.min(75000,claims.iat*1000+90000-observedWall,claims.exp*1000-10000-observedWall));
   if(usable<1000)throw held();
   const safe=Math.floor(Math.min(claims.iat*1000+115000-observedWall,claims.exp*1000-5000-observedWall));
   if(safe<usable)throw held();
   token=fresh;refreshAfter=clock()+usable;tokenSafeUntil=clock()+safe;
  }
  const budget=Math.min(12000,left(),Math.floor(tokenSafeUntil-clock()));if(budget<1)throw held();
  return brokerRead(token,budget);
 };
}
async function waitForHeldStagePin(){
 // No Supabase session, pin claim, or provider/Storage operation during wait.
 // Safe readiness marker is deliberately free of IDs/credentials or pin data.
 console.log('Awaiting exact reviewed stage41 cleanup pin; no deletion attempted');
 const clock=()=>performance.now(),read=makeReadinessReader({
  mint:githubToken,
  brokerRead:(token,timeoutMs)=>call('read-stage41-recovery-pin',{},Object.freeze({token,timeoutMs})),
  clock,wall:()=>Date.now(),decode:token=>JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'))
 });
 return pollHeldStagePin(read,clock,ms=>new Promise(resolve=>setTimeout(resolve,ms)),240000);
}
const attempted=new Set();
async function mutate(op,args){if(attempted.has(op))throw held();attempted.add(op);return call(op,args)}

const owner='76054ea0-4c8b-40d5-9e2a-ef6827d8e534',draft='2a4fa01a-e818-49d4-a4e6-18dd6fa9cbb2',objectId='1b75349a-92d6-481f-944c-d5ff5761cad5',version='43d7c984-4e97-4d51-b124-f8c8c3c51ad5',updatedAt='2026-12-22T17:53:31.840171Z',bucket='hoopreels-private-drafts',path=owner+'/'+draft+'.mp4';
const target=Object.freeze({bucket,path});
function exactSeen(seen){return seen?.state==='present'&&seen.id===objectId&&seen.version===version&&sameStorageTimestamp(seen.updated_at,updatedAt)}
function exactPlan(plan){return plan?.owner===owner&&plan.draft===draft&&plan.path===path&&plan.storage_id===objectId&&plan.version===version&&sameStorageTimestamp(plan.updated_at,updatedAt)&&validUUID(plan.fence)}
function checkedPin(pin){
 if(pin.state!=='stage41_exact_recovery_pin_held'||pin.claim!==null||pin.owner!==owner||pin.draft!==draft||pin.objectId!==objectId||pin.version!==version||pin.path!==path||!sameStorageTimestamp(pin.updatedAt,updatedAt)||!Number.isSafeInteger(pin.expiresAt)||pin.expiresAt<=now()+20||pin.expiresAt>now()+300||!/^[a-f0-9]{64}$/.test(pin.legacyServiceKeySha256??''))throw held();
 return Object.freeze(pin);
}
function keyFor(pin){
 const key=E.REEL_FRESH_TEST_LEGACY_SERVICE_JWT;
 if(!jwt.test(key??'')||createHash('sha256').update(key).digest('hex')!==pin.legacyServiceKeySha256)throw held();
 const p=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString('utf8'));
 if(p.role!=='service_role'||p.ref!==project)throw held();return key;
}
function exactCleanupFetch(pin,actualFetch=fetch){
 let deleteAttempted=false;
 return async(url,opts={})=>{
  const u=new URL(url),method=opts.method??'GET',prefix='/storage/v1/';
  if(u.origin!==ORIGIN||u.hash||u.username||u.password||opts.redirect!=='error')throw held();
  // Sole metadata GET: exact versionId, full canonical path, no raw download.
  if(method==='GET'&&u.pathname===prefix+'object/info/'+bucket+'/'+path&&u.search==='?versionId='+encodeURIComponent(version)&&!opts.body)return actualFetch(u,opts);
  if(u.search)throw held();
  if(method==='GET'&&u.pathname===prefix+'bucket/'+bucket&&!opts.body)return actualFetch(u,opts);
  if(method==='POST'&&u.pathname===prefix+'object/list-v2/'+bucket&&typeof opts.body==='string'){
   const v=JSON.parse(opts.body);
   if(Object.keys(v).sort().join(',')!==['prefix','exactMatch','noncurrentVersions','deleteMarkers','limit','with_delimiter'].sort().join(',')||v.prefix!==path||v.exactMatch!==true||v.noncurrentVersions!=='include'||v.deleteMarkers!=='include'||v.limit!==2||v.with_delimiter!==false)throw held();
   return actualFetch(u,opts);
  }
  if(method==='DELETE'&&u.pathname===prefix+'object/'+bucket&&typeof opts.body==='string'){
   const v=JSON.parse(opts.body);
   if(deleteAttempted||now()>=pin.expiresAt||Object.keys(v).join(',')!=='prefixes'||!Array.isArray(v.prefixes)||v.prefixes.length!==1||Object.keys(v.prefixes[0]).sort().join(',')!=='path,versionId'||v.prefixes[0].path!==path||v.prefixes[0].versionId!==version)throw held();
   deleteAttempted=true; // Burn BEFORE external request; ambiguous responses never retry.
   return actualFetch(u,opts);
  }
  throw held(); // No raw GET, upload, unversioned deletion, unrelated paths.
 };
}
async function main(){
 checkRunner();
 // Millisecond JS scheduling rounds UP; exact native eligibility is independently checked.
 if(Date.now()<Date.parse('2026-12-23T18:08:35Z'))throw held();
 const pin=checkedPin(await waitForHeldStagePin()),key=keyFor(pin),claim=randomUUID();
 const transport=createIsolatedReelStorageTransport({origin:ORIGIN,approvedRef:project,key,fetcher:exactCleanupFetch(pin)});
 const exact=await createStage41BoundStorage({transport,pin,note:v=>console.log(JSON.stringify(v))});
 if(!exactSeen(await exact.inspectExactPath(target)))throw held();
 await exact.verifyPresentMetadata(target);
 let plan=null,removed=false,absent=false;
 const storage=Object.freeze({exactVersions:true,
  async inspectExactPath(k){if(k?.bucket!==bucket||k.path!==path)throw held();const v=await exact.inspectExactPath(k);
   if(v.state==='absent_confirmed'){if(!removed)throw held();absent=true;return v}
   if(!exactSeen(v))throw held();return v;
  },
  async removeExactVersion(k){if(!plan||removed||k.bucket!==bucket||k.path!==path||k.id!==objectId||k.versionId!==version||!sameStorageTimestamp(k.updatedAt,updatedAt))throw held();await exact.removeExactVersion(k);removed=true;}
 });
 const db={async plan(o,d){
  if(o!==owner||d!==draft||plan!==null||now()>=pin.expiresAt)throw held();
  const v=await mutate('claim-stage41-recovery',{claim});if(v.state!=='stage41_exact_recovery_claimed'||v.claim!==claim||!exactPlan(v.plan))throw held();
  plan=Object.freeze(v.plan);return plan;
 },async confirm(o,d,fence){
  if(o!==owner||d!==draft||!plan||plan.fence!==fence||!removed||!absent)throw held();
  const v=await mutate('confirm-stage41-recovery',{claim,fence});if(v.state!=='stage41_exact_recovery_confirmed'||v.claim!==claim||v.fence!==fence)throw held();return true;
 }};
 if(await cleanupDirectReelRaw({owner,draft,db,storage})!=='cleaned'||!removed||!absent)throw held();
 console.log(JSON.stringify({state:'stage41_recovery_single_exact_version_cleaned',project,fixture,owner,draft,objectId,version,updatedAt,claim,fence:plan.fence,originalStageRun:'51127441071',priorUnclaimedRun:'51408222501',run,revision,providerAuthority:false}));
}
main().catch(()=>{console.error('Held exact raw cleanup; reconcile one version, never replay unknown remove');process.exitCode=2});
