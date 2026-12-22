import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {rehearseDirectReelStorage} from '../../../verified/scripts/rehearse-direct-reel-storage.mjs';
import {createFreshStageClientFactory} from './stage-rest-client.mjs';
const ORIGIN='https://oibsppyngtbfaitlxlvl.supabase.co',project='oibsppyngtbfaitlxlvl',fixture='b4832c4d-b67b-4f69-b242-d21052adb74e',digest='5996de502e514f3359cdf3c43f9c4e1a44b48bd2a62d9294ab6c59118e18889e',broker=ORIGIN+'/functions/v1/reel-fresh-storage-stage';
const repo='jacoriejay-afk/Hoopcheck',ref='refs/heads/ops/hoopreels-mux-smoke-20261215',workflow=repo+'/.github/workflows/reviewed-reel-isolated-worker.yml@'+ref,uid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,jwt=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/,number=/^[1-9][0-9]{0,19}$/,sha=/^[a-f0-9]{40}$/;
const retired=new Set(['efd4133f-bf5f-4d86-9ab5-f3e8b503831e','baf7eb20-660e-4cdb-8c3c-552af3e9ec62','54acd730-37b6-4cc8-8843-3a6c78204ef6','78b451d1-7414-4b8a-959f-65db19f1bb52']);
const now=()=>Math.floor(Date.now()/1000),held=()=>Error('Held; reconcile exact Test stage reservation, never replay'), E=process.env,run=E.GITHUB_RUN_ID,revision=E.GITHUB_SHA, validUUID=x=>typeof x==='string'&&uid.test(x)&&!retired.has(x);
function checkRunner(){
 if(E.GITHUB_ACTIONS!=='true'||E.RUNNER_ENVIRONMENT!=='github-hosted'||E.GITHUB_EVENT_NAME!=='workflow_dispatch'||(JSON.parse(readFileSync(E.GITHUB_EVENT_PATH,'utf8')).inputs?.mode!=='protected-fresh-storage-stage'||(JSON.parse(readFileSync(E.GITHUB_EVENT_PATH,'utf8')).inputs?.fence??'')!==''||E.GITHUB_REF_PROTECTED!=='true')||E.GITHUB_REPOSITORY!==repo||E.GITHUB_REPOSITORY_ID!=='1398296057'||E.GITHUB_REPOSITORY_OWNER_ID!=='336123767'||E.GITHUB_ACTOR_ID!=='336123767'||E.GITHUB_REF!==ref||E.GITHUB_WORKFLOW_REF!==workflow||revision!==E.GITHUB_WORKFLOW_SHA||!sha.test(revision??'')||!number.test(run??'')||['50767546674','50769235169','50770362496'].includes(run)||E.GITHUB_RUN_ATTEMPT!=='1')throw held();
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
 if(isReadyRead&&(op!=='read-held-stage-pin'||Object.keys(args).length!==0||!jwt.test(readiness.token??'')||!Number.isSafeInteger(readiness.timeoutMs)||readiness.timeoutMs<1||readiness.timeoutMs>12000))throw held();
 const token=isReadyRead?readiness.token:await githubToken();
 const r=await fetch(broker,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({op,fixture,run,head:revision,...args}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(isReadyRead?readiness.timeoutMs:12000)});
 if(isReadyRead&&r.status===403){
  const denial=await bounded(r,broker,512);
  if(denial&&Object.keys(denial).length===1&&denial.error==='held')return awaitingPin;
  throw held();
 }
 if(r.status!==200)throw held();const v=await bounded(r,broker);
 if(v?.fixture!==fixture||v.run!==run||v.head!==revision||v.project!==project||v.mode!=='storage-only-stage'||v.providerAuthority!==false)throw held();return v;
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
 console.log('Awaiting exact reviewed Test stage pin; no mutations started');
 const clock=()=>performance.now(),read=makeReadinessReader({
  mint:githubToken,
  brokerRead:(token,timeoutMs)=>call('read-held-stage-pin',{},Object.freeze({token,timeoutMs})),
  clock,wall:()=>Date.now(),decode:token=>JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'))
 });
 return pollHeldStagePin(read,clock,ms=>new Promise(resolve=>setTimeout(resolve,ms)),240000);
}
const attempted=new Set();
async function mutate(op,args){if(attempted.has(op))throw held();attempted.add(op);return call(op,args)}
function verifiedPin(p){
 if(p.state!=='held_stage_pin'||p.sha256!==digest||p.bytes!==2504||p.durationMs!==1000||!Number.isSafeInteger(p.expiresAt)||p.expiresAt<=now()+30||p.expiresAt>now()+300||![p.owner,p.outsider,p.ownerAlias,p.outsiderAlias,p.draft,p.stopReceipt].every(validUUID)||new Set([p.owner,p.outsider,p.ownerAlias,p.outsiderAlias,p.draft]).size!==5)throw held();return Object.freeze(p);
}
function checkedKeys(){
 const legacy=E.REEL_FRESH_TEST_LEGACY_SERVICE_JWT,secret=E.REEL_FRESH_TEST_AUTH_SECRET,pub=E.REEL_FRESH_TEST_PUBLISHABLE;
 if(!jwt.test(legacy??'')||!/^sb_secret_[A-Za-z0-9_-]{20,256}$/.test(secret??'')||!/^sb_publishable_[A-Za-z0-9_-]{20,256}$/.test(pub??''))throw held();
 const claims=JSON.parse(Buffer.from(legacy.split('.')[1],'base64url').toString('utf8'));if(claims.role!=='service_role'||claims.ref!==project)throw held();
 return Object.freeze({legacy,secret,pub});
}
async function auth(keys,suffix,{method='GET',admin=false,token,body}={}){
 const url=ORIGIN+'/auth/v1/'+suffix;if(token!==undefined&&(!jwt.test(token)||token.length>4096||admin))throw held();
 const r=await fetch(url,{method,headers:{apikey:admin?keys.secret:keys.pub,Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(9000)});
 if(suffix==='logout?scope=local')return r.status===204&&r.url===url&&!r.redirected;
 if(r.status!==200)throw held();return bounded(r,url,20000);
}
async function withSession(keys,pin,claim,lane,fn){
 const id=pin[lane],email='hc32-'+pin[lane+'Alias']+'@example.invalid';let token=null,success=false;
 const match=u=>u?.id===id&&u.email===email&&u.app_metadata?.hc32_fixture===fixture&&u.is_anonymous===false&&typeof u.email_confirmed_at==='string'&&u.email_confirmed_at.length>0;
 const current=async()=>{if(now()>=pin.expiresAt)throw held();const q=await call('read-stage-current',{claim});if(!['claimed_storage_only','intake_only_open'].includes(q.state)||q.claim!==claim)throw held();};
 try{
  await current();if(!match(await auth(keys,'admin/users/'+id,{admin:true})))throw held();
  await current();const l=await auth(keys,'admin/generate_link',{method:'POST',admin:true,body:{type:'recovery',email}});
  if(!match(l)||l.verification_type!=='recovery'||!/^[A-Za-z0-9_-]{16,512}$/.test(l.hashed_token??''))throw held();
  await current();const s=await auth(keys,'verify',{method:'POST',body:{type:'recovery',token_hash:l.hashed_token}});
  if(typeof s?.access_token==='string'&&jwt.test(s.access_token)&&s.access_token.length<=4096)token=s.access_token;if(!token)throw held();
  await current();if(!match(await auth(keys,'user',{token})))throw held();
  const t=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'));
  if(t.sub!==id||t.iss!==ORIGIN+'/auth/v1'||t.role!=='authenticated'||!validUUID(t.session_id)||!Number.isSafeInteger(t.exp)||t.exp<=now())throw held();
  await fn(Object.freeze({id,sessionId:t.session_id,token}));success=true;
 }finally{if(token!==null){try{if(!await auth(keys,'logout?scope=local',{method:'POST',token}))success=false}catch{success=false}token=null;}}
 if(!success)throw held();
}
async function main(){
 checkRunner();const clip=readFileSync(new URL('./synthetic-reel.mp4',import.meta.url));if(clip.length!==2504||createHash('sha256').update(clip).digest('hex')!==digest)throw held();
 const keys=checkedKeys(),pin=verifiedPin(await waitForHeldStagePin()),claim=randomUUID();
 // Provenance of the new credential format cannot be proved with local JWT claims.
 if(pin.testCredentialScopeVerified!==true||pin.processingOff!==true||pin.independentStopReady!==true)throw held();
 for(const [value,expected] of [[keys.legacy,pin.legacyServiceKeySha256],[keys.secret,pin.authSecretSha256],[keys.pub,pin.publishableKeySha256]])if(!/^[a-f0-9]{64}$/.test(expected??'')||createHash('sha256').update(value).digest('hex')!==expected)throw held();
 let claimed=false,staged=false,closed=false;
 try{
  const c=await mutate('claim-stage',{claim});if(c.state!=='claimed_storage_only'||c.claim!==claim)throw held();claimed=true;
  await withSession(keys,pin,claim,'owner',owner=>withSession(keys,pin,claim,'outsider',async outsider=>{
   if(owner.sessionId===outsider.sessionId)throw held();
   const o=await mutate('open-stage-intake',{claim,ownerSession:owner.sessionId,outsiderSession:outsider.sessionId});if(o.state!=='intake_only_open'||o.claim!==claim)throw held();
   const env={NEXT_PUBLIC_SUPABASE_URL:ORIGIN,HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF:project,SUPABASE_SERVICE_ROLE_KEY:keys.legacy,HOOPCHECK_ISOLATED_PUBLISHABLE_KEY:keys.pub,HOOPREELS_ISOLATED_STORAGE_TEST_OWNER:pin.owner,HOOPREELS_ISOLATED_STORAGE_TEST_OUTSIDER:pin.outsider,HOOPREELS_ISOLATED_STORAGE_TEST_DRAFT:pin.draft,HOOPREELS_ISOLATED_STORAGE_REHEARSAL_APPROVED:'true',HOOPREELS_ISOLATED_STORAGE_TEST_OWNER_TOKEN:owner.token,HOOPREELS_ISOLATED_STORAGE_TEST_OUTSIDER_TOKEN:outsider.token};
   const createClient=createFreshStageClientFactory({pin,serviceKey:keys.legacy,publishableKey:keys.pub,ownerToken:owner.token,outsiderToken:outsider.token}),makeClip=async()=>Buffer.from(clip);
   if(await rehearseDirectReelStorage({mode:'stage',env,createClient,makeClip})!=='exact_private_upload_and_consent_verified')throw held();
   if(now()>=pin.expiresAt)throw held();
   if(await rehearseDirectReelStorage({mode:'attest',env,createClient,makeClip})!=='exact_synthetic_subject_attested')throw held();
   const v=await call('read-exact-attested-stage',{claim});
   if(v.state!=='fresh_signed_subject_held'||v.owner!==pin.owner||v.draft!==pin.draft||v.sha256!==digest||v.bytes!==2504||v.durationMs!==1000||!validUUID(v.objectId)||!validUUID(v.version)||!validUUID(v.reel))throw held();
   const w=await mutate('record-stage-witness',{claim,ownerSession:owner.sessionId,outsiderSession:outsider.sessionId});if(w.state!=='fresh_stage_witness_held'||w.claim!==claim)throw held();staged=true;
  }));
 }finally{if(claimed){try{const q=await mutate('stop-stage-intake',{claim,stopReceipt:pin.stopReceipt});closed=q.state==='stage_intake_closed'&&q.claim===claim}catch{closed=false}}}
 if(!staged||!closed)throw held();
 console.log('held_fresh_fixture_staged_no_provider');
}
main().catch(()=>{console.error('Fresh Test stage held or requires exact reconciliation; no paid authority, no replay.');process.exitCode=2});
