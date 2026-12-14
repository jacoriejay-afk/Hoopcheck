"use client";
import { supabase } from "../lib/supabase";
import { useCallback, useEffect, useRef, useState } from "react";
import { getScopedGroupVideo, type ScopedVideoViewProps } from "../lib/team-hq/scoped-group-video-read";

const enabled = process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_VIDEO_PLAYBACK_ACCEPTED === "true";

export default function ScopedFanGroupVideoView(props: ScopedVideoViewProps) {
  if (!enabled) return null;
  return <Player key={props.userId+":"+props.groupId+":"+props.submissionId+":"+props.mode} {...props} />;
}

function Player(props: ScopedVideoViewProps) {
  const [uri,setUri]=useState<string|null>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const pending=useRef<AbortController|null>(null);
  const dispose=useRef<(()=>void)|null>(null);
  const expiry=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const clear=useCallback(()=>{
    clearTimeout(expiry.current);
    pending.current?.abort();
    pending.current=null;
    dispose.current?.();
    dispose.current=null;
    setUri(null);
    setBusy(false);
  },[]);
  const failed=useCallback(()=>{
    clear();
    setMessage("Video could not be played. Try again.");
  },[clear]);

  useEffect(()=>{
    const auth=supabase.auth.onAuthStateChange((event,session)=>{
      if (event==="SIGNED_OUT" || event==="TOKEN_REFRESHED" || session?.user.id && session.user.id!==props.userId) clear();
    });
    const background=()=>{if(document.hidden)clear();};
    document.addEventListener("visibilitychange",background);
    return ()=>{auth.data.subscription.unsubscribe();document.removeEventListener("visibilitychange",background);clear();};
  },[clear,props.userId]);
  async function open() {
    if (pending.current) return;
    const controller=new AbortController();
    pending.current=controller;
    setBusy(true);
    setMessage("");
    const deadline=setTimeout(()=>{
      if (pending.current===controller) failed();
    },60000);
    try {
      const bytes=await getScopedGroupVideo(supabase,window.location.origin,props,controller.signal);
      if (pending.current!==controller||controller.signal.aborted) return;
      const url=URL.createObjectURL(new Blob([bytes],{type:"video/mp4"}));
      dispose.current=()=>URL.revokeObjectURL(url);
      setUri(url);
      expiry.current=setTimeout(clear,120000);
    } catch {
      if (pending.current===controller) setMessage("No video available or access could not be confirmed.");
    } finally {
      clearTimeout(deadline);
      if (pending.current===controller) {pending.current=null;setBusy(false);}
    }
  }
  return <div>
    {uri?<><video src={uri} controls playsInline aria-label="Fan Group video" style={{maxWidth:"100%"}} onError={failed}/><button type="button" className="btn" onClick={clear}>Close video</button></>:
      <button type="button" className="btn" disabled={busy} onClick={()=>void open()}>{busy?"Loading video…":"Play attached video"}</button>}
    <p role="status">{message}</p>
  </div>;
}
