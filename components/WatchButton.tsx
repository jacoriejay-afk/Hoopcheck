"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {supabase} from "../lib/supabase";
import {alerts,empty,fields,parseRow,patchFor,confirmed,type Row,type Key} from "../lib/watchlist-baseline";
type Props={targetType:"team"|"coach"|"league";targetId:string;targetName:string};
type View={kind:"loading"}|{kind:"error"}|{kind:"signed-out"}|{kind:"ready";owner:string;row:Row|null};
async function verified(expected?:string){
  const {data,error}=await supabase.auth.getSession();
  if(error)throw Error("Session unavailable");
  const s=data.session;
  if(!s){if(expected)throw Error("Account changed");return null;}
  if(expected&&s.user.id!==expected)throw Error("Account changed");
  const user=await supabase.auth.getUser(s.access_token);
  if(user.error||user.data.user?.id!==s.user.id)throw Error("Account verification failed");
  return {owner:s.user.id,bearer:"Bearer "+s.access_token};
}
export default function WatchButton(props:Props){return <Control key={props.targetType+":"+props.targetId} {...props}/>;}
function Control({targetType,targetId,targetName}:Props){
  const [view,setView]=useState<View>({kind:"loading"}),[open,setOpen]=useState(false),[saving,setSaving]=useState(false),[refresh,setRefresh]=useState(0),[message,setMessage]=useState("");
  const owner=useRef<string|null>(null),generation=useRef(0),pending=useRef<AbortController|null>(null);
  useEffect(()=>{
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="INITIAL_SESSION")return;
      if(event==="SIGNED_OUT"||(session?.user.id??null)!==owner.current){
        generation.current++;pending.current?.abort();pending.current=null;owner.current=null;
        setOpen(false);setSaving(false);setMessage("");setView({kind:"loading"});setRefresh(n=>n+1);
      }
    });
    return ()=>{generation.current++;pending.current?.abort();pending.current=null;owner.current=null;data.subscription.unsubscribe();};
  },[]);
  useEffect(()=>{
    const revision=++generation.current,c=new AbortController();
    pending.current?.abort();pending.current=c;setView({kind:"loading"});
    const current=()=>revision===generation.current&&pending.current===c&&!c.signal.aborted;
    const timeout=window.setTimeout(()=>{if(current()){c.abort();pending.current=null;setView({kind:"error"});}},15000);
    void(async()=>{try{
      const scope=await verified();if(!current())return;
      if(!scope){owner.current=null;setView({kind:"signed-out"});return;}
      owner.current=scope.owner;
      const r=await supabase.from("user_watchlists").select(fields).eq("user_id",scope.owner).eq("target_type",targetType).eq("target_id",targetId).setHeader("Authorization",scope.bearer).abortSignal(c.signal).maybeSingle();
      if(!current())return;
      if(r.error)throw Error("Read unavailable");
      const row=parseRow(r.data),latest=await supabase.auth.getSession();
      if(!current())return;
      if(latest.error||latest.data.session?.user.id!==scope.owner)throw Error("Account changed");
      setView({kind:"ready",owner:scope.owner,row});
    }catch{if(current())setView({kind:"error"});}
    finally{window.clearTimeout(timeout);if(pending.current===c)pending.current=null;}})();
    return ()=>{window.clearTimeout(timeout);c.abort();if(pending.current===c)pending.current=null;};
  },[targetType,targetId,refresh]);
  async function save(key:Key){
    if(view.kind!=="ready"||pending.current)return;
    const old=view.row,uid=view.owner,patch=patchFor(old,key);
    if(!patch)return;
    const revision=generation.current,c=new AbortController();pending.current=c;setSaving(true);setMessage("");
    const current=()=>revision===generation.current&&pending.current===c&&owner.current===uid&&!c.signal.aborted;
    const recover=()=>{setMessage("Change not confirmed. Refreshing saved settings.");setView({kind:"loading"});setRefresh(n=>n+1);};
    const timeout=window.setTimeout(()=>{if(current()){c.abort();pending.current=null;setSaving(false);recover();}},15000);
    try{
      const scope=await verified(uid);if(!current()||!scope)return;
      const r=old
        ? await supabase.from("user_watchlists").update(patch).eq("id",old.id).eq("user_id",uid).eq("target_type",targetType).eq("target_id",targetId)
          .eq("follow",old.follow).eq("notify",old.notify).eq("alert_reviews",old.alert_reviews).eq("alert_ratings",old.alert_ratings).eq("alert_updates",old.alert_updates)
          .setHeader("Authorization",scope.bearer).abortSignal(c.signal).select(fields).maybeSingle()
        : await supabase.from("user_watchlists").insert({...empty,...patch,user_id:uid,target_type:targetType,target_id:targetId})
          .setHeader("Authorization",scope.bearer).abortSignal(c.signal).select(fields).maybeSingle();
      if(!current())return;
      if(r.error)throw Error("Save unavailable");
      const row=parseRow(r.data);if(!confirmed(row,patch,old))throw Error("Save not confirmed");
      const latest=await supabase.auth.getSession();if(!current())return;
      if(latest.error||latest.data.session?.user.id!==uid)throw Error("Account changed");
      setView({kind:"ready",owner:uid,row});
    }catch{if(current())recover();}
    finally{window.clearTimeout(timeout);if(pending.current===c){pending.current=null;setSaving(false);}}
  }
  if(view.kind==="signed-out")return <Link className="btn dark" href="/login">＋ Follow</Link>;
  if(view.kind==="loading")return <button className="btn dark" type="button" disabled aria-busy="true">Loading…</button>;
  if(view.kind==="error")return <div className="watch-control"><button className="btn dark" type="button" onClick={()=>setRefresh(n=>n+1)}>Retry follow settings</button><small role="status">Follow settings unavailable.</small></div>;
  const state=view.row??empty,count=alerts.filter(k=>state[k]).length;
  return <div className="watch-control">
    <button className={"btn "+(state.follow?"watching":"dark")} type="button" disabled={saving} onClick={()=>setOpen(v=>!v)} aria-expanded={open} aria-label={"Follow and alert settings for "+targetName}>{saving?"Saving…":state.follow?"✓ Following":"＋ Follow"}</button>
    {open&&<div className="watch-menu"><strong>FOLLOW {targetType.toUpperCase()}</strong>
      <button type="button" disabled={saving} onClick={()=>void save("follow")}>{state.follow?"✓ Following this "+targetType:"＋ Follow this "+targetType}</button>
      <label><input type="checkbox" checked={state.alert_reviews} onChange={()=>void save("alert_reviews")} disabled={saving||!state.follow}/> New player reviews</label>
      <label><input type="checkbox" checked={state.alert_ratings} onChange={()=>void save("alert_ratings")} disabled={saving||!state.follow}/> New ratings</label>
      <label><input type="checkbox" checked={state.alert_updates} onChange={()=>void save("alert_updates")} disabled={saving||!state.follow}/> Organization updates</label>
      <small>{!state.follow?"Follow this organization first to receive alerts.":count+" basic alert type"+(count===1?"":"s")+" enabled"}</small>
      <small>Additional alert settings are not available in this release.</small>
    </div>}{message&&<small role="status">{message}</small>}
  </div>;
}
