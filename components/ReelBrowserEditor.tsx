"use client";
import {useEffect,useRef,useState} from "react";
import {inspectBrowserClip,exportBrowserReel,browserReelAvailable,type LocalBrowserClip} from "../lib/hoopreels/browser-segment-export";
import {validateBrowserClips,reorderBrowserClips} from "../lib/hoopreels/browser-segment-policy";
export default function ReelBrowserEditor({onClose,onComplete}:{onClose:()=>void;onComplete:(file:File,duration:number)=>void}){
 const [available,setAvailable]=useState(false),[clips,setClips]=useState<LocalBrowserClip[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[preview,setPreview]=useState("");
 const pending=useRef<AbortController|null>(null),previewRef=useRef("");
 useEffect(()=>{setAvailable(browserReelAvailable());return()=>{pending.current?.abort();pending.current=null;if(previewRef.current)URL.revokeObjectURL(previewRef.current);};},[]);
 function show(file:File){if(previewRef.current)URL.revokeObjectURL(previewRef.current);previewRef.current=URL.createObjectURL(file);setPreview(previewRef.current);}
 async function add(file:File){
  if(pending.current||!available)return;
  const c=new AbortController();pending.current=c;setBusy(true);setMessage("");
  try{
   const duration=await inspectBrowserClip(file,c.signal);
   if(pending.current!==c||c.signal.aborted)return;
   const remaining=60-clips.reduce((n,v)=>n+v.end-v.start,0);
   const next=[...clips,{id:crypto.randomUUID(),file,size:file.size,duration,start:0,end:Math.min(duration,remaining)}];
   validateBrowserClips(next);setClips(next);show(file);
  }catch(e){if(pending.current===c)setMessage(e instanceof Error?e.message:"Clip unavailable.");}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 function change(id:string,field:"start"|"end",value:number){
  const next=clips.map(v=>v.id===id?{...v,[field]:value}:v);
  try{validateBrowserClips(next);setClips(next);setMessage("");}catch(e){setMessage(e instanceof Error?e.message:"Invalid trim.");}
 }
 async function join(){
  if(pending.current||!available||clips.length<1)return;
  const c=new AbortController();pending.current=c;setBusy(true);setMessage("Exporting locally. Keep this tab visible.");
  try{const file=await exportBrowserReel(clips,c.signal);const duration=await inspectBrowserClip(file,c.signal);if(pending.current===c&&!c.signal.aborted)onComplete(file,duration);}
  catch(e){if(pending.current===c)setMessage(e instanceof Error?e.message:"Export failed. Your clips are kept.");}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 return <section className="card" aria-label="Local Reel clip editor">
  <h3>Arrange your Reel clips</h3>
  <p>Trim one clip or combine up to six clips. Select start and end points, reorder and preview. Nothing is uploaded here.</p>
  {!available?<p role="status">Local multi-clip export is unavailable in this browser. Use the single-video composer instead.</p>:<>
   <p>{clips.length} clips · {clips.reduce((n,c)=>n+c.end-c.start,0).toFixed(1)} / 60 seconds</p>
   <label>Choose clip <input type="file" accept="video/mp4,video/webm,video/quicktime" disabled={busy||clips.length>=6} onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";if(f)void add(f);}}/></label>
   <label>Record clip <input type="file" accept="video/mp4,video/webm,video/quicktime" capture="environment" disabled={busy||clips.length>=6} onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";if(f)void add(f);}}/></label>
   {clips.map((c,i)=><div className="card" key={c.id}><strong>Clip {i+1}</strong><p>{c.duration.toFixed(1)} seconds</p>
    <label>Start (seconds)<input aria-label={"Clip "+(i+1)+" start"} type="number" step="0.1" min="0" max={c.end-0.25} value={c.start} disabled={busy} onChange={e=>change(c.id,"start",e.currentTarget.valueAsNumber)}/></label>
    <label>End (seconds)<input aria-label={"Clip "+(i+1)+" end"} type="number" step="0.1" min={c.start+0.25} max={c.duration} value={c.end} disabled={busy} onChange={e=>change(c.id,"end",e.currentTarget.valueAsNumber)}/></label>
    <div className="actions"><button type="button" className="btn dark" disabled={busy} onClick={()=>show(c.file)}>Preview clip</button><button type="button" className="btn dark" disabled={busy||i===0} onClick={()=>setClips(old=>reorderBrowserClips(old,i,-1))}>Move earlier</button><button type="button" className="btn dark" disabled={busy||i===clips.length-1} onClick={()=>setClips(old=>reorderBrowserClips(old,i,1))}>Move later</button><button type="button" className="btn dark" disabled={busy} onClick={()=>{setClips(old=>old.filter(v=>v.id!==c.id));if(previewRef.current)URL.revokeObjectURL(previewRef.current);previewRef.current="";setPreview("");}}>Remove clip</button></div>
   </div>)}
   {preview&&!busy&&<video key={preview} src={preview} controls playsInline style={{width:"100%",maxHeight:300}}/>}
   <button type="button" className="btn" disabled={busy||clips.length<1} onClick={()=>void join()}>{clips.length===1?"Export trimmed video":"Export combined video"}</button>
  </>}
  <button type="button" className="btn dark" onClick={()=>{pending.current?.abort();onClose();}}>Close editor</button>
  {message&&<p role="status">{message}</p>}
 </section>;
}
