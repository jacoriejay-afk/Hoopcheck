"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PageShell } from "../../components/LayoutSystem";
import { useLanguage } from "../../components/LanguageProvider";
import { socialAccessText } from "../../lib/mobile-copy/social-access-copy";
import { reelViewerText } from "../../lib/mobile-copy/reel-viewer-copy";
import { reelEditorText } from "../../lib/mobile-copy/reel-editor-copy";
import { reportText } from "../../lib/mobile-copy/feed-report-copy";
import { chatSafetyText } from "../../lib/mobile-copy/chat-safety-copy";
import { useAuthState } from "../../components/AuthProvider";
import { parseNativeReelCatalog, type CuratedNativeReel } from "../../lib/hoopreels/catalog-response";
import type { ReelVideoSource } from "../../lib/hoopreels/video-source";
import { supabase } from "../../lib/supabase";
import { linkedReelOrder, reelSharePath } from "../../lib/hoopreels/share-link";
import "./reels.css";

type Status = "loading" | "signin" | "locked" | "held" | "ready" | "error";
const MAX_SESSION_MS = 120_000;
const EXPIRY_MARGIN_MS = 90_000;

function SignedPlayback({source}: {source: ReelVideoSource}) {
  const {language}=useLanguage();
  const element = useRef<HTMLVideoElement>(null);
  const [state,setState] = useState<"loading"|"ready"|"error">("loading");
  useEffect(() => {
    const media=element.current;
    if(!media)return;
    let live=true;
    let destroy: (()=>void)|undefined;
    const error=()=>{if(live)setState("error");};
    const ready=()=>{if(live)setState("ready");};
    media.addEventListener("error",error);
    media.addEventListener("loadeddata",ready);
    if(media.canPlayType("application/vnd.apple.mpegurl"))media.src=source.hlsUrl;
    else void import("hls.js").then(({default:Hls})=>{
      if(!live)return;
      if(!Hls.isSupported()){error();return;}
      // Do not preload other videos. No worker/CDN script origin and no bearer credentials on media requests.
      const hls=new Hls({enableWorker:false,maxBufferLength:12});
      destroy=()=>hls.destroy();
      hls.on(Hls.Events.ERROR,(_event,data)=>{if(data.fatal)error();});
      hls.loadSource(source.hlsUrl);
      hls.attachMedia(media);
    }).catch(error);
    return ()=>{
      live=false; destroy?.();media.pause();
      media.removeEventListener("error",error);media.removeEventListener("loadeddata",ready);
      media.removeAttribute("src");media.load();
    };
  },[source.hlsUrl]);
  // Only the active card mounts this player. Grant changes remount it and
  // browser focus/visibility changes remove every source from the page.
  return <><video className="hc-reel-player" aria-label={socialAccessText(language,"videoPlayer")} ref={element} poster={source.posterUrl} controls autoPlay muted playsInline loop/>
    {state==="error"?<p role="alert" className="hc-reels-alert">{reelEditorText(language,"verifyPlayback")}</p>:null}
  </>;
}

export default function ReelsViewer({requested = null}:{requested?:string|null}) {
  const { userId } = useAuthState();
  return <ScopedReelsViewer key={(userId ?? "signed-out")+":"+(requested??"catalog")} owner={userId} requested={requested} />;
}

async function verifiedBearer(owner: string) {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session?.access_token || session.user.id !== owner) throw Error("Reels account unavailable.");
  const verified = await supabase.auth.getUser(session.access_token);
  if (verified.error || verified.data.user?.id !== owner) throw Error("Reels account unavailable.");
  return "Bearer " + session.access_token;
}

function ScopedReelsViewer({ owner,requested }: { owner: string | null;requested:string|null }) {
  const {language,formatDate,t}=useLanguage();
  const copy=(key:Parameters<typeof reelViewerText>[1])=>reelViewerText(language,key);
  const [status, setStatus] = useState<Status>("loading");
  const [viewerId, setViewerId] = useState("");
  const [reels, setReels] = useState<CuratedNativeReel[]>([]);
  const [revision,setRevision]=useState(0);
  const [active, setActive] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [message, setMessage] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const ratios = useRef(new Map<string, number>());

  const refresh=useCallback(()=>{
    setReels([]);setActive(null);setStatus("loading");
    setRevision(r=>r+1);
  },[]);
  useEffect(()=>{
    const update=()=>{setHidden(document.hidden);refresh();};
    if(document.hidden)update();
    document.addEventListener("visibilitychange",update);
    return ()=>document.removeEventListener("visibilitychange",update);
  },[refresh]);
  useEffect(() => {
    if(!owner){setStatus("signin");return;}
    if(hidden)return;
    const controller=new AbortController();
    let deadline:ReturnType<typeof setTimeout>|undefined;
    const active=()=>!controller.signal.aborted&&!document.hidden;
    const auth=supabase.auth.onAuthStateChange(event=>{
      if(event==="INITIAL_SESSION")return;
      controller.abort();
      if(event==="SIGNED_OUT"){setReels([]);setActive(null);setStatus("signin");}
      else refresh();
    });
    const timeout=setTimeout(()=>{
      controller.abort();
      setStatus("error");
    },15_000);
    async function load(id:string){
      try {
        const bearer=await verifiedBearer(id);
        if(!active())return;
        const response=await fetch(requested ? "/api/hoopreels/catalog?post="+encodeURIComponent(requested) : "/api/hoopreels/catalog",{headers:{Authorization:bearer,Accept:"application/json"},cache:"no-store",redirect:"error",signal:controller.signal});
        if(response.redirected||!active())return;
        const data:unknown=await response.json();
        if(await verifiedBearer(id)!==bearer||!active())return;
        if(response.status===403 && typeof data==="object"&&data!==null&&"error" in data&&data.error==="Membership required."){setStatus("locked");return;}
        if(!response.ok)throw Error("HoopReels catalog unavailable.");
        const now=Date.now();
        const catalog=parseNativeReelCatalog(data,now,requested);
        if(!catalog.configured){setStatus("held");return;}
        const local=(label:string)=>{
          try { const values:unknown=JSON.parse(window.localStorage.getItem(`hoopcheck-reels-${label}:${id}`)||"[]");
            return new Set(Array.isArray(values)?values.filter((v):v is string=>typeof v==="string").slice(-500):[]);
          }catch{return new Set<string>();}
        };
        const hiddenPosts=local("hidden"),muted=local("muted-creators");
        const posts=catalog.posts.filter(post=>!hiddenPosts.has(post.id)&&!muted.has(post.authorId));
        const expires=Math.min(now+MAX_SESSION_MS,...posts.map(post=>post.source.expiresAt-EXPIRY_MARGIN_MS));
        deadline=setTimeout(refresh,Math.max(0,expires-Date.now()));
        setReels([...linkedReelOrder(posts,requested)]);setViewerId(id);setStatus("ready");
      }catch{if(active())setStatus("error");}
      finally{clearTimeout(timeout);}
    }
    void load(owner);
    return ()=>{controller.abort();clearTimeout(timeout);clearTimeout(deadline);auth.data.subscription.unsubscribe();};
  },[owner,hidden,revision,refresh,requested]);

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
    setReels(current => [...linkedReelOrder(current.filter(post => post.id !== postId),requested)]);
  }

  function hideCreator(authorId: string) {
    if (!viewerId) return;
    try {
      const key = `hoopcheck-reels-muted-creators:${viewerId}`;
      const previous: unknown = JSON.parse(window.localStorage.getItem(key) || "[]");
      const authors = Array.isArray(previous) ? previous.filter(value => typeof value === "string") : [];
      window.localStorage.setItem(key, JSON.stringify([...new Set([...authors, authorId])].slice(-500)));
    } catch { /* The current session is still filtered if storage is unavailable. */ }
    setReels(current => [...linkedReelOrder(current.filter(post => post.authorId !== authorId),requested)]);
    setMessage("This creator's Reels are hidden in this browser. This does not block their account elsewhere.");
  }

  async function blockCreator(authorId: string) {
    if (!viewerId || authorId === viewerId) return;
    // Production user_blocks intentionally allows owner INSERT/SELECT, not UPDATE.
    let bearer:string;
    try{bearer=await verifiedBearer(viewerId);}catch{setMessage("Verify your account before blocking.");return;}
    const { error } = await supabase.from("user_blocks").insert({ blocker_id: viewerId, blocked_id: authorId }).setHeader("Authorization",bearer);
    if (error) {
      if (error.code !== "23505") { setMessage(chatSafetyText(language,"failure")); return; }
      // A duplicate is success only after an owner-scoped RLS read proves it exists.
      const { data: existing, error: verifyError } = await supabase.from("user_blocks")
        .select("blocked_id").eq("blocker_id", viewerId).eq("blocked_id", authorId).setHeader("Authorization",bearer).maybeSingle();
      if (verifyError || existing?.blocked_id !== authorId) {
        setMessage(chatSafetyText(language,"failure")); return;
      }
    }
    try { if (await verifiedBearer(viewerId) !== bearer) return; } catch { return; }
    setReels(current => [...linkedReelOrder(current.filter(post => post.authorId !== authorId),requested)]);
    setMessage("Creator added to your HoopCheck blocked accounts.");
  }

  async function sharePost(postId: string) {
    const path=reelSharePath(postId);
    if(!path||status!=="ready"||hidden||!reels.some(post=>post.id===postId&&post.source.expiresAt>Date.now()))return;
    const url = new URL(path,window.location.origin).href;
    if (navigator.share) {
      try { await navigator.share({ title: "HoopReels™", text: "Shared via HoopCheck™", url }); }
      catch { /* The user dismissed the native share sheet. */ }
    } else {
      try { await navigator.clipboard.writeText(url); setMessage(socialAccessText(language,"linkCopied")); }
      catch { setMessage(socialAccessText(language,"linkCopyError")); }
    }
  }

  return <PageShell><main className="hc-reels-page">
    <header className="hc-reels-top hc-remodel-reels-banner">
      <div><p className="hc-reels-eyebrow">HOOPCHECK™</p><h1>HoopReels<span>.</span></h1><p>{socialAccessText(language,"reelTagline")}</p></div>
      <Link href="/feed" className="hc-reels-back">HoopFeed</Link>
    </header>
    {status === "loading" && <div className="hc-reels-state" role="status">{copy("loading")}</div>}
    {status === "signin" && <div className="hc-reels-state"><h2>HoopReels</h2><Link className="btn" href={"/login?returnTo="+encodeURIComponent(reelSharePath(requested)??"/reels")}>{copy("signIn")}</Link></div>}
    {status === "locked" && <div className="hc-reels-state"><h2>{copy("membershipRequired")}</h2><Link className="btn" href="/membership">{t("membership")}</Link></div>}
    {status === "error" && <div className="hc-reels-state" role="alert"><h2>{reelEditorText(language,"verifyPlayback")}</h2><button type="button" onClick={refresh}>{reelEditorText(language,"refreshReels")}</button></div>}
    {status === "held" && <div className="hc-reels-state"><h2>{copy("unavailable")}</h2><Link href="/feed" className="hc-reels-back">{copy("openFeed")}</Link></div>}
    {status === "ready" && <>
      {message && <p className="hc-reels-alert" role="status">{message}</p>}
      {reels.length ? <div className="hc-reels-scroll" ref={viewport} aria-label="HoopReels">
        {reels.map(post => <article key={post.id} className="hc-reel" data-reel-id={post.id}>
          <div className="hc-reel-video">
            {!hidden && active===post.id?<SignedPlayback key={post.source.expiresAt} source={post.source}/>:null}
          </div>
          <div className="hc-reel-caption">
            <div className="hc-remodel-reel-creator"><span className="hc-remodel-reel-avatar" aria-hidden="true">{(post.creator?.name || "HC").slice(0,2).toUpperCase()}</span><strong>{post.creator?.name || "HoopCheck"}</strong>
              <small>{formatDate(post.createdAt)}</small></div>
            {post.caption && <p>{post.caption.slice(0, 2000)}</p>}
            <nav aria-label={copy("actions")}>
              <Link href={`/feed#post-${post.id}`}>{copy("checkComment")}</Link>
              <button type="button" onClick={() => void sharePost(post.id)}>{reelEditorText(language,"shareReel")}</button>
              <Link href={`/support?reportReel=${post.id}`}>{reportText(language,"post")}</Link>
              <button type="button" onClick={() => hidePost(post.id)}>{copy("hide")}</button>
              {post.authorId !== viewerId && <button type="button" onClick={() => hideCreator(post.authorId)}>{copy("hideCreator")}</button>}
              {post.authorId !== viewerId && <button type="button" onClick={() => void blockCreator(post.authorId)}>{chatSafetyText(language,"block")}</button>}
            </nav>
          </div>
        </article>)}
      </div> : <div className="hc-reels-state"><h2>{copy(requested?"unavailable":"empty")}</h2><Link href={requested?"/reels":"/feed"}>{requested?"HoopReels":copy("openFeed")}</Link>{requested?<Link href={"/feed#post-"+requested}>{copy("openFeed")}</Link>:null}</div>}
      <div className="hc-reels-more"><button type="button" onClick={refresh}>{reelEditorText(language,"refreshReels")}</button></div>
    </>}
  </main></PageShell>;
}
