// Offline review candidate. No credentials, network, scheduler, or publication.
// The caller must provide trusted exact-version Mux evidence and an isolated
// moderation callback. No result from this module is a publication verdict.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readdir,readFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {inspectVideoBytes} from '../../scripts/run-story-video-inspection.mjs';
import {storyDecoderEnv} from './story-decoder-env.mjs';
const exec=promisify(execFile), sha=b=>createHash('sha256').update(b).digest('hex');
const hex=/^[a-f0-9]{64}$/, uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const MAX=50*1024*1024, FPS=4, MAX_FRAMES=240, MAX_IMAGE=750000, MAX_FRAME_BYTES=32*1024*1024;
const held=()=>Object.freeze({state:'held',visual:'incomplete',audio:'incomplete',publication_authorized:false});
const jpeg=b=>Buffer.isBuffer(b)&&b.length>=4&&b.length<=MAX_IMAGE&&b[0]===255&&b[1]===216&&b.at(-2)===255&&b.at(-1)===217;
function claimValid(c){
 return c?.state==='claimed'&&[c.job_id,c.scan_id,c.fence,c.video_id,c.thumbnail_id].every(v=>typeof v==='string'&&uuid.test(v))&&
 [c.source_sha256,c.video_sha256,c.thumbnail_sha256].every(v=>typeof v==='string'&&hex.test(v))&&
 [c.video_version,c.thumbnail_version].every(v=>typeof v==='string'&&v.length>0&&v.length<=1024)&&
 typeof c.audio==='boolean'&&Number.isSafeInteger(c.duration_ms)&&c.duration_ms>0&&c.duration_ms<=60000&&Number.isFinite(Date.parse(c.expires_at));
}
// Fixed cap, private temporary files, local-only demux, no external refs.
// Four samples/second are a denser advisory signal, not every-frame coverage.
export async function extractStoryReviewFrames(video,durationMs,{binary='ffmpeg'}={}){
 if(!Buffer.isBuffer(video)||!video.length||video.length>MAX||!Number.isSafeInteger(durationMs)||durationMs<1||durationMs>60000)throw Error('Invalid media');
 const dir=await mkdtemp(join(tmpdir(),'hc-story-supplemental-'));
 try{
  const source=join(dir,'source.mp4');
  await writeFile(source,video,{mode:0o600,flag:'wx'});
  await exec(binary,['-nostdin','-v','error','-xerror','-max_alloc','67108864','-protocol_whitelist','file,pipe','-f','mov','-enable_drefs','0','-use_absolute_path','0','-threads','1','-i',source,'-map','0:v:0','-an','-vf','fps=4:start_time=0:round=up,scale=480:480:force_original_aspect_ratio=decrease','-frames:v',String(MAX_FRAMES+1),'-q:v','4','-threads','1','-f','image2',join(dir,'frame-%04d.jpg')],{timeout:90000,maxBuffer:128*1024,windowsHide:true,env:storyDecoderEnv()});
  const names=(await readdir(dir)).filter(n=>/^frame-\d{4}\.jpg$/.test(n)).sort();
  if(names.length!==Math.ceil(durationMs*FPS/1000)||names.length>MAX_FRAMES)throw Error('Incomplete frame coverage');
  const frames=[];let frameBytes=0;
  for(const [i,name] of names.entries()){
   if(name!=='frame-'+String(i+1).padStart(4,'0')+'.jpg')throw Error('Frame sequence missing');
   const path=join(dir,name), info=await stat(path);
   frameBytes+=info.size;if(info.size>MAX_IMAGE||frameBytes>MAX_FRAME_BYTES)throw Error('Frame budget exceeded');
   const bytes=await readFile(path);
   if(bytes.length!==info.size||!jpeg(bytes))throw Error('Invalid frame');
   frames.push(bytes);
  }
  return frames;
 }finally{await rm(dir,{recursive:true,force:true});}
}
// Normalized trusted transcript contract: exact video, explicit time coverage,
// no missing/unsupported language or ambiguous audio. Speech transcript is not
// acoustic moderation, so even a clear transcript cannot authorize publication.
function readTranscript(t,c){
 if(!['verified','partial'].includes(t?.state)||t.video_sha256!==c.video_sha256||t.scan_id!==c.scan_id||!hex.test(t.evidence_sha256??'')||!Array.isArray(t.segments)||!t.segments.length||t.segments.length>240)return null;
 let end=0,total=0,priorStart=0,complete=t.state==='verified';
 const segments=[];
 for(const s of t.segments){
  if(!Number.isSafeInteger(s?.start_ms)||!Number.isSafeInteger(s?.end_ms)||s.start_ms<priorStart||s.end_ms<=s.start_ms||s.end_ms>c.duration_ms||typeof s.text!=='string'||s.text.length>4000||!s.text.trim()||s.language_supported!==true)return null;
  if(s.start_ms!==end)complete=false;
  priorStart=s.start_ms;end=Math.max(end,s.end_ms);total+=s.text.length;segments.push(Object.freeze({...s}));
 }
 if(total>24000)return null;
 return {complete:complete&&end===c.duration_ms,segments,evidence_sha256:t.evidence_sha256};
}
// The injected reviewer uses the existing HoopFeed omni-moderation model.
// It returns only the normalized triage signal for the exact supplied input.
// Reserve/approve provider transport separately before ANY real call.
export async function reviewStorySupplemental({claim,video,thumbnail,mux,transcript,review,assertCurrent,inspect=inspectVideoBytes,extract=extractStoryReviewFrames,now=Date.now}={}){
 try{
  if(!claimValid(claim)||typeof review!=='function'||typeof assertCurrent!=='function'||typeof now!=='function'||!Buffer.isBuffer(video)||!video.length||video.length>MAX||!jpeg(thumbnail))return held();
  const c=Object.freeze({...claim}),v=Buffer.from(video),thumb=Buffer.from(thumbnail);
  const current=async()=>{if(now()>=Date.parse(c.expires_at)||await assertCurrent(c)!==true||now()>=Date.parse(c.expires_at))throw Error('Stale claim');};
  await current();
  if(sha(v)!==c.video_sha256||sha(thumb)!==c.thumbnail_sha256||mux?.video_sha256!==c.video_sha256||mux?.scan_id!==c.scan_id||!hex.test(mux?.evidence_sha256??''))return held();
  const proof={job:c.job_id,scan:c.scan_id,fence:c.fence,source:c.source_sha256,video:c.video_sha256,videoVersion:c.video_version,thumbnail:c.thumbnail_sha256,thumbnailVersion:c.thumbnail_version,mux:mux.evidence_sha256,signals:[]};
  const finish=async(state,visual,audio)=>{await current();return Object.freeze({state,visual,audio,evidence_sha256:sha(Buffer.from(JSON.stringify({...proof,state,visual,audio}))),publication_authorized:false});};
  if(mux.state==='flagged')return await finish('flagged','flagged',c.audio?'incomplete':'no_audio');
  if(mux.state!=='limited_clear_candidate')return held();
  const facts=await inspect(v,'video/mp4');await current();
  if(facts?.state!=='verified'||facts.sha256!==c.video_sha256||facts.audio!==c.audio||Math.abs(facts.duration_ms-c.duration_ms)>250||!Number.isSafeInteger(facts.duration_ms))return held();
  const frames=await extract(v,facts.duration_ms);await current();
  if(!Array.isArray(frames)||frames.length!==Math.ceil(facts.duration_ms*FPS/1000)||frames.length<1||frames.length>MAX_FRAMES||!frames.every(jpeg)||frames.reduce((n,f)=>n+f.length,0)>MAX_FRAME_BYTES)return held();
  async function check(kind,value){
   await current();const bytes=kind==='image'?Buffer.from(value):Buffer.from(value,'utf8'),input_sha256=sha(bytes);
   const input=kind==='image'?{type:'image_url',image_url:{url:'data:image/jpeg;base64,'+bytes.toString('base64')}}:{type:'text',text:value};
   const r=await review(Object.freeze({model:'omni-moderation-latest',input,input_sha256}));await current();
   if(r?.input_sha256!==input_sha256||!['review','uncertain','no_signal'].includes(r.state))throw Error('Missing review');
   proof.signals.push([kind,input_sha256,r.state]);return r.state;
  }
  for(const frame of [...frames,thumb]){
   const result=await check('image',frame);
   if(result==='review')return await finish('flagged','flagged',c.audio?'incomplete':'no_audio');
   if(result!=='no_signal')return await finish('held','incomplete',c.audio?'incomplete':'no_audio');
  }
  if(c.audio){
   const t=readTranscript(transcript,c);
   if(!t)return await finish('held','incomplete','incomplete');
   proof.transcript=t.evidence_sha256;
   for(const segment of t.segments){
    const result=await check('text',segment.text);
    if(result==='review')return await finish('flagged','incomplete','flagged');
    if(result!=='no_signal')return await finish('held','incomplete','incomplete');
   }
   if(!t.complete)return await finish('held','incomplete','incomplete');
  }
  // No claim of full category, frame, acoustic, OCR, caption or privacy coverage.
  // Never return SQL clean_candidate or visual/audio clear.
  return await finish('supplemental_candidate','incomplete',c.audio?'incomplete':'no_audio');
 }catch{return held();}
}
