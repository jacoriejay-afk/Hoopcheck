"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {supabase} from "../lib/supabase";
import {useLanguage} from "./LanguageProvider";
import {useAuthState} from "./AuthProvider";
import Surface from "./Surface";
import {rosterFields,rosterId,parseRosterSpot,rosterDraft,canManageRoster,type Spot} from "../lib/roster-board";
type Scope={owner:string;token:string};
type Snapshot={owner:string;spots:Spot[];canPost:boolean};
async function verify(owner:string):Promise<Scope>{
 const session=await supabase.auth.getSession(),s=session.data.session;
 if(session.error||s?.user.id!==owner||!s.access_token||/\s/.test(s.access_token))throw Error("Session unavailable");
 const user=await supabase.auth.getUser(s.access_token);
 if(user.error||user.data.user?.id!==owner)throw Error("Session unavailable");
 return {owner,token:s.access_token};
}
async function stillCurrent(scope:Scope){
 const next=await supabase.auth.getSession();
 if(next.error||next.data.session?.user.id!==scope.owner||next.data.session?.access_token!==scope.token)throw Error("Session changed");
}
async function approvedClaim(scope:Scope,teamId:string,signal:AbortSignal){
 const header="Bearer "+scope.token;
 const [claim,profile]=await Promise.all([
  supabase.from("profile_claim_requests").select("id").eq("requester_id",scope.owner).eq("entity_type","team").eq("entity_id",teamId).eq("status","approved").limit(1).setHeader("Authorization",header).abortSignal(signal).maybeSingle(),
  supabase.from("profiles").select("account_type,is_adult,moderation_status").eq("id",scope.owner).setHeader("Authorization",header).abortSignal(signal).maybeSingle()
 ]);
 if(claim.error||profile.error||signal.aborted)return false;
 return canManageRoster(profile.data?.account_type,profile.data?.is_adult,profile.data?.moderation_status,Boolean(claim.data?.id));
}
export default function TeamRosterSpots(props:{teamId:string;teamName:string}){
 const {userId}=useAuthState();
 return <Board key={props.teamId+":"+(userId??"guest")} {...props} owner={userId}/>;
}
function Board({teamId,teamName,owner}:{teamId:string;teamName:string;owner:string|null}){
 const {formatDate,t}=useLanguage();
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[failed,setFailed]=useState(false),[revision,setRevision]=useState(0);
 const [open,setOpen]=useState(false),[title,setTitle]=useState(""),[season,setSeason]=useState(""),[description,setDescription]=useState("");
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[closing,setClosing]=useState<string|null>(null);
 const pending=useRef<AbortController|null>(null),generation=useRef(0);
 const current=snapshot?.owner===owner?snapshot:null;
 useEffect(()=>{
  const {data}=supabase.auth.onAuthStateChange((event)=>{
   if(event==="INITIAL_SESSION")return;
   generation.current++;pending.current?.abort();pending.current=null;
   setSnapshot(null);setOpen(false);setClosing(null);setTitle("");setSeason("");setDescription("");setMessage("");setBusy(false);setRevision(n=>n+1);
  });
  return()=>{generation.current++;pending.current?.abort();pending.current=null;data.subscription.unsubscribe();};
 },[]);
 useEffect(()=>{
  if(!owner||!rosterId(teamId))return;
  const c=new AbortController(),g=++generation.current;pending.current=c;
  const active=()=>generation.current===g&&pending.current===c&&!c.signal.aborted;
  const timeout=setTimeout(()=>{if(active()){setFailed(true);c.abort();}},15000);
  void(async()=>{try{
   const scope=await verify(owner);if(!active())return;
   const header="Bearer "+scope.token;
   const [r,canPost]=await Promise.all([
    supabase.from("team_roster_spots").select(rosterFields).eq("team_id",teamId).eq("status","open").or("expires_at.is.null,expires_at.gt."+new Date().toISOString()).order("created_at",{ascending:false}).limit(20).setHeader("Authorization",header).abortSignal(c.signal),
    approvedClaim(scope,teamId,c.signal)
   ]);
   await stillCurrent(scope);if(!active())return;
   if(r.error||!Array.isArray(r.data)||r.data.length>20)throw Error("Unavailable");
   const parsed=r.data.map(row=>parseRosterSpot(row,teamId,"open")).filter((row):row is Spot=>row!==null);
   setSnapshot({owner,canPost,spots:[...new Map(parsed.map(row=>[row.id,row])).values()]});setFailed(false);
  }catch{if(active()){setSnapshot(null);setFailed(true);}}finally{clearTimeout(timeout);if(pending.current===c)pending.current=null;}})();
  return()=>{clearTimeout(timeout);c.abort();if(pending.current===c)pending.current=null;};
 },[owner,teamId,revision]);
 async function mutate(event?:FormEvent<HTMLFormElement>,spot?:Spot){
  event?.preventDefault();
  if(!owner||!current?.canPost||pending.current||!rosterId(teamId))return;
  const draft=spot?null:rosterDraft(title,season,description);
  if(!spot&&!draft){setMessage(t("rosterTitleRequired"));return;}
  if(spot&&(!rosterId(spot.id)||spot.team_id!==teamId||closing!==spot.id))return;
  const c=new AbortController(),g=generation.current;pending.current=c;
  const active=()=>generation.current===g&&pending.current===c&&!c.signal.aborted;
  const timeout=setTimeout(()=>{if(active()){c.abort();pending.current=null;setBusy(false);setSnapshot(null);setMessage("Change not confirmed. Refresh before retrying.");setRevision(n=>n+1);}},15000);
  setBusy(true);setMessage("");
  try{
   const scope=await verify(owner);
   if(!active()||!await approvedClaim(scope,teamId,c.signal))throw Error("Claim unavailable");
   await stillCurrent(scope);if(!active())return;
   const header="Bearer "+scope.token;
   const query=spot?supabase.from("team_roster_spots").update({status:"closed"}).eq("id",spot.id).eq("team_id",teamId).eq("status","open"):supabase.from("team_roster_spots").insert({...draft!,team_id:teamId,created_by:owner,status:"open"});
   const result=await query.setHeader("Authorization",header).abortSignal(c.signal).select(rosterFields).maybeSingle();
   await stillCurrent(scope);if(!active())return;
   const confirmed=parseRosterSpot(result.data,teamId,spot?"closed":"open");
   if(result.error||!confirmed||(spot?confirmed.id!==spot.id:confirmed.title!==draft!.title||confirmed.season!==draft!.season||confirmed.description!==draft!.description))throw Error("Unconfirmed");
   setOpen(false);setClosing(null);setTitle("");setSeason("");setDescription("");setMessage(spot?"Listing closed.":t("rosterPosted"));setSnapshot(null);setRevision(n=>n+1);
  }catch{if(active()){setSnapshot(null);setMessage("Change not confirmed. Only the original authorized listing owner can close it. Refresh before retrying.");setRevision(n=>n+1);}}
  finally{clearTimeout(timeout);if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 return <Surface as="section" className="hc-roster-spots">
  <div className="hc-roster-spots__heading"><div><p className="eyebrow">{t("rosterBoard")}</p><h2>{t("openRosterSpotsTitle")}<span>.</span></h2></div>{current?.canPost&&<button type="button" className="hc-roster-post-toggle" disabled={busy} onClick={()=>setOpen(v=>!v)}>{open?t("cancel"):t("postASpot")}</button>}</div>
  <p className="muted">Club-listed openings are not independently verified job offers.</p>
  {!owner?<p role="status">Sign in to view roster opportunities.</p>:!current?(failed?<><p role="status">Roster opportunities are currently unavailable. This does not mean the club has no openings.</p><button className="btn" type="button" onClick={()=>{setFailed(false);setRevision(n=>n+1);}}>Retry</button></>:<p role="status">Loading roster opportunities…</p>):current.spots.length?<div className="hc-roster-spots__list">{current.spots.map(spot=><Surface as="article" key={spot.id} className="hc-roster-spot"><span className="hc-roster-spot__badge">{t("open")}</span><h3>{spot.title}</h3>{spot.season&&<small>{t("season")} · {spot.season}</small>}{spot.description&&<p>{spot.description}</p>}<small>{t("posted")} {formatDate(spot.created_at)}</small>{current.canPost&&<>{closing===spot.id?<div><p>Only the original listing owner may close this opportunity.</p><button type="button" className="btn" disabled={busy} onClick={()=>void mutate(undefined,spot)}>Confirm close</button><button type="button" className="btn dark" disabled={busy} onClick={()=>setClosing(null)}>{t("cancel")}</button></div>:<button type="button" className="btn dark" disabled={busy} onClick={()=>setClosing(spot.id)}>Close my listing</button>}</>}</Surface>)}</div>:<p className="hc-roster-spots__empty">{t("noOpenRosterSpots").replace("{team}",teamName)}</p>}
  {open&&current?.canPost&&<Surface as="form" className="hc-roster-post-form" onSubmit={(event:FormEvent<HTMLFormElement>)=>void mutate(event)}><label>{t("positionOpportunityTitle")}<input value={title} onChange={event=>setTitle(event.target.value)} required maxLength={160} placeholder={t("rosterTitlePlaceholder")}/></label><label>{t("season")}<input value={season} onChange={event=>setSeason(event.target.value)} maxLength={80} placeholder={t("seasonPlaceholder")}/></label><label>{t("details")}<textarea value={description} onChange={event=>setDescription(event.target.value)} maxLength={2000} rows={3} placeholder={t("rosterDetailsPlaceholder")}/></label><button type="submit" className="btn" disabled={busy}>{busy?t("posting"):t("publishRosterSpot")}</button></Surface>}
  {message&&<p role="status" className="muted">{message}</p>}
 </Surface>;
}
