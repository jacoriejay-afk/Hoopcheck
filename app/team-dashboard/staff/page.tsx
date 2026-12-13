"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {createClient} from "@supabase/supabase-js";
import {supabase,supabaseUrl,supabaseKey} from "../../../lib/supabase";
import {requestStaffConfirmed,acceptedStaffClubAccess,staffClubKey,rosterExpiryFromDate,type StaffOperation,type Club,type StaffData,type Opening} from "../../../lib/team-hq-staff-client.mjs";

const ENABLED=process.env.NEXT_PUBLIC_TEAM_HQ_STAFF_ACCEPTED==="true";
const SCOPED=ENABLED&&process.env.NEXT_PUBLIC_TEAM_HQ_SCOPED_STAFF_ACCEPTED==="true";
const empty:StaffData={staff:[],invitations:[]};

export default function TeamStaffPage(){
 const [owner,setOwner]=useState("");const [clubs,setClubs]=useState<Club[]>([]);const [club,setClub]=useState("");
 const [data,setData]=useState<StaffData>(empty);const [email,setEmail]=useState("");const [invitation,setInvitation]=useState("");
 const [message,setMessage]=useState("");const [busy,setBusy]=useState(false);const [created,setCreated]=useState("");
 const [rosterOnly,setRosterOnly]=useState(false),[openings,setOpenings]=useState<Opening[]|null>(null);
 const [title,setTitle]=useState(""),[season,setSeason]=useState(""),[description,setDescription]=useState("");
 const [expiryDates,setExpiryDates]=useState<Record<string,string>>({});
 function clearRoster(){setOpenings(null);setTitle("");setSeason("");setDescription("");setExpiryDates({});}
 const current=useRef("");const active=useRef<AbortController|null>(null);const selected=useRef("");
 useEffect(()=>{
  if(!ENABLED)return;
  let alive=true,epoch=0;
  const clear=(id:string)=>{active.current?.abort();active.current=null;current.current=id;setOwner(id);clearRoster();setClubs([]);selected.current="";setClub("");setData(empty);setEmail("");setInvitation("");setCreated("");setMessage("");setBusy(false);};
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{epoch++;const id=session?.user.id??"";if(alive&&id!==current.current)clear(id);});
  const initial=epoch;
  void supabase.auth.getUser().then(({data:{user},error})=>{if(alive&&epoch===initial)clear(!error&&user?user.id:"");}).catch(()=>{if(alive&&epoch===initial)clear("");});
  return()=>{alive=false;subscription.unsubscribe();active.current?.abort();current.current="";};
 },[]);
 async function getSession(){const {data:{session},error}=await supabase.auth.getSession();return !error&&session?{userId:session.user.id,token:session.access_token}:null;}
 function execute(operation:StaffOperation,id:string,signal:AbortSignal){return requestStaffConfirmed({enabled:ENABLED,scoped:SCOPED,ownerId:id,getSession,operation,signal,rpc:(op,token,sig)=>{const client=createClient(supabaseUrl,supabaseKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:"Bearer "+token}}});return (SCOPED?client.rpc("team_hq_scoped_staff_execute",{p_operation:op}):client.rpc("team_hq_staff_execute",{p_operation:op})).abortSignal(sig);}});}
 async function run(operation:StaffOperation){
  if(!ENABLED||!owner||active.current||("clubId" in operation&&staffClubKey(operation)!==selected.current))return;
  const id=owner,c=new AbortController();active.current=c;setBusy(true);setMessage("");setCreated("");
  if(operation.action==="list_clubs"||operation.action==="roster_clubs"){clearRoster();setRosterOnly(operation.action==="roster_clubs");setClubs([]);selected.current="";setClub("");setData(empty);}
  if(operation.action==="list_staff")setData(empty);
  try{
   const {receipt:r,readback}=await execute(operation,id,c.signal);
   if(c.signal.aborted||current.current!==id)return;
   if(operation.action==="list_clubs"||operation.action==="roster_clubs"){setClubs(r as Club[]);selected.current="";setClub("");}
   else if(operation.action==="list_staff"){setData(r as StaffData);}
   else if(operation.action==="roster_list")setOpenings(r as Opening[]);
   else if(operation.action==="roster_create"||operation.action==="roster_close"||operation.action==="roster_set_expiry"){clearRoster();setOpenings(readback as Opening[]);setMessage(operation.action==="roster_create"?"Opening created and confirmed.":operation.action==="roster_close"?"Opening closure confirmed.":"Opening expiry confirmed.");}
   else if(operation.action==="invite"){setCreated((r as {invitationId:string}).invitationId);setEmail("");setData(readback as StaffData);setMessage("Invitation confirmed. Share the invitation ID privately with the intended verified email address.");}
   else if(operation.action==="accept"){setInvitation("");if(SCOPED){const access=acceptedStaffClubAccess(r,readback);clearRoster();setData(empty);setEmail("");setRosterOnly(access.rosterOnly);setClubs(access.clubs);selected.current=access.selected;setClub(access.selected);setMessage("Invitation accepted and club access confirmed. Roster management is available only when separately enabled.");}else setMessage("Invitation acknowledged. Refresh access before using staff capabilities.");}
   else{setData(readback as StaffData);setMessage("Staff grant revocation confirmed.");}
  }catch{if(!c.signal.aborted&&current.current===id){setOpenings(null);setData(empty);setCreated("");setMessage("Request could not be confirmed. Refresh before retrying.");}}
  finally{if(active.current===c){active.current=null;if(current.current===id)setBusy(false);}}
 }
 const scope=clubs.find(x=>staffClubKey(x)===club);
 if(!ENABLED)return <main className="page-shell"><div className="page-container"><section className="dashboard-card"><h1>Team HQ staff</h1><p>Staff management is not available yet.</p><Link className="btn" href="/team-dashboard">Back to Team HQ</Link></section></div></main>;
 return <main className="page-shell"><div className="page-container"><section className="hero-card"><p className="eyebrow">TEAM HQ</p><h1>Club staff</h1><p>{SCOPED?"Manage verified invitations for eligible men’s and women’s clubs.":"Manage verified invitations for eligible men's clubs."} Club owner approval is required to manage staff.</p><Link href="/team-dashboard" className="btn">Back to Team HQ</Link></section>
 {!owner?<section className="dashboard-card"><p>Sign in to manage or accept a staff invitation.</p><Link className="btn" href="/login">Sign in</Link></section>:<>
 <section className="dashboard-card"><h2>Your clubs</h2><button className="btn" disabled={busy} onClick={()=>void run({action:"list_clubs"})}>Load approved clubs</button>
 {SCOPED&&process.env.NEXT_PUBLIC_TEAM_HQ_ROSTER_ACCEPTED==="true"&&<button className="btn" disabled={busy} onClick={()=>void run({action:"roster_clubs"})}>Load clubs I manage openings for</button>}
 <label className="hc-claim-field">Club<select disabled={busy} value={club} onChange={e=>{clearRoster();selected.current=e.target.value;setClub(selected.current);setData(empty);setCreated("");setMessage("");setEmail("");}}><option value="">Select a club</option>{clubs.map(c=><option key={staffClubKey(c)} value={staffClubKey(c)}>{(c.directory==="women"?"Women’s club: ":"Men’s club: ")+c.clubId}</option>)}</select></label>
 {SCOPED&&scope&&process.env.NEXT_PUBLIC_TEAM_HQ_ROSTER_ACCEPTED==="true"&&<section><h3>Roster openings</h3>
 <button className="btn" disabled={busy} onClick={()=>void run({action:"roster_list",...scope})}>Refresh openings</button>
 {openings?.length===0&&<p>No openings listed.</p>}
 {openings?.map(row=><article key={row.id}><h4>{row.title} · {row.status}</h4><p>{row.season}</p><p>{row.description}</p><p>{row.expiresAt?"Expires (UTC): "+new Date(row.expiresAt).toISOString().slice(0,10):"No expiry set"}</p>
 {row.status==="open"&&<><label className="hc-claim-field">Expiry date (end of day UTC)<input type="date" value={expiryDates[row.id]??""} disabled={busy} onChange={e=>setExpiryDates(old=>({...old,[row.id]:e.target.value}))}/></label><button className="btn" disabled={busy||!rosterExpiryFromDate(expiryDates[row.id])} onClick={()=>{const expiresAt=rosterExpiryFromDate(expiryDates[row.id]);if(expiresAt&&window.confirm("Set this opening expiry (UTC)?"))void run({action:"roster_set_expiry",...scope,openingId:row.id,expiresAt});}}>Set my opening expiry</button><button className="btn" disabled={busy} onClick={()=>{if(window.confirm("Close this opening?"))void run({action:"roster_close",...scope,openingId:row.id});}}>Close my opening</button></>}</article>)}
 <label className="hc-claim-field">Opening title<input value={title} maxLength={160} disabled={busy} onChange={e=>setTitle(e.target.value)}/></label>
 <label className="hc-claim-field">Season (optional)<input value={season} maxLength={80} disabled={busy} onChange={e=>setSeason(e.target.value)}/></label>
 <label className="hc-claim-field">Details (optional)<textarea value={description} maxLength={2000} disabled={busy} onChange={e=>setDescription(e.target.value)}/></label>
 <button className="btn" disabled={busy||title.trim().length<3} onClick={()=>void run({action:"roster_create",...scope,title,season,description})}>Create opening</button></section>}
 {rosterOnly&&scope?<p role="status">Delegated club access. Staff invitations and grant administration require a separate approved owner claim.</p>:null}
 {!rosterOnly&&<><button className="btn" disabled={busy||!scope} onClick={()=>{if(scope)void run({action:"list_staff",...scope});}}>Refresh staff list</button>
 <label className="hc-claim-field">Verified organization staff email<input type="email" maxLength={254} disabled={busy||!club} value={email} onChange={e=>setEmail(e.target.value)}/></label>
 <button className="btn" disabled={busy||!scope||!email.trim()} onClick={()=>{if(scope)void run({action:"invite",...scope,email:email.trim()});}}>Create invitation</button>
 {created&&<label className="hc-claim-field">Invitation ID (share privately)<input readOnly value={created} onFocus={e=>e.target.select()}/></label>}
 <h3>Current staff</h3>{data.staff.map(s=><div key={s.userId}><p>{s.userId} · {new Date(s.acceptedAt).toLocaleDateString()}</p><button className="btn dark" disabled={busy} onClick={()=>{if(scope&&window.confirm("Revoke this staff member's access?"))void run({action:"revoke",...scope,userId:s.userId});}}>Revoke</button></div>)}
 <h3>Pending invitations</h3>{data.invitations.map(i=><p key={i.invitationId}>{i.email} · Expires {new Date(i.expiresAt).toLocaleDateString()} · {i.invitationId}</p>)}</>}
 </section><section className="dashboard-card"><h2>Accept an invitation</h2><label className="hc-claim-field">Invitation ID<input value={invitation} maxLength={36} disabled={busy} onChange={e=>setInvitation(e.target.value)}/></label><button className="btn" disabled={busy||!invitation.trim()} onClick={()=>void run({action:"accept",invitationId:invitation.trim()})}>Accept verified invitation</button></section></>}
 {busy&&<p role="status">Checking staff authorization…</p>}{message&&<p role="status">{message}</p>}</div></main>;
}
