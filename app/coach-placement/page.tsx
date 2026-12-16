"use client";
import { getEffectiveMembership } from "../../lib/billing/client-membership";

import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {supabase} from "../../lib/supabase";
import {getHoopCheckEntitlements} from "../../lib/membership-tier";
import HoopLoading from "../../components/HoopLoading";
import TeamLeaguePicker from "../../components/TeamLeaguePicker";
import CoachPlacementFollowUp from "../../components/CoachPlacementFollowUp";
import {useLanguage} from "../../components/LanguageProvider";
import {coachFollowUpText,placementMilestoneDate} from "../../lib/coach-placement/follow-up";
type Team={id:string;name:string;country:string|null;league_name:string|null};
type Request={id:string;team_id:string;status:string;requested_role:string|null;reviewer_note:string|null;created_at?:string;reviewed_at?:string|null};
const roles=["Head Coach","Assistant Coach","Associate Head Coach","Player Development Coach","Strength & Conditioning Coach","Other"];
export default function CoachPlacementPage(){
 const {language}=useLanguage();
 const [access,setAccess]=useState<"checking"|"wrong-role"|"unverified"|"locked"|"eligible"|"error">("checking");
 const [teams,setTeams]=useState<Team[]>([]);const [requests,setRequests]=useState<Request[]>([]);const [loading,setLoading]=useState(true);
 const [userId,setUserId]=useState("");const [teamId,setTeamId]=useState("");const [role,setRole]=useState(roles[0]);
 const [note,setNote]=useState("");const [message,setMessage]=useState("");const [saving,setSaving]=useState(false);
 const [premiumOwner,setPremiumOwner]=useState("");
 const generation=useRef(0);
 const submitInFlight=useRef(false);
 async function load(){
  const request=++generation.current;
  setLoading(true);setAccess("checking");setUserId("");setPremiumOwner("");setTeams([]);setRequests([]);
  try{
   const session=await supabase.auth.getSession();
   if(request!==generation.current)return;
   if(session.error)throw Error("Session unavailable");
   if(!session.data.session){window.location.replace("/login?next=/coach-placement");return;}
   const {user,access_token:token}=session.data.session;
   const verified=await supabase.auth.getUser(token);
   if(request!==generation.current)return;
   if(verified.error||verified.data.user?.id!==user.id)throw Error("Account verification unavailable");
   const header="Bearer "+token;
   const profile=await supabase.from("profiles").select("account_type,coach_verified").eq("id",user.id).setHeader("Authorization",header).maybeSingle();
   if(profile.error||!profile.data)throw Error("Coach profile unavailable");
   let next:"wrong-role"|"unverified"|"locked"|"eligible"="wrong-role";
   let teamRows:Team[]=[];let requestRows:Request[]=[];let premium=false;
   if(profile.data.account_type==="coach"){
    next="unverified";
    if(profile.data.coach_verified===true){
     const membership=await getEffectiveMembership(user.id);
     if(membership.error)throw Error("Membership unavailable");
     const entitlements=getHoopCheckEntitlements({accountType:"coach",subscription:membership.data});
     next=entitlements.canStartCoachIdentityVerification?"eligible":"locked";
     premium=entitlements.tier==="premium";
    }
    const historyQuery=premium&&process.env.NEXT_PUBLIC_HOOPCHECK_PREMIUM_COACH_TRACKER==="true"
      ? supabase.from("coach_team_requests").select("id,team_id,status,requested_role,reviewer_note,created_at,reviewed_at")
      : supabase.from("coach_team_requests").select("id,team_id,status,requested_role,reviewer_note");
    const requests=await historyQuery.eq("user_id",user.id).setHeader("Authorization",header).order("created_at",{ascending:false}).limit(20);
    if(request!==generation.current)return;
    if(requests.error||!requests.data)throw Error("Placement history unavailable");
    requestRows=requests.data as Request[];
    // Resolve the actual stored club IDs, including older or inactive clubs.
    // Do not substitute another club based on a similar name.
    const ids=[...new Set(requestRows.map(row=>row.team_id).filter(Boolean))];
    if(ids.length){
     const teams=await supabase.from("teams").select("id,name,country,league_name").in("id",ids).setHeader("Authorization",header);
     if(teams.error||!teams.data)throw Error("Placement history unavailable");
     teamRows=teams.data;
    }
   }
   const current=await supabase.auth.getSession();
   if(request!==generation.current)return;
   if(current.error||current.data.session?.user.id!==user.id||current.data.session?.access_token!==token)throw Error("Account changed");
   setUserId(user.id);setTeams(teamRows);setRequests(requestRows);setAccess(next);setPremiumOwner(premium?user.id:"");
  }catch{
   if(request===generation.current)setAccess("error");
  }finally{
   if(request===generation.current)setLoading(false);
  }
 }
 useEffect(()=>{
  void load();
  const {data}=supabase.auth.onAuthStateChange(event=>{
   if(event==="INITIAL_SESSION")return;
   generation.current++;
   setLoading(true);setUserId("");setPremiumOwner("");setTeamId("");setNote("");setMessage("");setTeams([]);setRequests([]);
   // Do not access Supabase again from inside Auth's synchronous callback.
   const request=generation.current;
   setTimeout(()=>{if(request===generation.current)void load();},0);
  });
  return ()=>{generation.current++;data.subscription.unsubscribe();};
 },[]);
 async function submit(){
  if(access!=="eligible"||!userId||submitInFlight.current)return;
  if(!teamId){setMessage("Select a team first.");return;}
  const request=generation.current;
  submitInFlight.current=true;setSaving(true);setMessage("");
  try{
   const session=await supabase.auth.getSession();
   if(request!==generation.current)return;
   if(session.error||session.data.session?.user.id!==userId)throw Error("Account changed");
   const verified=await supabase.auth.getUser(session.data.session.access_token);
   const current=await supabase.auth.getSession();
   if(request!==generation.current)return;
   if(verified.error||verified.data.user?.id!==userId||current.error||current.data.session?.user.id!==userId||current.data.session.access_token!==session.data.session.access_token)throw Error("Account changed");
   // Only these five pending-request columns are client writable.
   const {error}=await supabase.from("coach_team_requests")
     .insert({user_id:userId,team_id:teamId,requested_role:role,note:note.trim()||null,status:"pending"})
     .setHeader("Authorization","Bearer "+session.data.session.access_token);
   if(request!==generation.current)return;
   if(error)throw error;
   setMessage("Request submitted. An admin will review it.");setNote("");await load();
  }catch{
   if(request===generation.current)setMessage("Request could not be confirmed. Refresh your requests before trying again.");
  }finally{
   submitInFlight.current=false;setSaving(false);
  }
 }
 const tracker = process.env.NEXT_PUBLIC_HOOPCHECK_PREMIUM_COACH_TRACKER==="true" && access==="eligible" && userId && premiumOwner===userId;
 async function mayExportFollowUp(){
  if(!tracker)return false;
  const g=generation.current;
  const session=await supabase.auth.getSession();
  const token=session.data.session?.access_token;
  if(session.error||!token||session.data.session?.user.id!==userId)return false;
  const [auth,profile,member]=await Promise.all([
   supabase.auth.getUser(token),
   supabase.from("profiles").select("account_type,coach_verified,moderation_status").eq("id",userId).setHeader("Authorization","Bearer "+token).maybeSingle(),
   getEffectiveMembership(userId),
  ]);
  const current=await supabase.auth.getSession();
  const p=profile.data;
  return g===generation.current&&!auth.error&&auth.data.user?.id===userId&&!profile.error&&
    p?.account_type==="coach"&&p.coach_verified===true&&p.moderation_status==="normal"&&!member.error&&
    getHoopCheckEntitlements({accountType:"coach",subscription:member.data}).tier==="premium"&&
    !current.error&&current.data.session?.user.id===userId&&current.data.session.access_token===token;
 }
 if(loading)return <main className="page-shell"><div className="page-container"><HoopLoading label="Loading coach placement…"/></div></main>;
 return <main className="page-shell"><div className="page-container"><header className="hero-card"><p className="eyebrow">COACH CAREER</p><h1>TEAM PLACEMENT</h1><p className="muted">Request a coaching assignment with a professional team.</p></header><section className="dashboard-card" style={{marginTop:18}}>{access==="error"?<><h2>Coach placement could not be loaded</h2><button type="button" className="btn" onClick={()=>void load()}>Try again</button></>:access==="wrong-role"?<><h2>This area is for coach accounts.</h2><Link href="/account" className="btn">Back to Account</Link></>:access==="unverified"?<><h2>Verify your coach identity first</h2><p className="muted">Coach verification is required before requesting a team placement.</p><Link href="/verification" className="btn">Verify coach</Link></>:access==="locked"?<><h2>Coach membership required</h2><p className="muted">An active Pro or Premium membership is required to request placement.</p><Link href="/membership" className="btn">View membership</Link></>:access==="eligible"?<><h2>Request a team placement</h2><TeamLeaguePicker mode="team" label="Team" value={teamId} onChange={setTeamId} placeholder="Search for the team" disabled={saving} /><label htmlFor="placement-role">Requested role</label><select id="placement-role" disabled={saving} value={role} onChange={e=>setRole(e.target.value)}>{roles.map(r=><option key={r}>{r}</option>)}</select><label htmlFor="placement-note">Additional note (optional)</label><textarea id="placement-note" disabled={saving} value={note} onChange={e=>setNote(e.target.value)} rows={4} maxLength={1000}/><button type="button" className="btn" disabled={saving} onClick={submit}>{saving?"Submitting…":"Request team placement"}</button></>:null}{message&&<p className="muted" role="status">{message}</p>}</section>{requests.length>0&&<section className="dashboard-card" style={{marginTop:16}}><h2>Your requests</h2>{requests.map(r=><p key={r.id} className="muted">{teams.find(t=>t.id===r.team_id)?.name||"Team"} · {r.requested_role||"Coach"} · <strong>{r.status}</strong>{tracker&&placementMilestoneDate(r.created_at,language)?<span> · {coachFollowUpText(language,"submitted")} {placementMilestoneDate(r.created_at,language)}</span>:null}{tracker&&placementMilestoneDate(r.reviewed_at,language)?<span> · {coachFollowUpText(language,"reviewed")} {placementMilestoneDate(r.reviewed_at,language)}</span>:null}{r.reviewer_note?" · "+r.reviewer_note:""}</p>)}</section>}{tracker?<CoachPlacementFollowUp key={userId} canExport={mayExportFollowUp}/>:null}<p style={{marginTop:18}}><Link href="/account">Back to Account</Link></p></div></main>;
}
