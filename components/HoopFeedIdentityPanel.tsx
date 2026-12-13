"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { identityTagRequest, readPostCollaborators, type IdentityTag, type TagCommand } from "../apps/mobile/src/native/identityTags";
import { pinFeedSession } from "../lib/hoopfeed/feed-session";
import { mentionPrefix, visibleMentionCandidates, type MentionCandidate } from "../lib/hoopfeed/mention-lookup";

import type {WebDraftTag} from "./WebFeedComposerTools";
type Props = {
  initialTargets?:WebDraftTag[];
  owner: string;
  postId?: string;
  attachments: {kind:TagCommand["kind"]; media_index:number; label:string}[];
  canCreate: boolean;
  collaborations: boolean;
  onClose: () => void;
};

export default function HoopFeedIdentityPanel({owner,postId,attachments,canCreate,collaborations,onClose,initialTargets}:Props) {
  const [queued,setQueued]=useState<WebDraftTag[]>(()=>initialTargets??[]);
  const [rows,setRows]=useState<IdentityTag[]>([]);
  const [credits,setCredits]=useState<string[]>([]);
  const [query,setQuery]=useState("");
  const [matches,setMatches]=useState<MentionCandidate[]>([]);
  const [attachment,setAttachment]=useState(0);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const pending=useRef<AbortController|null>(null);
  const heading=useRef<HTMLHeadingElement>(null);

  useEffect(()=>{
    const previous=document.activeElement;
    heading.current?.focus();
    return ()=>{if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true});};
  },[]);


  async function run(work:(signal:AbortSignal)=>Promise<void>) {
    if (pending.current) return;
    const controller=new AbortController();
    pending.current=controller;
    setBusy(true);
    setMessage("");
    const deadline=setTimeout(()=>{
      controller.abort();
      if(pending.current===controller) {
        pending.current=null;
        setBusy(false);
        setMessage("Request could not be confirmed. Refresh before retrying.");
      }
    },12000);
    try { await work(controller.signal); }
    catch { if (!controller.signal.aborted) setMessage("Tag access or update could not be confirmed."); }
    finally {
      clearTimeout(deadline);
      if (pending.current===controller) { pending.current=null; setBusy(false); }
    }
  }

  async function load(signal:AbortSignal,command?:TagCommand) {
    const origin=window.location.origin;
    if (command) {
      const result=await identityTagRequest(supabase,origin,owner,signal,undefined,command);
      if (signal.aborted) return;
      setMessage(result.status==="pending"?"Invitation sent.":result.status==="accepted"?"Invitation accepted.":result.status==="removed"?"Removed.":"Already recorded.");
      setMatches([]);
    }
    const result=await identityTagRequest(supabase,origin,owner,signal,postId);
    if (!signal.aborted) setRows(result.tags.filter(row=>collaborations||row.kind!=="collaboration"));
    if (postId && collaborations) {
      const authors=await readPostCollaborators(supabase,origin,owner,signal,[postId]);
      if (!signal.aborted) setCredits(authors.map(author=>"@"+author.username));
    }
  }

  useEffect(()=>{
    void run(signal=>load(signal));
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if (event==="SIGNED_OUT"||session?.user.id&&session.user.id!==owner) {
        pending.current?.abort();
        pending.current=null;
        onClose();
      }
    });
    return ()=>{pending.current?.abort();pending.current=null;subscription.unsubscribe();};
    // The parent keys the view by owner and post.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[owner,postId]);

  function search() {
    const prefix=mentionPrefix(query);
    if (!prefix || !canCreate) return;
    setMatches([]);
    void run(async signal=>{
      const {header,verify}=await pinFeedSession(supabase,owner,signal);
      const response=await fetch("/api/hoopfeed/mentions?q="+encodeURIComponent(prefix),{headers:{Authorization:header},signal,redirect:"error",cache:"no-store"});
      if (!response.ok || response.redirected) throw Error("Lookup unavailable");
      const result=await response.json();
      await verify();
      if (result?.ok!==true||!Array.isArray(result.suggestions)) throw Error("Lookup unavailable");
      const found=visibleMentionCandidates(result.suggestions,prefix,owner,[],[],null);
      setMatches(found);
      if (!found.length) setMessage("No eligible accounts found.");
    });
  }

  const update=(action:"accept"|"remove", row:IdentityTag)=>void run(signal=>load(signal,{action,post_id:row.post_id,tagged_id:row.tagged_id,kind:row.kind,media_index:row.media_index}));
  return <section className="card" aria-label="Tags and collaboration">
    <h2 ref={heading} tabIndex={-1}>{postId?"Post tags and co-authors":"Tag and collaboration requests"}</h2>
    {credits.length>0&&<p>Co-authored with {credits.join(", ")}</p>}
    <p>The original author manages the post and its audience. A co-author can withdraw their credit.</p>
    <button className="btn" type="button" onClick={onClose}>Close</button>
    {canCreate&&postId&&attachments.length>0&&<>
      {queued.length>0&&<div><p>Players selected before posting. Confirm each invitation using the selected attachment.</p>{queued.map(target=><div key={target.id} className="actions"><span>@{target.username}</span><button type="button" className="btn" disabled={busy} onClick={()=>{const selected=attachments[attachment];if(!selected)return;void run(async signal=>{await load(signal,{action:"create",post_id:postId,tagged_id:target.id,kind:selected.kind,media_index:selected.media_index});if(!signal.aborted)setQueued(old=>old.filter(item=>item.id!==target.id));});}}>Send invitation</button><button type="button" className="btn dark" disabled={busy} onClick={()=>setQueued(old=>old.filter(item=>item.id!==target.id))}>Remove</button></div>)}</div>}
      <label>Invitation type <select disabled={busy} value={attachment} onChange={event=>setAttachment(Number(event.target.value))}>
        {attachments.map((item,index)=><option key={item.kind+item.media_index} value={index}>{item.label}</option>)}
      </select></label>
      <form onSubmit={event=>{event.preventDefault();search();}}>
        <label>Find an account <input maxLength={21} value={query} disabled={busy} onChange={event=>{setQuery(event.target.value);setMatches([]);}} /></label>
        <button className="btn" disabled={busy||!mentionPrefix(query)}>Search</button>
      </form>
      {matches.map(match=><button key={match.id} className="btn" type="button" disabled={busy} onClick={()=>{
        const {kind,media_index}=attachments[attachment];
        void run(signal=>load(signal,{action:"create",post_id:postId,tagged_id:match.id,kind,media_index}));
      }}>{attachments[attachment]?.kind==="collaboration"?"Invite":"Tag"} @{match.username}</button>)}
    </>}
    <button className="btn" type="button" disabled={busy} onClick={()=>void run(signal=>load(signal))}>Refresh requests</button>
    <p role="status">{busy?"Checking requests…":message || (!rows.length?"No accessible requests.":"")}</p>
    <ul>{rows.map(row=><li key={row.post_id+row.tagged_id+row.kind+row.media_index}>
      {row.state==="pending"?"Pending":"Accepted"} {row.kind==="collaboration"?"collaboration":"tag"} · <a href={"/feed?from=tags#post-"+row.post_id}>View post</a>
      {row.state==="pending"&&row.tagged_id===owner&&<button className="btn" type="button" disabled={busy} onClick={()=>update("accept",row)}>Accept {row.kind==="collaboration"?"invitation":"tag"}</button>}
      <button className="btn" type="button" disabled={busy} onClick={()=>update("remove",row)}>Remove {row.kind==="collaboration"?"collaboration":"tag"}</button>
    </li>)}</ul>
  </section>;
}
