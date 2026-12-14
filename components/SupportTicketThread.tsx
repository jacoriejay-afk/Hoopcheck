"use client";

import {useCallback,useEffect,useRef,useState} from "react";
import {readWithDeadline} from "../apps/mobile/src/native/readDeadline";
import {createSupportSessionScope} from "../lib/support-session-scope";
import {checkSupportResponse,parseSupportThread,sendSupportResponse,supportMessageLimit,supportResponseLimit,validSupportResponse,type SupportResponse} from "../lib/support-ticket-messages";
import {supabase} from "../lib/supabase";

const fields="id,ticket_id,author_id,body,created_at";
type Props={ticketId:string;requesterId:string;staff?:boolean;scope:ReturnType<typeof createSupportSessionScope>};
export default function SupportTicketThread({ticketId,requesterId,staff=false,scope}:Props){
 const [thread,setThread]=useState<ReturnType<typeof parseSupportThread>|null>(null);
 const [body,setBody]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const mounted=useRef(false),request=useRef<AbortController|null>(null),pending=useRef<SupportResponse|null>(null);
 const openScope=useCallback(async(signal:AbortSignal)=>{
  const before=await readWithDeadline(()=>supabase.auth.getSession()),session=before.data.session;
  if(signal.aborted||!mounted.current||before.error||!session||!scope.matches(session.user.id)||!staff&&session.user.id!==requesterId)throw Error("Support session changed");
  const owner=session.user.id,token=session.access_token,bearer="Bearer "+token;
  const verify=async()=>{
    const after=await readWithDeadline(()=>supabase.auth.getSession());
    if(signal.aborted||!mounted.current||after.error||!scope.matches(after.data.session?.user.id)||after.data.session?.user.id!==owner||after.data.session.access_token!==token)throw Error("Support session changed");
  };
  if(staff){
    const role=await readWithDeadline(()=>supabase.rpc("is_current_user_admin_or_moderator").setHeader("Authorization",bearer).abortSignal(signal));
    if(role.error||role.data!==true)throw Error("Staff access required");
  }
  await verify();
  return {owner,verify,bearer};
 },[scope,staff,requesterId]);
 const run=useCallback(async(action:"load"|"send"|"receipt",text="")=>{
  if(!mounted.current||!scope.active||request.current||(action!=="load"&&!staff))return;
  const controller=new AbortController();
  request.current=controller;setBusy(true);setMessage("");
  const active=()=>mounted.current&&scope.active&&request.current===controller&&!controller.signal.aborted;
  let submitted=false;
  try{
   const {owner,verify,bearer}=await openScope(controller.signal);
   const list=async()=>{
    const result=await readWithDeadline(()=>supabase.from("support_ticket_messages").select(fields).eq("ticket_id",ticketId)
     .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(supportMessageLimit+1)
     .setHeader("Authorization",bearer).abortSignal(controller.signal));
    await verify();
    if(result.error)throw Error("Support responses unavailable");
    const rows=parseSupportThread(result.data,ticketId);
    if(active())setThread(rows);
   };
   if(action==="load"){await list();return;}
   const transport={
    verify,
    insert:async(attempt:SupportResponse)=>{
     const insertController=new AbortController();
     const cancelInsert=()=>insertController.abort();
     controller.signal.addEventListener("abort",cancelInsert,{once:true});
     if(controller.signal.aborted)cancelInsert();
     const deadline=setTimeout(cancelInsert,10000);
     try{
      return await supabase.from("support_ticket_messages").insert(attempt)
       .select(fields).setHeader("Authorization",bearer).abortSignal(insertController.signal).single();
     }finally{
      clearTimeout(deadline);
      controller.signal.removeEventListener("abort",cancelInsert);
     }
    },
    readExact:(id:string,ticket:string,author:string)=>readWithDeadline(()=>supabase.from("support_ticket_messages").select(fields)
      .eq("id",id).eq("ticket_id",ticket).eq("author_id",author).setHeader("Authorization",bearer).abortSignal(controller.signal).maybeSingle()),
   };
   if(action==="send"){
    const content=text.trim();
    if(!validSupportResponse(content))throw Error("Invalid response");
    const previous=pending.current;
    const attempt=previous?.ticket_id===ticketId&&previous.author_id===owner&&previous.body===content?previous:
      {id:crypto.randomUUID(),ticket_id:ticketId,author_id:owner,body:content};
    pending.current=attempt;
    submitted=true;
    await sendSupportResponse(attempt,transport);
   }else{
    const attempt=pending.current;
    if(!attempt||attempt.ticket_id!==ticketId||attempt.author_id!==owner)throw Error("Missing response receipt");
    const receipt=await checkSupportResponse(attempt,transport);
    if(!receipt){
     if(active()){setUncertain(false);setMessage("No response found. You can retry with the same draft.");}
     return;
    }
   }
   if(!active())return;
   pending.current=null;setUncertain(false);setBody("");
   try{await list();if(active())setMessage("Response saved on this ticket.");}
   catch{if(active())setMessage("Response saved. Refresh responses to see it.");}
  }catch{
   if(!active())return;
   if(submitted)setUncertain(true);
   setMessage(action==="load"?"Could not load private responses. Refresh to try again.":submitted||action==="receipt"?
     "Response not confirmed. Check its status before retrying.":"Response unavailable. Verify your staff access and try again.");
  }finally{if(request.current===controller){request.current=null;if(mounted.current&&scope.active)setBusy(false);}}
 },[openScope,scope,staff,ticketId]);
 useEffect(()=>{
  mounted.current=true;void run("load");
  return()=>{mounted.current=false;request.current?.abort();request.current=null;pending.current=null;};
 },[run]);
 if(!scope.active)return null;
 return <section aria-label="Private ticket responses" style={{display:"grid",gap:8,minWidth:0,marginBlock:12}}>
   <button type="button" className="btn" disabled={busy} onClick={()=>void run("load")}>Refresh responses</button>
   {thread?.older?<p className="muted">Showing the latest {supportMessageLimit} responses.</p>:null}
   {thread?.messages.length===0?<p className="muted">No responses on this ticket.</p>:null}
   {thread?.messages.map(row=><article key={row.id} style={{minWidth:0,borderBlockEnd:"1px solid currentColor"}}>
     <strong>{row.author_id===requesterId?"Requester":"HoopCheck staff"}</strong>
     <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{row.body}</p>
     <small>{new Date(row.created_at).toLocaleString()}</small>
   </article>)}
   {staff?<div className="signup-form">
     <label>Private staff response<textarea maxLength={supportResponseLimit} rows={3} value={body} disabled={busy||uncertain} onChange={event=>setBody(event.target.value)}/></label>
     {uncertain?<button className="btn" type="button" disabled={busy} onClick={()=>void run("receipt")}>Check response status</button>:
      <button className="btn dark" type="button" disabled={busy||!validSupportResponse(body)} onClick={()=>void run("send",body)}>Send private response</button>}
   </div>:null}
   {busy?<p role="status">Checking responses…</p>:null}
   {message?<p role="status">{message}</p>:null}
 </section>;
}
