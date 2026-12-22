// Review-only adapter for an already-generated, exact Mux asset caption
// track. Does not request caption generation, upload, or create any provider
// job. No default fetch, keys, or live invocation. Captions are speech evidence
// only; gaps/overlap do not certify silence, and acoustic review stays incomplete.
import {createHash} from 'node:crypto';
const sha=b=>createHash('sha256').update(b).digest('hex'), hex=/^[a-f0-9]{64}$/;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const id=/^[A-Za-z0-9_-]{8,120}$/, lang=/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/;
const maxBytes=128*1024;
const fail=()=>Error('Story caption evidence held');
function milliseconds(v){
 const m=/^(?:(\d{2}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(v);
 if(!m)throw fail();
 return Number(m[1]??0)*3600000+Number(m[2])*60000+Number(m[3])*1000+Number(m[4]);
}
export function parseStoryMuxVtt(bytes,durationMs){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>maxBytes||!Number.isSafeInteger(durationMs)||durationMs<1||durationMs>60000)throw fail();
 const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
 if(/[\x00-\x08\x0b-\x1f\x7f]/.test(text))throw fail();
 const blocks=text.trimEnd().split(/\n[ \t]*\n+/);
 if(blocks.shift()!=='WEBVTT'||blocks.length>240)throw fail();
 const segments=[];let total=0,end=0,continuous=true,priorStart=0;
 for(const block of blocks){
  let lines=block.split('\n');
  // Only generated plain cues. Hold markup/styles/notes/unknown settings
  // rather than silently dropping arbitrary overlay or hidden content.
  if(lines[0]&&!lines[0].includes('-->')){
   if(!/^[A-Za-z0-9_-]{1,64}$/.test(lines[0]))throw fail();lines=lines.slice(1);
  }
  const times=/^(\S+) --> (\S+)$/.exec(lines.shift()??'');
  if(!times)throw fail();
  const start=milliseconds(times[1]),stop=milliseconds(times[2]),cue=lines.join('\n').trim();
  if(start<priorStart||stop<=start||stop>durationMs||!cue||cue.length>4000||/[<>&]/.test(cue))throw fail();
  total+=cue.length;if(total>24000)throw fail();
  if(start!==end)continuous=false;
  priorStart=start;end=Math.max(end,stop);
  segments.push(Object.freeze({start_ms:start,end_ms:stop,text:cue,language_supported:true}));
 }
 return Object.freeze({segments:Object.freeze(segments),coverage_complete:segments.length>0&&continuous&&end===durationMs});
}
export async function readStoryMuxGeneratedTranscript({claim,mux,asset,trackId,languageAllowlist,token,request,reserveRead,assertCurrent,now=Date.now}={}){
 const held=()=>Object.freeze({state:'held'});
 let response;
 try{
  if(claim?.state!=='claimed'||claim.audio!==true||![claim.job_id,claim.scan_id,claim.fence].every(v=>uuid.test(v??''))||!hex.test(claim.video_sha256??'')||
   !Number.isSafeInteger(claim.duration_ms)||claim.duration_ms<1||claim.duration_ms>60000||!Number.isFinite(Date.parse(claim.expires_at))||
   mux?.scan_id!==claim.scan_id||mux?.video_sha256!==claim.video_sha256||!hex.test(mux.evidence_sha256??'')||mux.state!=='limited_clear_candidate'||
   !id.test(mux.asset_id??'')||asset?.id!==mux.asset_id||asset.status!=='ready'||!Number.isFinite(asset.duration)||Math.abs(asset.duration*1000-claim.duration_ms)>250||
   !Array.isArray(asset.playback_ids)||asset.playback_ids.length!==1||asset.playback_ids[0]?.policy!=='signed'||!id.test(asset.playback_ids[0]?.id??'')||
   !id.test(trackId??'')||!Array.isArray(asset.tracks)||asset.tracks.length>20||!Array.isArray(languageAllowlist)||!languageAllowlist.length||languageAllowlist.length>40||!languageAllowlist.every(v=>lang.test(v))||
   typeof token!=='string'||token.length>4096||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(token)||![request,reserveRead,assertCurrent,now].every(x=>typeof x==='function'))return held();
  const tracks=asset.tracks.filter(t=>t.type==='text'&&t.text_type==='subtitles'&&t.text_source==='generated_vod');
  if(tracks.length!==1||tracks[0].id!==trackId||tracks[0].status!=='ready'||!languageAllowlist.includes(tracks[0].language_code))return held();
  const c=Object.freeze({job_id:claim.job_id,scan_id:claim.scan_id,fence:claim.fence,video_sha256:claim.video_sha256,mux_evidence_sha256:mux.evidence_sha256,asset_id:asset.id,track_id:trackId,playback_id:asset.playback_ids[0].id,language:tracks[0].language_code,duration_ms:claim.duration_ms,expires_at:claim.expires_at});
  // A trusted broker independently re-reads exact provider identity,
  // asset/track binding and current database lease. Never trust user inputs.
  const current=async()=>now()<Date.parse(c.expires_at)&&await assertCurrent(c)===true&&now()<Date.parse(c.expires_at);
  if(!await current()||await reserveRead(c)!==true||!await current())return held();
  const url='https://stream.mux.com/'+c.playback_id+'/text/'+c.track_id+'.vtt?token='+token;
  response=await request(url,{method:'GET',redirect:'error',cache:'no-store',headers:{Accept:'text/vtt','Accept-Encoding':'identity'},signal:AbortSignal.timeout(8000)});
  if(response?.status!==200||response.redirected||response.url!==url||response.headers.get('content-type')?.split(';')[0].trim()!=='text/vtt'||![null,'identity'].includes(response.headers.get('content-encoding'))||!response.body)return held();
  const len=response.headers.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)>maxBytes))return held();
  const reader=response.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes)throw fail();chunks.push(Buffer.from(value));}}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(len!==null&&size!==Number(len)||!await current())return held();
  const bytes=Buffer.concat(chunks,size),parsed=parseStoryMuxVtt(bytes,c.duration_ms),caption_sha256=sha(bytes);
  // Do not persist transcript text, token, URLs, playback ID or provider prose.
  // Return text to the in-memory moderation worker only.
  const evidence_sha256=sha(Buffer.from(JSON.stringify({job_id:c.job_id,scan_id:c.scan_id,fence:c.fence,video_sha256:c.video_sha256,mux_evidence_sha256:c.mux_evidence_sha256,asset_id:c.asset_id,track_id:c.track_id,language:c.language,caption_sha256,coverage_complete:parsed.coverage_complete})));
  return Object.freeze({state:parsed.coverage_complete?'verified':'partial',video_sha256:c.video_sha256,scan_id:c.scan_id,evidence_sha256,segments:parsed.segments});
 }catch{return held();}
 finally{await response?.body?.cancel().catch(()=>{});}
}
