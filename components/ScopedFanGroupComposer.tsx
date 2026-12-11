"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import ScopedFanGroupVideoComposer from "./ScopedFanGroupVideoComposer";
import ScopedFanGroupPhotoComposer from "./ScopedFanGroupPhotoComposer";
import type {GroupMembership} from "../lib/team-hq/scoped-group-membership.mjs";
import {requestScopedSubmission,validSubmissionText} from "../lib/team-hq/scoped-group-submission.mjs";
const submissionEnabled=process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_HISTORY_ACCEPTED==="true"&&process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_SUBMISSION_ACCEPTED==="true";
const makeRequestId=()=>globalThis.crypto.randomUUID();
export default function ScopedFanGroupComposer({membership,postId}:{membership:GroupMembership;postId?:string}){
 const [body,setBody]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[retryLocked,setRetryLocked]=useState(false);
 const pending=useRef<AbortController|null>(null),attempt=useRef<{id:string;body:string}|null>(null);
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
 async function submit(){
  if(!submissionEnabled||!membership.member||pending.current||!validSubmissionText(body))return;
  let item=attempt.current;
  if(!item){try{item={id:makeRequestId(),body};attempt.current=item;setRetryLocked(true);}catch{setMessage("Secure request creation unavailable.");return;}}
  if(item.body!==body)return;
  const c=new AbortController();pending.current=c;setBusy(true);setMessage("");
  try{
   await requestScopedSubmission({enabled:submissionEnabled,membership,kind:postId?"comment":"post",parentPostId:postId??null,requestId:item.id,body:item.body,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},rpc:(name,args,token,signal)=>supabase.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(signal)});
   if(pending.current===c&&!c.signal.aborted){attempt.current=null;setRetryLocked(false);setBody("");setMessage("Submitted for review. Not published.");}
  }catch{if(pending.current===c&&!c.signal.aborted)setMessage("Submission not confirmed. Retry the same draft; do not submit it again separately.");}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 if(!submissionEnabled||!membership.member)return null;

 return <div><h4>{postId?"Write a comment":"Create a post"}</h4><input aria-label={postId?"Comment text":"Post text"} type="text" maxLength={2000} value={body} disabled={busy||retryLocked} onChange={e=>setBody(e.target.value)}/><button type="button" className="btn" disabled={busy||!validSubmissionText(body)} onClick={()=>void submit()}>{busy?"Submitting…":retryLocked?"Retry submission":"Submit for review"}</button><p role="status">{message}</p>{!postId&&<ScopedFanGroupPhotoComposer membership={membership}/>}{!postId && <ScopedFanGroupVideoComposer key={membership.userId + ":" + membership.groupId} membership={membership} />}</div>;
}
