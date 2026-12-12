import {browserReelMime,validateBrowserClips,MAX_BROWSER_BYTES,type BrowserClip} from "./browser-segment-policy";
export type LocalBrowserClip=BrowserClip&{file:File};
const cancelled=()=>Error("Local video export cancelled.");
const ensure=(s:AbortSignal)=>{if(s.aborted||document.visibilityState==="hidden")throw cancelled();};
export function browserReelAvailable(){
 return typeof window!=="undefined"&&typeof MediaRecorder!=="undefined"&&typeof AudioContext!=="undefined"&&typeof HTMLCanvasElement.prototype.captureStream==="function"&&browserReelMime(m=>MediaRecorder.isTypeSupported(m))!==null;
}
function eventOnce(target:EventTarget,event:string,signal:AbortSignal,timeout=10000):Promise<void>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(cancelled());return;}
  const finish=(error?:Error)=>{clearTimeout(timer);target.removeEventListener(event,ok);target.removeEventListener("error",bad);signal.removeEventListener("abort",abort);error?reject(error):resolve();};
  const ok=()=>finish(),bad=()=>finish(Error("Video could not be decoded.")),abort=()=>finish(cancelled());
  const timer=setTimeout(()=>finish(Error("Video preparation timed out.")),timeout);
  target.addEventListener(event,ok,{once:true});target.addEventListener("error",bad,{once:true});signal.addEventListener("abort",abort,{once:true});
 });
}
function bounded<T>(task:()=>Promise<T>,signal:AbortSignal,timeout=10000):Promise<T>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(cancelled());return;}
  const finish=()=>{clearTimeout(timer);signal.removeEventListener("abort",abort);};
  const abort=()=>{finish();reject(cancelled());};
  const timer=setTimeout(()=>{finish();reject(Error("Video export timed out."));},timeout);
  signal.addEventListener("abort",abort,{once:true});
  Promise.resolve().then(()=>{if(signal.aborted)throw cancelled();return task();}).then(value=>{finish();resolve(value);},error=>{finish();reject(error);});
 });
}
function videoElement(url:string){
 const v=document.createElement("video");v.preload="auto";v.playsInline=true;v.src=url;return v;
}
function release(v:HTMLVideoElement){v.pause();v.removeAttribute("src");v.load();}
async function metadata(v:HTMLVideoElement,signal:AbortSignal){
 if(v.readyState<1)await eventOnce(v,"loadedmetadata",signal);
 if(v.duration===Infinity){const ready=eventOnce(v,"seeked",signal);v.currentTime=1e7;await ready;}
 if(!Number.isFinite(v.duration)||v.duration<=0||!v.videoWidth||!v.videoHeight)throw Error("Video duration or dimensions unavailable.");
 return v.duration;
}
async function seek(v:HTMLVideoElement,seconds:number,signal:AbortSignal){
 if(Math.abs(v.currentTime-seconds)>0.015){const ready=eventOnce(v,"seeked",signal);v.currentTime=seconds;await ready;}
 if(v.readyState<2)await eventOnce(v,"loadeddata",signal);
}
export async function inspectBrowserClip(file:File,signal:AbortSignal){
 if(!file.size||file.size>MAX_BROWSER_BYTES||!["video/mp4","video/webm","video/quicktime"].includes(file.type))throw Error("Choose an MP4, MOV or WebM video up to 50 MB.");
 const url=URL.createObjectURL(file),v=videoElement(url);
 try{return await metadata(v,signal);}finally{release(v);URL.revokeObjectURL(url);}
}
export async function exportBrowserReel(clips:readonly LocalBrowserClip[],signal:AbortSignal):Promise<File>{
 const ordered=validateBrowserClips(clips.map(c=>({...c})),1);
 if(!browserReelAvailable())throw Error("Local video export is unavailable in this browser.");
 ensure(signal);
 const mime=browserReelMime(m=>MediaRecorder.isTypeSupported(m))!;
 const context=new AudioContext(),destination=context.createMediaStreamDestination();
 const canvas=document.createElement("canvas");canvas.width=720;canvas.height=1280;
 const drawing=canvas.getContext("2d");
 const entries:{url:string;video:HTMLVideoElement;source:MediaElementAudioSourceNode}[]=[];
 let stream:MediaStream|undefined,recorder:MediaRecorder|undefined;
 const chunks:Blob[]=[];let bytes=0,overflow=false;
 const interrupt=()=>{if(recorder?.state==="recording")recorder.stop();};
 const visibility=()=>{if(document.visibilityState==="hidden")interrupt();};
 document.addEventListener("visibilitychange",visibility);signal.addEventListener("abort",interrupt);
 try{
  await bounded(()=>context.resume(),signal);ensure(signal);
  if(!drawing||context.state!=="running")throw Error("Local video export unavailable.");
  for(const c of ordered){
   if(c.file.size!==c.size)throw Error("A source file changed.");
   const url=URL.createObjectURL(c.file),video=videoElement(url);
   const source=context.createMediaElementSource(video);source.connect(destination);
   entries.push({url,video,source});
   const duration=await metadata(video,signal);
   if(Math.abs(duration-c.duration)>0.25||c.end>duration||video.videoWidth>4096||video.videoHeight>4096||video.videoWidth*video.videoHeight>4096*2160)throw Error("A source changed or exceeds local decoding limits.");
   await seek(video,c.start,signal);ensure(signal);
  }
  const draw=(video:HTMLVideoElement)=>{
   drawing.fillStyle="#000";drawing.fillRect(0,0,720,1280);
   const scale=Math.min(720/video.videoWidth,1280/video.videoHeight),w=video.videoWidth*scale,h=video.videoHeight*scale;
   drawing.drawImage(video,(720-w)/2,(1280-h)/2,w,h);
  };
  draw(entries[0].video);
  stream=canvas.captureStream(30);
  for(const track of destination.stream.getAudioTracks())stream.addTrack(track);
  recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:3500000,audioBitsPerSecond:96000});
  const active=recorder;
  const finished=new Promise<Blob>((resolve,reject)=>{
   active.ondataavailable=e=>{if(!e.data.size)return;bytes+=e.data.size;if(bytes>MAX_BROWSER_BYTES){overflow=true;interrupt();return;}chunks.push(e.data);};
   active.onerror=()=>reject(Error("Browser video export failed."));
   active.onstop=()=>overflow?reject(Error("Export exceeds 50 MB.")):resolve(new Blob(chunks,{type:active.mimeType.split(";")[0]}));
  });
  void finished.catch(()=>{});
  active.start(250);
  for(let i=0;i<ordered.length;i++){
   const c=ordered[i],v=entries[i].video;ensure(signal);
   if(active.state!=="recording")throw Error("Video export interrupted.");
   await bounded(()=>v.play(),signal);
   await new Promise<void>((resolve,reject)=>{
    let frame=0;
    const finish=(error?:Error)=>{clearTimeout(timer);cancelAnimationFrame(frame);signal.removeEventListener("abort",abort);v.pause();error?reject(error):resolve();};
    const abort=()=>finish(cancelled());
    const timer=setTimeout(()=>finish(Error("Video export timed out.")),(c.end-c.start)*1000+5000);
    signal.addEventListener("abort",abort,{once:true});
    const tick=()=>{try{ensure(signal);if(active.state!=="recording")throw Error("Export interrupted.");draw(v);if(v.currentTime>=c.end-0.015||v.ended){finish();return;}frame=requestAnimationFrame(tick);}catch(e){finish(e instanceof Error?e:Error("Export failed."));}};
    tick();
   });
  }
  if(active.state!=="recording")throw Error("Video export interrupted.");
  active.stop();const blob=await bounded(()=>finished,signal);ensure(signal);
  if(!blob.size||blob.size>MAX_BROWSER_BYTES||!["video/mp4","video/webm"].includes(blob.type))throw Error("Export could not be verified.");
  const file=new File([blob],"reel-source."+(blob.type==="video/mp4"?"mp4":"webm"),{type:blob.type});
  const duration=await inspectBrowserClip(file,signal),expected=ordered.reduce((n,c)=>n+c.end-c.start,0);
  if(duration>60||Math.abs(duration-expected)>0.75)throw Error("Export duration is outside the permitted range. Shorten the clips and retry.");
  ensure(signal);return file;
 }finally{
  document.removeEventListener("visibilitychange",visibility);signal.removeEventListener("abort",interrupt);
  interrupt();stream?.getTracks().forEach(t=>t.stop());destination.stream.getTracks().forEach(t=>t.stop());
  for(const e of entries){e.source.disconnect();release(e.video);URL.revokeObjectURL(e.url);}
  await context.close().catch(()=>{});
 }
}
