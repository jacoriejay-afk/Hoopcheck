"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {supabase} from "../../lib/supabase";
import {verified,assertCurrentScope} from "../../lib/verified-scope";
import {readSharedFeedPost,readFeedChecks,readFeedSaved,toggleFeedCheck,feedAction} from "../../apps/mobile/src/native/feedClient";
import type {CuratedNativeReel} from "../../apps/mobile/src/native/nativeReelCatalog";
type State={mine:boolean;count:number;saved:boolean};
export default function WebReelEngagement({owner,reel,canWrite,canBrowse,onShare}:{owner:string;reel:CuratedNativeReel;canWrite:boolean;canBrowse:boolean;onShare:()=>void}){
 const [state,setState]=useState<State|null>(null),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 const live=useRef(false),lock=useRef(false),write=useRef(canWrite);
 useEffect(()=>{write.current=canWrite;},[canWrite]);
 const current=()=>live.current&&!document.hidden&&Date.now()<reel.source.expiresAt-90000;
 async function verify(){
  if(!current())throw Error("Reel unavailable.");
  const scope=await verified();if(!scope||scope.owner!==owner||!current())throw Error("Account changed.");
  // readSharedFeedPost already queries approved rows under caller RLS.
  const post=await readSharedFeedPost(supabase,owner,reel.id);
  if(!post||post.id!==reel.id||post.author_id!==reel.authorId||post.expires_at!==null||post.shared_post_id!==null||post.post_kind==="story"||!post.video_url)throw Error("Source unavailable.");
  await assertCurrentScope(scope);if(!current())throw Error("Reel unavailable.");return scope;
 }
 async function read(){
  await verify();const [checks,saved]=await Promise.all([readFeedChecks(supabase,[reel.id],owner),readFeedSaved(supabase,owner,[reel.id])]);await verify();
  const row=checks.find(r=>r.post_id===reel.id);if(!row)throw Error("Checks unavailable.");
  return {mine:row.checked_by_me,count:row.checks_count,saved:saved.includes(reel.id)};
 }
 useEffect(()=>{
  live.current=true;let valid=true;setState(null);setMessage("");
  void read().then(value=>{if(valid&&current())setState(value);}).catch(()=>{if(valid&&current())setMessage("Engagement unavailable. Retry.");});
  const invalidate=()=>{live.current=false;setState(null);};
  const auth=supabase.auth.onAuthStateChange(event=>{if(event!=="INITIAL_SESSION")invalidate();});
  const visibility=()=>{if(document.hidden)invalidate();};document.addEventListener("visibilitychange",visibility);
  return()=>{valid=false;live.current=false;auth.data.subscription.unsubscribe();document.removeEventListener("visibilitychange",visibility);};
  // Parent keys active Reel by source grant.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[owner,reel.id,reel.source.expiresAt,revision]);
 async function change(kind:"check"|"save"){
  if(lock.current||!state||!write.current||!current())return;
  lock.current=true;setBusy(true);setMessage("");
  try{const scope=await verify();if(!write.current||!current())throw Error("Access changed.");
   if(kind==="check")await toggleFeedCheck(supabase,owner,reel.id,state.mine);
   else await feedAction(window.location.origin,scope.bearer.slice(7),"bookmark",reel.id,!state.saved);
   const next=await read();if(current())setState(next);
  }catch{if(current()){setState(null);setMessage("Action not confirmed. Retry to refresh.");}}
  finally{lock.current=false;if(live.current)setBusy(false);}
 }
 return <div className="hc-reel-engagement">
  <button type="button" aria-label={state?.mine?"Remove Check":"Check Reel"} aria-pressed={state?.mine===true} disabled={!state||!canWrite||busy} onClick={()=>void change("check")}>↑ {state?.count??"—"}</button>
  <Link href={"/feed#post-"+reel.id}>Comments</Link>
  <button type="button" onClick={()=>{if(current())onShare();}}>Share</button>
  <button type="button" aria-pressed={state?.saved===true} disabled={!state||!canWrite||busy} onClick={()=>void change("save")}>{state?.saved?"Saved":"Save"}</button>
  {canBrowse&&reel.creator?.player?<Link href={"/players/"+reel.authorId}>Profile</Link>:null}
  {message?<button type="button" disabled={busy} onClick={()=>setRevision(v=>v+1)}>{message}</button>:null}
 </div>;
}
