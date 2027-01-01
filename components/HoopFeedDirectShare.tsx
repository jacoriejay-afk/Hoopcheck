"use client";
import {useEffect,useRef,useState} from "react";
import {createClient} from "@supabase/supabase-js";
import {supabaseUrl,supabaseKey} from "../lib/supabase";
import {verified,assertCurrentScope} from "../lib/verified-scope";
import {HoopIcon} from "./HoopCheckUI";
import {followAccountsEnabled} from "../lib/follow-account-web-contract";
import {eligibleShareConnection} from "../lib/hoopfeed/share-connection";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
type Choice={id:string;label:string;role?:string};
export default function HoopFeedDirectShare({owner,postId,onClose,onPost}:{owner:string;postId?:string;onClose:()=>void;onPost:(id:string)=>void}){
 const [rows,setRows]=useState<Choice[]>([]),[query,setQuery]=useState(""),[status,setStatus]=useState("Loading…"),[busy,setBusy]=useState(false);
 const active=useRef<AbortController|null>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 const [sent,setSent]=useState<string[]>([]);
 useEffect(()=>{const el=dialog.current;if(!el)return;el.showModal();return()=>{if(el.open)el.close();};},[]);
 useEffect(()=>{
   const c=new AbortController();active.current=c;
   void(async()=>{try{
     const scope=await verified();if(!scope||scope.owner!==owner||c.signal.aborted)throw Error();
     const client=createClient(supabaseUrl,supabaseKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:scope.bearer}}});
     await assertCurrentScope(scope);
     const result=postId?await client.rpc("get_public_follow_list",{p_mode:"following",p_user_id:owner}).limit(100).abortSignal(c.signal):await client.from("hoopfeed_post_shares").select("id,post_id,recipient_id,created_at").eq("recipient_id",owner).order("created_at",{ascending:false}).limit(100).abortSignal(c.signal);
     await assertCurrentScope(scope);if(c.signal.aborted)return;
     if(result.error||!Array.isArray(result.data))throw Error();
     const list=new Map<string,Choice>();
     for(const raw of result.data as unknown[]){
       if(!raw||typeof raw!=="object")continue;const r=raw as Record<string,unknown>;
       if(postId){if(!uuid(r.id)||!eligibleShareConnection(r,owner,followAccountsEnabled))continue;list.set(r.id,{id:r.id,label:typeof r.display_name==="string"&&r.display_name.trim()?r.display_name:"HoopCheck member",role:followAccountsEnabled?String(r.account_type):String(r.target_type)});}
       else if(r.recipient_id===owner&&uuid(r.post_id)){list.set(r.post_id,{id:r.post_id,label:"Shared HoopFeed post"});}
     }
     setRows([...list.values()]);setStatus(list.size?"":postId?"No eligible connections found.":"No accessible shared posts.");
   }catch{if(!c.signal.aborted){setRows([]);setStatus("Unable to load. Close and try again.");}}})();
   return()=>{c.abort();active.current=null;};
 },[owner,postId]);
 const sending=useRef(false);
 async function send(id:string){
   const c=active.current;if(!c||c.signal.aborted||sending.current||sent.includes(id)||!uuid(postId)||!uuid(id)||!rows.some(r=>r.id===id))return;
   sending.current=true;setBusy(true);setStatus("");
   try{
     const scope=await verified();if(!scope||scope.owner!==owner||c.signal.aborted)throw Error();
     await assertCurrentScope(scope);
     const response=await fetch("/api/hoopfeed/share",{method:"POST",headers:{Authorization:scope.bearer,"Content-Type":"application/json"},body:JSON.stringify({post_id:postId,recipient_id:id}),signal:c.signal,cache:"no-store"});
     const result=await response.json();await assertCurrentScope(scope);if(c.signal.aborted)return;
     if(response.ok&&result?.ok===true)setSent(old=>[...old,id]);
     setStatus(response.ok&&result?.ok===true?"Share confirmed.":response.status===403||response.status===404?"This connection cannot receive this post.":response.status===429?"Share limit reached. Try later.":"Share not confirmed. Try again.");
   }catch{if(!c.signal.aborted)setStatus("Share not confirmed. Try again.");}
   finally{sending.current=false;if(!c.signal.aborted)setBusy(false);}
 }
 const matches=rows.filter(r=>!postId||r.label.toLowerCase().includes(query.trim().toLowerCase()));
 return <dialog ref={dialog} className="hc-social-share-sheet" aria-labelledby="hc-social-share-title" onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
   <section className="hc-social-share-content">
    <div className="hc-social-share-grip" aria-hidden="true"/>
    <header><h2 id="hc-social-share-title">{postId?"Send to a connection":"Shared posts"}</h2><button type="button" className="hc-social-icon" aria-label="Close sharing" onClick={onClose}><HoopIcon name="x" size={22}/></button></header>
    {postId&&<label className="hc-social-share-search"><HoopIcon name="search" size={20}/><input aria-label="Find a connection" placeholder="Find a connection" value={query} maxLength={100} onChange={e=>setQuery(e.target.value)}/></label>}
    <div className="hc-social-share-list">
    {matches.map(r=><div key={r.id} className="hc-social-share-row">
      <span className="hc-social-share-avatar" aria-hidden="true">{postId?Array.from(r.label.trim())[0]?.toUpperCase()||"HC":<HoopIcon name="message-square"/>}</span>
      <div className="hc-social-share-name"><strong>{r.label}</strong>{r.role&&<small>{r.role}</small>}</div>
      <button type="button" className="hc-social-send" disabled={busy||sent.includes(r.id)} aria-label={postId?(sent.includes(r.id)?"Sent to ":"Send to ")+r.label:"Open shared post"} onClick={()=>postId?void send(r.id):onPost(r.id)}><HoopIcon name={sent.includes(r.id)?"check":postId?"arrow-up-right":"chevron-right"} size={22}/></button>
    </div>)}
    {rows.length>0&&matches.length===0&&<p role="status">No matching connections.</p>}
    </div>
    {status&&<p className="hc-social-share-status" role="status">{status}</p>}
   </section>
 </dialog>;
}
