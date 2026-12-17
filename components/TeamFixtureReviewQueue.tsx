"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {assertCurrentScope,verified} from "../lib/verified-scope";
import VerifiedAccountBoundary from "./VerifiedAccountBoundary";
type Proposal={id:string;kind:"schedule"|"reschedule"|"postpone"|"cancel";team_id:string;opponent_team_id:string;league_id:string;existing_game_id:string|null;previous_scheduled_at:string|null;scheduled_at:string;evidence:string};
const labels={schedule:"New fixture",reschedule:"Reschedule",postpone:"Postpone",cancel:"Cancel"};
const timestamp=(value:string)=>new Intl.DateTimeFormat("en",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"}).format(new Date(value))+" UTC";

export default function TeamFixtureReviewQueue(){
 if(process.env.NEXT_PUBLIC_HOOPDATA_FIXTURE_REVIEW_ENABLED!=="true")return null;
 return <VerifiedAccountBoundary><FixtureReview /></VerifiedAccountBoundary>;
}
function FixtureReview(){
 const [rows,setRows]=useState<Proposal[]>([]),[teams,setTeams]=useState<Record<string,string>>({}),[leagues,setLeagues]=useState<Record<string,string>>({});
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [selected,setSelected]=useState<Proposal|null>(null),[decision,setDecision]=useState<"approved"|"rejected">("approved"),[note,setNote]=useState("");
 const request=useRef<AbortController|null>(null);
 useEffect(()=>()=>{request.current?.abort();request.current=null;},[]);
 async function open(){
  if(request.current)return;
  const controller=new AbortController();request.current=controller;setBusy(true);setMessage("");setReady(false);setSelected(null);setRows([]);setTeams({});setLeagues({});
  const current=()=>request.current===controller&&!controller.signal.aborted;
  try{
   const scope=await verified();if(!scope||!current())throw Error();
   const result=await supabase.rpc("admin_list_team_fixture_proposals",{p_limit:50}).setHeader("Authorization",scope.bearer).abortSignal(controller.signal);
   if(result.error||!current())throw Error();
   const proposals=(result.data||[]) as Proposal[];
   const teamIds=[...new Set(proposals.flatMap(row=>[row.team_id,row.opponent_team_id]))],leagueIds=[...new Set(proposals.map(row=>row.league_id))];
   const [teamRows,leagueRows]=await Promise.all([
    teamIds.length?supabase.from("teams").select("id,name").in("id",teamIds).setHeader("Authorization",scope.bearer).abortSignal(controller.signal):{data:[]},
    leagueIds.length?supabase.from("leagues").select("id,name").in("id",leagueIds).setHeader("Authorization",scope.bearer).abortSignal(controller.signal):{data:[]},
   ]);
   await assertCurrentScope(scope);if(!current())return;
   setTeams(Object.fromEntries((teamRows.data||[]).map(row=>[row.id,row.name])));
   setLeagues(Object.fromEntries((leagueRows.data||[]).map(row=>[row.id,row.name])));
   setRows(proposals);setReady(true);
  }catch{if(current())setMessage("Team fixture review could not be opened. Verify your approved owner account.");}
  finally{if(current()){request.current=null;setBusy(false);}}
 }
 async function confirm(){
  const row=selected;if(!row||!ready||request.current||!note.trim()||note.trim().length>2000)return;
  const controller=new AbortController();request.current=controller;setBusy(true);setMessage("");
  const current=()=>request.current===controller&&!controller.signal.aborted;
  try{
   const scope=await verified();if(!scope||!current())throw Error();
   const {data,error}=await supabase.rpc("admin_review_team_fixture_proposal",{
    p_id:row.id,p_expected_game:row.existing_game_id,p_expected_previous_tipoff:row.previous_scheduled_at,
    p_expected_scheduled_at:row.scheduled_at,p_decision:decision,p_note:note.trim(),
   }).setHeader("Authorization",scope.bearer).abortSignal(controller.signal);
   await assertCurrentScope(scope);if(!current())return;
   if(error||data?.id!==row.id||data.status!==decision||data.published!==false)throw Error();
   setRows(old=>old.filter(item=>item.id!==row.id));setSelected(null);setNote("");
   setMessage("Review decision recorded. No official fixture was changed or published.");
  }catch{if(current())setMessage("Review was not confirmed. Check the latest proposal and fixture before retrying.");}
  finally{if(current()){request.current=null;setBusy(false);}}
 }
 return <section className="dashboard-card" style={{marginBottom:18}}>
  <h2>Team fixture proposals</h2><p className="muted">Review club requests separately from licensed schedule publication.</p>
  <button type="button" className="btn" disabled={busy} onClick={()=>void open()}>{busy?"Working…":ready?"Refresh proposals":"Open pending proposals"}</button>
  {message&&<p role="status">{message}</p>}
  {ready&&!rows.length&&<p>No pending proposals.</p>}
  {rows.map(row=><article className="card" key={row.id} style={{marginTop:12,overflowWrap:"anywhere"}}>
   <h3>{labels[row.kind]} · {teams[row.team_id]??row.team_id} vs {teams[row.opponent_team_id]??row.opponent_team_id}</h3>
   <p>{leagues[row.league_id]??row.league_id} · {timestamp(row.scheduled_at)}</p>
   {row.previous_scheduled_at&&<p>Original fixture: {timestamp(row.previous_scheduled_at)} ({row.existing_game_id})</p>}
   <p style={{whiteSpace:"pre-wrap"}}>{row.evidence}</p>
   {selected?.id===row.id?<div>
    <label>Decision <select value={decision} disabled={busy} onChange={e=>setDecision(e.target.value==="rejected"?"rejected":"approved")}><option value="approved">Approve for review only</option><option value="rejected">Reject proposal</option></select></label>
    <label>Review note <textarea value={note} maxLength={2000} disabled={busy} onChange={e=>setNote(e.target.value)} /></label>
    <button type="button" className="btn" disabled={busy||!note.trim()} onClick={()=>void confirm()}>Record decision</button>
    <button type="button" className="btn" disabled={busy} onClick={()=>{setSelected(null);setNote("");}}>Cancel</button>
   </div>:<button type="button" className="btn" disabled={busy} onClick={()=>{setSelected(row);setDecision("approved");setNote("");}}>Review proposal</button>}
  </article>)}
 </section>;
}
