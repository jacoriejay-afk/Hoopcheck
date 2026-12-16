"use client";
import {recruitingBoard,recruitingBoardCopy,formatBoardCounts} from "../lib/player-market/recruiting-board";
import {useLanguage} from "./LanguageProvider";
import {useEffect,useRef,useState} from "react";
import {type MarketTransport,type MarketRecruiterTeam,type MarketRecruiterJob,type MarketRecruiterApplicant,marketStatusLabel,marketPageSize,validRecruiterPage,marketNextPageAllowed,confirmRecruiterMutation} from "../lib/player-market-client";
export default function RecruiterMarketPanel({transport,showPremiumBoard=false}:{transport:MarketTransport;showPremiumBoard?:boolean}){
 const {language}=useLanguage();
 const boardText=recruitingBoardCopy(language);
 const [teams,setTeams]=useState<MarketRecruiterTeam[]>([]),[jobs,setJobs]=useState<MarketRecruiterJob[]>([]),[applicants,setApplicants]=useState<MarketRecruiterApplicant[]>([]);
 const [team,setTeam]=useState(""),[title,setTitle]=useState(""),[position,setPosition]=useState(""),[description,setDescription]=useState(""),[deadline,setDeadline]=useState(""),[selected,setSelected]=useState("");
 const [error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
 const [boardClock,setBoardClock]=useState(0);
 const locked=useRef(false),mutationRequest=useRef<AbortController|null>(null);
 useEffect(()=>()=>{mutationRequest.current?.abort();mutationRequest.current=null;locked.current=false;},[transport]);
 const [jobOffset,setJobOffset]=useState(0),[applicantOffset,setApplicantOffset]=useState(0);
 useEffect(()=>{let live=true;const controller=new AbortController();setLoading(true);setTeams([]);setJobs([]);setApplicants([]);setError("");
 async function load(){try{
  const [a,b]=await Promise.all([transport<MarketRecruiterTeam[]>({action:"recruiter_teams"},controller.signal),transport<MarketRecruiterJob[]>({action:"recruiter_jobs",offset:jobOffset},controller.signal)]);
  if(!live)return;
  if(!a.ok||!b.ok){setError(!a.ok?a.error:!b.ok?b.error:"Unavailable");return;}
  if(!validRecruiterPage(b.data))throw Error("Invalid opportunity page");
  let rows:MarketRecruiterApplicant[]=[];
  if(selected&&b.data.some(job=>job.id.toLowerCase()===selected.toLowerCase())){
   const c=await transport<MarketRecruiterApplicant[]>({action:"recruiter_applicants",jobId:selected,offset:applicantOffset},controller.signal);
   if(!live)return;if(!c.ok){setError(c.error);return;}
   if(!validRecruiterPage(c.data,selected))throw Error("Invalid applicant scope");
   rows=c.data;
  }else if(selected){setSelected("");setApplicantOffset(0);}
  if(live){setTeams(a.data);setJobs(b.data);setApplicants(rows);setBoardClock(Date.now());}
 }catch{if(live)setError("Recruiter HQ unavailable. Refresh and check status.");}finally{if(live)setLoading(false);}}void load();return()=>{live=false;controller.abort();};},[transport,selected,revision,jobOffset,applicantOffset]);
 function selectJob(id:string){if(busy||!jobs.some(j=>j.id===id))return;setApplicantOffset(0);setSelected(id);}
 function changeJobPage(step:-1|1){if(busy)return;setSelected("");setApplicantOffset(0);setJobOffset(n=>Math.max(0,n+step*marketPageSize));}
 function changeApplicantPage(step:-1|1){if(busy||!selected)return;setApplicantOffset(n=>Math.max(0,n+step*marketPageSize));}
 async function mutate(op:Parameters<MarketTransport>[0],message:string){
  if(locked.current||loading||error)return;locked.current=true;const c=new AbortController();mutationRequest.current=c;setBusy(true);setError("");setNotice("");
  try{
   const result=await confirmRecruiterMutation(transport,op,{jobOffset,applicantOffset,selected,jobs,applicants},c.signal);
   if(mutationRequest.current!==c||c.signal.aborted)return;
   if(result.ok){
    setNotice(result.data==="acknowledged"?"Closure acknowledged. Closed applicants are not returned by the private list; persisted closure cannot be verified here.":message);
    if(op.action==="draft_job"){setSelected("");setApplicantOffset(0);setJobOffset(0);setTitle("");setPosition("");setDescription("");setDeadline("");}
    setRevision(v=>v+1);
   }else setError(result.error);
  }finally{if(mutationRequest.current===c){mutationRequest.current=null;locked.current=false;setBusy(false);}}
 }
 const board=showPremiumBoard&&!loading&&!error?recruitingBoard(teams,jobs,selected,applicants,boardClock):null;
 return <section className="hc-market-court" aria-label="Recruiter HQ"><header className="hc-market-court__masthead"><p className="eyebrow">CLUB RECRUITMENT</p><h1>Recruiter HQ</h1><p>Manage recruiting opportunities for authorized teams. Drafts require independent vacancy verification and moderation before publication.</p></header>
 {error&&<><p role="alert">{error}</p><button type="button" className="btn dark" disabled={busy} onClick={()=>setRevision(v=>v+1)}>Refresh and check status</button></>}{notice&&<p role="status">{notice}</p>}{loading&&<p role="status">Loading recruiting workspace…</p>}
 {board?<section className="dashboard-card" aria-label={boardText.title}>
  <p className="eyebrow">Premium</p><h2>{boardText.title}</h2>
  <p>{formatBoardCounts(boardText.opportunities,{active:board.active,drafts:board.drafts},language)}</p>
  {board.dueSoon.length?<><h3>{boardText.deadlines}</h3>{board.dueSoon.map(job=><button key={job.id} className="btn dark" type="button" disabled={busy} onClick={()=>selectJob(job.id)}>{job.position} · {job.title} · {new Date(job.deadline).toLocaleDateString(language)}</button>)}</>:<p>{boardText.empty}</p>}
  {board.selectedTitle?<p>{board.selectedTitle}: {formatBoardCounts(boardText.applicants,board.stages,language)}</p>:null}
 </section>:null}
 {!loading&&!error&&<><form onSubmit={e=>{e.preventDefault();const stamp=Date.parse(deadline+"T23:59:59Z");if(!teams.some(t=>t.team_id===team)||!Number.isFinite(stamp)||stamp<=Date.now()){setError("Select an authorized team and a future deadline.");return;}void mutate({action:"draft_job",teamId:team,title,position,description,deadline:new Date(stamp).toISOString()},"Draft saved for review.");}}>
 <h2>Draft an opportunity</h2><label>Authorized team<select required value={team} onChange={e=>setTeam(e.target.value)}><option value="">Choose team</option>{teams.map(t=><option key={t.team_id} value={t.team_id}>{t.team_name}</option>)}</select></label>
 <label>Job title<input required minLength={3} maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Position<input required maxLength={40} value={position} onChange={e=>setPosition(e.target.value)}/></label><label>Description<textarea required maxLength={4000} value={description} onChange={e=>setDescription(e.target.value)}/></label><label>Deadline (UTC)<input type="date" required value={deadline} onChange={e=>setDeadline(e.target.value)}/></label><button className="btn" disabled={busy||!teams.length}>Save draft</button></form>
 <h2>My opportunities</h2>{!jobs.length&&<p>No opportunities on this page.</p>}{jobs.map(j=><article className="dashboard-card hc-market-court__result" key={j.id}><h3>{j.title}</h3><p>{j.team_name} · {j.position} · {j.status}</p><button className="btn dark" disabled={busy} onClick={()=>selectJob(j.id)} aria-pressed={selected===j.id}>View applicants</button>{(j.status==="draft"||j.status==="active")&&<button className="btn dark" disabled={busy} onClick={()=>void mutate({action:"close_job",jobId:j.id,filled:false},"Opportunity closed.")}>Close</button>}{j.status==="active"&&<button className="btn" disabled={busy} onClick={()=>void mutate({action:"close_job",jobId:j.id,filled:true},"Opportunity marked filled.")}>Mark filled</button>}</article>)}
 <div role="group" aria-label="Opportunity pages"><button type="button" className="btn dark" disabled={busy||jobOffset===0} onClick={()=>changeJobPage(-1)}>Previous opportunities</button><button type="button" className="btn dark" disabled={busy||!marketNextPageAllowed(jobOffset,jobs.length)} onClick={()=>changeJobPage(1)}>Next opportunities</button></div>
 {selected&&<><h2>Applicants</h2>{!applicants.length&&<p>No eligible applicants to show.</p>}{applicants.map(a=><article className="dashboard-card hc-market-court__result" key={a.id}><h3>{a.display_name||"Player"}</h3><p>{a.position||"Position not listed"} · {marketStatusLabel(a.status)}</p>{a.status==="submitted"&&<button className="btn dark" disabled={busy} onClick={()=>void mutate({action:"recruiter_transition",applicationId:a.id,status:"viewed"},"Application viewed.")}>Mark viewed</button>}{(a.status==="submitted"||a.status==="viewed")&&<button className="btn" disabled={busy} onClick={()=>void mutate({action:"recruiter_transition",applicationId:a.id,status:"shortlisted"},"Player shortlisted.")}>Shortlist</button>}{["submitted","viewed","shortlisted"].includes(a.status)&&<button className="btn dark" disabled={busy} onClick={()=>void mutate({action:"recruiter_transition",applicationId:a.id,status:"closed"},"Application closed.")}>Close application</button>}</article>)}<div role="group" aria-label="Applicant pages"><button type="button" className="btn dark" disabled={busy||applicantOffset===0} onClick={()=>changeApplicantPage(-1)}>Previous applicants</button><button type="button" className="btn dark" disabled={busy||!marketNextPageAllowed(applicantOffset,applicants.length)} onClick={()=>changeApplicantPage(1)}>Next applicants</button></div></>}</>}
 </section>;
}
