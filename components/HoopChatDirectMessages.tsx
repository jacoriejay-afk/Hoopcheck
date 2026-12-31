"use client";
import {MemberBadge} from "./MemberBadge";
import {PublicPremiumBadge} from "./PremiumBadgeCase";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import Link from "next/link";
import {useRouter,useSearchParams} from "next/navigation";
import {supabase} from "../lib/supabase";
import {dmId,dmLinkParts} from "../lib/hoopchat/dm1-contract";
import {useDmArchive} from "../lib/hoopchat/use-dm-archive";
import {useDirectMessages} from "../lib/hoopchat/use-direct-messages";
import type {DmMediaAttachment} from "../lib/hoopchat/dm1-contract";
import {DmMediaComposer,DmMediaViewer,DmMessageMedia,useDmTypingPresence,type DmMediaItem} from "./HoopChatDmMedia";

const webDmRequestsEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_DM_REQUESTS_ENABLED==="true";
const webDmMediaEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_DM_MEDIA_ENABLED==="true";
const webDmMediaVideoEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_DM_MEDIA_VIDEO_ENABLED==="true";
export const webBasicDmEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_BASIC_DM_ENABLED==="true";
export function HoopChatMessageLink({peer}:{peer:string}){
 if(!webBasicDmEnabled||!dmId(peer))return null;
 return <Link href={"/messages?dm=1&peer="+peer} className="btn">Message</Link>;
}
export function HoopChatDirectSurface({legacyChildren}:{legacyChildren:ReactNode}){
 const params=useSearchParams();
 if(!webBasicDmEnabled)return legacyChildren;
 if(params.get("dm")!=="1")return <><Link className="btn" href="/messages?dm=1">Direct Messages</Link>{legacyChildren}</>;
 return <WebDirectMessages peer={params.get("peer")??undefined}/>;
}
function WebDirectMessages({peer}:{peer?:string}){
 const [owner,setOwner]=useState<string|null>(null),[ready,setReady]=useState(false),[online,setOnline]=useState(true);
 useEffect(()=>{
  let live=true;
  const network=()=>setOnline(navigator.onLine);
  network();
  window.addEventListener("online",network);window.addEventListener("offline",network);
  const {data}=supabase.auth.onAuthStateChange((_event,session)=>{
    if(live){setOwner(session?.user.id??null);setReady(true);}
  });
  return ()=>{live=false;data.subscription.unsubscribe();window.removeEventListener("online",network);window.removeEventListener("offline",network);};
 },[]);
 if(!owner)return <p role="status">{ready?"Sign in to use Direct Messages.":"Checking your account…"}</p>;
 return <DirectInbox key={owner} owner={owner} online={online} peer={peer}/>;
}
function DirectInbox({owner,online,peer}:{owner:string;online:boolean;peer?:string}){
 const router=useRouter(),legacy=useCallback((id:string)=>router.replace("/messages?thread="+id),[router]);
 const [visible,setVisible]=useState(true);
 useEffect(()=>{
  const update=()=>setVisible(document.visibilityState==="visible");
  update();document.addEventListener("visibilitychange",update);
  return()=>document.removeEventListener("visibilitychange",update);
 },[]);
 const dm=useDirectMessages({client:supabase,owner,online,active:!webDmRequestsEnabled||visible,requestsEnabled:webDmRequestsEnabled,makeId:()=>crypto.randomUUID(),legacy});
 const [safety,setSafety]=useState<"report"|"block"|null>(null),[reason,setReason]=useState(""),[notice,setNotice]=useState("");
 const typing=useDmTypingPresence({client:supabase,owner,threadId:dm.selected,active:online&&visible});
 const [viewer,setViewer]=useState<{items:DmMediaItem[];index:number}|null>(null);
 const conversationMedia=useMemo(()=>dm.rows.flatMap(message=>(message.attachments??[]).filter(a=>a.kind!=="voice").map(attachment=>({messageId:message.id,attachment}))), [dm.rows]);
 const openPeer=useRef<string|null>(null);
 const begin=dm.begin;
 useEffect(()=>{
  if(!online||(webDmRequestsEnabled&&!visible)||!dmId(peer)||peer===owner||openPeer.current===peer)return;
  openPeer.current=peer;void begin(peer);
 },[begin,online,owner,peer,visible]);
 useEffect(()=>{setSafety(null);setReason("");setNotice("");},[dm.selected]);
 async function confirmSafety(){
  if(!safety)return;
  if(await dm.safety(safety,reason)){
   setNotice(safety==="block"?"Member blocked.":"Report submitted.");setSafety(null);setReason("");
  }
 }
 return <section aria-label="Direct Messages" className="card" style={{padding:18,borderRadius:16,maxWidth:760,margin:"12px auto",display:"grid",gap:14}}>
  <header style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>
   {dm.thread?<button className="btn" type="button" onClick={()=>dm.choose("")}>Back to inbox</button>:<Link href="/messages" className="btn">Back to HoopChat</Link>}
   <h2 style={{margin:0}}>{online?dm.thread?.peer.display_name||"Direct Messages":"Direct Messages"}</h2>
   {online&&dm.thread?<><MemberBadge role={dm.thread.peer.account_type} verified={dm.thread.peer.verified}/><PublicPremiumBadge profileId={dm.thread.peer.id}/>
     {dm.thread.peer.team_label?<small className="hc-feed-tag-chip">{dm.thread.peer.team_label}</small>:null}</>:null}
  </header>
  {!online?<p role="alert">You’re offline. Reconnect before reading or sending messages.</p>:null}
  {dm.error?<div role="alert">{dm.error} {online?<button className="btn" type="button" onClick={()=>void dm.refresh()}>Refresh</button>:null}</div>:null}
  {notice?<p role="status">{notice}</p>:null}
  {!dm.thread?<>{online?<>
   <label style={{display:"grid",gap:4}}>Find a member<input type="search" maxLength={64} value={dm.query} onChange={event=>dm.search(event.target.value)} placeholder="Name or @username"/></label>
   {dm.searching?<p role="status">Looking for members…</p>:null}{dm.searchError?<p role="alert">{dm.searchError}</p>:null}
   {dm.peers.map(member=><button className="btn" key={member.id} type="button" disabled={dm.busy} onClick={()=>void dm.begin(member.id,member)}>Message {member.display_name}</button>)}
   {webDmRequestsEnabled?<section aria-label="Message Requests" style={{display:"grid",gap:8}}>
    <h3>Message Requests</h3>
    {dm.offer?<div role="group" aria-label="Confirm message request"><p>Send a message request to {dm.offer.display_name}?</p><button className="btn" type="button" disabled={dm.busy} onClick={dm.sendRequest}>Send request</button><button className="btn" type="button" onClick={dm.cancelRequest}>Cancel</button></div>:null}
    {dm.requestNotice?<p role="status">{dm.requestNotice}</p>:null}
    {dm.requestError?<p role="alert">{dm.requestError} <button className="btn" type="button" onClick={()=>void dm.reloadRequests()}>Retry requests</button></p>:null}
    {dm.requests.map(request=><div key={request.id} style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      <strong>{request.displayName}</strong>
      {request.direction==="sent"?<span>Awaiting response</span>:<>
        <button type="button" className="btn" disabled={dm.busy} onClick={()=>void dm.respond(request,"accept")}>Accept</button>
        <button type="button" className="btn" disabled={dm.busy} onClick={()=>void dm.respond(request,"decline")}>Decline</button>
        <button type="button" className="btn" disabled={dm.busy} onClick={()=>void dm.respond(request,"block")}>Block member</button>
      </>}
    </div>)}
   </section>:null}
   <h3>Inbox {dm.unread?("· "+dm.unread+" unread"):""}</h3>
   {dm.loading?<p role="status">Loading inbox…</p>:!dm.threads.length?<p>No direct messages yet. Find a member to start one.</p>:null}
   {dm.threads.map(row=><button type="button" className="btn" key={row.id} style={{textAlign:"left",display:"grid",padding:12,gap:4,minHeight:52}} onClick={()=>dm.choose(row.id)}>
    <strong>{row.peer.display_name} {row.unread_count?("· "+row.unread_count+" unread"):""}</strong>
    <span><MemberBadge role={row.peer.account_type} verified={row.peer.verified}/></span><span>{row.last_message_preview||"No messages yet"}</span>
   </button>)}
   {dm.olderInbox?<button className="btn" type="button" disabled={dm.loading} onClick={dm.loadNewerInbox}>Newer conversations</button>:null}
   {dm.moreInbox?<button className="btn" type="button" disabled={dm.loading} onClick={()=>void dm.loadOlderInbox()}>Older conversations</button>:null}
   <VisibleArchive owner={owner}/>
  </>:null}</>:<>
   {online&&dm.hasEarlier?<button className="btn" type="button" disabled={dm.older} onClick={()=>void dm.loadEarlier()}>Load earlier messages</button>:null}
   <ol aria-label="Direct messages" style={{display:"grid",gap:8,padding:0,listStyle:"none",margin:0}}>
    {dm.rows.map(message=><li key={message.id} style={{justifySelf:message.sender_id===owner?"end":"start",border:"1px solid var(--border)",maxWidth:"85%",borderRadius:20,borderBottomRightRadius:message.sender_id===owner?6:20,borderBottomLeftRadius:message.sender_id===owner?20:6,background:message.sender_id===owner?"var(--surface-2, rgba(255, 90, 31, .14))":"var(--card, transparent)",padding:12,overflowWrap:"anywhere",whiteSpace:"pre-wrap"}}>
      {dmLinkParts(message.body).map((part,index)=>part.url?<a key={index} href={part.url} rel="noopener noreferrer" target="_blank">{part.text}</a>:<span key={index}>{part.text}</span>)}
      {webDmMediaEnabled&&message.attachments?.length?<DmMessageMedia client={supabase} owner={owner} messageId={message.id} attachments={message.attachments} onOpen={(attachment:DmMediaAttachment)=>{const index=conversationMedia.findIndex(item=>item.attachment.id===attachment.id);if(index>=0)setViewer({items:conversationMedia,index});}}/>:null}
      <small style={{display:"block"}}>{new Date(message.created_at).toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"})}</small>
      <details><summary>Message options</summary><p>Remove this message only from your view.</p><button type="button" className="btn" disabled={!online||!!dm.hidingMessageId} onClick={async()=>{if(await dm.hideMessage(message))setViewer(null);}}>{dm.hidingMessageId===message.id?"Deleting…":"Delete for me"}</button></details>
    </li>)}
    {online&&dm.pending&&!dm.rows.some(row=>row.id===dm.pending?.id)?<li style={{justifySelf:"end",border:"1px solid var(--border)",borderRadius:16,padding:12}}>{dm.pending.body}<small style={{display:"block"}}>{dm.pending.status==="sending"?"Sending…":"Message not confirmed"}</small></li>:null}
   </ol>
   {!dm.thread.can_send?<p>This conversation is read-only.</p>:dm.pending?.status==="failed"?<button className="btn" type="button" disabled={!online||dm.busy} onClick={()=>void dm.send(true)}>Retry message</button>:<form onSubmit={e=>{e.preventDefault();void dm.send();}} style={{display:"grid",gap:8}}>
    <label style={{display:"grid",gap:4}}>Write a message<textarea rows={3} maxLength={2000} value={dm.draft} onChange={e=>{dm.edit(e.target.value);typing.notifyTyping();}} disabled={dm.busy}/></label>
    <button className="btn" type="submit" disabled={!online||dm.busy||!dm.draft.trim()}>Send</button>
   </form>}
   {typing.peerTyping?<p role="status">{dm.thread.peer.display_name} is typing…</p>:null}
   {online&&webDmMediaEnabled&&dm.thread.can_send?<DmMediaComposer client={supabase} owner={owner} threadId={dm.thread.id} videoEnabled={webDmMediaVideoEnabled} onSent={()=>void dm.refresh()}/>:null}
   {viewer?<DmMediaViewer client={supabase} owner={owner} items={viewer.items} index={viewer.index} onClose={()=>setViewer(null)} onIndex={index=>setViewer(current=>current?{...current,index}:current)}/>:null}
   {online?<div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
    <button className="btn" type="button" onClick={()=>setSafety("report")} disabled={dm.busy}>Report conversation</button>
    <button className="btn" type="button" onClick={()=>setSafety("block")} disabled={dm.busy}>Block member</button></div>:null}
   {online&&safety?<section aria-label={safety==="block"?"Confirm block":"Report conversation"} style={{display:"grid",gap:8}}>
    {safety==="report"?<label style={{display:"grid",gap:4}}>Reason for report<textarea rows={3} maxLength={450} value={reason} onChange={e=>setReason(e.target.value)}/></label>:<p>Neither account can send into this conversation after the block.</p>}
    <div style={{display:"flex",gap:8}}><button className="btn" type="button" onClick={()=>setSafety(null)}>Cancel</button><button className="btn" type="button" disabled={dm.busy||(safety==="report"&&reason.trim().length<3)} onClick={()=>void confirmSafety()}>{safety==="report"?"Submit report":"Confirm block"}</button></div>
   </section>:null}
  </>}
 </section>;
}

function VisibleArchive({owner}:{owner:string}){
 const [visible,setVisible]=useState(false);
 useEffect(()=>{
  const change=()=>setVisible(document.visibilityState==="visible");
  change();document.addEventListener("visibilitychange",change);
  return ()=>document.removeEventListener("visibilitychange",change);
 },[]);
 return visible?<WebSentArchive key={owner} owner={owner}/>:null;
}
function WebSentArchive({owner}:{owner:string}){
 const a=useDmArchive(supabase,owner);
 if(!a.opened)return <button type="button" className="btn" onClick={()=>void a.inbox()}>My sent-message archive</button>;
 return <section aria-label="My sent-message archive" style={{display:"grid",gap:8,borderTop:"1px solid var(--border)",paddingTop:12}}>
  <h3>My sent-message archive</h3>
  <p>Read-only messages you sent in conversations with deleted accounts. Received messages and former account identities are removed.</p>
  <button type="button" className="btn" onClick={a.reset}>Close archive</button>
  {a.busy?<p role="status">Loading archive…</p>:null}
  {a.error?<p role="alert">{a.error}</p>:null}
  {a.selected?<><button type="button" className="btn" disabled={a.busy} onClick={()=>void a.inbox()}>Back to archive</button>
   {a.messages.map(message=><article key={message.id} style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",padding:12,border:"1px solid var(--border)",borderRadius:16}}><small>{new Date(message.created_at).toLocaleString()}</small><div>{message.body}</div></article>)}
   {a.messages.length===40?<button type="button" className="btn" disabled={a.busy} onClick={()=>{if(a.selected)void a.history(a.selected,true);}}>Earlier sent messages</button>:null}
   {a.error?<button type="button" className="btn" disabled={a.busy} onClick={()=>{if(a.selected)void a.history(a.selected);}}>Retry</button>:null}
  </>:<>
   {!a.busy&&!a.error&&!a.threads.length?<p>No archived conversations.</p>:null}
   {a.threads.map(thread=><button key={thread.id} type="button" className="btn" disabled={a.busy} onClick={()=>void a.history(thread)}>{new Date(thread.last_message_at).toLocaleDateString()} · {thread.message_count} sent</button>)}
   {a.threads.length===30?<button type="button" className="btn" disabled={a.busy} onClick={()=>void a.inbox(true)}>Older archived conversations</button>:null}
   <button type="button" className="btn" disabled={a.busy} onClick={()=>void a.inbox()}>Refresh archive</button>
  </>}
 </section>;
}
