"use client";

import Link from "next/link";
import HoopFeedPrivateMedia from "./HoopFeedPrivateMedia";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { cursorFilter, cursorForPost, mergePostPage } from "../lib/social-profile-counts.mjs";

const PAGE_SIZE = 12;

type ProfilePost = { id: string; body: string | null; image_url: string | null; video_url: string | null; created_at: string; is_pinned: boolean; pinned_at: string | null };
export default function OwnProfilePostsGrid({ userId }: { userId: string }) {
  const [verifiedOwner,setVerifiedOwner]=useState<string|null>(null);
  useEffect(()=>{
    let active=true,revision=0;
    setVerifiedOwner(null);
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT"||session?.user.id!==userId){revision++;setVerifiedOwner(null);}
    });
    const current=++revision;
    void (async()=>{
      const session=await supabase.auth.getSession(),token=session.data.session?.access_token;
      if(!active||revision!==current||session.error||session.data.session?.user.id!==userId||!token)return;
      const identity=await supabase.auth.getUser(token);
      const latest=await supabase.auth.getSession();
      if(active&&revision===current&&!identity.error&&identity.data.user?.id===userId&&!latest.error&&latest.data.session?.user.id===userId&&latest.data.session.access_token===token)setVerifiedOwner(userId);
    })().catch(()=>{if(active&&revision===current)setVerifiedOwner(null);});
    return ()=>{active=false;revision++;subscription.unsubscribe();};
  },[userId]);
  return verifiedOwner===userId?<VerifiedOwnProfilePostsGrid key={userId} userId={userId}/>:null;
}

async function profilePostBearer(userId:string){
  const session=await supabase.auth.getSession(),token=session.data.session?.access_token;
  if(session.error||session.data.session?.user.id!==userId||!token)throw Error("Sign in to view your posts.");
  const identity=await supabase.auth.getUser(token);
  const latest=await supabase.auth.getSession();
  if(identity.error||identity.data.user?.id!==userId||latest.error||latest.data.session?.user.id!==userId||latest.data.session.access_token!==token)throw Error("Account changed.");
  return "Bearer "+token;
}

function VerifiedOwnProfilePostsGrid({ userId }: { userId: string }) {
  const live=useRef(true);
  useEffect(()=>{live.current=true;return ()=>{live.current=false;};},[]);
  const [posts, setPosts] = useState<ProfilePost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [pinBusy, setPinBusy] = useState<string | null>(null);
  const [pinError, setPinError] = useState("");
  async function togglePin(post: ProfilePost) {
    if (pinBusy) return;
    setPinBusy(post.id);
    setPinError("");
    try {
      const bearer=await profilePostBearer(userId);
      if(!live.current)return;
      const form = new FormData();
      form.set("kind", "pin"); form.set("post_id", post.id); form.set("pinned", String(!post.is_pinned));
      const response = await fetch("/api/hoopfeed/moderate", { method: "POST", headers: { Authorization: bearer }, body: form });
      const result = await response.json();
      if (!response.ok || result.allowed !== true) throw new Error(result.message || "Could not update pin.");
      if(!live.current)return;
      setPosts(current => current.map(item => item.id === post.id ? { ...item, is_pinned: !post.is_pinned, pinned_at: !post.is_pinned ? new Date().toISOString() : null } : item));
    } catch (error) { if(live.current)setPinError(error instanceof Error ? error.message : "Could not update pin."); }
    finally { if(live.current)setPinBusy(null); }
  }
  useEffect(() => {
    let active = true;
    void (async () => {
      const bearer=await profilePostBearer(userId);
      if (!active) return;
      const { data, error } = await supabase.from("feed_posts")
        .select("id,body,image_url,video_url,created_at,is_pinned,pinned_at")
        .eq("author_id", userId).eq("status", "approved").neq("post_kind","story").is("expires_at",null).setHeader("Authorization",bearer)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(PAGE_SIZE);
      if (!active) return;
      const page = error ? [] : (data || []) as ProfilePost[];
      setPosts(page);
      setHasMore(!error && page.length === PAGE_SIZE);
      setLoading(false);
    })().catch(() => { if (active) { setPosts([]); setLoading(false); } });
    return () => { active = false; };
  }, [userId]);
  async function loadMore() {
    if (loadingMore || !hasMore) return;
    const cursor = cursorForPost(posts[posts.length - 1]);
    const filter = cursorFilter(cursor);
    if (!filter) { setHasMore(false); return; }
    setLoadingMore(true);
    try {
      const bearer=await profilePostBearer(userId);
      if(!live.current)return;
      const { data, error } = await supabase.from("feed_posts")
        .select("id,body,image_url,video_url,created_at,is_pinned,pinned_at")
        .eq("author_id", userId).eq("status", "approved").neq("post_kind","story").is("expires_at",null).setHeader("Authorization",bearer)
        .or(filter)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(PAGE_SIZE);
      if(!live.current)return;
      if (error) { setHasMore(false); return; }
      const page = (data || []) as ProfilePost[];
      setPosts(current => mergePostPage(current, page) as ProfilePost[]);
      setHasMore(page.length === PAGE_SIZE);
    } catch { if(live.current)setHasMore(false); }
    finally { if(live.current)setLoadingMore(false); }
  }
  return (
    <section className="hc-pastel-posts" aria-label="Your recent HoopFeed posts">
      <div className="hc-pastel-posts__heading"><h2>Posts</h2><Link href="/feed#compose">Create post</Link></div>
      {pinError && <p role="alert">{pinError}</p>}
      {loading ? <p className="hc-pastel-posts__empty">Loading your posts…</p> : posts.length === 0
        ? <p className="hc-pastel-posts__empty">No posts yet. Your approved HoopFeed posts appear here and remain available.</p>
        : <div className="hc-pastel-posts__grid">
          {posts.slice().sort((a,b) => Number(b.is_pinned) - Number(a.is_pinned) || new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).map(post => <article key={post.id} className="hc-pastel-posts__tile" aria-label={post.body || "HoopFeed media post"}>
            <div className="hc-profile-post-preview">{post.image_url ? <HoopFeedPrivateMedia postId={post.id} reference={post.image_url} kind="image" alt={post.body || "HoopFeed photo"} />
              : post.video_url ? <HoopFeedPrivateMedia postId={post.id} reference={post.video_url} kind="video" ariaLabel={post.body || "HoopFeed video"} />
              : <p>{post.body || "HoopFeed post"}</p>}</div>
            <Link href={"/feed#post-"+post.id} className="hc-profile-post-open">Open post</Link>
            <button type="button" disabled={pinBusy !== null} onClick={() => void togglePin(post)} aria-label={post.is_pinned ? "Unpin your post" : "Pin your post to your profile"}>{post.is_pinned ? "📌 Unpin" : "📌 Pin to profile"}</button>
            {post.video_url && <span className="hc-pastel-posts__video-mark" aria-hidden="true">▶</span>}
          </article>)}
        </div>}
      {!loading && hasMore && <button type="button" className="btn hc-pastel-posts__more" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? "Loading…" : "Load more posts"}</button>}
    </section>
  );
}
