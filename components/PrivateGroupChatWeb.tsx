"use client";
import {communityDialogText} from "../lib/mobile-copy/community-dialog-copy";
import {privateGroupNoticeCopy,PRIVATE_GROUP_ALERTS_CHANGED} from "../lib/mobile-copy/private-group-notification-copy";
import {privateWebGroupNotificationsEnabled} from "../lib/hoopgroups/private-group-web-flags";
import {privateGroupMediaText} from "../lib/mobile-copy/private-group-media-copy";
import * as React from "react";
import {useEffect,useRef,useState} from "react";
import {privateGroupReactionKeys,reportPrivateGroupMessage} from "../lib/hoopgroups/private-chat";
import {usePrivateGroupChat} from "../lib/hoopgroups/use-private-chat";
import {privateGroupCopy} from "../lib/mobile-copy/private-group-copy";
import {alertDirection} from "../lib/alerts/localized-copy";
import {useLanguage} from "./LanguageProvider";
import {reportText} from "../lib/mobile-copy/feed-report-copy";
import {chatSafetyText} from "../lib/mobile-copy/chat-safety-copy";
import {PrivateGroupMediaWeb} from "./PrivateGroupMediaWeb";
import {supabase} from "../lib/supabase";
type Contact={id:string;name:string};
type Manage="remove"|"admin"|"member"|"leave";
const newId=()=>crypto.randomUUID();
export const privateWebGroupsEnabled=process.env.NEXT_PUBLIC_HOOPCHAT_PRIVATE_GROUPS_ENABLED==="true";
const enhanced=privateWebGroupsEnabled&&process.env.NEXT_PUBLIC_HOOPCHAT_PRIVATE_GROUPS_ENHANCED_ENABLED==="true";
const groupMedia=enhanced&&process.env.NEXT_PUBLIC_HOOPCHAT_PRIVATE_GROUP_MEDIA_ENABLED==="true";
const groupReporting=enhanced&&process.env.NEXT_PUBLIC_HOOPCHAT_PRIVATE_GROUP_REPORTING_ENABLED==="true";
const realtimeEnabled=enhanced&&process.env.NEXT_PUBLIC_HOOPCHAT_PRIVATE_GROUPS_REALTIME_ENABLED==="true";

export function PrivateGroupChatWeb({owner,contacts,noticeEvent}:{owner:string;contacts:Contact[];noticeEvent?:string|null}){
 const {language,formatNumber,formatDate}=useLanguage();
 const words=privateGroupCopy(language);
 const alertCopy=privateGroupNoticeCopy(language);
 const [online,setOnline]=useState(false);
 useEffect(()=>{
  const update=()=>setOnline(navigator.onLine&&document.visibilityState==="visible");
  update();window.addEventListener("online",update);window.addEventListener("offline",update);document.addEventListener("visibilitychange",update);
  return ()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update);document.removeEventListener("visibilitychange",update);};
 },[]);
 const chat=usePrivateGroupChat(React,supabase,owner,privateWebGroupsEnabled&&online,newId,enhanced,realtimeEnabled,{enabled:privateWebGroupNotificationsEnabled,event:noticeEvent,onChanged:()=>window.dispatchEvent(new Event(PRIVATE_GROUP_ALERTS_CHANGED))});
 const [reportMessage,setReportMessage]=useState<string|null>(null);
 const [mediaMessage,setMediaMessage]=useState<string|null>(null);
 const [name,setName]=useState("");
 const [draft,setDraft]=useState<{id:string;body:string}|null>(null);
 const [manage,setManage]=useState<{target:string;label:string;action:Manage}|null>(null);
 const [details,setDetails]=useState(false);
 const [query,setQuery]=useState("");
 const group=chat.inbox?.groups.find(item=>item.id===chat.selected);
 const thread=chat.thread;
 const body=draft?.id===chat.selected?draft?.body??"":"";
 const choices=contacts.filter(item=>!thread?.members.some(member=>member.user_id===item.id)&&item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
 function open(id:string|null){setMediaMessage(null);setReportMessage(null);setDetails(false);setManage(null);setQuery("");chat.changeSelection(id);}
 if(!privateWebGroupsEnabled)return null;
 return <section className="hc-private-group-chat" aria-label={words.title} dir={alertDirection(language)}>
  <h2>{words.title}</h2>
  <p>{words.description}</p>
  {!online?<p role="alert">{words.offline}</p>:null}
  {chat.noticeTargetError?<div><p role="alert">{alertCopy.targetUnavailable}</p><button type="button" onClick={chat.retryNotice}>{alertCopy.retry}</button></div>:null}
  {chat.error?<p role="alert">{chat.error}</p>:null}{chat.notice?<p role="status">{chat.notice}</p>:null}
  {chat.loading?<p role="status">{words.checking}</p>:null}
  <button type="button" disabled={!online||chat.busy||chat.loading} onClick={()=>void chat.refresh()}>{words.refresh}</button>
  {!group&&chat.inbox?<div className="hc-private-group-stack">
   <form onSubmit={event=>{event.preventDefault();void chat.create(name).then(ok=>{if(ok)setName("");});}}>
    <label>{words.name}<input value={name} maxLength={80} onChange={event=>setName(event.target.value)}/></label>
    <button disabled={chat.busy||name.trim().length<3}>{words.create}</button>
   </form>
   {chat.inbox.invitations.map(invite=><div key={invite.group_id} className="hc-private-group-card">
     <strong>{words.requests}: {invite.name}</strong>
     <button type="button" disabled={chat.busy} onClick={()=>void chat.action({kind:"respond",groupId:invite.group_id,accept:true})}>{words.accept} {invite.name}</button>
     <button type="button" disabled={chat.busy} onClick={()=>void chat.action({kind:"respond",groupId:invite.group_id,accept:false})}>{words.decline} {invite.name}</button>
   </div>)}
   {chat.inbox.groups.map(item=><button type="button" key={item.id} disabled={chat.busy} onClick={()=>open(item.id)}>{item.name}{item.unread_count>0?` · ${formatNumber(item.unread_count)} ${words.unread}`:""}</button>)}
   {!chat.inbox.groups.length&&!chat.inbox.invitations.length?<p>{words.empty}</p>:null}
  </div>:null}
  {group?<div className="hc-private-group-stack">
   <button type="button" disabled={chat.busy} onClick={()=>open(null)}>{words.back}</button><h3>{group.name}</h3>
   {chat.groupNotification?.unavailable?<div><p role="alert">{alertCopy.unavailable}</p><button type="button" onClick={chat.retryGroupNotification}>{alertCopy.retry}</button></div>:null}
   {chat.groupNotification&&typeof chat.groupNotification.muted==="boolean"?<button type="button" disabled={chat.notificationPending||chat.busy} aria-pressed={chat.groupNotification.muted} onClick={()=>void chat.toggleGroupNotification()}>{chat.groupNotification.muted?alertCopy.unmute:alertCopy.mute}</button>:null}
   {thread?<><button type="button" aria-expanded={details} disabled={chat.busy} onClick={()=>setDetails(value=>!value)}>{details?"Hide participants":words.participants}</button>
   {details?<section className="hc-private-group-card" aria-label={words.participants}>
    {thread.members.map(member=><div className="hc-private-group-card" key={member.user_id}>
      <strong>{member.user_id===owner?"You":member.display_name||"HoopCheck member"} · {member.role}</strong>
      {member.user_id!==owner&&(group.role==="owner"&&member.role!=="owner"||group.role==="admin"&&member.role==="member")?<button type="button" disabled={chat.busy} onClick={()=>setManage({target:member.user_id,label:member.display_name||"this participant",action:"remove"})}>{words.remove}</button>:null}
      {member.user_id!==owner&&group.role==="owner"&&member.role!=="owner"?<button type="button" disabled={chat.busy} onClick={()=>setManage({target:member.user_id,label:member.display_name||"this participant",action:member.role==="admin"?"member":"admin"})}>{communityDialogText(language,member.role==="admin"?"removeAdmin":"makeAdmin")}</button>:null}
    </div>)}
    {group.role!=="member"&&thread.members.length<30?<><label>{words.contacts}<input value={query} onChange={event=>setQuery(event.target.value)} maxLength={80}/></label>
     {choices.slice(0,15).map(contact=><button type="button" key={contact.id} disabled={chat.busy} onClick={()=>void chat.action({kind:"invite",groupId:group.id,target:contact.id})}>{words.invite} {contact.name}</button>)}
     {!choices.length?<p>{words.noContacts}</p>:null}
    </>:null}
    {group.role!=="owner"?<button type="button" disabled={chat.busy} onClick={()=>setManage({target:owner,label:group.name,action:"leave"})}>{words.leave}</button>:null}
    {manage?<div className="hc-private-group-card"><p>{communityDialogText(language,manage.action==="leave"?"privateLeave":"privateChange",manage.label)}</p><button type="button" disabled={chat.busy} onClick={()=>void chat.action({kind:"manage",groupId:group.id,target:manage.target,action:manage.action}).then(ok=>{if(ok)setManage(null);})}>{communityDialogText(language,"confirm")}</button><button type="button" disabled={chat.busy} onClick={()=>setManage(null)}>{words.cancel}</button></div>:null}
   </section>:null}
   {thread.hasMore?<button type="button" disabled={chat.busy||chat.loading} onClick={()=>void chat.refresh(group.id,thread.messages[0]?.id)}>{words.earlier}</button>:null}
   <section className="hc-private-group-transcript" role="log" aria-label={`${words.message}: ${group.name}`}>
   {!thread.messages.length?<p>{words.noMessages}</p>:null}
   {thread.messages.map(message=><article key={message.id} data-mine={message.sender_id===owner}>
    <small>{message.sender_id===owner?"You":thread.members.find(member=>member.user_id===message.sender_id)?.display_name||"HoopCheck member"} · <time dateTime={message.created_at}>{formatDate(message.created_at,{dateStyle:"medium",timeStyle:"short"})}</time></small>{enhanced&&message.reply_to_id?<blockquote>{message.reply_preview?.body??words.originalUnavailable}</blockquote>:null}<p>{message.body}</p>
    {enhanced?<div className="hc-private-group-reactions" aria-label={words.reactions}><button type="button" disabled={chat.busy} onClick={()=>chat.chooseReply(message)}>{words.reply}</button>
      {privateGroupReactionKeys.map(emoji=>{const reaction=message.reactions?.find(item=>item.emoji===emoji);return <button type="button" key={emoji} disabled={chat.busy} aria-pressed={reaction?.reacted??false} aria-label={`${reaction?.reacted?"Remove":"Add"} ${emoji} reaction${reaction?`, ${reaction.count}`:""}`} onClick={()=>void chat.reactTo(message,emoji)}>{emoji}{reaction?` ${reaction.count}`:""}</button>;})}
    </div>:null}
    {groupMedia?<><button type="button" onClick={()=>setMediaMessage(current=>current===message.id?null:message.id)} aria-expanded={mediaMessage===message.id}>{privateGroupMediaText(language,"attachments")}</button>
    {online&&mediaMessage===message.id?<PrivateGroupMediaWeb key={owner+":"+group.id+":"+message.id} owner={owner} group={group.id} message={message.id} mine={message.sender_id===owner}/>:null}</>:null}
    {groupReporting&&message.sender_id!==owner?<><button type="button" onClick={()=>setReportMessage(current=>current===message.id?null:message.id)} aria-expanded={reportMessage===message.id}>{chatSafetyText(language,"report")}</button>
       {online&&reportMessage===message.id?<PrivateGroupReportWeb key={owner+":"+group.id+":"+message.id} owner={owner} group={group.id} message={message.id} language={language}/>:null}</>:null}
   </article>)}
   </section>
   {group.unread_count>0&&thread.messages.length>0?<button type="button" disabled={chat.busy} onClick={()=>void chat.readLoaded(thread.messages)}>{words.mark}</button>:null}
   <form onSubmit={event=>{event.preventDefault();void chat.send(body).then(ok=>{if(ok)setDraft(current=>current&&current.id===group.id&&current.body===body?null:current);});}}>
    {enhanced&&chat.reply?<div className="hc-private-group-card"><strong>{words.replying}</strong><blockquote>{Array.from(chat.reply.body).slice(0,160).join("")}</blockquote>
      <button type="button" disabled={chat.busy} onClick={()=>chat.chooseReply(null)}>{words.cancel}</button></div>:null}
    {enhanced&&chat.typing.length>0?<p role="status">{words.typing}</p>:null}
    <label>{words.message}<textarea maxLength={1200} readOnly={chat.busy} value={body} onChange={event=>{setDraft({id:group.id,body:event.target.value});chat.draftChanged(event.target.value);}}/></label>
    <button disabled={chat.busy||!body.trim()}>{words.send}</button>
   </form></>:null}
  </div>:null}
 </section>;
}


function PrivateGroupReportWeb({owner,group,message,language}:{owner:string;group:string;message:string;language:string}){
 const [reason,setReason]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[submitted,setSubmitted]=useState(false),[locked,setLocked]=useState(false);
 const idRef=useRef<string|null>(null),requestRef=useRef<AbortController|null>(null);
 useEffect(()=>()=>requestRef.current?.abort(),[]);
 async function send(){
  if(requestRef.current||submitted||reason.trim().length<10)return;
  const c=new AbortController();requestRef.current=c;setBusy(true);setLocked(true);
  idRef.current??=newId();
  const timeout=setTimeout(()=>c.abort(),15000);
  try{await reportPrivateGroupMessage(supabase,owner,group,message,idRef.current,reason,c.signal);
   if(!c.signal.aborted){setSubmitted(true);setReason("");setNotice(reportText(language,"success"));}}
  catch{setNotice(reportText(language,"failure"));}
  finally{clearTimeout(timeout);requestRef.current=null;setBusy(false);}
 }
 return <form onSubmit={event=>{event.preventDefault();void send();}}><p>{chatSafetyText(language,"reportPrompt")}</p>
   {!submitted?<><label>{reportText(language,"reason")}<textarea value={reason} maxLength={500} readOnly={busy||locked} onChange={event=>setReason(event.target.value)}/></label>
    <button disabled={busy||reason.trim().length<10}>{reportText(language,"submit")}</button></>:null}
   {notice?<p role="status">{notice}</p>:null}
 </form>;
}
