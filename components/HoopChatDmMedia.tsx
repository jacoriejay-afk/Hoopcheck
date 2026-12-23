"use client";
// WS9-C: web DM media (photos / video / voice), typing + presence parity for HoopChat.
// Media is part of free basic messaging. URLs come only from
// hoop_dm_media_access + createSignedUrl (short TTL); public URLs are never used.
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {checkedDmBytes,createDmUploadLedger,DmMediaUploadUnconfirmed,dmMediaSendArguments} from "../lib/hoopchat/dm-media-transport";
import {directMessagesClient} from "../lib/hoopchat/dm1-client";
import type {DmMediaAttachment,DmPrivacy,DmPeerState} from "../lib/hoopchat/dm1-contract";
import {DM_MEDIA_SEND_FAILED_COPY,DM_PHOTO_LONG_EDGE,DM_PHOTO_RENDITION_LONG_EDGE,DM_PRESENCE_TOUCH_MIN_INTERVAL_MS,DM_TYPING_BROADCAST_THROTTLE_MS,DM_TYPING_VISIBLE_WINDOW_MS,DM_VIDEO_GATE_COPY,DM_VOICE_MAX_SECONDS,DM_VOICE_UNAVAILABLE_COPY,DM_VOICE_WARN_SECONDS,dmMediaPeaks,dmMediaRenditionPath,dmMediaStoragePath,dmMediaTime} from "../lib/hoopchat/dm-media-contract";
import {dmMediaSignedUrl,resolveDmMediaUrl,uploadDmMedia} from "../lib/hoopchat/dm-media-client";

type DmApi=ReturnType<typeof directMessagesClient>;
export type DmMediaItem={messageId:string;attachment:DmMediaAttachment};
async function authorizedUrl(client:SupabaseClient,api:DmApi,attachment:DmMediaAttachment,rendition:boolean):Promise<string>{
 const grant=await api.mediaAccessPaths(attachment.id);
 if(grant.storage_path!==attachment.storage_path||grant.rendition_path!==attachment.rendition_path)throw Error("Media is unavailable.");
 return dmMediaSignedUrl(client,rendition&&grant.rendition_path?grant.rendition_path:grant.storage_path);
}

/* ---------------- Typing + presence (mobile parity) ---------------- */
export function useDmTypingPresence({client,owner,threadId,active}:{client:SupabaseClient;owner:string;threadId:string;active:boolean}){
 const api=useMemo(()=>directMessagesClient(client,owner),[client,owner]);
 const [privacy,setPrivacy]=useState<DmPrivacy|null>(null),[peerState,setPeerState]=useState<DmPeerState|null>(null);
 const [peerTypingAt,setPeerTypingAt]=useState(0);
 const channelRef=useRef<ReturnType<SupabaseClient["channel"]>|null>(null),lastTypingSent=useRef(0),lastTouch=useRef(0);
 const privacyRef=useRef<DmPrivacy|null>(null);
 useEffect(()=>{privacyRef.current=privacy;},[privacy]);
 useEffect(()=>{
  if(!active)return;const controller=new AbortController();
  void api.privacyGet(controller.signal).then(value=>{if(!controller.signal.aborted)setPrivacy(value);}).catch(()=>{});
  if(threadId)void api.peerState(threadId,controller.signal).then(value=>{if(!controller.signal.aborted)setPeerState(value);}).catch(()=>{if(!controller.signal.aborted)setPeerState(null);});
  else setPeerState(null);
  return ()=>controller.abort();
 },[api,active,threadId]);
 const touch=useCallback(()=>{
  if(privacyRef.current&&!privacyRef.current.presence_visible)return;
  const now=Date.now();if(now-lastTouch.current<DM_PRESENCE_TOUCH_MIN_INTERVAL_MS)return;lastTouch.current=now;
  void api.touchPresence().catch(()=>{lastTouch.current=0;});
 },[api]);
 useEffect(()=>{
  if(!active)return;touch();
  const onFocus=()=>touch(),onVisible=()=>{if(document.visibilityState==="visible")touch();};
  window.addEventListener("focus",onFocus);document.addEventListener("visibilitychange",onVisible);
  return ()=>{window.removeEventListener("focus",onFocus);document.removeEventListener("visibilitychange",onVisible);};
 },[active,touch,threadId]);
 // Typing: broadcast only when my privacy allows it; render only when the peer allows it.
 useEffect(()=>{
  if(!active||!threadId||(!peerState?.typing_allowed&&!privacy?.typing_visible))return;
  const channel=client.channel("hoop-dm-typing:"+threadId,{config:{private:true}})
   .on("broadcast",{event:"typing"},()=>setPeerTypingAt(Date.now()))
   .subscribe();
  channelRef.current=channel;
  return ()=>{channelRef.current=null;void client.removeChannel(channel);};
 },[client,active,threadId,peerState?.typing_allowed,privacy?.typing_visible]);
 useEffect(()=>{if(!peerTypingAt)return;const t=setTimeout(()=>setPeerTypingAt(0),Math.max(0,DM_TYPING_VISIBLE_WINDOW_MS-(Date.now()-peerTypingAt)));return ()=>clearTimeout(t);},[peerTypingAt]);
 const notifyTyping=useCallback(()=>{
  if(!privacyRef.current?.typing_visible)return;
  const now=Date.now();if(now-lastTypingSent.current<DM_TYPING_BROADCAST_THROTTLE_MS)return;lastTypingSent.current=now;
  void channelRef.current?.send({type:"broadcast",event:"typing",payload:{at:now}});
 },[]);
 return {peerTyping:Boolean(peerState?.typing_allowed&&peerTypingAt),notifyTyping};
}

/* ---------------- Photo rendition (canvas, long edge capped) ---------------- */
async function resizePhoto(file:File|Blob,longEdge:number):Promise<{blob:Blob;width:number;height:number}>{
 const bitmap=await createImageBitmap(file);
 const scale=Math.min(1,longEdge/Math.max(bitmap.width,bitmap.height));
 const width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale));
 const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("Photo could not be prepared.");
 ctx.drawImage(bitmap,0,0,width,height);bitmap.close();
 const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",0.85));
 if(!blob)throw Error("Photo could not be prepared.");
 return {blob,width,height};
}
function probeVideo(file:File):Promise<{duration:number|null;width:number|null;height:number|null}>{
 return new Promise(resolve=>{
  const url=URL.createObjectURL(file),video=document.createElement("video");
  const done=(value:{duration:number|null;width:number|null;height:number|null})=>{URL.revokeObjectURL(url);resolve(value);};
  video.onloadedmetadata=()=>done({duration:Number.isFinite(video.duration)?video.duration:null,width:video.videoWidth||null,height:video.videoHeight||null});
  video.onerror=()=>done({duration:null,width:null,height:null});
  setTimeout(()=>done({duration:null,width:null,height:null}),4000);
  video.src=url;
 });
}

/* ---------------- Composer: attach / record / stage / send ---------------- */
type Staged={key:string;kind:"photo"|"video"|"voice";blob:Blob;renditionBlob:Blob|null;name:string;previewUrl:string;durationSeconds:number|null;width:number|null;height:number|null};
type DmMediaComposerProps={client:SupabaseClient;owner:string;threadId:string;videoEnabled:boolean;onSent:()=>void};
export function DmMediaComposer(props:DmMediaComposerProps){
 return <ScopedDmMediaComposer key={props.owner+":"+props.threadId} {...props}/>;
}
function ScopedDmMediaComposer({client,owner,threadId,videoEnabled,onSent}:DmMediaComposerProps){
 const api=useMemo(()=>directMessagesClient(client,owner),[client,owner]);
 const [staged,setStaged]=useState<Staged[]>([]),[notice,setNotice]=useState(""),[failed,setFailed]=useState(false),[sending,setSending]=useState(false);
 const sendLocked=useRef(false),sendPlan=useRef<{messageId:string;items:Staged[];ledger:ReturnType<typeof createDmUploadLedger>}|null>(null);
 const [planLocked,setPlanLocked]=useState(false),[retryHeld,setRetryHeld]=useState(false);
 const scopeAlive=useRef(true);
 useEffect(()=>{scopeAlive.current=true;return()=>{scopeAlive.current=false;};},[]);
 const [recording,setRecording]=useState(false),[recSeconds,setRecSeconds]=useState(0);
 const photoRef=useRef<HTMLInputElement|null>(null),videoRef=useRef<HTMLInputElement|null>(null);
 const recorderRef=useRef<MediaRecorder|null>(null),chunksRef=useRef<Blob[]>([]),streamRef=useRef<MediaStream|null>(null),recTimer=useRef<ReturnType<typeof setInterval>|null>(null),recStart=useRef(0);
 const voiceSupported=typeof window!=="undefined"&&typeof MediaRecorder!=="undefined"&&Boolean(navigator.mediaDevices?.getUserMedia);
 const clearStaged=useCallback(()=>{setStaged(items=>{items.forEach(item=>URL.revokeObjectURL(item.previewUrl));return [];});},[]);
 useEffect(()=>()=>{clearStaged();if(recTimer.current)clearInterval(recTimer.current);streamRef.current?.getTracks().forEach(track=>track.stop());},[clearStaged]);

 async function stagePhoto(file:File){
  if(!scopeAlive.current||sendPlan.current||sendLocked.current)return;
  setNotice("");
  try{
   const full=await resizePhoto(file,DM_PHOTO_LONG_EDGE);
   const rendition=await resizePhoto(file,DM_PHOTO_RENDITION_LONG_EDGE).catch(()=>null);
   if(!scopeAlive.current||sendPlan.current||sendLocked.current)return;
   setStaged(items=>[...items,{key:crypto.randomUUID(),kind:"photo",blob:full.blob,renditionBlob:rendition?.blob??null,name:file.name||"photo.jpg",previewUrl:URL.createObjectURL(full.blob),durationSeconds:null,width:full.width,height:full.height}]);
  }catch{setNotice("That photo couldn't be prepared. Try another one.");}
 }
 async function stageVideo(file:File){
  if(!scopeAlive.current||sendPlan.current||sendLocked.current)return;
  setNotice("");
  checkedDmBytes(file.size,file.size,"video",file.type);
  const meta=await probeVideo(file);
  if(!scopeAlive.current||sendPlan.current||sendLocked.current)return;
  setStaged(items=>[...items,{key:crypto.randomUUID(),kind:"video",blob:file,renditionBlob:null,name:file.name||"video.mp4",previewUrl:URL.createObjectURL(file),durationSeconds:meta.duration,width:meta.width,height:meta.height}]);
 }
 function stopRecorder(keep:boolean){
  if(recTimer.current)clearInterval(recTimer.current);
  const recorder=recorderRef.current;recorderRef.current=null;
  if(recorder&&recorder.state!=="inactive"){recorder.onstop=()=>finishRecording(keep,recorder.mimeType);recorder.stop();}
  else finishRecording(keep,"");
 }
 function finishRecording(keep:boolean,mime:string){
  streamRef.current?.getTracks().forEach(track=>track.stop());streamRef.current=null;
  setRecording(false);
  const seconds=Math.min(DM_VOICE_MAX_SECONDS,(Date.now()-recStart.current)/1000);
  const chunks=chunksRef.current;chunksRef.current=[];
  if(!keep||!chunks.length||!scopeAlive.current||sendPlan.current||sendLocked.current)return;
  const type=(mime||chunks[0].type).split(";")[0];
  const blob=new Blob(chunks,{type});
  setStaged(items=>[...items,{key:crypto.randomUUID(),kind:"voice",blob,renditionBlob:null,name:type==="audio/mp4"?"voice.m4a":type==="audio/ogg"?"voice.ogg":"voice.webm",previewUrl:URL.createObjectURL(blob),durationSeconds:Math.round(seconds*10)/10,width:null,height:null}]);
 }
 async function startRecording(){
  if(!scopeAlive.current||sendPlan.current||sendLocked.current)return;
  setNotice("");
  if(!voiceSupported){setNotice(DM_VOICE_UNAVAILABLE_COPY);return;}
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   streamRef.current=stream;chunksRef.current=[];
   const recorder=new MediaRecorder(stream);
   recorderRef.current=recorder;
   recorder.ondataavailable=event=>{if(event.data.size)chunksRef.current.push(event.data);};
   recorder.start(250);recStart.current=Date.now();setRecSeconds(0);setRecording(true);
   recTimer.current=setInterval(()=>{
    const elapsed=(Date.now()-recStart.current)/1000;setRecSeconds(elapsed);
    if(elapsed>=DM_VOICE_MAX_SECONDS)stopRecorder(true);
   },250);
  }catch{setNotice("Microphone access was blocked — you can still send photos and text.");}
 }
 async function sendMedia(){
  if(!scopeAlive.current||!staged.length||sendLocked.current||sendPlan.current?.ledger.uncertain())return;
  sendLocked.current=true;
  const plan=sendPlan.current??{messageId:crypto.randomUUID(),items:staged,ledger:createDmUploadLedger()};
  sendPlan.current=plan;
  setPlanLocked(true);setSending(true);setFailed(false);setNotice("");
  try{
   const attachments:DmMediaAttachment[]=plan.items.map(item=>{
    checkedDmBytes(item.blob.size,item.blob.size,item.kind,item.blob.type);
    if(item.renditionBlob)checkedDmBytes(item.renditionBlob.size,item.renditionBlob.size,"photo",item.renditionBlob.type);
    const attachmentId=item.key;
    const extension=item.blob.type==="image/jpeg"?"jpg":item.blob.type==="image/png"?"png":item.blob.type==="image/webp"?"webp":item.blob.type==="video/mp4"?"mp4":item.blob.type==="video/quicktime"?"mov":item.blob.type==="audio/mp4"?"m4a":item.blob.type==="audio/aac"?"aac":item.blob.type==="audio/mpeg"?"mp3":item.blob.type==="audio/ogg"?"ogg":"webm";
    const path=dmMediaStoragePath(threadId,owner,attachmentId,"media."+extension);
    return {id:attachmentId,kind:item.kind,storage_path:path,rendition_path:item.renditionBlob?dmMediaRenditionPath(path):null,duration_seconds:item.durationSeconds,width:item.width,height:item.height,size_bytes:item.blob.size};
   });
   dmMediaSendArguments(threadId,owner,plan.messageId,"",attachments);
   const currentOwner=async()=>{const session=await client.auth.getSession();if(session.error||session.data.session?.user.id!==owner)throw Error("Your session changed.");};
   for(let index=0;index<plan.items.length;index++){
    const item=plan.items[index],descriptor=attachments[index],path=descriptor.storage_path;
    await currentOwner();
    await plan.ledger.upload(path,()=>uploadDmMedia(client,path,item.blob,item.blob.type));
    if(item.renditionBlob&&descriptor.rendition_path){
     const target=descriptor.rendition_path;
     await currentOwner();
     await plan.ledger.upload(target,()=>uploadDmMedia(client,target,item.renditionBlob!,"image/jpeg"));
    }
   }
   await currentOwner();
   await api.sendMedia(threadId,plan.messageId,"",attachments);
   sendPlan.current=null;if(scopeAlive.current){setPlanLocked(false);setRetryHeld(false);clearStaged();onSent();}
  }catch(failure){if(scopeAlive.current){setFailed(true);const held=failure instanceof DmMediaUploadUnconfirmed||plan.ledger.uncertain();setRetryHeld(held);if(held)setNotice("Upload status unavailable. Keep this draft; it will not upload twice.");}}
  finally{sendLocked.current=false;if(scopeAlive.current)setSending(false);}
 }
 return <section aria-label="Add media" style={{display:"grid",gap:8}}>
  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
   <button className="btn" type="button" disabled={sending||planLocked} onClick={()=>photoRef.current?.click()}>Add photo</button>
   <button className="btn" type="button" disabled={sending||planLocked} onClick={()=>{if(!videoEnabled){setNotice(DM_VIDEO_GATE_COPY);return;}videoRef.current?.click();}}>Add video</button>
   {!recording?<button className="btn" type="button" disabled={sending||planLocked} onClick={()=>void startRecording()}>Record voice</button>:<>
    <button className="btn" type="button" onClick={()=>stopRecorder(true)}>Stop &amp; attach ({dmMediaTime(recSeconds)})</button>
    <button className="btn" type="button" onClick={()=>stopRecorder(false)}>Cancel recording</button>
   </>}
  </div>
  {recording&&recSeconds>=DM_VOICE_WARN_SECONDS?<p role="alert">Voice messages stop at 5:00 — {dmMediaTime(Math.max(0,DM_VOICE_MAX_SECONDS-recSeconds))} left.</p>:null}
  <input ref={photoRef} type="file" accept="image/*" hidden onChange={event=>{const file=event.target.files?.[0];event.target.value="";if(file)void stagePhoto(file);}}/>
  <input ref={videoRef} type="file" accept="video/*" hidden onChange={event=>{const file=event.target.files?.[0];event.target.value="";if(file)void stageVideo(file);}}/>
  {notice?<p role="status">{notice}</p>:null}
  {staged.length?<div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
   {staged.map(item=><figure key={item.key} style={{margin:0,display:"grid",gap:4}}>
    {item.kind==="photo"?<img src={item.previewUrl} alt="Staged photo" style={{width:96,height:96,objectFit:"cover",borderRadius:12}}/>:item.kind==="video"?<video src={item.previewUrl} style={{width:96,height:96,objectFit:"cover",borderRadius:12}} muted playsInline/>:<span style={{padding:12,border:"1px solid var(--border)",borderRadius:12}}>Voice · {dmMediaTime(item.durationSeconds??0)}</span>}
    <button className="btn" type="button" disabled={sending||planLocked} onClick={()=>{URL.revokeObjectURL(item.previewUrl);setStaged(items=>items.filter(row=>row.key!==item.key));}}>Remove</button>
   </figure>)}
  </div>:null}
  {staged.length?<button className="btn" type="button" disabled={sending||retryHeld} onClick={()=>void sendMedia()}>{sending?"Sending media…":"Send media"}</button>:null}
  {failed?<div role="alert" style={{display:"grid",gap:6}}><span>{DM_MEDIA_SEND_FAILED_COPY}</span><button className="btn" type="button" disabled={sending||retryHeld} onClick={()=>void sendMedia()}>Retry media send</button></div>:null}
 </section>;
}

/* ---------------- Rendering: two-stage bubbles, voice player, viewer ---------------- */
function SignedThumb({client,api,attachment,onOpen}:{client:SupabaseClient;api:DmApi;attachment:DmMediaAttachment;onOpen:()=>void}){
 const [url,setUrl]=useState("");
 useEffect(()=>{let live=true;void authorizedUrl(client,api,attachment,true).then(value=>{if(live)setUrl(value);}).catch(()=>{});return ()=>{live=false;};},[client,api,attachment]);
 if(!url)return <div aria-label="Loading media" style={{width:220,height:160,borderRadius:12,background:"var(--surface-muted,rgba(127,127,127,.15))"}}/>;
 if(attachment.kind==="video")return <button type="button" onClick={onOpen} style={{padding:0,border:"none",background:"none",cursor:"pointer"}}><video src={url} style={{maxWidth:260,borderRadius:12,display:"block"}} muted playsInline preload="metadata"/></button>;
 return <button type="button" onClick={onOpen} style={{padding:0,border:"none",background:"none",cursor:"pointer"}}><img src={url} alt="Message photo" style={{maxWidth:260,borderRadius:12,display:"block"}}/></button>;
}

const voicePositions=new Map<string,number>(); // position memory per message id (session only)
export function VoicePlayer({client,api,attachment,messageId}:{client:SupabaseClient;api:DmApi;attachment:DmMediaAttachment;messageId:string}){
 const audioRef=useRef<HTMLAudioElement|null>(null);
 const [url,setUrl]=useState(""),[playing,setPlaying]=useState(false),[position,setPosition]=useState(voicePositions.get(messageId)??0),[duration,setDuration]=useState(attachment.duration_seconds??0),[speed,setSpeed]=useState(1),[peaks,setPeaks]=useState<number[]>([]);
 async function ensureUrl():Promise<string>{
  if(url)return url;
  const value=await resolveDmMediaUrl(client,api,attachment.id);setUrl(value);return value;
 }
 async function loadWaveform(signed:string){
  try{
   const blob=await (await fetch(signed)).blob();
   const context=new AudioContext();
   const buffer=await context.decodeAudioData(await blob.arrayBuffer());
   setPeaks(dmMediaPeaks(buffer.getChannelData(0),48));
   void context.close();
  }catch{/* Waveform stays as a flat track when audio can't be decoded locally. */}
 }
 async function toggle(){
  const audio=audioRef.current;if(!audio)return;
  if(playing){audio.pause();setPlaying(false);return;}
  const signed=await ensureUrl();
  if(!url)void loadWaveform(signed);
  if(voicePositions.get(messageId))audio.currentTime=voicePositions.get(messageId)!;
  audio.playbackRate=speed;
  await audio.play();setPlaying(true);
 }
 const cycleSpeed=()=>{const next=speed===1?1.5:speed===1.5?2:1;setSpeed(next);if(audioRef.current)audioRef.current.playbackRate=next;};
 return <div style={{display:"grid",gap:6,minWidth:220}}>
  <div style={{display:"flex",gap:8,alignItems:"center"}}>
   <button className="btn" type="button" onClick={()=>void toggle()}>{playing?"Pause":"Play"}</button>
   <div aria-hidden="true" style={{display:"flex",gap:2,alignItems:"center",height:28,flex:1}}>
    {(peaks.length?peaks:Array.from({length:48},()=>0.12)).map((peak,index)=><span key={index} style={{width:3,height:Math.max(3,peak*26),background:"var(--border)",borderRadius:999}}/>)}
   </div>
   <button className="btn" type="button" onClick={cycleSpeed}>{speed}×</button>
  </div>
  <input type="range" min={0} max={Math.max(duration,0.1)} step={0.1} value={position} aria-label="Voice message position"
   onChange={event=>{const value=Number(event.target.value);setPosition(value);voicePositions.set(messageId,value);if(audioRef.current)audioRef.current.currentTime=value;}}/>
  <small>{dmMediaTime(position)} / {dmMediaTime(duration)}</small>
  <audio ref={audioRef} src={url||undefined} preload="none"
   onLoadedMetadata={event=>{setDuration(event.currentTarget.duration||attachment.duration_seconds||0);const saved=voicePositions.get(messageId);if(saved)event.currentTarget.currentTime=saved;}}
   onTimeUpdate={event=>{setPosition(event.currentTarget.currentTime);voicePositions.set(messageId,event.currentTarget.currentTime);}}
   onEnded={()=>{setPlaying(false);voicePositions.set(messageId,0);setPosition(0);}}/>
 </div>;
}

export function DmMessageMedia({client,owner,messageId,attachments,onOpen}:{client:SupabaseClient;owner:string;messageId:string;attachments:DmMediaAttachment[];onOpen:(attachment:DmMediaAttachment)=>void}){
 const api=useMemo(()=>directMessagesClient(client,owner),[client,owner]);
 return <div style={{display:"grid",gap:8,marginTop:6}}>
  {attachments.map(attachment=>attachment.kind==="voice"
   ?<VoicePlayer key={attachment.id} client={client} api={api} attachment={attachment} messageId={messageId}/>
   :<SignedThumb key={attachment.id} client={client} api={api} attachment={attachment} onOpen={()=>onOpen(attachment)}/>)}
 </div>;
}

export function DmMediaViewer({client,owner,items,index,onClose,onIndex}:{client:SupabaseClient;owner:string;items:DmMediaItem[];index:number;onClose:()=>void;onIndex:(index:number)=>void}){
 const api=useMemo(()=>directMessagesClient(client,owner),[client,owner]);
 const [url,setUrl]=useState("");
 const current=items[index];
 useEffect(()=>{let live=true;setUrl("");if(current)void authorizedUrl(client,api,current.attachment,false).then(value=>{if(live)setUrl(value);}).catch(()=>{});return ()=>{live=false;};},[client,api,current]);
 if(!current)return null;
 return <div role="dialog" aria-modal="true" aria-label="Media viewer" style={{position:"fixed",inset:0,background:"rgba(0,0,0,.9)",display:"grid",placeItems:"center",zIndex:60,padding:16}}>
  <div style={{display:"grid",gap:10,justifyItems:"center",maxWidth:"94vw"}}>
   {url?(current.attachment.kind==="video"?<video src={url} controls autoPlay style={{maxWidth:"94vw",maxHeight:"78vh"}}/>:<img src={url} alt="Message media" style={{maxWidth:"94vw",maxHeight:"78vh",objectFit:"contain"}}/>):<p style={{color:"#fff"}}>Loading media…</p>}
   <div style={{display:"flex",gap:8}}>
    <button className="btn" type="button" disabled={index<=0} onClick={()=>onIndex(index-1)}>Previous</button>
    <button className="btn" type="button" disabled={index>=items.length-1} onClick={()=>onIndex(index+1)}>Next</button>
    <button className="btn" type="button" onClick={onClose}>Close</button>
   </div>
  </div>
 </div>;
}
