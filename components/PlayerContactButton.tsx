"use client";
import { getEffectiveMembership } from "../lib/billing/client-membership";


import Link from "next/link"; // Used by compact sign-in and upgrade actions.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { sessionIdOf } from "../lib/auth/mfa-core";
import { getHoopCheckEntitlements } from "../lib/membership-tier";

type ContactScope = {owner:string;sessionId:string;playerId:string;generation:number};
type RequestRow = { id:string; requester_id:string; player_id:string; message:string|null; status:string; created_at:string; };
type MessageRow = { id:string; request_id:string; sender_id:string; body:string; created_at:string; };

export default function PlayerContactButton({ playerId, compact = false }: { playerId:string; compact?: boolean }) {
  const [userId,setUserId]=useState("");
  const [accountType,setAccountType]=useState("");
  const [canAsk,setCanAsk]=useState(false);
  const [request,setRequest]=useState<RequestRow|null>(null);
  const [message,setMessage]=useState("");
  const [draft,setDraft]=useState("");
  const [busy,setBusy]=useState(false);
  const [info,setInfo]=useState("");
  const [messages,setMessages]=useState<MessageRow[]>([]);

  const generation=useRef(0);
  const bound=useRef<ContactScope|null>(null);
  const requestMutation=useRef<ContactScope|null>(null);
  const [displayScope,setDisplayScope]=useState<ContactScope|null>(null);

  function owns(scope:ContactScope) {
    return bound.current===scope&&generation.current===scope.generation&&scope.playerId===playerId;
  }
  async function currentToken(scope:ContactScope,verifyUser=false) {
    if(!owns(scope))throw Error("Your session changed. Sign in again.");
    const {data:{session},error}=await supabase.auth.getSession();
    const token=session?.access_token;
    if(error||!session||!token||session.user.id!==scope.owner||sessionIdOf(token)!==scope.sessionId||!owns(scope))
      throw Error("Your session changed. Sign in again.");
    if(verifyUser){
      const {data,error:authError}=await supabase.auth.getUser(token);
      if(authError||data.user?.id!==scope.owner||!owns(scope))throw Error("Your session changed. Sign in again.");
    }
    return token;
  }
  function clearPrivateView(){
    generation.current++;
    bound.current=null;requestMutation.current=null;
    setDisplayScope(null);setUserId("");setAccountType("");setCanAsk(false);
    setRequest(null);setMessages([]);setMessage("");setDraft("");setInfo("");setBusy(false);
  }
  async function load(scope:ContactScope){
    try{
      const token=await currentToken(scope);
      const bearer="Bearer "+token;
      const [profileResult,subscriptionResult,requestResult]=await Promise.all([
        supabase.from("profiles").select("account_type").eq("id",scope.owner).setHeader("Authorization",bearer).maybeSingle(),
        getEffectiveMembership(scope.owner),
        supabase.from("player_contact_requests").select("id,requester_id,player_id,message,status,created_at")
          .or("requester_id.eq."+scope.owner+",player_id.eq."+scope.owner)
          .eq("player_id",scope.playerId).setHeader("Authorization",bearer).maybeSingle()
      ]);
      if(!owns(scope)||profileResult.error||requestResult.error)return;
      const r=requestResult.data as RequestRow|null;
      if(r&&(!r.id||r.player_id!==scope.playerId||(r.requester_id!==scope.owner&&r.player_id!==scope.owner)))return;
      let history:MessageRow[]=[];
      if(r?.status==="accepted"){
        const {data,error}=await supabase.from("player_contact_messages").select("id,request_id,sender_id,body,created_at")
          .eq("request_id",r.id).setHeader("Authorization",bearer).order("created_at",{ascending:true});
        if(error)return;
        history=((data||[]) as MessageRow[]).filter(item=>item.request_id===r.id);
      }
      await currentToken(scope);
      if(!owns(scope))return;
      setUserId(scope.owner);setAccountType(profileResult.data?.account_type||"");
      setCanAsk(getHoopCheckEntitlements({
        accountType: profileResult.data?.account_type,subscription: subscriptionResult.data,
      }).canUseAskPlayer);
      setRequest(r);setMessages(history);setDisplayScope(scope);
    }catch{ /* A failed or outdated load leaves the new view empty. */ }
  }
  useLayoutEffect(()=>{
    let live=true;
    let task:ReturnType<typeof setTimeout>|undefined;
    clearPrivateView();
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(!live)return;
      const stable=event!=="SIGNED_OUT"&&session?.access_token?sessionIdOf(session.access_token):null;
      const owner=stable?session?.user.id:null;
      const previous=bound.current;
      // Token refresh does not clear same-account drafts for the same Auth session.
      if(previous&&previous.owner===owner&&previous.sessionId===stable&&previous.playerId===playerId)return;
      clearTimeout(task);clearPrivateView();
      if(!owner||!stable)return;
      const scope={owner,sessionId:stable,playerId,generation:generation.current};
      bound.current=scope;
      // Leave the Auth event callback before any Supabase async method.
      task=setTimeout(()=>{if(live&&owns(scope))void load(scope);},0);
    });
    return()=>{
      live=false;clearTimeout(task);generation.current++;bound.current=null;requestMutation.current=null;
      subscription.unsubscribe();
    };
  },[playerId]);

  useEffect(()=>{
    if(!displayScope||!owns(displayScope)||!request?.id||request.status!=="accepted")return;
    const scope=displayScope,id=request.id,requester=request.requester_id,recipient=request.player_id;
    const channel=supabase.channel("hoopchat-"+id)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"player_contact_messages",filter:"request_id=eq."+id},payload=>{
        const next=payload.new as MessageRow;
        if(!owns(scope)||!next||next.request_id!==id||(next.sender_id!==requester&&next.sender_id!==recipient))return;
        setMessages(current=>!owns(scope)||current.some(row=>row.id===next.id)?current:[...current,next]);
      })
      .subscribe();
    return()=>{void supabase.removeChannel(channel);};
  },[displayScope,request?.id,request?.status,playerId]);

  async function mutate(scope:ContactScope,run:(bearer:string)=>Promise<()=>void>){
    if(!owns(scope)||requestMutation.current)return;
    requestMutation.current=scope;setBusy(true);setInfo("");
    try{
      const token=await currentToken(scope,true);
      if(!owns(scope))return;
      const commit=await run("Bearer "+token);
      await currentToken(scope);
      if(owns(scope))commit();
    }catch(error){
      if(owns(scope))setInfo(error instanceof Error?error.message:"The change could not be confirmed.");
    }finally{
      if(requestMutation.current===scope){
        requestMutation.current=null;
        if(owns(scope))setBusy(false);
      }
    }
  }
  async function sendRequest(){
    if(!displayScope||!owns(displayScope))return;
    const scope=displayScope;
    if(!canAsk||request?.status==="pending"||request?.status==="accepted"||scope.playerId===scope.owner)return;
    await mutate(scope,async bearer=>{
      const {data:row,error}=await supabase.from("player_contact_requests")
        .insert({requester_id:scope.owner,player_id:scope.playerId,message:message.trim()||null})
        .select("id,requester_id,player_id,message,status,created_at").setHeader("Authorization",bearer).single();
      if(error||!row?.id||row.requester_id!==scope.owner||row.player_id!==scope.playerId||row.status!=="pending")
        throw Error("The request could not be confirmed. Reload before trying again.");
      return ()=>{setRequest(row as RequestRow);setInfo("Contact request sent. The player must accept before you can message them.");};
    });
  }

  async function respond(status:"accepted"|"rejected"){
    if(!displayScope||!owns(displayScope)||!request?.id||request.player_id!==displayScope.owner||request.status!=="pending")return;
    const scope=displayScope,id=request.id,requester=request.requester_id;
    await mutate(scope,async bearer=>{
      const {data:row,error}=await supabase.from("player_contact_requests")
        .update({status,responded_at:new Date().toISOString()})
        .eq("id",id).eq("player_id",scope.owner).eq("status","pending")
        .select("id,requester_id,player_id,message,status,created_at").setHeader("Authorization",bearer).maybeSingle();
      if(error||row?.id!==id||row?.requester_id!==requester||row?.player_id!==scope.owner||row?.status!==status)
        throw Error("The response could not be confirmed. Reload before trying again.");
      return ()=>{
        setRequest(row as RequestRow);
        setInfo(status==="accepted"?"Request accepted. You can now message this contact.":"Request declined.");
      };
    });
  }

  async function sendMessage(){
    if(!displayScope||!owns(displayScope)||!request?.id||request.status!=="accepted"||
        (request.requester_id!==displayScope.owner&&request.player_id!==displayScope.owner)||!draft.trim())return;
    const scope=displayScope,id=request.id,body=draft.trim();
    await mutate(scope,async bearer=>{
      const {error}=await supabase.from("player_contact_messages")
        .insert({request_id:id,sender_id:scope.owner,body}).setHeader("Authorization",bearer);
      if(error)throw Error("The message could not be confirmed. Reload before trying again.");
      if(!owns(scope))return ()=>{};
      const {data,error:historyError}=await supabase.from("player_contact_messages")
        .select("id,request_id,sender_id,body,created_at").eq("request_id",id)
        .setHeader("Authorization",bearer).order("created_at",{ascending:true});
      if(historyError)throw Error("Message history could not be refreshed. Reload before trying again.");
      return ()=>{setMessages(((data||[]) as MessageRow[]).filter(item=>item.request_id===id));setDraft("");};
    });
  }

  if(!displayScope||displayScope.playerId!==playerId){
    return compact?<Link href="/login" className="btn">Sign in to Add</Link>:null;
  }

  if (compact) {
    if (!userId) {
      return <Link href="/login" className="btn">Sign in to Add</Link>;
    }
    if (request?.status === "accepted") {
      return <span className="contact-gate hc-contact-request-gate" style={{ display: "inline-flex", alignItems: "center", margin: 0, padding: "8px 12px" }}><strong>Connected</strong></span>;
    }
    if (request?.status === "pending" && request.requester_id === userId) {
      return <span className="contact-gate hc-contact-request-gate" style={{ display: "inline-flex", alignItems: "center", margin: 0, padding: "8px 12px" }}><strong>Pending</strong></span>;
    }
    if (request?.status === "pending" && request.player_id === userId) {
      return <span className="contact-gate hc-contact-request-gate" style={{ display: "inline-flex", alignItems: "center", margin: 0, padding: "8px 12px" }}><strong>Request waiting</strong></span>;
    }
    if (accountType === "player" && !canAsk) {
      return <Link href="/membership" className="btn">Upgrade to Add</Link>;
    }
    if ((accountType === "player" || accountType === "scout" || accountType === "agent") && canAsk) {
      return <button className="btn" onClick={() => void sendRequest()} disabled={busy}>{busy ? "Adding..." : "Add Player"}</button>;
    }
    return null;
  }

  if(accountType==="player" && request?.player_id===userId && request.status==="pending"){
    return <div className="contact-box hc-contact-request-card"><span className="card-kicker">PLAYER REQUEST</span><h3>Another Pro/Premium player wants to connect</h3><p className="muted">{request.message||"A player wants access to your profile and HoopFeed connection."}</p><div className="actions"><button className="btn" onClick={()=>void respond("accepted")} disabled={busy}>Accept</button><button className="btn dark" onClick={()=>void respond("rejected")} disabled={busy}>Decline</button></div>{info&&<p className="muted">{info}</p>}</div>;
  }
  if(accountType==="player" && request?.requester_id===userId && request.status==="pending"){
    return <div className="contact-gate hc-contact-request-gate"><strong>Player request pending</strong><p className="muted">The player must accept before HoopChat messaging opens.</p></div>;
  }
  if(accountType==="player" && request?.status==="accepted"){
    return <div className="contact-box hc-contact-request-card"><span className="card-kicker">HOOPCHAT</span><h3>Connected player</h3><div className="contact-messages">{messages.map(m=><div key={m.id} className={m.sender_id===userId?"contact-message mine":"contact-message"}>{m.body}<small>{new Date(m.created_at).toLocaleString()}</small></div>)}</div><textarea value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Write a message..." rows={3}/><button className="btn" onClick={()=>void sendMessage()} disabled={busy||!draft.trim()}>{busy?"Sending...":"Send Message"}</button></div>;
  }
  if(accountType==="player" && !request){
    if(!canAsk)return <div className="contact-gate hc-contact-request-gate"><strong>Pro/Premium Player feature</strong><p className="muted">Upgrade to Pro or Premium to send a player request.</p></div>;
    return <div className="contact-box hc-contact-request-card"><span className="card-kicker">PLAYER CONNECTION</span><h3>Request player access</h3><p className="muted">Send a request to connect. The player must accept before HoopChat messaging opens.</p><textarea value={message} onChange={e=>setMessage(e.target.value)} placeholder="Introduce yourself..." rows={3}/><button className="btn" onClick={()=>void sendRequest()} disabled={busy}>{busy?"Sending...":"Send Player Request"}</button>{info&&<p className="muted">{info}</p>}</div>;
  }

  if(accountType==="scout" || accountType==="agent"){
    if(!canAsk)return <div className="contact-gate hc-contact-request-gate"><strong>Pro/Premium Scout/Agent feature</strong><p className="muted">Upgrade to Pro or Premium to request contact with professional players. Players control whether requests are accepted.</p></div>;
    if(request?.status==="accepted")return <div className="contact-box hc-contact-request-card"><span className="card-kicker">CONTACT ACCEPTED</span><h3>You can now get in touch</h3><div className="contact-messages">{messages.map(m=><div key={m.id} className={m.sender_id===userId?"contact-message mine":"contact-message"}>{m.body}<small>{new Date(m.created_at).toLocaleString()}</small></div>)}</div><textarea value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Write a message to the player..." rows={3}/><button className="btn" onClick={()=>void sendMessage()} disabled={busy||!draft.trim()}>{busy?"Sending...":"Send Message"}</button>{info&&<p className="muted">{info}</p>}</div>;
    if(request?.status==="pending")return <div className="contact-gate hc-contact-request-gate"><strong>Contact request pending</strong><p className="muted">The player will decide whether to accept your request.</p></div>;
    if(request?.status==="rejected")return <div className="contact-gate hc-contact-request-gate"><strong>Request declined</strong><p className="muted">This player declined the contact request.</p></div>;
    return <div className="contact-box hc-contact-request-card"><span className="card-kicker">PREMIUM SCOUT / AGENT</span><h3>Get in touch with this player</h3><p className="muted">Send a request. The player must accept before either side can message.</p><textarea value={message} onChange={e=>setMessage(e.target.value)} placeholder="Introduce yourself and explain the opportunity..." rows={3}/><button className="btn" onClick={()=>void sendRequest()} disabled={busy}>{busy?"Sending...":"Request Contact"}</button>{info&&<p className="muted">{info}</p>}</div>;
  }

  return null;
}
