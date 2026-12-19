"use client";
import { useEffect,useRef,useState } from "react";
import { supabase } from "../lib/supabase";
import { fixtureChangePayload,lifecycleKinds,parseUtcTipoff,proposalLabel,readHomeFixtures,readProposalReceipt,type FixtureChangeKind,type HomeFixture } from "../lib/team-hq/fixture-proposals";
type Club={id:string;name:string;league_id:string;basketball_type:string};
type Opponent={id:string;name:string};
type Proposal={id:string;kind:"schedule"|"result"|FixtureChangeKind;scheduled_at:string;opponent_team_id:string;team_score:number|null;opponent_score:number|null;status:"pending"|"approved"|"rejected";review_note:string|null};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export default function ManagerGameSubmissions({teamId,fixtureChanges=false,legacyResultPreview=false}:{teamId:string;fixtureChanges?:boolean;legacyResultPreview?:boolean}){
 const [club,setClub]=useState<Club|null>(null),[opponents,setOpponents]=useState<Opponent[]>([]),[history,setHistory]=useState<Proposal[]>([]);
 const [loading,setLoading]=useState(true),[message,setMessage]=useState(""),[refresh,setRefresh]=useState(0),[submitting,setSubmitting]=useState(false);
 const [fixtures,setFixtures]=useState<HomeFixture[]>([]),[fixtureLimited,setFixtureLimited]=useState(false),[game,setGame]=useState("");
 const [kind,setKind]=useState<"schedule"|"result"|FixtureChangeKind>("schedule"),[opponent,setOpponent]=useState(""),[tip,setTip]=useState(""),[score,setScore]=useState(""),[otherScore,setOtherScore]=useState(""),[evidence,setEvidence]=useState("");
 const owner=useRef<string|null>(null),attempt=useRef<{fingerprint:string;id:string}|null>(null),inFlight=useRef<AbortController|null>(null);
 const [limited,setLimited]=useState(false);
 useEffect(()=>{
  let alive=true;const ctl=new AbortController();let timedOut=false;
  let observedUser:string|null|undefined;
  const timer=setTimeout(()=>{timedOut=true;ctl.abort();if(alive){setLoading(false);setMessage("Could not verify club access. Retry.");}},12000);
  owner.current=null;attempt.current=null;setSubmitting(false);setLimited(false);
  setKind("schedule");setFixtures([]);setFixtureLimited(false);setGame("");setOpponent("");setTip("");setScore("");setOtherScore("");setEvidence("");
  setLoading(true);setMessage("");setClub(null);setOpponents([]);setHistory([]);
  const auth=supabase.auth.onAuthStateChange((_event,session)=>{
   const nextUser=session?.user.id??null;
   const previousUser=observedUser;observedUser=nextUser;
   if((owner.current!==null&&owner.current!==nextUser)||(previousUser!==undefined&&previousUser!==nextUser)){clearTimeout(timer);owner.current=null;inFlight.current?.abort();inFlight.current=null;attempt.current=null;ctl.abort();setClub(null);setHistory([]);setOpponents([]);setLimited(false);setKind("schedule");setFixtures([]);setFixtureLimited(false);setGame("");setOpponent("");setTip("");setScore("");setOtherScore("");setEvidence("");setLoading(false);setSubmitting(false);setMessage("Session changed. Sign in and retry.");}
  });
  void(async()=>{
   try{
    const {data:{session},error:sessionError}=await supabase.auth.getSession();
    if(sessionError||!session)throw Error("Sign in with a verified manager account.");
    const token=session.access_token;
    const {data:{user},error:userError}=await supabase.auth.getUser(token);
    if(!alive||ctl.signal.aborted)return;
    if(userError||!user||user.id!==session.user.id)throw Error("Sign in with a verified manager account.");
    if(observedUser!==undefined&&observedUser!==user.id){setMessage("Session changed. Sign in and retry.");return;}
    owner.current=user.id;
    const [profile,claim,team]=await Promise.all([
     supabase.from("profiles").select("account_type").eq("id",user.id).setHeader("Authorization","Bearer "+token).abortSignal(ctl.signal).maybeSingle(),
     supabase.from("profile_claim_requests").select("entity_id,team_directory").eq("requester_id",user.id).eq("entity_type","team").eq("entity_id",teamId).eq("team_directory","men").eq("status","approved").limit(1).setHeader("Authorization","Bearer "+token).abortSignal(ctl.signal),
     supabase.from("teams").select("id,name,league_id,basketball_type").eq("id",teamId).eq("active",true).setHeader("Authorization","Bearer "+token).abortSignal(ctl.signal).maybeSingle()
    ]);
    if(!alive||ctl.signal.aborted)return;
    const t=team.data as Club|null;
    if(profile.error||claim.error||team.error||!["manager","club_admin"].includes(profile.data?.account_type??"")||!claim.data?.some(c=>c.entity_id===teamId&&c.team_directory==="men")||!t||t.id!==teamId||!uuid.test(t.league_id)||t.basketball_type!=="mens")throw Error("An active approved men's directory manager claim and league are required.");
    const [op,rows,homeFixtures]=await Promise.all([
     supabase.from("teams").select("id,name").eq("league_id",t.league_id).eq("basketball_type",t.basketball_type).eq("active",true).neq("id",t.id).order("name").order("id").limit(101).setHeader("Authorization","Bearer "+token).abortSignal(ctl.signal),
     supabase.from("hoopdata_manager_submissions").select("id,kind,scheduled_at,opponent_team_id,team_score,opponent_score,status,review_note").eq("submitted_by",user.id).eq("team_id",teamId).order("submitted_at",{ascending:false}).limit(25).setHeader("Authorization","Bearer "+token).abortSignal(ctl.signal),
     fixtureChanges?readHomeFixtures(supabase,teamId,t.league_id,token,ctl.signal):Promise.resolve({rows:[],limited:false})
    ]);
    const current=await supabase.auth.getSession();
    if(current.error||current.data.session?.user.id!==user.id||current.data.session.access_token!==token)throw Error("Session changed. Retry.");
    if(!alive||ctl.signal.aborted||owner.current!==user.id)return;
    if(op.error||rows.error)throw Error("Game proposals are not available in this environment.");
    setFixtures(homeFixtures.rows);setFixtureLimited(homeFixtures.limited);setClub(t);setLimited((op.data??[]).length>100);setOpponents((op.data??[]).slice(0,100));setHistory((rows.data??[]) as Proposal[]);
   }catch(e){if(alive&&!ctl.signal.aborted)setMessage(e instanceof Error?e.message:"Could not verify club access.");}
   finally{clearTimeout(timer);if(alive&&(!ctl.signal.aborted||timedOut))setLoading(false);}
  })();
  return()=>{alive=false;clearTimeout(timer);ctl.abort();auth.data.subscription.unsubscribe();inFlight.current?.abort();inFlight.current=null;};
 },[teamId,refresh,fixtureChanges]);
 async function submit(){
  if(!club||club.id!==teamId||!owner.current||inFlight.current||!evidence.trim()||evidence.trim().length>2000)return;
  let operation:"hoopdata_submit_manager_game"|"hoopdata_submit_manager_fixture_change";
  let payload:Record<string,unknown>;
  try{
   if(kind==="result"&&!legacyResultPreview)throw Error("Only fixture submissions are available here.");
   if(kind==="schedule"||kind==="result"){
    if(!opponents.some(t=>t.id===opponent))throw Error("Select a league opponent.");
    const parsed=parseUtcTipoff(tip);if(!parsed)throw Error("Enter a valid UTC date and time.");
    const a=kind==="result"&&/^\d{1,3}$/.test(score)?Number(score):null,b=kind==="result"&&/^\d{1,3}$/.test(otherScore)?Number(otherScore):null;
    if(kind==="result"&&(a===null||b===null||a>300||b>300||a===b))throw Error("Enter both final scores (0–300, not tied).");
    operation="hoopdata_submit_manager_game";
    payload={p_team:club.id,p_opponent:opponent,p_league:club.league_id,p_tipoff:parsed,p_kind:kind,p_team_score:a,p_opponent_score:b,p_evidence:evidence.trim()};
   }else{
    const selected=fixtures.find(f=>f.id===game);
    if(!fixtureChanges||!selected)throw Error("Select a home fixture.");
    operation="hoopdata_submit_manager_fixture_change";
    payload=fixtureChangePayload(kind,selected,tip,evidence);
   }
  }catch(error){setMessage(error instanceof Error?error.message:"Check the proposal.");return;}
  const fingerprint=JSON.stringify(payload);
  if(attempt.current?.fingerprint!==fingerprint)attempt.current={fingerprint,id:crypto.randomUUID()};
  const requestId=attempt.current.id,uid=owner.current,ctl=new AbortController();inFlight.current=ctl;setSubmitting(true);setMessage("");
  let confirmed=false;
  const timer=setTimeout(()=>{ctl.abort();if(inFlight.current===ctl){inFlight.current=null;setSubmitting(false);if(!confirmed)setMessage("Submission could not be confirmed. Retry unchanged to check the same request.");}},12000);
  try{
   const initial=await supabase.auth.getSession(),session=initial.data.session,token=session?.access_token;
   if(initial.error||session?.user.id!==uid||!token||!/^\S{1,16384}$/.test(token)||owner.current!==uid||inFlight.current!==ctl||ctl.signal.aborted)throw Error("Session unavailable");
   const {data:{user},error:authError}=await supabase.auth.getUser(token);
   const assertCurrent=async()=>{
    const now=await supabase.auth.getSession();
    if(now.error||now.data.session?.user.id!==uid||now.data.session.access_token!==token||owner.current!==uid||inFlight.current!==ctl||ctl.signal.aborted)throw Error("Session unavailable");
   };
   if(authError||user?.id!==uid)throw Error("Session unavailable");
   await assertCurrent();
   const {data,error}=await supabase.rpc(operation,{...payload,p_request:requestId}).setHeader("Authorization","Bearer "+token).abortSignal(ctl.signal);
   await assertCurrent();
   if(error)throw Error("Proposal not confirmed");
   const receipt=readProposalReceipt(data);
   confirmed=true;attempt.current=null;setEvidence("");setTip("");setScore("");setOtherScore("");setOpponent("");setGame("");
   setMessage(receipt.status==="pending"?"Proposal recorded for independent review. Official fixtures and scores are unchanged.":"This proposal has already been reviewed.");
   const result=await supabase.from("hoopdata_manager_submissions").select("id,kind,scheduled_at,opponent_team_id,team_score,opponent_score,status,review_note").eq("submitted_by",uid).eq("team_id",teamId).order("submitted_at",{ascending:false}).limit(25).setHeader("Authorization","Bearer "+token).abortSignal(ctl.signal);
   await assertCurrent();
   if(inFlight.current===ctl&&owner.current===uid&&!result.error)setHistory((result.data??[]) as Proposal[]);
  }catch{if(!confirmed&&inFlight.current===ctl&&owner.current===uid)setMessage("Submission could not be confirmed. Retry unchanged to check the same request; official fixtures and scores are unchanged.");}
  finally{clearTimeout(timer);if(inFlight.current===ctl){inFlight.current=null;setSubmitting(false);}}
 }
 if(loading||(club&&club.id!==teamId))return <p role="status">Checking verified club access…</p>;
 if(!club)return <section className="card"><p role="status">{message||"Verified manager access unavailable."}</p><button className="btn" onClick={()=>setRefresh(n=>n+1)}>Retry</button></section>;
 const changing=kind!=="schedule"&&kind!=="result";
 return <div style={{display:"grid",gap:16}}>
  <section className="card"><h2>{club.name}</h2><p>Same-league fixtures only. All information requires independent review.</p>
   <form style={{display:"grid",gap:12}} onSubmit={e=>{e.preventDefault();void submit();}}>
    <label>Proposal type<select value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setGame("");setTip("");}} disabled={submitting}><option value="schedule">Schedule</option>{legacyResultPreview&&<option value="result">Final result</option>}{fixtureChanges&&lifecycleKinds.map(k=><option key={k} value={k}>{proposalLabel[k]}</option>)}</select></label>
    {changing?<label>Existing home fixture<select value={game} onChange={e=>setGame(e.target.value)} required disabled={submitting}><option value="">Select fixture</option>{fixtures.filter(r=>kind!=="postpone"||r.status!=="postponed").map(r=><option key={r.id} value={r.id}>{r.name} · {new Date(r.scheduledAt).toLocaleString()}</option>)}</select></label>:<label>Opponent<select value={opponent} onChange={e=>setOpponent(e.target.value)} required disabled={submitting}><option value="">Select verified league opponent</option>{opponents.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
    {fixtureLimited&&changing?<p>Showing first 100 fixtures.</p>:null}
    {limited&&!changing?<p>Showing first 100 active opponents. If your opponent is not listed, request directory review.</p>:null}
    {(!changing||kind==="reschedule")?<label>{changing?"New tipoff (UTC)":"Scheduled tipoff (UTC)"}<input type="datetime-local" value={tip} required onChange={e=>setTip(e.target.value)} disabled={submitting}/></label>:null}
    {kind==="result"?<><label>Our final score<input type="number" min="0" max="300" step="1" value={score} onChange={e=>setScore(e.target.value)} required disabled={submitting}/></label><label>Opponent final score<input type="number" min="0" max="300" step="1" value={otherScore} onChange={e=>setOtherScore(e.target.value)} required disabled={submitting}/></label></>:null}
    <label>Official evidence reference<textarea value={evidence} onChange={e=>setEvidence(e.target.value)} required maxLength={2000} rows={3} disabled={submitting}/></label>
    <p>Use a public official league or club reference. Do not include private contact details or player documents.</p>
    <button type="submit" className="btn" disabled={submitting||(changing?!game||kind==="reschedule"&&!tip:!opponent||!tip)||!evidence.trim()}>{submitting?"Submitting…":"Submit for review"}</button>
   </form><p role="status">{message}</p>
  </section>
  <section className="card"><h2>My latest proposals</h2>{history.length?history.map(r=><article key={r.id} style={{paddingBlock:12,borderBottom:"1px solid var(--border)"}}><strong>{proposalLabel[r.kind]??"Fixture proposal"} · {r.status}</strong><p>{opponents.find(o=>o.id===r.opponent_team_id)?.name||"Recorded opponent"} · {new Date(r.scheduled_at).toLocaleString()}</p>{r.kind==="result"?<p>{r.team_score??"—"} – {r.opponent_score??"—"}</p>:null}{r.review_note?<p>{r.review_note}</p>:null}</article>):<p>No proposals recorded yet.</p>}</section>
 </div>;
}
