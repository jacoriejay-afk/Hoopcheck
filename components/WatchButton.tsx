"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {supabase} from "../lib/supabase";
import {alerts,empty,fields,trustFields,advancedFields,advancedWatchlistEnabled,parseRow,patchFor,confirmed,type Row,type WatchKey} from "../lib/watchlist-baseline";
type Props={targetType:"team"|"coach"|"league";targetId:string;targetName:string};
type View={kind:"loading"}|{kind:"error"}|{kind:"signed-out"}|{kind:"ready";owner:string;row:Row|null;trustSupported:boolean;advancedSupported:boolean};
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
      let trustSupported=targetType==="team"||targetType==="coach";
      let advancedSupported=targetType==="team"&&advancedWatchlistEnabled(process.env.NEXT_PUBLIC_HOOPCHECK_ADVANCED_WATCHLIST_ENABLED);
      const read=(selection:string)=>supabase.from("user_watchlists").select(selection).eq("user_id",scope.owner).eq("target_type",targetType).eq("target_id",targetId).setHeader("Authorization",scope.bearer).abortSignal(c.signal).maybeSingle();
      let r=await read(advancedSupported?advancedFields:trustSupported?trustFields:fields);
      if(current()&&advancedSupported&&r.error?.code==="42703"){advancedSupported=false;r=await read(trustFields);}
      if(current()&&trustSupported&&r.error?.code==="42703"){trustSupported=false;r=await read(fields); }
      if(!current())return;
      if(r.error)throw Error("Read unavailable");
      const row=parseRow(r.data,trustSupported,advancedSupported),latest=await supabase.auth.getSession();
      if(!current())return;
      if(latest.error||latest.data.session?.user.id!==scope.owner||"Bearer "+latest.data.session.access_token!==scope.bearer)throw Error("Account changed");
      setView({kind:"ready",owner:scope.owner,row,trustSupported,advancedSupported});
    }catch{if(current())setView({kind:"error"});}
    finally{window.clearTimeout(timeout);if(pending.current===c)pending.current=null;}})();
    return ()=>{window.clearTimeout(timeout);c.abort();if(pending.current===c)pending.current=null;};
  },[targetType,targetId,refresh]);
  async function save(key:WatchKey){
    if(view.kind!=="ready"||pending.current)return;
    const old=view.row,uid=view.owner,trustSupported=view.trustSupported,advancedSupported=view.advancedSupported,patch=patchFor(old,key);
    if(key==="alert_trust_score"&&!trustSupported)return;
    if((key==="muted"||key==="alert_roster_spots"||key==="alert_pay_warning")&&!advancedSupported)return;
    const selection=advancedSupported?advancedFields:trustSupported?trustFields:fields;
    if(!patch)return;
    const revision=generation.current,c=new AbortController();pending.current=c;setSaving(true);setMessage("");
    const current=()=>revision===generation.current&&pending.current===c&&owner.current===uid&&!c.signal.aborted;
    const recover=()=>{setMessage("Change not confirmed. Refreshing saved settings.");setView({kind:"loading"});setRefresh(n=>n+1);};
    const timeout=window.setTimeout(()=>{if(current()){c.abort();pending.current=null;setSaving(false);recover();}},15000);
    try{
      const scope=await verified(uid);if(!current()||!scope)return;
      const update=old?supabase.from("user_watchlists").update(patch).eq("id",old.id).eq("user_id",uid).eq("target_type",targetType).eq("target_id",targetId)
          .eq("follow",old.follow).eq("notify",old.notify).eq("alert_reviews",old.alert_reviews).eq("alert_ratings",old.alert_ratings).eq("alert_updates",old.alert_updates):null;
      if(update&&trustSupported&&typeof old?.alert_trust_score==="boolean")update.eq("alert_trust_score",old.alert_trust_score);
      if(update&&advancedSupported&&old)update.eq("alert_roster_spots",old.alert_roster_spots).eq("alert_pay_warning",old.alert_pay_warning).eq("muted",old.muted);
      const r=update
        ? await update.setHeader("Authorization",scope.bearer).abortSignal(c.signal).select(selection).maybeSingle()
        : await supabase.from("user_watchlists").insert({...empty,...patch,user_id:uid,target_type:targetType,target_id:targetId})
          .setHeader("Authorization",scope.bearer).abortSignal(c.signal).select(selection).maybeSingle();
      if(!current())return;
      if(r.error)throw Error("Save unavailable");
      const row=parseRow(r.data,trustSupported,advancedSupported);if(!confirmed(row,patch,old))throw Error("Save not confirmed");
      const latest=await supabase.auth.getSession();if(!current())return;
      if(latest.error||latest.data.session?.user.id!==uid||"Bearer "+latest.data.session.access_token!==scope.bearer)throw Error("Account changed");
      setView({kind:"ready",owner:uid,row,trustSupported,advancedSupported});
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
      {view.trustSupported&&<><label><input type="checkbox" checked={view.row?.alert_trust_score===true} onChange={()=>void save("alert_trust_score")} disabled={saving||!state.follow}/> Trust Score changes</label><small>Set your Trust Score alert preference. Delivery requires the history service to be active.</small></>}
      {view.advancedSupported?<><label><input type="checkbox" checked={view.row?.alert_roster_spots===true} onChange={()=>void save("alert_roster_spots")} disabled={saving||!state.follow}/> Verified roster openings</label>
      <label><input type="checkbox" checked={view.row?.alert_pay_warning===true} onChange={()=>void save("alert_pay_warning")} disabled={saving||!state.follow}/> Verified payment warnings</label>
      <label><input type="checkbox" checked={view.row?.muted===true} onChange={()=>void save("muted")} disabled={saving||!state.follow}/> Pause advanced alerts</label>
      <small>Preferences are saved separately from basic alerts. Roster and payment warning delivery requires accepted data and notification services.</small></>:<small>Roster and pay-warning alerts are not available in this release.</small>}
    </div>}{message&&<small role="status">{message}</small>}
  </div>;
}
