"use client";
import {DestructiveActionDialog} from "./DestructiveActionDialog";
import {communityDialogText} from "../lib/mobile-copy/community-dialog-copy";
import {useLanguage} from "./LanguageProvider";
import {groupAccessText,type GroupAccessLabel} from "../lib/mobile-copy/group-access-copy";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {useGroupAccess} from "../apps/mobile/src/native/useGroupAccess";
import type {GroupAccessAction} from "../apps/mobile/src/native/groupAccess";
export default function HoopGroupsAccessPanel({uid,space,onChanged,invitationHint=null,channel=null,alertsEnabled=false}:{uid:string;space:string|null;onChanged:()=>void;invitationHint?:string|null;channel?:string|null;alertsEnabled?:boolean}){
 const {language,formatDate,t}=useLanguage();
 const gt=(label:GroupAccessLabel)=>groupAccessText(language,label);
 const {snapshot,busy,notice,run,rosterNext,rosterPage,pageRoster,alertPrefs,toggleAlert}=useGroupAccess(supabase,uid,space,onChanged,invitationHint,channel,alertsEnabled);
 const [name,setName]=useState(""),[description,setDescription]=useState(""),[member,setMember]=useState("");
 useEffect(()=>{if(alertsEnabled&&invitationHint)void run();},[invitationHint,alertsEnabled]);
 const accessScope=JSON.stringify([uid,space,channel]);
 const [pendingChange,setPendingChange]=useState<{scope:string;target:string;operation:"remove_member"|"ban_member"}|null>(null);
 const changeLock=useRef(false);
 const [rosterSearch,setRosterSearch]=useState("");
 const intent=useRef<{key:string;id:string}|null>(null);
 async function create(action:"create_private_group"|"create_private_channel"){
  const value=name.trim(),key=JSON.stringify([uid,space,action,value,description]);
  if(!intent.current||intent.current.key!==key)intent.current={key,id:crypto.randomUUID()};
  if(await run({action,target:intent.current.id,name:value,description:action==="create_private_group"?description.trim():undefined})){intent.current=null;setName("");setDescription("");}
 }
 const selected=snapshot?.members.find(m=>m.user_id===member&&m.role!=="owner");
 const button=(label:GroupAccessLabel,action:GroupAccessAction)=><button type="button" disabled={busy} onClick={()=>void run(action)}>{gt(label)}</button>;
 return <section aria-label="Private community access" className="dashboard-card">
  <h3>{gt("Community access & invitations")}</h3>
  <p>Private communities require a targeted invitation. Private channels require individual member access.</p>
  <button type="button" disabled={busy} onClick={()=>void run()}>Refresh permissions and invitations</button>
  <label>New private community or channel name<input value={name} onChange={e=>setName(e.target.value)} maxLength={80}/></label>
  <label>Community description<textarea value={description} onChange={e=>setDescription(e.target.value)} maxLength={300}/></label>
  <button type="button" disabled={busy||name.trim().length<3} onClick={()=>void create("create_private_group")}>{gt("Create private community")}</button>
  {snapshot?.is_owner&&space&&<button type="button" disabled={busy||name.trim().length<2||name.trim().length>50} onClick={()=>void create("create_private_channel")}>{gt("Create private channel")}</button>}
  {notice&&<p role="status">{notice}</p>}
  {alertPrefs&&<div><h4>Discussion notifications</h4><button type="button" disabled={busy} aria-pressed={alertPrefs.community} onClick={()=>void toggleAlert("community")}>{alertPrefs.community?"Community alerts on":"Community alerts off"}</button>{alertPrefs.channel!==null&&<button type="button" disabled={busy} aria-pressed={alertPrefs.channel} onClick={()=>void toggleAlert("channel")}>{alertPrefs.channel?"Channel alerts on":"Channel alerts off"}</button>}<p>In-app alerts appear when you refresh Alerts. Community alerts include channels you can access.</p></div>}
  {invitationHint&&snapshot&&!snapshot.invitations.some(i=>i.id===invitationHint)&&<p role="status">This invitation is no longer available.</p>}
  {snapshot&&<><h4>{gt("Your invitations")}</h4>{snapshot.invitations.length?snapshot.invitations.map(i=><div key={i.id}><strong>{i.group_name}</strong> · expires {formatDate(i.expires_at)} {button("Accept",{action:"accept_invite",target:i.id})} {button("Decline",{action:"decline_invite",target:i.id})}</div>):<p>{gt("No pending invitations.")}</p>}
   {snapshot.is_owner&&<><h4>Invite an accepted contact</h4>{snapshot.contacts.map(c=><div key={c.id}>{c.name} {button("Invite",{action:"invite",target:c.id})}</div>)}
   {snapshot.pending_invites.map(i=><div key={i.id}>Pending invitation · {formatDate(i.expires_at)} {button("Revoke invite",{action:"revoke_invite",target:i.id})}</div>)}
   <h4>{gt("Manage members")}</h4><label>Search all members<input maxLength={80} value={rosterSearch} onChange={e=>setRosterSearch(e.target.value)}/></label><button type="button" disabled={busy} onClick={()=>{setMember("");void pageRoster("search",rosterSearch);}}>{gt("Search roster")}</button><p>Roster page {rosterPage}</p><button type="button" disabled={busy||rosterPage<=1} onClick={()=>{setMember("");void pageRoster("previous");}}>{gt("Previous members")}</button><button type="button" disabled={busy||!rosterNext} onClick={()=>{setMember("");void pageRoster("next");}}>{gt("Next members")}</button><label>Choose member<select value={member} onChange={e=>setMember(e.target.value)}><option value="">Select a member</option>{snapshot.members.filter(m=>m.role!=="owner").map(m=><option value={m.user_id} key={m.user_id}>{m.name} · {m.role} · {m.user_id.slice(0,6)}</option>)}</select></label>
   {selected&&<div><p>{selected.name} · {selected.role}</p>{button(selected.role==="moderator"?"Remove moderator":"Make moderator",{action:selected.role==="moderator"?"remove_moderator":"promote_moderator",target:selected.user_id})}
   <button type="button" disabled={busy} onClick={()=>setPendingChange({scope:accessScope,target:selected.user_id,operation:"remove_member"})}>{gt("Remove member")}</button>
   <button type="button" disabled={busy} onClick={()=>setPendingChange({scope:accessScope,target:selected.user_id,operation:"ban_member"})}>{gt("Ban member")}</button>
   {snapshot.private_channels.map(c=><div key={c.id}>{c.name} {button(selected.channels.includes(c.id)?"Revoke access":"Grant access",{action:selected.channels.includes(c.id)?"revoke_channel":"grant_channel",target:selected.user_id,channel:c.id})}</div>)}</div>}
   {snapshot.banned.map(m=><div key={m.user_id}>{m.name} · banned {button("Lift ban",{action:"unban",target:m.user_id})}</div>)}</>}
   {snapshot.can_moderate&&<><h4>{gt("Pending moderation")}</h4>{snapshot.queue.length?snapshot.queue.map(p=><article key={p.id}><p>{p.body}</p>{button("Approve",{action:"moderate",target:p.id,status:"approved"})} {button("Reject",{action:"moderate",target:p.id,status:"rejected"})}</article>):<p>No pending messages in accessible channels.</p>}</>}
  </>}
  {pendingChange?.scope===accessScope&&snapshot?.is_owner&&selected?.user_id===pendingChange.target&&<DestructiveActionDialog
    title={communityDialogText(language,pendingChange.operation==="remove_member"?"removeQuestion":"banQuestion")}
    body={communityDialogText(language,"confirmMembership")} cancelLabel={t("cancel")}
    actionLabel={gt(pendingChange.operation==="remove_member"?"Remove member":"Ban member")}
    busyLabel={communityDialogText(language,"checking")} busy={busy} onCancel={()=>setPendingChange(null)}
    onConfirm={()=>{
      if(busy||changeLock.current)return;
      changeLock.current=true;
      void run({action:pendingChange.operation,target:pendingChange.target})
        .finally(()=>{changeLock.current=false;setPendingChange(value=>value===pendingChange?null:value);});
    }}/>}
 </section>;
}
