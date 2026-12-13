// Approved isolated, non-root media worker only. Never import into a web route.
// Frames are bounded advisory signals, not deepfake, identity or audio verdicts.
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,writeFile,readFile,stat,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {inspectVideoBytes} from "../../scripts/run-story-video-inspection.mjs";
const exec=promisify(execFile),MAX=50*1024*1024;
const ext={"video/mp4":"mp4","video/quicktime":"mov","video/webm":"webm"};
const unavailable=()=>({state:"unavailable"});
export async function reviewFeedVideoFrames(bytes,type,{inspect=inspectVideoBytes,reviewFrame,decodeBinary="ffmpeg"}={}){
 if(!Buffer.isBuffer(bytes)||bytes.length<16||bytes.length>MAX||!Object.hasOwn(ext,type)||typeof reviewFrame!=="function")return unavailable();
 const snapshot=Buffer.from(bytes),sha256=createHash("sha256").update(snapshot).digest("hex");
 let directory;
 try{
  const facts=await inspect(snapshot,type);
  if(facts?.state!=="verified"||facts.sha256!==sha256||!Number.isSafeInteger(facts.duration_ms)||facts.duration_ms<1||facts.duration_ms>60000)return unavailable();
  directory=await mkdtemp(join(tmpdir(),"hc-feed-review-"));
  const source=join(directory,"source."+ext[type]);await writeFile(source,snapshot,{mode:0o600,flag:"wx"});
  const demux=type==="video/webm"?"matroska":"mov",flags=demux==="mov"?["-enable_drefs","0","-use_absolute_path","0"]:[];
  const signals=[];
  for(const fraction of [0.1,0.5,0.9]){
   const out=join(directory,"frame-"+fraction+".jpg"),time=Math.min(Math.max(0,facts.duration_ms-50),facts.duration_ms*fraction)/1000;
   await exec(decodeBinary,["-nostdin","-v","error","-xerror","-max_alloc","67108864","-protocol_whitelist","file,pipe","-f",demux,...flags,"-threads","1","-ss",String(time),"-i",source,"-map","0:v:0","-an","-frames:v","1","-vf","scale=480:480:force_original_aspect_ratio=decrease","-q:v","4","-threads","1","-f","image2",out],{timeout:15000,maxBuffer:128*1024,windowsHide:true});
   const info=await stat(out);if(info.size<4||info.size>750000)return unavailable();
   const image=await readFile(out);if(image.length!==info.size||image[0]!==255||image[1]!==216)return unavailable();
   const signal=await reviewFrame(new File([image],"frame.jpg",{type:"image/jpeg"}));
   if(!["review","uncertain","no_signal"].includes(signal))return unavailable();signals.push(signal);
  }
  return {state:signals.includes("review")?"review":signals.includes("uncertain")?"uncertain":"no_signal",sha256,sampledFrames:signals.length,duration_ms:facts.duration_ms,audioReviewed:false};
 }catch{return unavailable();}finally{if(directory)await rm(directory,{recursive:true,force:true});}
}
