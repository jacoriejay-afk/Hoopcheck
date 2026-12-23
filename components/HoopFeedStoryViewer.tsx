"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import HoopFeedPrivateMedia from "./HoopFeedPrivateMedia";
import { PHOTO_STORY_MS, storyProgress, storySwipe } from "../lib/web-story-viewer.mjs";
import type { Story } from "../apps/mobile/src/native/photoStories";

type Props = {
  current: Story; segments: Story[]; previous: boolean; next: boolean; busy: boolean;
  holdPaused?: boolean;
  close: () => void; move: (direction: -1 | 1, timestamp: number) => boolean; onViewed: (id: string) => void;
  children: ReactNode;
};
export default function HoopFeedStoryViewer({current,segments,previous,next,busy,holdPaused,close,move,onViewed,children}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pausedByPress = useRef<{id:number;x:number;y:number}|null>(null);
  const [manualPause,setManualPause] = useState(false);
  const [pressed,setPressed] = useState(false);
  const [muted,setMuted] = useState(true);
  const [ready,setReady] = useState(false);
  const [progress,setProgress] = useState(0);
  const elapsed = useRef(0);
  const video = Boolean(current.video_url);
  const paused = manualPause || pressed || busy || Boolean(holdPaused);
  const controls = useRef({close,move});
  useEffect(() => { controls.current = {close,move}; }, [close,move]);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => { if (node?.open) node.close(); };
  }, []);
  useEffect(() => {
    if (video || !ready || paused) return;
    let last=performance.now();
    const onVisibility=()=>{last=performance.now();};
    document.addEventListener("visibilitychange",onVisibility);
    const timer=window.setInterval(() => {
      const now=performance.now();
      if (Date.now()>=Date.parse(current.expires_at)) { window.clearInterval(timer);controls.current.close();return; }
      if(document.visibilityState==="visible")elapsed.current+=Math.max(0,now-last);
      last=now;
      const fraction=storyProgress(elapsed.current,PHOTO_STORY_MS);
      setProgress(fraction);
      if(fraction===1){window.clearInterval(timer);if(!controls.current.move(1,Date.now()))controls.current.close();}
    },50);
    return () => {window.clearInterval(timer);document.removeEventListener("visibilitychange",onVisibility);};
  }, [current.expires_at,paused,ready,video]);
  useEffect(() => {
    const timeout=window.setTimeout(() => controls.current.close(),Math.max(0,Date.parse(current.expires_at)-Date.now()));
    return () => window.clearTimeout(timeout);
  },[current.expires_at]);

  function displayed() {
    if(Date.now()>=Date.parse(current.expires_at)){close();return;}
    setReady(true);onViewed(current.id);
  }

  const activeSegment=segments.findIndex(story=>story.id===current.id);
  return <dialog ref={dialog} aria-label="HoopStories viewer" onCancel={event=>{event.preventDefault();close();}}
    style={{position:"fixed",inset:0,margin:0,width:"100%",maxWidth:"none",height:"100dvh",maxHeight:"none",boxSizing:"border-box",padding:0,border:0,background:"#101010",color:"#fff"}}>
    <div style={{maxWidth:760,height:"100%",margin:"auto",padding:"max(12px, env(safe-area-inset-top)) 12px max(12px, env(safe-area-inset-bottom))",display:"grid",gridTemplateRows:"auto auto minmax(0,1fr) auto",gap:8}}>
      <div style={{display:"flex",gap:4}} aria-hidden="true">
        {segments.map((story,index)=><div key={story.id} style={{height:3,flex:1,background:"#585858",borderRadius:4,overflow:"hidden"}}><div style={{height:"100%",width:(index<activeSegment?100:index===activeSegment?progress*100:0)+"%",background:"#FF5A1F"}}/></div>)}
      </div>
      <div style={{display:"flex",alignItems:"center",gap:8,justifyContent:"space-between"}}>
        <div><strong>{current.profiles?.display_name||"HoopCheck member"}</strong><small style={{display:"block"}}>{current.audience==="community"?"Eligible community":"Followers"} · expires {new Date(current.expires_at).toLocaleTimeString()}</small></div>
        <button type="button" className="btn dark" onClick={close} autoFocus>Close Story</button>
      </div>
      <div style={{touchAction:"none",display:"grid",placeItems:"center",minHeight:0,overflow:"hidden",userSelect:"none"}}
        onPointerDown={event=>{
          if(!event.isPrimary||event.button!==0||busy||!(event.target instanceof Element)||event.target.closest("button,input,[role=button]"))return;
          pausedByPress.current={id:event.pointerId,x:event.clientX,y:event.clientY};
          event.currentTarget.setPointerCapture(event.pointerId);setPressed(true);
        }}
        onPointerUp={event=>{
          const start=pausedByPress.current;
          if(!start||start.id!==event.pointerId)return;
          pausedByPress.current=null;setPressed(false);
          const action=storySwipe(event.clientX-start.x,event.clientY-start.y);
          if(!busy){if(action==="close")close();if(action==="next")move(1,Date.now());if(action==="previous")move(-1,Date.now());}
        }}
        onPointerCancel={()=>{pausedByPress.current=null;setPressed(false);}}
        onLostPointerCapture={()=>{pausedByPress.current=null;setPressed(false);}}>
        <HoopFeedPrivateMedia postId={current.id} reference={current.video_url||current.image_url} kind={video?"video":"image"}
          alt="Story media" ariaLabel="Story video" autoplay={video&&!paused} storyPlayback={{
            display: displayed, muted,
            progress: (time,duration)=>setProgress(storyProgress(time,duration)),
            ended: ()=>{if(!paused&&!controls.current.move(1,Date.now()))controls.current.close();}
          }}/>
      </div>
      <div style={{display:"grid",gap:8,maxHeight:"27vh",overflow:"auto"}}>
        {current.body&&<p style={{margin:0,overflowWrap:"anywhere"}}>{current.body}</p>}
        <div className="actions" style={{gap:6,flexWrap:"wrap"}}>
          <button type="button" className="btn dark" disabled={busy||!previous} onClick={()=>move(-1,Date.now())}>Previous Story</button>
          <button type="button" className="btn dark" aria-pressed={manualPause} onClick={()=>setManualPause(value=>!value)}>{manualPause?"Resume":"Pause"}</button>
          <button type="button" className="btn dark" disabled={busy||!next} onClick={()=>move(1,Date.now())}>Next Story</button>
          {video&&<button type="button" className="btn dark" aria-pressed={muted} onClick={()=>setMuted(value=>!value)}>{muted?"Unmute":"Mute"}</button>}
          {children}
        </div>
      </div>
    </div>
  </dialog>;
}
