"use client";

import {useEffect,useState} from "react";
import Link from "next/link";
import {supabase} from "../lib/supabase";
import {useAuthState} from "./AuthProvider";
import {readOwnProfile} from "../lib/read-own-profile";
import {getEffectiveMembership} from "../lib/billing/client-membership";
import {getHoopCheckEntitlements} from "../lib/membership-tier";
import {useProfileFeed} from "../lib/social/use-profile-feed";
import HoopFeedPrivateMedia from "./HoopFeedPrivateMedia";
import {withProfilePinsFirst} from "../lib/hoopfeed/profile-pins";

/** Existing feed entitlements and RLS remain the gate for profile posts. */
export default function ProfileCourtPosts({profileId}:{profileId:string}) {
  const {signedIn,userId}=useAuthState();
  const scope=JSON.stringify([userId,profileId]);
  const [access,setAccess]=useState<{scope:string;allowed:boolean;failed:boolean}|null>(null);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let active=true;
    setAccess(null);
    if(!signedIn||!userId)return;
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event)=>{
      if(event!=="INITIAL_SESSION") {active=false;setAccess(null);setRevision(v=>v+1);}
    });
    void (async()=>{
      const session=await supabase.auth.getSession();
      const token=session.data.session?.access_token;
      if(session.error||session.data.session?.user.id!==userId||!token)return;
      const [profile,membership]=await Promise.all([readOwnProfile<{account_type:string}>(userId,"account_type"),getEffectiveMembership(userId)]);
      const latest=await supabase.auth.getSession();
      if(active&&!latest.error&&latest.data.session?.user.id===userId&&latest.data.session.access_token===token){
        if(profile.error||membership.error||!profile.data)setAccess({scope,allowed:false,failed:true});
        else setAccess({scope,allowed:getHoopCheckEntitlements({accountType:profile.data.account_type,subscription:membership.data}).canReadHoopFeed,failed:false});
      }
    })().catch(()=>{if(active)setAccess({scope,allowed:false,failed:true});});
    return ()=>{active=false;subscription.unsubscribe();};
  },[scope,signedIn,userId,revision]);
  if(!signedIn||!userId)return <p><Link href="/login">Sign in</Link> to view HoopFeed posts.</p>;
  if(access?.scope!==scope)return <p role="status">Checking HoopFeed access…</p>;
  if(access.failed)return <button type="button" className="btn" onClick={()=>setRevision(v=>v+1)}>Retry checking access</button>;
  if(!access.allowed)return <p>HoopFeed is available with <Link href="/membership">eligible membership</Link>.</p>;
  return <VisibleProfilePosts key={scope} viewerId={userId} profileId={profileId}/>;
}

function VisibleProfilePosts({viewerId,profileId}:{viewerId:string;profileId:string}) {
  const feed=useProfileFeed(supabase,viewerId,profileId);
  return <section className="hc-profile-court-posts" aria-label="HoopFeed posts">
    <header><h2>Posts</h2>{viewerId===profileId&&<Link href="/feed#compose">Create post</Link>}</header>
    {feed.loading?<p role="status">Loading posts…</p>:feed.failed?<button type="button" className="btn" onClick={feed.retry}>Retry posts</button>:<>
      {feed.posts.length===0&&<p className="muted">No visible posts on this page.</p>}
      <div className="hc-profile-court-grid">{withProfilePinsFirst(feed.posts).map(post=>{
        const photo=post.image_urls?.[0]||post.image_url;
        const caption=post.body?.trim()||(photo?"Photo":post.video_url?"Video":"HoopFeed post");
        return <article key={post.id}>
          {photo&&<HoopFeedPrivateMedia postId={post.id} reference={photo} kind="image" alt="HoopFeed photo"/>}
          <Link href={"/feed#post-"+post.id} aria-label={"Open post: "+caption}>{post.is_pinned===true&&<small>Pinned</small>}<span className="hc-profile-court-caption">{caption}</span><small>Open post <span aria-hidden="true">↗</span></small></Link>
        </article>;
      })}</div>
      <div className="hc-profile-court-paging">{feed.isOlder&&<button type="button" className="btn" onClick={feed.latest}>Latest posts</button>}{feed.hasNext&&<button type="button" className="btn" onClick={feed.older}>Older posts</button>}</div>
    </>}
  </section>;
}
