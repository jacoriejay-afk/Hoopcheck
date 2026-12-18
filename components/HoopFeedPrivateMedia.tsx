"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuthState } from "./AuthProvider";
import { isProtectedFeedMedia } from "../lib/feed-media-reference";

type Props = {
  postId: string;
  reference: string;
  kind: "image" | "video";
  alt?: string;
  className?: string;
  ariaLabel?: string;
  /** In Reels, authorize only the video that actually owns the viewport. */
  active?: boolean;
  autoplay?: boolean;
  loop?: boolean;
  storyPlayback?: { display: () => void; progress: (time: number, duration: number) => void; ended: () => void; muted: boolean };
};

export default function HoopFeedPrivateMedia(props: Props) {
  const {userId,signedIn}=useAuthState();
  const privateMedia=isProtectedFeedMedia(props.reference);
  if(privateMedia&&(!signedIn||!userId))return <span role="status" className="muted">Media unavailable</span>;
  return <ScopedFeedMedia key={JSON.stringify([privateMedia?userId:null,props.postId,props.reference,props.active!==false])} {...props} owner={privateMedia?userId:null}/>;
}

function ScopedFeedMedia({
  postId, reference, kind, alt, className, ariaLabel,
  active = true, autoplay = false, loop = false, owner, storyPlayback,
}: Props & {owner:string|null}) {
  const isPrivate = isProtectedFeedMedia(reference);
  const [url, setUrl] = useState(isPrivate ? "" : reference);
  const [error, setError] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const [manualVideo,setManualVideo]=useState(false);

  useEffect(() => {
    if (!active) {
      if (isPrivate) setUrl("");
      return;
    }
    if (!isPrivate) { setUrl(reference); setError(false); return; }
    let cancelled = false;
    const controller=new AbortController();
    let refresh: ReturnType<typeof setTimeout> | undefined;

    async function resolve() {
      try {
        const {data:{session},error:sessionError}=await supabase.auth.getSession();
        if(cancelled||sessionError||!owner||session?.user.id!==owner||!session.access_token)throw Error("Media authorization failed");
        const identity=await supabase.auth.getUser(session.access_token);
        const before=await supabase.auth.getSession();
        if(cancelled||identity.error||identity.data.user?.id!==owner||before.error||before.data.session?.user.id!==owner||before.data.session.access_token!==session.access_token)throw Error("Media authorization failed");
        const response = await fetch("/api/hoopfeed/media", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
          body: JSON.stringify({ post_id: postId, media_url: reference }),
          cache: "no-store", signal:controller.signal,
        });
        if (!response.ok) throw new Error("Media authorization failed");
        const data: { url?: string; expires_in?: number } = await response.json();
        if (!data.url) throw new Error("Missing media URL");
        const after=await supabase.auth.getSession();
        if(cancelled||after.error||after.data.session?.user.id!==owner||after.data.session.access_token!==session.access_token)throw Error("Media authorization failed");
        setUrl(data.url);
        setError(false);
        // Renew image links. Resetting video URLs mid-play causes freezing and stalls;
        // a video reauthorizes when its card returns to the active viewport.
        if (kind === "image") {
          const delay = Math.max(10000, (Number(data.expires_in) || 60) * 1000 - 15000);
          refresh = setTimeout(() => { void resolve(); }, delay);
        }
      } catch {
        if (!cancelled) { setUrl(""); setError(true); }
      }
    }
    void resolve();
    return () => { cancelled = true; controller.abort(); if (refresh) clearTimeout(refresh); };
  }, [postId, reference, isPrivate, kind, active, owner]);

  useEffect(() => {
    if (kind !== "video") return;
    const video = player.current;
    if (!video) return;
    if (!active || !autoplay || !url) { video.pause(); return; }
    // Muted and inline autoplay is allowed on browsers that support it.
    let cancelled=false;
    void video.play().catch(() => {if(!cancelled)setManualVideo(true);});
    return () => {cancelled=true;video.pause();};
  }, [kind, active, autoplay, url]);

  if (!active) return <span role="status" className="muted">Scroll to view video</span>;
  if (error) return <span role="status" className="muted">Media unavailable</span>;
  if (!url) return <span role="status" className="muted">Loading media…</span>;
  if (kind === "video") return <div className="hc-owner-watermarked-media" style={storyPlayback?{width:"100%",height:"100%",minHeight:0}:undefined}><video ref={player} src={url} controls={!storyPlayback||manualVideo} playsInline
    preload="metadata" muted={storyPlayback?.muted ?? autoplay} autoPlay={autoplay} loop={loop}
    style={storyPlayback?{width:"100%",height:"100%",objectFit:"contain"}:undefined}
    onLoadedData={storyPlayback?.display} onEnded={storyPlayback?.ended}
    onTimeUpdate={storyPlayback?event=>storyPlayback.progress(event.currentTarget.currentTime,event.currentTarget.duration):undefined}
    className={className} aria-label={ariaLabel || "HoopFeed video"} /><span className="hc-owner-media-watermark" aria-hidden="true"><img src="/hoopcheck-mark.svg" alt="" width="20" height="20" />HoopCheck</span></div>;
  return <div className="hc-owner-watermarked-media" style={storyPlayback?{width:"100%",height:"100%",minHeight:0}:undefined}><img src={url} alt={alt || "HoopFeed post"} className={className} style={storyPlayback?{width:"100%",height:"100%",objectFit:"contain"}:undefined} onLoad={storyPlayback?.display} draggable={storyPlayback?false:undefined} /><span className="hc-owner-media-watermark" aria-hidden="true"><img src="/hoopcheck-mark.svg" alt="" width="20" height="20" />HoopCheck</span></div>;
}
