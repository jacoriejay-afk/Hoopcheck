"use client";
import * as React from "react";
import {useEffect,useState} from "react";
import {usePrivateGroupChat} from "../lib/hoopgroups/use-private-chat";
import {privateGroupCopy} from "../lib/mobile-copy/private-group-copy";
import {alertDirection} from "../lib/alerts/localized-copy";
import {useLanguage} from "./LanguageProvider";
import {supabase} from "../lib/supabase";
type Contact={id:string;name:string};
type Manage="remove"|"admin"|"member"|"leave";
const newId=()=>crypto.randomUUID();
export const privateWebGroupsEnabled=process.env.NEXT_PUBLIC_HOOPCHAT_PRIVATE_GROUPS_ENABLED==="true";

export function PrivateGroupChatWeb({owner,contacts}:{owner:string;contacts:Contact[]}){
 const {language,formatNumber,formatDate}=useLanguage();
 const words=privateGroupCopy(language);
 const [online,setOnline]=useState(false);
 useEffect(()=>{
  const update=()=>setOnline(navigator.onLine&&document.visibilityState==="visible");
  update();window.addEventListener("online",update);window.addEventListener("offline",update);document.addEventListener("visibilitychange",update);
  return ()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update);document.removeEventListener("visibilitychange",update);};
 },[]);
 const chat=usePrivateGroupChat(React,supabase,owner,privateWebGroupsEnabled&&online,newId);
 const [name,setName]=useState("");
 const [draft,setDraft]=useState<{id:string;body:string}|null>(null);
 const [manage,setManage]=useState<{target:string;label:string;action:Manage}|null>(null);
 const [details,setDetails]=useState(false);
 const [query,setQuery]=useState("");
 const group=chat.inbox?.groups.find(item=>item.id===chat.selected);
 const thread=chat.thread;
 const body=draft?.id===chat.selected?draft?.body??"":"";
 const choices=contacts.filter(item=>!thread?.members.some(member=>member.user_id===item.id)&&item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
 function open(id:string|null){setDetails(false);setManage(null);setQuery("");chat.changeSelection(id);}
 if(!privateWebGroupsEnabled)return null;
 return <section className="hc-private-group-chat" aria-label={words.title} dir={alertDirection(language)}>
  <h2>{words.title}</h2>
  <p>{words.description}</p>
  {!online?<p role="alert">{words.offline}</p>:null}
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
   {thread?<><button type="button" aria-expanded={details} disabled={chat.busy} onClick={()=>setDetails(value=>!value)}>{details?"Hide participants":words.participants}</button>
   {details?<section className="hc-private-group-card" aria-label={words.participants}>
    {thread.members.map(member=><div className="hc-private-group-card" key={member.user_id}>
      <strong>{member.user_id===owner?"You":member.display_name||"HoopCheck member"} · {member.role}</strong>
      {member.user_id!==owner&&(group.role==="owner"&&member.role!=="owner"||group.role==="admin"&&member.role==="member")?<button type="button" disabled={chat.busy} onClick={()=>setManage({target:member.user_id,label:member.display_name||"this participant",action:"remove"})}>{words.remove}</button>:null}
      {member.user_id!==owner&&group.role==="owner"&&member.role!=="owner"?<button type="button" disabled={chat.busy} onClick={()=>setManage({target:member.user_id,label:member.display_name||"this participant",action:member.role==="admin"?"member":"admin"})}>{member.role==="admin"?"Remove admin role":"Make admin"}</button>:null}
    </div>)}
    {group.role!=="member"&&thread.members.length<30?<><label>{words.contacts}<input value={query} onChange={event=>setQuery(event.target.value)} maxLength={80}/></label>
     {choices.slice(0,15).map(contact=><button type="button" key={contact.id} disabled={chat.busy} onClick={()=>void chat.action({kind:"invite",groupId:group.id,target:contact.id})}>{words.invite} {contact.name}</button>)}
     {!choices.length?<p>{words.noContacts}</p>:null}
    </>:null}
    {group.role!=="owner"?<button type="button" disabled={chat.busy} onClick={()=>setManage({target:owner,label:group.name,action:"leave"})}>{words.leave}</button>:null}
    {manage?<div className="hc-private-group-card"><p>{manage.action==="leave"?`Leave ${manage.label}?`:`Confirm role or access change for ${manage.label}?`}</p><button type="button" disabled={chat.busy} onClick={()=>void chat.action({kind:"manage",groupId:group.id,target:manage.target,action:manage.action}).then(ok=>{if(ok)setManage(null);})}>Confirm</button><button type="button" disabled={chat.busy} onClick={()=>setManage(null)}>{words.cancel}</button></div>:null}
   </section>:null}
   {thread.hasMore?<button type="button" disabled={chat.busy||chat.loading} onClick={()=>void chat.refresh(group.id,thread.messages[0]?.id)}>{words.earlier}</button>:null}
   <section className="hc-private-group-transcript" role="log" aria-label={`${words.message}: ${group.name}`}>
   {!thread.messages.length?<p>{words.noMessages}</p>:null}
   {thread.messages.map(message=><article key={message.id} data-mine={message.sender_id===owner}>
    <small>{message.sender_id===owner?"You":thread.members.find(member=>member.user_id===message.sender_id)?.display_name||"HoopCheck member"} · <time dateTime={message.created_at}>{formatDate(message.created_at,{dateStyle:"medium",timeStyle:"short"})}</time></small><p>{message.body}</p>
   </article>)}
   </section>
   {group.unread_count>0&&thread.messages.length>0?<button type="button" disabled={chat.busy} onClick={()=>void chat.readLoaded(thread.messages)}>{words.mark}</button>:null}
   <form onSubmit={event=>{event.preventDefault();void chat.send(body).then(ok=>{if(ok)setDraft(current=>current?.id===group.id&&current.body===body?null:current);});}}>
    <label>{words.message}<textarea maxLength={1200} readOnly={chat.busy} value={body} onChange={event=>setDraft({id:group.id,body:event.target.value})}/></label>
    <button disabled={chat.busy||!body.trim()}>{words.send}</button>
   </form></>:null}
  </div>:null}
 </section>;
}
