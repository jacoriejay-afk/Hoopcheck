"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {verified,assertCurrentScope} from "../lib/verified-scope";
import {awaitAbortable} from "../apps/mobile/src/native/awaitAbortable";
import {groupModeration,type PendingGroupPost,type GroupModerationAction} from "../apps/mobile/src/native/groupModeration";

export default function HoopGroupsOwnerModeration({userId,spaceId,isOwner}:{userId:string;spaceId:string;isOwner:boolean}){
 return isOwner&&userId&&spaceId?<ScopedQueue key={userId+":"+spaceId} userId={userId} spaceId={spaceId}/>:null;
}
function ScopedQueue({userId,spaceId}:{userId:string;spaceId:string}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false);
 const [posts,setPosts]=useState<PendingGroupPost[]>([]),[feedback,setFeedback]=useState("");
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>{
  const clear=()=>{pending.current?.abort();pending.current=null;setPosts([]);setLoaded(false);setFeedback("");setBusy(false);};
  const {data}=supabase.auth.onAuthStateChange(event=>{if(event!=="INITIAL_SESSION"){clear();setOpen(false);}});
  return()=>{data.subscription.unsubscribe();pending.current?.abort();pending.current=null;};
 },[userId,spaceId]);
 async function run(action?:GroupModerationAction){
  if(pending.current||action&&!posts.some(post=>post.id===action.id))return;
  const c=new AbortController();pending.current=c;const active=()=>pending.current===c&&!c.signal.aborted;
  setBusy(true);setFeedback("");
  const timer=setTimeout(()=>c.abort(),20000);
  const bound=<T,>(task:()=>PromiseLike<T>)=>awaitAbortable(task,c.signal,"Moderation could not be verified. Refresh the queue.");
  try{
   const scope=await bound(()=>verified());if(!scope||scope.owner!==userId||!active())throw Error("Sign in as the group owner.");
   const next=await groupModeration(window.location.origin,scope.bearer.slice(7),spaceId,action,fetch,c.signal);
   await bound(()=>assertCurrentScope(scope));if(!active())return;
   if(action){setPosts([]);setLoaded(false);setFeedback("Moderation action confirmed. Refresh for the next pending messages.");}
   else{setPosts(next);setLoaded(true);}
  }catch(error){if(pending.current===c){setPosts([]);setLoaded(false);setFeedback(error instanceof Error?error.message:"Moderation unavailable.");}}
  finally{clearTimeout(timer);if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 function toggle(){if(open){pending.current?.abort();pending.current=null;setPosts([]);setLoaded(false);setBusy(false);setFeedback("");setOpen(false);}else{setOpen(true);void run();}}
 return <section className="hc-hoopgroups-owner-queue">
  <button type="button" className="hc-hoopgroups-queue-toggle" aria-expanded={open} onClick={toggle}>Review pending posts</button>
  {open&&<div className="hc-hoopgroups-queue-panel">
   <div><strong>Group moderation</strong><button type="button" disabled={busy} onClick={()=>void run()}>Refresh queue</button></div>
   <p>Posts require review before other members can read them. Only approve or reject posts in groups you own. HoopCheck moderators retain oversight.</p>
   {busy&&<p role="status">Checking moderation queue…</p>}
   {posts.map(post=><article key={post.id}><p>{post.body}</p>{post.created_at&&<small>{new Date(post.created_at).toLocaleString()}</small>}<div><button type="button" disabled={busy} onClick={()=>void run({id:post.id,status:"approved"})}>Approve</button><button type="button" disabled={busy} onClick={()=>void run({id:post.id,status:"rejected"})}>Reject</button></div></article>)}
   {loaded&&!posts.length&&<p>No posts awaiting review in this group.</p>}
   {feedback&&<p role="status">{feedback}</p>}
  </div>}
 </section>;
}
