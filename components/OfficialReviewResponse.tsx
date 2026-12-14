"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import {useAuthState} from "./AuthProvider";

import {requestStaff} from "../lib/team-hq/staff-client.mjs";

type ResponseRow = { id:string; body:string; created_at:string };

type Props={reviewId:string;entityType:"team"|"coach";entityId:string;entityName:string;directory?:"men"|"women"};
export default function OfficialReviewResponse(props:Props){
 const {userId}=useAuthState();
 if(props.entityType==="team" && process.env.NEXT_PUBLIC_TEAM_HQ_SCOPED_STAFF_ACCEPTED==="true" && process.env.NEXT_PUBLIC_TEAM_HQ_REPLIES_ACCEPTED==="true") {
   return userId?<PendingReply key={[userId,props.directory,props.entityId,props.reviewId].join("/")} {...props} owner={userId}/>:null;
 }
 if(props.directory==="women")return null;
 if(process.env.NEXT_PUBLIC_TEAM_HQ_CAPABILITIES_ACCEPTED!=="true"||!userId)return null;
 return <ResponsePanel key={userId+":"+props.reviewId} {...props} owner={userId}/>;
}
function PendingReply({reviewId,entityId,directory="men",owner}:Props&{owner:string}){
 const [body,setBody]=useState(""),[open,setOpen]=useState(false),[sent,setSent]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>pending.current?.abort(),[]);
 async function submit(){
   if(!body.trim()||pending.current||sent)return;
   const c=new AbortController();pending.current=c;setBusy(true);setMessage("");
   try{
     await requestStaff({enabled:true,scoped:true,ownerId:owner,signal:c.signal,operation:{action:"reply_submit",clubId:entityId,directory,reviewId,body:body.trim()},
       getSession:async()=>{const {data:{session},error}=await supabase.auth.getSession();return !error&&session?{userId:session.user.id,token:session.access_token}:null;},
       rpc:(_op,token,signal)=>supabase.rpc("team_hq_scoped_reply",{p_directory:directory,p_club:entityId,p_review:reviewId,p_body:body.trim()}).setHeader("Authorization","Bearer "+token).abortSignal(signal)});
     if(!c.signal.aborted){setSent(true);setBody("");setMessage("Official reply submitted for moderation.");}
   }catch{if(!c.signal.aborted)setMessage("Submission could not be confirmed. Refresh this review before retrying.");}
   finally{pending.current=null;if(!c.signal.aborted)setBusy(false);}
 }
 return <div className="hc-official-response-action">
 {!open&&<button type="button" className="btn" onClick={()=>setOpen(true)}>Reply as club staff</button>}
 {open&&!sent&&<div className="hc-official-response-form"><label>Official review reply<textarea disabled={busy} maxLength={2000} value={body} onChange={e=>setBody(e.target.value)}/></label>
 <button type="button" className="btn" disabled={busy||!body.trim()} onClick={()=>void submit()}>Submit for moderation</button>
 <button type="button" disabled={busy} onClick={()=>{setOpen(false);setMessage("");setBody("");}}>Cancel</button></div>}
 {message&&<p role="status">{message}</p>}</div>;
}
function ResponsePanel({reviewId,entityType,entityId,entityName,owner}:Props&{owner:string}) {
/*
*/
  const [response,setResponse] = useState<ResponseRow|null>(null);
  const [canRespond,setCanRespond] = useState(false);
  const [draft,setDraft] = useState("");
  const [open,setOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");

  useEffect(()=>{
    let active=true;
    void (async()=>{
      const {data:existing}=await supabase.from("review_official_responses").select("id,body,created_at").eq("review_id",reviewId).maybeSingle();
      if(active&&existing)setResponse(existing as ResponseRow);
      const {data:{session}}=await supabase.auth.getSession();
      if(session?.user.id!==owner||existing)return;
      const {data:claim,error}=await supabase.rpc("team_hq_can_respond",{p_type:entityType,p_entity:entityId}).setHeader("Authorization","Bearer "+session.access_token);
      if(active)setCanRespond(!error&&claim===true);
    })();
    return ()=>{active=false;};
  },[reviewId,entityId,entityType,owner]);

  async function submit() {
    const body=draft.trim();
    if(!body||body.length>2000||busy)return;
    setBusy(true);setMessage("");
    const {data:{session}}=await supabase.auth.getSession();
    if(session?.user.id!==owner){setMessage("Sign in with the approved organization account to respond.");setBusy(false);return;}
    const {data,error}=await supabase.from("review_official_responses").insert({
      review_id:reviewId,entity_type:entityType,entity_id:entityId,responder_id:session.user.id,body
    }).setHeader("Authorization","Bearer "+session.access_token).select("id,body,created_at").single();
    if(error)setMessage(error.code==="23505"?"An official response has already been posted under this review.":"Unable to post the official response. Please try again.");
    else {setResponse(data as ResponseRow);setDraft("");setOpen(false);}
    setBusy(false);
  }

  if(response)return <aside className="hc-official-response"><div className="hc-official-response__label"><span className="hc-official-response__crest">{entityName.split(/\s+/).slice(0,2).map(part=>part[0]).join("").toUpperCase()}</span><span><strong>Official response</strong><small>{entityName} · {new Date(response.created_at).toLocaleDateString()}</small></span></div><p>{response.body}</p></aside>;
  if(!canRespond)return null;
  return <div className="hc-official-response-action"><button type="button" onClick={()=>setOpen(value=>!value)}>{open?"Cancel":"Post official response"}</button>{open&&<div className="hc-official-response-form"><label>Official response<textarea value={draft} onChange={event=>setDraft(event.target.value)} maxLength={2000} rows={4} placeholder="Respond professionally to the player's review…"/></label><small>One response per review. Responses cannot edit or hide player reviews.</small>{message&&<p role="status">{message}</p>}<button type="button" className="btn" disabled={busy||!draft.trim()} onClick={()=>void submit()}>{busy?"Posting…":"Publish Official Response"}</button></div>}</div>;
}
