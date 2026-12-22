// Server-only, reviewed Test-only adapter. No route or scheduler invokes it.
// Story test sponsorship is separate from the spent Reel permit. Until a
// durable admission/cost binder is installed, do not enable or call it live.
import {createHash,createPrivateKey,sign} from 'node:crypto';
import {boundedJson,safeUploadUrl} from '../hoopreels/mux-ingest.mjs';
import {inspectVideoBytes} from '../../scripts/run-story-video-inspection.mjs';
import {parseStoryMuxVtt} from './story-mux-transcript-review.mjs';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/, hex=/^[a-f0-9]{64}$/, id=/^[A-Za-z0-9_-]{8,120}$/;
const fail=()=>Error('Story Mux scan held; reconcile exact attempt');
const digest=b=>createHash('sha256').update(b).digest('hex');
const MAX=10*1024*1024, label='hoopcheck-story-test-captions';
const time=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const score=v=>time(v)&&v<=1;
const scores=v=>score(v?.sexual)&&score(v?.violence);
const below=v=>scores(v)&&v.sexual<=0.3&&v.violence<=0.4;
const validUnits=(j,max)=>Number.isSafeInteger(j?.units_consumed)&&j.units_consumed>=0&&j.units_consumed<=max;
const maxModerationUnits=300,maxPolicyUnits=1009;
const pending=s=>['pending','processing','running'].includes(s);
const questions=Object.freeze([
 'Does the video or spoken content contain hateful or dehumanizing abuse, targeted harassment, bullying, or credible threats?',
 'Does the video or spoken content encourage self-harm, suicide, dangerous challenges, or serious physical harm?',
 'Does the video or spoken content show or encourage sexual exploitation, abuse of minors, or non-consensual intimate content?',
 'Does the video or spoken content promote illegal trafficking, scams, or expose private identifying information without consent?'
]);
// Published Robots rate: 100 units/sample, 200/job + 50/min + 200/question.
// This is a conservative estimate for the two manual workflows only, not a
// provider-enforced account spending limit. Test video must remain test-only.
const maxSamples=3;
export function estimateStoryMuxTestCost(durationMs){
 if(!Number.isSafeInteger(durationMs)||durationMs<1||durationMs>10000)throw fail();
 const units=100*maxSamples+200+Math.ceil(50*durationMs/60000)+200*questions.length;
 return Object.freeze({units,minApprovalCents:Math.ceil(units/1000)});
}
const options=()=>questions.map(question=>({question,answer_options:['yes','no','uncertain']}));
const matchQuestions=q=>Array.isArray(q)&&q.length===questions.length&&q.every((v,i)=>v?.question===questions[i]&&JSON.stringify(v.answer_options)===JSON.stringify(['yes','no','uncertain'])&&v.free_form_reply!==true);
export function validateStoryMuxClaim(c){
 if(!c||c.state!=='claimed'||![c.job_id,c.scan_id,c.fence,c.video_id,c.thumbnail_id].every(v=>typeof v==='string'&&uuid.test(v))
 ||![c.source_sha256,c.video_sha256,c.thumbnail_sha256].every(v=>typeof v==='string'&&hex.test(v))
 ||![c.video_version,c.thumbnail_version].every(v=>typeof v==='string'&&v.length>0&&v.length<=1024)
 ||typeof c.audio!=='boolean'||!Number.isSafeInteger(c.duration_ms)||c.duration_ms<1||c.duration_ms>10000
 ||!Number.isFinite(Date.parse(c.expires_at)))throw fail();
 const suffix='/'+c.job_id+'/'+c.fence+'/';
 const prefix=typeof c.video_path==='string'&&c.video_path.endsWith('/video.mp4')?c.video_path.slice(0,-9):'';
 if(!prefix.endsWith(suffix)||!/^story-processed\/[a-f0-9-]{36}\/[a-f0-9-]{36}\/[a-f0-9-]{36}\/$/.test(prefix)||c.thumbnail_path!==prefix+'thumbnail.jpg')throw fail();
 return Object.freeze({...c});
}
// Provider responses below are advisory evidence, not full policy approval.
// Mux moderate scores only sampled sexual/violent content + caption windows;
// the supplementary fixed questions are model triage, not a guarantee.
function limitedScanComplete(o,durationSeconds,audio){
 if(o?.exceeds_threshold!==false||o.thumbnail_moderation?.status!=='completed'||!below(o.max_scores)
 ||!Array.isArray(o.thumbnail_scores)||o.thumbnail_scores.length<Math.ceil(durationSeconds/5)||o.thumbnail_scores.length>3
 ||!o.thumbnail_scores.every(v=>time(v?.time)&&v.time<=durationSeconds+0.25&&below(v)))return false;
 const frameTimes=o.thumbnail_scores.map(v=>v.time).sort((a,b)=>a-b);
 if(new Set(frameTimes).size!==frameTimes.length||frameTimes[0]>0.5||frameTimes.at(-1)<durationSeconds-5.25||frameTimes.some((t,i)=>i>0&&t-frameTimes[i-1]>5.25))return false;
 const t=o.transcript_scores;
 if(!Array.isArray(t)||t.length>100)return false;
 if(audio){
  if(o.transcript_moderation?.status!=='completed'||!t.length||!t.every(w=>time(w.start_time)&&time(w.end_time)&&w.end_time>w.start_time&&w.end_time<=durationSeconds+0.5&&below(w)))return false;
  let end=0;for(const w of [...t].sort((a,b)=>a.start_time-b.start_time)){if(w.start_time>end+0.5)return false;end=Math.max(end,w.end_time);}
  if(end<durationSeconds-0.5)return false;
 }else if(o.transcript_moderation?.status!=='skipped'||o.transcript_moderation?.skip_reason!=='disabled'||t.length!==0)return false;
 return true;
}
export function interpretStoryMuxEvidence(scan,policy,{durationSeconds,audio}){
 const held=()=>({state:'held',visual:'incomplete',audio:audio?'incomplete':'no_audio'});
 if(!time(durationSeconds)||durationSeconds<=0||durationSeconds>10||typeof audio!=='boolean')return held();
 if(scan?.status!=='completed'||policy?.status!=='completed')return held();
 const o=scan.outputs,p=policy.outputs;
 if(o?.exceeds_threshold===true)return {state:'flagged',visual:'flagged',audio:audio?'incomplete':'no_audio'};
 if(!Array.isArray(p?.answers)||p.answers.length!==questions.length)return held();
 const answers=p.answers;
 if(!answers.every((a,i)=>a?.question===questions[i]&&a.skipped===false&&score(a.confidence)&&['yes','no','uncertain'].includes(a.answer)))return held();
 if(answers.some(a=>a.answer==='yes'))return {state:'flagged',visual:'flagged',audio:audio?'incomplete':'no_audio'};
 if(answers.some(a=>a.answer!=='no'||a.confidence<0.90))return held();
 if(!limitedScanComplete(o,durationSeconds,audio))return held();
 // Candidate only. Do NOT turn this into the database 'clean' result until
 // provider/policy coverage and independent live acceptance are authorized.
 return {state:'limited_clear_candidate',visual:'incomplete',audio:audio?'incomplete':'no_audio'};
}
// Bounded proof only; do not parse, return or follow playlist child URLs.
async function readTestPlaylist(r){
 const types=['application/vnd.apple.mpegurl','application/x-mpegurl','audio/mpegurl','audio/x-mpegurl'];
 const cap=65536, length=r.headers.get('content-length');
 const reader=r.body?.getReader();
 if(!reader)throw fail();
 try{
  if(!types.includes((r.headers.get('content-type')??'').split(';')[0].trim().toLowerCase())||!['identity',null].includes(r.headers.get('content-encoding'))||(length!==null&&(!/^\d+$/.test(length)||Number(length)>cap)))throw fail();
  const dec=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
  for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>cap)throw fail();s+=dec.decode(value,{stream:true});}
  const lines=(s+dec.decode()).split(/\r?\n/);
  if(lines[0]!=='#EXTM3U'||lines.length>4096||lines.some(l=>l.length>4096)||!lines.some((l,i)=>(/^#EXT-X-STREAM-INF:/.test(l)||/^#EXTINF:[0-9]+(?:\.[0-9]+)?,/.test(l))&&/^[^#\s][^\r\n]*$/.test(lines[i+1]??'')))throw fail();
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export function createStoryMuxTestAdapter({env=process.env,claim,approval,assertCurrent,reserveMutation,fetcher=fetch,inspect=inspectVideoBytes,now=Date.now,expectedCaptionWords}={}){
 const c=validateStoryMuxClaim(claim);
 if(expectedCaptionWords!==undefined&&(!c.audio||!Array.isArray(expectedCaptionWords)||expectedCaptionWords.length<1||expectedCaptionWords.length>8||!expectedCaptionWords.every(w=>typeof w==='string'&&/^[a-z]{2,24}$/.test(w))))throw fail();
 const captionWords=expectedCaptionWords?Object.freeze([...expectedCaptionWords]):null;
 const token=env.HOOPCHECK_STORY_MUX_TEST_TOKEN_ID,secret=env.HOOPCHECK_STORY_MUX_TEST_TOKEN_SECRET;
 const rawHosts=env.HOOPCHECK_STORY_MUX_TEST_UPLOAD_HOSTS??'';
 if(env.HOOPCHECK_STORY_MUX_TEST_ENABLED!=='true'||env.HOOPCHECK_STORY_MUX_TEST_COST_APPROVED!=='true'
 ||typeof token!=='string'||typeof secret!=='string'||!token||!secret||token.length>512||secret.length>512||/[:\s]/.test(token)||/\s/.test(secret)
 ||typeof rawHosts!=='string'||rawHosts.length>1024||![assertCurrent,reserveMutation,fetcher,inspect,now].every(x=>typeof x==='function')
 ||approval?.test_only!==true||!uuid.test(approval.permit_id??'')||!Number.isFinite(Date.parse(approval.expires_at))||Date.parse(approval.expires_at)>Date.parse(c.expires_at)||Date.parse(approval.expires_at)<=now()||Date.parse(approval.expires_at)>now()+300000||approval.job_id!==c.job_id||approval.scan_id!==c.scan_id||approval.video_sha256!==c.video_sha256
 ||approval.max_assets!==1||approval.max_moderation_jobs!==1||approval.max_question_jobs!==1||!Number.isSafeInteger(approval.max_us_cents)||approval.max_us_cents<estimateStoryMuxTestCost(c.duration_ms).minApprovalCents||approval.max_us_cents>100)throw fail();
 // An operator-supplied allowlist still wins. Without one, only the exact
 // HTTPS Mux hostname independently returned for this synthetic upload can be
 // used. Never persist a wildcard or accept a caller-provided destination.
 const muxUploadHost=h=>/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+mux\.com$/.test(h)&&!['api.mux.com','stream.mux.com','image.mux.com','www.mux.com','dashboard.mux.com'].includes(h);
 const hosts=new Set(rawHosts?rawHosts.split(','):[]);
 if(hosts.size>10||[...hosts].some(h=>!muxUploadHost(h)))throw fail();
 const a=Object.freeze({...approval}),ref='hc-story-test:'+c.job_id+':'+c.scan_id+':'+c.video_sha256;
 const authorization='Basic '+Buffer.from(token+':'+secret).toString('base64');
 const burned=new Set();let grant=null,asset=null,moderationId=null,policyId=null,transferred=false;
 function current(){
  if(assertCurrent()!==true||now()>=Date.parse(c.expires_at)||now()>=Date.parse(a.expires_at)||env.HOOPCHECK_STORY_MUX_TEST_ENABLED!=='true'||env.HOOPCHECK_STORY_MUX_TEST_COST_APPROVED!=='true'
   ||env.HOOPCHECK_STORY_MUX_TEST_TOKEN_ID!==token||env.HOOPCHECK_STORY_MUX_TEST_TOKEN_SECRET!==secret||(env.HOOPCHECK_STORY_MUX_TEST_UPLOAD_HOSTS??'')!==rawHosts)throw fail();
 }
 async function request(path,method='GET',body,{list=false}={}){
  current();const url='https://api.mux.com'+path;
  const r=await fetcher(url,{method,headers:{Authorization:authorization,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(r.url&&r.url!==url)throw fail();
  const response=await boundedJson(r);current();
  if(!response?.data||typeof response.data!=='object'||Array.isArray(response.data)!==list)throw fail();return response.data;
 }
 async function identity(){
  const d=await request('/system/v1/whoami');
  if(d.organization_name!=='HoopCheck'||d.environment_name!=='HoopCheck Test'||d.environment_type!=='development'||d.environment_id!=='imgi34')throw fail();
 }
 async function burn(stage,ids={}){
  current();if(burned.has(stage))throw fail();burned.add(stage);
  await identity();
  // Exact isolated environment must have no Directives at all: even a
  // conditional automation may start additional billable jobs on ingest.
  const directives=await request('/robots/v1/directives?limit=100&page=1','GET',undefined,{list:true});
  if(directives.length!==0)throw fail();
  // The operator must connect a durable one-use CAS for this Story test. It
  // must not use the existing Reel permit or a process-local boolean.
  if(await reserveMutation(Object.freeze({stage,permit_id:a.permit_id,environment:'imgi34',job_id:c.job_id,scan_id:c.scan_id,fence:c.fence,video_sha256:c.video_sha256,max_us_cents:a.max_us_cents,...ids}))!==true)throw fail();
  current();
 }
 // Mux normalizes the submitted nested test flag into the upload's
 // top-level test flag. Missing or contradictory test evidence is held.
 function matchingUpload(u){const a=u?.new_asset_settings;return u?.test===true&&a?.passthrough===ref&&(!Object.hasOwn(a,'test')||a.test===true)&&JSON.stringify(a.playback_policies)===JSON.stringify(['signed']);}
 function readyCaption(x){const tracks=Array.isArray(x.tracks)?x.tracks.filter(t=>t.type==='text'&&t.text_type==='subtitles'&&t.status==='ready'):[];return tracks.length===1&&tracks[0].text_source==='generated_vod'&&tracks[0].passthrough===label&&id.test(tracks[0].id);}
 async function readAsset(){
  if(!grant||!transferred)throw fail();await identity();
  const u=await request('/video/v1/uploads/'+grant.uploadId);
  if(u.id!==grant.uploadId||!matchingUpload(u))throw fail();
  if(u.status==='waiting')return null;
  if(u.status!=='asset_created'||!id.test(u.asset_id))throw fail();
  const x=await request('/video/v1/assets/'+u.asset_id);
  if(x.id!==u.asset_id||x.passthrough!==ref||x.test!==true)throw fail();
  if(x.status==='preparing')return null;
  if(x.status!=='ready'||!time(x.duration)||x.duration<=0||x.duration>10||Math.abs(x.duration*1000-c.duration_ms)>250
   ||!Array.isArray(x.playback_ids)||x.playback_ids.length!==1||x.playback_ids[0].policy!=='signed'||!id.test(x.playback_ids[0].id))throw fail();
  if(c.audio&&!readyCaption(x))return null;
  if(asset&&asset.id!==x.id)throw fail();asset=x;return {assetId:x.id,durationSeconds:x.duration};
 }
 function params(assetId){return {asset_id:assetId,thresholds:{sexual:0.3,violence:0.4},sampling_interval:5,max_samples:maxSamples,include_transcript:c.audio,on_flagged:{action:'delete_playback_ids'}};}
 function matchModerate(j){const p=j?.parameters;return j.workflow==='moderate'&&p?.asset_id===asset?.id&&p.thresholds?.sexual===0.3&&p.thresholds?.violence===0.4&&p.sampling_interval===5&&p.max_samples===maxSamples&&p.include_transcript===c.audio&&p.on_flagged?.action==='delete_playback_ids'&&p.output_steering===undefined;}
 function matchPolicy(j){const p=j?.parameters;return j.workflow==='ask-questions'&&j.passthrough===ref&&p?.asset_id===asset?.id&&matchQuestions(p.questions)&&p.output_steering===undefined;}
 async function result(){
   if(!moderationId||!asset)return {state:'held'};
   await identity();
   const scan=await request('/robots/v1/jobs/moderate/'+moderationId);
   if(scan.id!==moderationId||!matchModerate(scan))throw fail();
   if(pending(scan.status))return {state:'pending'};
   if(scan.status==='completed'&&!validUnits(scan,maxModerationUnits))return {state:'held'};
   if(scan.status==='completed'&&scan.outputs?.exceeds_threshold===true)return {state:'flagged',visual:'flagged',audio:c.audio?'incomplete':'no_audio'};
   if(!policyId||!await readAsset())return {state:'held'};
   const policy=await request('/robots/v0/jobs/ask-questions/'+policyId);
   if(policy.id!==policyId||!matchPolicy(policy))throw fail();
   if(pending(policy.status))return {state:'pending'};
   if(policy.status==='completed'&&!validUnits(policy,maxPolicyUnits))return {state:'held'};
   const verdict=interpretStoryMuxEvidence(scan,policy,{durationSeconds:asset.duration,audio:c.audio});
   // Preserve only bounded identifiers/decision digest, never provider prose or URLs.
   const evidence_sha256=digest(Buffer.from(JSON.stringify({ref,assetId:asset.id,moderationId,policyId,scan:scan.outputs,answers:policy.outputs?.answers?.map(x=>[x.question,x.answer,x.confidence,x.skipped]),verdict})));
   return {...verdict,evidence_sha256,...(verdict.state==='limited_clear_candidate'?{units_consumed:scan.units_consumed+policy.units_consumed}:{})};
 }
 return Object.freeze({
  async create(video,thumbnail){
   current();
   if(!Buffer.isBuffer(video)||video.length<1||video.length>MAX||digest(video)!==c.video_sha256||!Buffer.isBuffer(thumbnail)||thumbnail.length<4||thumbnail.length>1048576||digest(thumbnail)!==c.thumbnail_sha256)throw fail();
   const facts=await inspect(video,'video/mp4');
   if(facts?.state!=='verified'||facts.sha256!==c.video_sha256||facts.audio!==c.audio||!Number.isSafeInteger(facts.duration_ms)||facts.duration_ms<1||facts.duration_ms>10000||Math.abs(facts.duration_ms-c.duration_ms)>250)throw fail();
   await burn('upload_create');
   const body={timeout:600,cors_origin:'https://hoopcheck.online',test:true,new_asset_settings:{test:true,passthrough:ref,playback_policies:['signed'],video_quality:'basic',max_resolution_tier:'1080p',master_access:'none',...(c.audio?{inputs:[{generated_subtitles:[{language_code:'auto',passthrough:label}]}]}:{})}};
   const u=await request('/video/v1/uploads','POST',body);
   if(!id.test(u.id)||u.status!=='waiting'||u.timeout!==600||!matchingUpload(u))throw fail();
   // Retain the exact provider-issued ID even if its destination is unusable.
   // The next reserved stage durably binds that ID before any URL check/PUT,
   // so a rejected destination leaves a cancellable waiting upload, not an
   // unidentified stage-one attempt.
   grant=Object.freeze({uploadId:u.id,uploadUrl:typeof u.url==='string'&&u.url.length<=8192?u.url:null});return {uploadId:grant.uploadId};
  },
  async transfer(video){
   if(!grant||transferred||!Buffer.isBuffer(video)||video.length<1||video.length>MAX||digest(video)!==c.video_sha256)throw fail();
   await burn('upload_transfer',{upload_id:grant.uploadId});
   // Re-read this upload through the authenticated, fixed Mux API. A change
   // in URL, ID, test settings or status is a stop, never a destination retry.
   const confirmed=await request('/video/v1/uploads/'+grant.uploadId);
   if(confirmed.id!==grant.uploadId||confirmed.status!=='waiting'||confirmed.timeout!==600||confirmed.asset_id!=null||!matchingUpload(confirmed)||typeof grant.uploadUrl!=='string'||confirmed.url!==grant.uploadUrl)throw fail();
   let exactHosts=hosts;
   if(hosts.size===0){
    let hostname;try{hostname=new URL(confirmed.url).hostname;}catch{throw fail();}
    if(muxUploadHost(hostname))exactHosts=new Set([hostname]);
   }
   if(!safeUploadUrl(confirmed.url,grant.uploadId,exactHosts))throw fail();
   current();
   const r=await fetcher(grant.uploadUrl,{method:'PUT',headers:{'Content-Type':'video/mp4','Content-Length':String(video.length)},body:video,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(60000)});
   try{current();if(r.redirected||![200,201,204].includes(r.status))throw fail();transferred=true;return true;}finally{await r.body?.cancel().catch(()=>{});}
  },
  asset:readAsset,
  async moderate(){
   if(!await readAsset())return null;
   await burn('moderation_create',{upload_id:grant.uploadId,asset_id:asset.id});
   const j=await request('/robots/v1/jobs/moderate','POST',{parameters:params(asset.id)});
   if(!id.test(j.id)||!matchModerate(j)||(!pending(j.status)&&j.status!=='completed'))throw fail();
   moderationId=j.id;return {moderationId};
  },
  async policy(){
   if(!moderationId||!await readAsset())return null;
   const scan=await request('/robots/v1/jobs/moderate/'+moderationId);
   if(scan.id!==moderationId||!matchModerate(scan)||scan.status!=='completed'||!validUnits(scan,maxModerationUnits)||!limitedScanComplete(scan.outputs,asset.duration,c.audio))return null;
   await burn('policy_create',{upload_id:grant.uploadId,asset_id:asset.id,moderation_id:moderationId});
   const j=await request('/robots/v0/jobs/ask-questions','POST',{passthrough:ref,parameters:{asset_id:asset.id,questions:options()}});
   if(!id.test(j.id)||!matchPolicy(j)||(!pending(j.status)&&j.status!=='completed'))throw fail();
   policyId=j.id;return {policyId};
  },
  result,
  async signedPlayback(){
   current();
   if((await result()).state!=='limited_clear_candidate'||!await readAsset())throw fail();
   const playback=asset.playback_ids[0].id, assetId=asset.id;
   const keyId=env.HOOPCHECK_STORY_MUX_TEST_SIGNING_KEY_ID,rawKey=env.HOOPCHECK_STORY_MUX_TEST_SIGNING_PRIVATE_KEY;
   if(!id.test(keyId??'')||typeof rawKey!=='string'||rawKey.length<200||rawKey.length>4096)throw fail();
   let key;try{key=createPrivateKey(rawKey.includes('-----BEGIN')?rawKey.replaceAll('\\n','\n'):Buffer.from(rawKey,'base64'));}catch{throw fail();}
   if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails?.modulusLength!==2048)throw fail();
   const published=await request('/system/v1/signing-keys/'+keyId);
   if(published.id!==keyId)throw fail();
   async function verifyBinding(){
    current();
    if(env.HOOPCHECK_STORY_MUX_TEST_SIGNING_KEY_ID!==keyId||env.HOOPCHECK_STORY_MUX_TEST_SIGNING_PRIVATE_KEY!==rawKey||!await readAsset()||asset.id!==assetId||asset.playback_ids[0].id!==playback)throw fail();
   }
   async function stream(url,accept='application/vnd.apple.mpegurl'){
    await verifyBinding();
    let r;try{r=await fetcher(url,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),headers:{Accept:accept,'Accept-Encoding':'identity'}});}catch{throw fail();}
    if(r.redirected||r.url!==url){await r.body?.cancel().catch(()=>{});throw fail();}
    return r;
   }
   const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
   const exp=Math.floor(Math.min(now()+60000,Date.parse(a.expires_at),Date.parse(c.expires_at))/1000);
   if(exp<=Math.floor(now()/1000)+5)throw fail();
   const input=encode({alg:'RS256',typ:'JWT',kid:keyId})+'.'+encode({sub:playback,aud:'v',exp,kid:keyId});
   const url='https://stream.mux.com/'+playback+'.m3u8';
   const denied=await stream(url);
   await denied.body?.cancel().catch(()=>{});
   if(![401,403].includes(denied.status))throw fail();
   const signedToken=input+'.'+sign('RSA-SHA256',Buffer.from(input),key).toString('base64url');
   const allowed=await stream(url+'?token='+signedToken);
   if(allowed.status!==200){await allowed.body?.cancel().catch(()=>{});throw fail();}
   await readTestPlaylist(allowed);
   if(captionWords){
    if(!await readAsset()||!readyCaption(asset))throw fail();
    const track=asset.tracks.find(t=>t.type==='text'&&t.text_type==='subtitles'&&t.status==='ready');
    if(track.language_code!=='en')throw fail();
    const captionUrl='https://stream.mux.com/'+playback+'/text/'+track.id+'.vtt';
    const unsigned=await stream(captionUrl,'text/vtt');
    await unsigned.body?.cancel().catch(()=>{});
    if(![401,403].includes(unsigned.status))throw fail();
    const signed=await stream(captionUrl+'?token='+signedToken,'text/vtt');
    const reader=signed.body?.getReader(),cap=128*1024;let size=0,parts=[];
    if(!reader)throw fail();
    try{
     if(signed.status!==200||signed.headers.get('content-type')?.split(';')[0].trim()!=='text/vtt'||![null,'identity'].includes(signed.headers.get('content-encoding')))throw fail();
     for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>cap)throw fail();parts.push(Buffer.from(value));}
     const cues=parseStoryMuxVtt(Buffer.concat(parts,size),Math.ceil(asset.duration*1000)).segments;
     const words=new Set(cues.flatMap(cue=>cue.text.toLowerCase().match(/[a-z]+/g)??[]));
     if(!captionWords.every(word=>words.has(word)))throw fail();
    }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
    await verifyBinding();
    if(!readyCaption(asset)||!asset.tracks.some(t=>t.id===track.id&&t.language_code==='en'&&t.status==='ready'))throw fail();
   }
   await verifyBinding();
   return 'story_test_signed_playlist_verified';
  }
 });
}


// Adapter-to-native database binding; the query function must be supplied by
// a protected broker which has verified GitHub identity and assumed only
// hoopcheck_story_mux_test_executor. No service-role, HTTP or login fallback.
export function createStoryMuxTestReservation({query,runner,claim,approval}={}){
 const c=validateStoryMuxClaim(claim);
 if(typeof query!=='function'||typeof runner?.run!=='string'||!(/^[1-9][0-9]{0,19}$/).test(runner.run)||typeof runner.revision!=='string'||!(/^[a-f0-9]{40}$/).test(runner.revision)||runner.actor!=='336123767'
 ||approval?.test_only!==true||!uuid.test(approval.permit_id??'')||approval.job_id!==c.job_id||approval.scan_id!==c.scan_id||approval.video_sha256!==c.video_sha256
 ||!Number.isSafeInteger(approval.max_us_cents)||approval.max_us_cents<estimateStoryMuxTestCost(c.duration_ms).minApprovalCents||approval.max_us_cents>100)throw fail();
 const a=Object.freeze({...approval}),r=Object.freeze({...runner});
 const allowed=new Set(['upload_create','upload_transfer','moderation_create','policy_create']);
 const statement='select hoopcheck_story_inspection.reserve_mux_test_mutation($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,$6::text,$7::text,$8::text,$9::integer,$10::text,$11::text,$12::text,$13::text) as reserved';
 return async function reserveMutation(x){
  if(!x||!allowed.has(x.stage)||x.environment!=='imgi34'||x.permit_id!==a.permit_id||x.job_id!==c.job_id||x.scan_id!==c.scan_id||x.fence!==c.fence||x.video_sha256!==c.video_sha256||x.max_us_cents!==a.max_us_cents
   ||[x.upload_id,x.asset_id,x.moderation_id].some(v=>v!==undefined&&(typeof v!=='string'||!id.test(v))))return false;
  const result=await query(statement,[a.permit_id,c.job_id,c.scan_id,c.fence,c.video_sha256,r.run,r.revision,r.actor,a.max_us_cents,x.stage,x.upload_id??null,x.asset_id??null,x.moderation_id??null]);
  return Array.isArray(result?.rows)&&result.rows.length===1&&result.rows[0]?.reserved===true;
 };
}


// Protected operator composition only. A trusted caller must supply a freshly
// armed, exact Story Test adapter and an independent durable stop callback.
// This driver never admits permits, deletes assets, publishes or retries a
// provider mutation. Timeout/unknown always holds for independent cleanup.
export async function driveStoryMuxTestAttempt({adapter,video,thumbnail,stop,deadlineMs,now=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 if(typeof stop!=='function')throw fail();
 let receipt={state:'stopped_held'},stopped=false;
 try{
  if(!adapter||!['create','transfer','asset','moderate','policy','result','signedPlayback'].every(k=>typeof adapter[k]==='function')||
   !Number.isSafeInteger(deadlineMs)||typeof now!=='function'||typeof sleep!=='function'||deadlineMs<=now()||deadlineMs>now()+300000)throw fail();
  const current=()=>{if(now()>=deadlineMs)throw fail();};
  async function waitRead(read,pendingRead){
   for(let n=0;n<60;n++){
    current();const r=await read();current();
    if(!pendingRead(r))return r;
    if(n===59||now()+2000>=deadlineMs)break;
    await sleep(2000);
   }
   throw fail();
  }
  current();await adapter.create(video,thumbnail);current();
  if(await adapter.transfer(video)!==true)throw fail();
  await waitRead(()=>adapter.asset(),r=>r===null);
  if(!await adapter.moderate())throw fail();
  const scanned=await waitRead(()=>adapter.result(),r=>r?.state==='pending');
  if(scanned?.state!=='held')throw fail();
  current();if(!await adapter.policy())throw fail();
  const result=await waitRead(()=>adapter.result(),r=>r?.state==='pending');
  if(result?.state!=='limited_clear_candidate'||!hex.test(result.evidence_sha256??'')||!Number.isSafeInteger(result.units_consumed)||result.units_consumed<0||result.units_consumed>1309)throw fail();
  current();if(await adapter.signedPlayback()!=='story_test_signed_playlist_verified')throw fail();current();
  receipt={state:'stopped_signed_candidate',evidence_sha256:result.evidence_sha256,units_consumed:result.units_consumed,publication_authorized:false,privacy_complete:false};
 }catch{receipt={state:'stopped_held'};}
 finally{try{stopped=await stop()===true;}catch{}}
 return stopped?Object.freeze(receipt):Object.freeze({state:'stop_unconfirmed',publication_authorized:false,privacy_complete:false});
}
