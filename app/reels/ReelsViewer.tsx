"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PageShell } from "../../components/LayoutSystem";
import { useAuthState } from "../../components/AuthProvider";
import {readNativeReelCatalog,type CuratedNativeReel} from "../../apps/mobile/src/native/nativeReelCatalog";
import {eligibleCuratedReels,reelCatalogDeadline,shouldPlaySignedReel} from "../../apps/mobile/src/native/nativeReelViewer";
import { supabase } from "../../lib/supabase";
import { getHoopCheckEntitlements } from "../../lib/membership-tier";
import "./reels.css";

type Reel = CuratedNativeReel;
type Status = "loading" | "signin" | "locked" | "ready" | "error" | "unavailable";
export default function ReelsViewer() {
  const { userId } = useAuthState();
  return <ScopedReelsViewer key={userId ?? "signed-out"} owner={userId} />;
}

async function verifiedBearer(owner: string) {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session?.access_token || session.user.id !== owner) throw Error("Reels account unavailable.");
  const verified = await supabase.auth.getUser(session.access_token);
  if (verified.error || verified.data.user?.id !== owner) throw Error("Reels account unavailable.");
  return "Bearer " + session.access_token;
}

function SignedWebReel({reel}:{reel:Reel}){
 const [supported,setSupported]=useState(false),[error,setError]=useState(false);
 const videoRef=useRef<HTMLVideoElement>(null);
 useEffect(()=>{
  const probe=document.createElement("video");setSupported(Boolean(probe.canPlayType("application/vnd.apple.mpegurl")||probe.canPlayType("application/x-mpegURL")));
 },[]);
 useEffect(()=>{
  const node=videoRef.current;if(!node)return;
  const stop=()=>{node.pause();node.removeAttribute("src");node.removeAttribute("poster");node.load();};
  const visibility=()=>{if(document.hidden)stop();};
  const remaining=reel.source.expiresAt-Date.now()-90000;
  if(remaining<=0||document.hidden){stop();setError(true);return;}
  const timer=window.setTimeout(()=>{stop();setError(true);},remaining);
  document.addEventListener("visibilitychange",visibility);
  return()=>{window.clearTimeout(timer);document.removeEventListener("visibilitychange",visibility);stop();};
 },[supported,reel.source.expiresAt,reel.source.hlsUrl]);
 if(!supported)return <p role="status">Signed HLS playback is not supported by this browser. Use the HoopCheck mobile app or a supported browser.</p>;
 if(error)return <p role="alert">Approved playback could not start. Refresh Reels to verify access again.</p>;
 return <video ref={videoRef} className="hc-reel-player" aria-label="HoopReels approved signed video" src={reel.source.hlsUrl} poster={reel.source.posterUrl} playsInline muted autoPlay loop controls controlsList="nodownload noremoteplayback" disablePictureInPicture onError={()=>setError(true)}/>;
}
function ScopedReelsViewer({ owner }: { owner: string | null }) {
  const [status, setStatus] = useState<Status>("loading");
  const [viewerId, setViewerId] = useState("");
  const [reels, setReels] = useState<Reel[]>([]);
  const [deadline,setDeadline]=useState(0);
  const [authorizationTime,setAuthorizationTime]=useState(0);
  const [revision,setRevision]=useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [hidden, setHidden] = useState(true);
  const [message, setMessage] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const ratios = useRef(new Map<string, number>());
  const busy = useRef<AbortController|null>(null);
  const mounted = useRef(true);

  const load = useCallback(async (id: string) => {
    busy.current?.abort();
    const c=new AbortController();busy.current=c;
    setReels([]);setDeadline(0);setActive(null);setLoadingMore(true);setStatus("loading");
    const current=()=>mounted.current&&busy.current===c&&!c.signal.aborted&&!document.hidden;
    const timer=window.setTimeout(()=>c.abort(),15000);
    try {
      const bearer = await verifiedBearer(id);
      if (!current()) throw Error("Reels unavailable.");
      const catalog=await readNativeReelCatalog(supabase,window.location.origin,id,c.signal,current,fetch,true);
      if(!current())throw Error("Reels unavailable.");
      if(!catalog.configured){setStatus("unavailable");return;}
      const blockResult=await supabase.from("user_blocks").select("blocked_id").eq("blocker_id",id).limit(501).setHeader("Authorization", bearer).abortSignal(c.signal);
      if(blockResult.error||!blockResult.data||blockResult.data.length > 500)throw Error("Reels block list unavailable.");
      if (await verifiedBearer(id) !== bearer || !mounted.current) return;
      if(!current())throw Error("Reels unavailable.");
      let locallyHidden:string[]=[],mutedCreators:string[]=[];
      try {
        const savedPosts:unknown=JSON.parse(window.localStorage.getItem("hoopcheck-reels-hidden:"+id)||"[]");
        const savedAuthors:unknown=JSON.parse(window.localStorage.getItem("hoopcheck-reels-muted-creators:"+id)||"[]");
        if(Array.isArray(savedPosts))locallyHidden=savedPosts.filter(v=>typeof v==="string").slice(-500);
        if(Array.isArray(savedAuthors))mutedCreators=savedAuthors.filter(v=>typeof v==="string").slice(-500);
      }catch{/* Storage optional. */}
      const now=Date.now(),expires=reelCatalogDeadline(catalog.posts,now);
      if(expires<=now)throw Error("Reels access expired.");
      const incoming=eligibleCuratedReels(catalog.posts,locallyHidden,[...mutedCreators,...blockResult.data.map(v=>v.blocked_id)],now);
      setAuthorizationTime(now);setReels(incoming);setDeadline(expires);setMessage("");setStatus("ready");
    }catch{
      if(mounted.current&&busy.current===c){setReels([]);setDeadline(0);setStatus("error");setMessage("Reels couldn't load. Please try again.");}
    }finally{
      window.clearTimeout(timer);
      if(busy.current===c){busy.current=null;if(mounted.current)setLoadingMore(false);}
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    async function start() {
      try {
        if (!owner) { if (!cancelled) setStatus("signin"); return; }
        const id = owner;
        const bearer = await verifiedBearer(id);
        const [profile, subscription, role] = await Promise.all([
          supabase.from("profiles").select("account_type").eq("id", id).setHeader("Authorization", bearer).maybeSingle(),
          supabase.from("subscriptions").select("plan,status,access_status,current_period_end").eq("user_id", id).setHeader("Authorization", bearer).maybeSingle(),
          supabase.rpc("get_current_user_admin_role").setHeader("Authorization", bearer),
        ]);
        if (cancelled || await verifiedBearer(id) !== bearer || cancelled) return;
        if (profile.error || subscription.error || role.error) throw Error("Membership unavailable");
        const canRead = getHoopCheckEntitlements({
          accountType: profile.data?.account_type,
          subscription: subscription.data,
          isAdmin: role.data === "admin",
        }).canReadHoopFeed;
        if (!canRead) { setStatus("locked"); return; }
        setViewerId(id);
        await load(id);
      } catch {
        if (!cancelled) setStatus("error");
      }
    }
    void start();
    return () => { cancelled = true; mounted.current = false;busy.current?.abort();busy.current=null; };
  }, [load, owner,revision]);

  useEffect(() => {
    const invalidate=()=>{busy.current?.abort();busy.current=null;setLoadingMore(false);setReels([]);setDeadline(0);setActive(null);setStatus("loading");};
    const update=()=>{setHidden(document.hidden);invalidate();if(!document.hidden)setRevision(n=>n+1);};
    setHidden(document.hidden);
    document.addEventListener("visibilitychange",update);
    const auth=supabase.auth.onAuthStateChange(event=>{if(event==="INITIAL_SESSION")return;invalidate();if(!document.hidden)setRevision(n=>n+1);});
    return ()=>{document.removeEventListener("visibilitychange",update);auth.data.subscription.unsubscribe();};
  }, []);
  useEffect(()=>{if(!deadline)return;const timer=window.setTimeout(()=>{setReels([]);setDeadline(0);setActive(null);setStatus("loading");if(!document.hidden)setRevision(n=>n+1);},Math.max(0,deadline-Date.now()));return()=>window.clearTimeout(timer);},[deadline]);

  useEffect(() => {
    if (status !== "ready" || !viewport.current) return;
    const root = viewport.current;
    ratios.current.clear();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.reelId;
        if (id) ratios.current.set(id, entry.intersectionRatio);
      }
      let winner: string | null = null;
      let best = 0.65; // Never autoplay two partially visible cards.
      for (const [id, value] of ratios.current) if (value > best) { best = value; winner = id; }
      setActive(winner);
    }, { root, threshold: [0, 0.25, 0.5, 0.65, 0.75, 0.9, 1] });
    root.querySelectorAll("[data-reel-id]").forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [reels, status]);

  function hidePost(postId: string) {
    if (!viewerId) return;
    try {
      const key = `hoopcheck-reels-hidden:${viewerId}`;
      const previous = JSON.parse(window.localStorage.getItem(key) || "[]");
      const ids: string[] = Array.isArray(previous) ? previous.filter(id => typeof id === "string") : [];
      window.localStorage.setItem(key, JSON.stringify([...new Set([...ids, postId])].slice(-500)));
    } catch { /* Hiding still works for this open session if local storage is blocked. */ }
    setReels(current => current.filter(post => post.id !== postId));
  }

  function hideCreator(authorId: string) {
    if (!viewerId) return;
    try {
      const key = `hoopcheck-reels-muted-creators:${viewerId}`;
      const previous: unknown = JSON.parse(window.localStorage.getItem(key) || "[]");
      const authors = Array.isArray(previous) ? previous.filter(value => typeof value === "string") : [];
      window.localStorage.setItem(key, JSON.stringify([...new Set([...authors, authorId])].slice(-500)));
    } catch { /* The current session is still filtered if storage is unavailable. */ }
    setReels(current => current.filter(post => post.authorId !== authorId));
    setMessage("This creator's Reels are hidden in this browser. This does not block their account elsewhere.");
  }

  async function blockCreator(authorId: string) {
    if (!viewerId || authorId === viewerId) return;
    // Production user_blocks intentionally allows owner INSERT/SELECT, not UPDATE.
    const { error } = await supabase.from("user_blocks").insert({ blocker_id: viewerId, blocked_id: authorId });
    if (error) {
      if (error.code !== "23505") { setMessage("Could not block this account. Try again."); return; }
      // A duplicate is success only after an owner-scoped RLS read proves it exists.
      const { data: existing, error: verifyError } = await supabase.from("user_blocks")
        .select("blocked_id").eq("blocker_id", viewerId).eq("blocked_id", authorId).maybeSingle();
      if (verifyError || existing?.blocked_id !== authorId) {
        setMessage("Could not confirm this account is blocked. Try again."); return;
      }
    }
    setReels(current => current.filter(post => post.authorId !== authorId));
    setMessage("Creator added to your HoopCheck blocked accounts.");
  }

  async function sharePost(postId: string) {
    const url = `${window.location.origin}/feed#post-${postId}`;
    if (navigator.share) {
      try { await navigator.share({ title: "HoopReels™", text: "Shared via HoopCheck™", url }); }
      catch { /* The user dismissed the native share sheet. */ }
    } else {
      try { await navigator.clipboard.writeText(url); setMessage("Video link copied."); }
      catch { setMessage("Your browser couldn't copy the link."); }
    }
  }

  return <PageShell><main className="hc-reels-page">
    <header className="hc-reels-top hc-remodel-reels-banner">
      <div><p className="hc-reels-eyebrow">HOOPCHECK™</p><h1>HoopReels<span>.</span></h1><p>Real basketball. Real moments.</p></div>
      <Link href="/feed" className="hc-reels-back">HoopFeed</Link>
    </header>
    {status === "loading" && <div className="hc-reels-state" role="status">Loading basketball videos…</div>}
    {status === "signin" && <div className="hc-reels-state"><h2>Join HoopFeed to watch Reels</h2><p>Sign in to view community videos.</p><Link className="btn" href="/login?returnTo=%2Freels">Sign in</Link></div>}
    {status === "locked" && <div className="hc-reels-state"><h2>HoopFeed membership required</h2><p>Reels follow the same Pro and Premium access rules as HoopFeed.</p><Link className="btn" href="/membership">See memberships</Link></div>}
    {status === "error" && <div className="hc-reels-state" role="alert"><h2>Reels unavailable</h2><p>Refresh to try again. Your account and videos are unchanged.</p><button type="button" onClick={() => window.location.reload()}>Refresh</button></div>}
    {status === "unavailable"&&<div className="hc-reels-state"><h2>HoopReels is not available yet.</h2><p>Reviewed playback is held until catalog acceptance.</p><Link href="/feed">Return to HoopFeed</Link></div>}
    {status === "ready" && <>
      {message && <p className="hc-reels-alert" role="status">{message}</p>}
      {reels.length ? <div className="hc-reels-scroll" ref={viewport} aria-label="Basketball video Reels">
        {reels.map(post => <article key={post.id} className="hc-reel" data-reel-id={post.id}>
          <div className="hc-reel-video">
            {!hidden&&active===post.id&&authorizationTime>0&&deadline>authorizationTime&&shouldPlaySignedReel(true,"active",post.source.expiresAt,authorizationTime)?<SignedWebReel key={post.id+":"+post.source.expiresAt} reel={post}/>:<p>Scroll to view this approved Reel.</p>}
          </div>
          <div className="hc-reel-caption">
            <div className="hc-remodel-reel-creator"><span className="hc-remodel-reel-avatar" aria-hidden="true">HC</span><strong>HoopCheck creator</strong>
              <small>{new Date(post.createdAt).toLocaleDateString()}</small></div>
            {post.caption && <p>{post.caption.slice(0, 2000)}</p>}
            <nav aria-label="Reel actions">
              <Link href={`/feed#post-${post.id}`}>Check & comment</Link>
              <button type="button" onClick={() => void sharePost(post.id)}>Share</button>
              <Link href={`/support?reportReel=${post.id}`} aria-label="Confidentially report this Reel to HoopCheck moderation">Report Reel</Link>
              <button type="button" onClick={() => hidePost(post.id)}>Hide</button>
              {post.authorId !== viewerId && <button type="button" onClick={() => hideCreator(post.authorId)}>Hide creator</button>}
              {post.authorId !== viewerId && <button type="button" onClick={() => void blockCreator(post.authorId)}>Block account</button>}
            </nav>
          </div>
        </article>)}
      </div> : <div className="hc-reels-state"><h2>No videos yet</h2><p>Only approved and reviewed Reels appear here.</p><Link href="/feed">Open HoopFeed</Link></div>}
      <div className="hc-reels-more"><button type="button" disabled={loadingMore||hidden} onClick={()=>setRevision(n=>n+1)}>Refresh Reels</button></div>
    </>}
  </main></PageShell>;
}
