"use client";

import SupportTicketThread from "../../../components/SupportTicketThread";
import HoopLoading from "../../../components/HoopLoading";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import DirectoryCorrectionApproval from "../../../components/DirectoryCorrectionApproval";
import {correctionSubject,parseCorrectionForReview,supportReviewStatuses,type SupportReviewStatus} from "../../../apps/mobile/src/native/dataCorrection";
import {readWithDeadline} from "../../../apps/mobile/src/native/readDeadline";
import {confirmStaffSupportTransition} from "../../../lib/staff-support-transition";
import {createSupportSessionScope} from "../../../lib/support-session-scope";
import {supabase} from "../../../lib/supabase";

type Ticket={id:string;requester_id:string;subject:string;category:string;priority:string;status:string;description:string;created_at:string};
const pageSize=50;

export default function AdminSupport(){
 const [tickets,setTickets]=useState<Ticket[]>([]),[message,setMessage]=useState(""),[loading,setLoading]=useState(true),[correctionsOnly,setCorrectionsOnly]=useState(false),[page,setPage]=useState(0),[more,setMore]=useState(false),[busy,setBusy]=useState(false),[scopeActive,setScopeActive]=useState(true);
 const [threadId,setThreadId]=useState<string|null>(null);
 const [threadScope,setThreadScope]=useState<ReturnType<typeof createSupportSessionScope>|null>(null);
 const scopeRef=useRef(createSupportSessionScope()),generation=useRef(0),lock=useRef(false);
 function invalidate(scope:ReturnType<typeof createSupportSessionScope>){
  if(scopeRef.current!==scope)return;
  scope.invalidate();generation.current++;setScopeActive(false);setTickets([]);setThreadId(null);setMore(false);setLoading(false);setBusy(false);setMessage("Staff session changed. Refresh to verify access again.");
 }
 async function authorized(scope:ReturnType<typeof createSupportSessionScope>){
  const before=await readWithDeadline(()=>supabase.auth.getSession()),session=before.data.session;
  if(!scope.active||before.error||!session||!scope.bind(session.user.id))throw Error("Session changed");
  const bearer="Bearer "+session.access_token;
  const role=await readWithDeadline(()=>supabase.rpc("is_current_user_admin_or_moderator").setHeader("Authorization",bearer));
  await checkOwner(scope);
  if(role.error||role.data!==true)throw Error("Staff access required");
  return bearer;
 }
 async function checkOwner(scope:ReturnType<typeof createSupportSessionScope>){
  const after=await readWithDeadline(()=>supabase.auth.getSession());
  if(after.error||!scope.matches(after.data.session?.user.id)){invalidate(scope);throw Error("Session changed");}
 }
 async function load(only:boolean,index:number,scope=scopeRef.current){
  if(!scope.active)return;
  const request=++generation.current;
  setLoading(true);setTickets([]);setMore(false);
  try{
   const bearer=await authorized(scope);
   let query=supabase.from("support_tickets").select("id,requester_id,subject,category,priority,status,description,created_at").setHeader("Authorization",bearer);
   if(only)query=query.eq("category","team_request").eq("subject",correctionSubject);
   const result=await readWithDeadline(()=>query.order("created_at",{ascending:false}).order("id",{ascending:false}).range(index*pageSize,index*pageSize+pageSize));
   await checkOwner(scope);
   if(!scope.active||request!==generation.current)return;
   if(result.error||!Array.isArray(result.data)||result.data.length>pageSize+1||new Set(result.data.map(row=>row.id)).size!==result.data.length||only&&result.data.some(row=>row.category!=="team_request"||row.subject!==correctionSubject))throw Error("Invalid queue");
   setTickets(result.data.slice(0,pageSize) as Ticket[]);setMore(result.data.length>pageSize);
  }catch{if(scope.active&&request===generation.current)setMessage("Unable to load the staff queue. Verify your access and retry.");}
  finally{if(scope.active&&request===generation.current)setLoading(false);}
 }
 useEffect(()=>{
  const scope=createSupportSessionScope();scopeRef.current=scope;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{if(!scope.observe(session?.user.id))invalidate(scope);});
  void load(false,0,scope);
  return()=>{scope.invalidate();generation.current++;subscription.unsubscribe();};
 },[]);
 function selectQueue(only:boolean,index:number){
  if(lock.current||!scopeActive)return;
  setCorrectionsOnly(only);setPage(index);setThreadId(null);setMessage("");void load(only,index);
 }
 async function update(id:string,status:SupportReviewStatus){
  const scope=scopeRef.current;
  if(lock.current||!scope.active||!tickets.some(t=>t.id===id)||!supportReviewStatuses.includes(status))return;
  lock.current=true;setBusy(true);setMessage("");
  try{
   const bearer=await authorized(scope);
   await confirmStaffSupportTransition(id,status,{
    verify:()=>checkOwner(scope),
    write:()=>readWithDeadline(()=>supabase.rpc("admin_update_support_ticket",{p_ticket_id:id,p_status:status}).setHeader("Authorization",bearer)),
    read:()=>readWithDeadline(()=>supabase.from("support_tickets").select("id,status,updated_at,resolved_at").eq("id",id).setHeader("Authorization",bearer).maybeSingle()),
   });
   setMessage("Ticket status confirmed. No directory record was changed.");await load(correctionsOnly,page,scope);
  }catch{if(scope.active)setMessage("Ticket update could not be confirmed. Refresh the queue before retrying.");}
  finally{lock.current=false;if(scope.active)setBusy(false);}
 }
 return <main className="page-shell admin-light-shell"><div className="page-container">
  <header className="topbar"><Link href="/dashboard" className="brand">HOOPCHECK ADMIN</Link><nav className="topnav"><Link href="/admin/analytics">Analytics</Link><Link href="/admin/users">Users</Link><Link href="/admin/reviews">Reviews</Link><Link href="/admin/safety-center">Safety Center</Link></nav></header>
  <section className="hero-card"><p className="eyebrow">FOUNDER SUPPORT</p><h1>Support ticket queue.</h1><p className="muted">Operational support queue for <a href="mailto:HoopCheck@outlook.com">HoopCheck@outlook.com</a>. Changing status does not send a reply.</p></section>
  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="btn" type="button" disabled={busy||!scopeActive} aria-pressed={!correctionsOnly} onClick={()=>selectQueue(false,0)}>All support tickets</button><button className="btn dark" type="button" disabled={busy||!scopeActive} aria-pressed={correctionsOnly} onClick={()=>selectQueue(true,0)}>Data correction requests</button><button className="btn" type="button" disabled={busy||loading||!scopeActive} onClick={()=>selectQueue(correctionsOnly,page)}>Refresh queue</button></div>
  {correctionsOnly?<p className="muted">Correction requests are filtered before pagination. Review the proposed change and independently verify the source. Resolving a ticket does not approve or edit directory data.</p>:null}
  {message&&<div className="message" role="status" style={{marginTop:18}}>{message}</div>}
  {loading?<HoopLoading variant="inline" label="Loading tickets..." />:<section className="grid" style={{marginTop:18}}>{tickets.map(t=>{
   const correction=parseCorrectionForReview(t);
   return <article className="dashboard-card" key={t.id}><div className="eyebrow">{t.status} · {t.priority}</div><h2>{t.subject}</h2><p className="muted">{t.category} · {new Date(t.created_at).toLocaleString()}</p>
   {correction?<section aria-label="Unverified directory correction"><p><Link href={correction.path}>Open {correction.kind} record</Link></p><p>Field: {correction.field}</p><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{correction.proposed}</p><p style={{overflowWrap:"anywhere"}}>Unverified evidence: {correction.source||"Not supplied"}</p></section>:<p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{t.description}</p>}
   {correction?<DirectoryCorrectionApproval key={JSON.stringify([t.id,t.description,t.status])} ticketId={t.id} description={t.description} status={t.status} correction={correction} onApplied={()=>{setMessage("Directory review decision confirmed.");void load(correctionsOnly,page);}}/>:null}
   <button type="button" className="btn" aria-expanded={threadId===t.id} onClick={()=>{setThreadScope(scopeRef.current);setThreadId(current=>current===t.id?null:t.id);}}>{threadId===t.id?"Hide responses":"Open private responses"}</button>
   {scopeActive&&threadScope&&threadId===t.id?<SupportTicketThread key={t.id} staff ticketId={t.id} requesterId={t.requester_id} scope={threadScope}/>:null}
   <p className="muted" style={{fontSize:12}}>Requester: {t.requester_id}</p><div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{supportReviewStatuses.map(s=><button key={s} type="button" disabled={busy||!scopeActive||t.status===s} className="btn dark" onClick={()=>void update(t.id,s)}>{s.replaceAll("_"," ")}</button>)}</div></article>;
  })}{!tickets.length&&<div className="dashboard-card"><h2>No tickets.</h2></div>}</section>}
  <nav aria-label="Support queue pages" style={{display:"flex",gap:8,marginTop:18}}><button className="btn" disabled={page===0||busy||loading||!scopeActive} onClick={()=>selectQueue(correctionsOnly,page-1)}>Previous</button><span>Page {page+1}</span><button className="btn" disabled={!more||busy||loading||!scopeActive} onClick={()=>selectQueue(correctionsOnly,page+1)}>Next</button></nav>
 </div></main>;
}
