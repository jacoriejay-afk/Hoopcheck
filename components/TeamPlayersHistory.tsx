"use client";

import {useEffect,useState} from "react";
import Link from "next/link";
import {supabase} from "../lib/supabase";
import {linkedRosterField,linkedRosterRange,projectLinkedRoster,type LinkedRosterTable} from "../apps/mobile/src/native/linkedRosterProjection";

export default function TeamPlayersHistory({teamId,teamTable="teams"}:{teamId:string;teamTable?:LinkedRosterTable}){
 return <LinkedRoster key={teamTable+":"+teamId} teamId={teamId} teamTable={teamTable}/>;
}
function LinkedRoster({teamId,teamTable}:{teamId:string;teamTable:LinkedRosterTable}){
 const [page,setPage]=useState(0),[revision,setRevision]=useState(0),[authRevision,setAuthRevision]=useState(0);
 const scope=JSON.stringify([teamId,teamTable,page,revision,authRevision]);
 const [receipt,setReceipt]=useState<{scope:string;data:ReturnType<typeof projectLinkedRoster>|null}|null>(null);
 useEffect(()=>{
  const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{if(event!=="INITIAL_SESSION"){setReceipt(null);setAuthRevision(n=>n+1);}});
  return()=>subscription.unsubscribe();
 },[]);
 useEffect(()=>{
  let active=true;const controller=new AbortController();
  const timer=setTimeout(()=>{if(active){controller.abort();setReceipt({scope,data:null});}},15000);
  void (async()=>{
   try{
    const field=linkedRosterField(teamTable),{start,end}=linkedRosterRange(page);
    const {data,error}=await supabase.from("profiles").select("id,display_name,username,position,account_type,profile_visibility,"+field).eq("account_type","player").eq("profile_visibility","public").eq(field,teamId).order("display_name",{ascending:true}).order("id",{ascending:true}).range(start,end).abortSignal(controller.signal);
    if(error)throw error;
    const result=projectLinkedRoster(data,teamTable,teamId);
    if(active&&!controller.signal.aborted)setReceipt({scope,data:result});
   }catch{if(active&&!controller.signal.aborted)setReceipt({scope,data:null});}
   finally{clearTimeout(timer);}
  })();
  return()=>{active=false;clearTimeout(timer);controller.abort();};
 },[teamId,teamTable,page,scope]);
 const current=receipt?.scope===scope?receipt:null;
 return <section id="players" className="hero hc-team-players-history">
  <div className="eyebrow">PLAYER DIRECTORY</div><h2>Players associated with this team</h2>
  <p className="muted">Only public player profiles currently linked to this club are shown. This is not a verified current roster or independently confirmed transfer list.</p>
  {!current?<p role="status" className="muted">Loading public player profiles…</p>:!current.data?<><p role="alert">Roster research could not be confirmed.</p><button type="button" className="btn dark" onClick={()=>setRevision(n=>n+1)}>Retry roster research</button></>:<>
   {current.data.players.length?<div className="hc-team-players-grid">{current.data.players.map(player=><article className="card" key={player.id}><h3>{player.name}</h3><p className="muted">{player.position||"Position not listed"}</p><Link className="btn dark" href={"/players/"+player.id}>View player</Link></article>)}</div>:<p className="muted">{page===0?"No public player profiles are currently linked to this team.":"No further public player profiles on this page."}</p>}
   <button type="button" className="btn dark" onClick={()=>setRevision(n=>n+1)}>Refresh roster research</button>
  </>}
  <nav aria-label="Roster research pages" style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:8}}>
   <button type="button" className="btn" disabled={page===0} onClick={()=>setPage(n=>Math.max(0,n-1))}>Previous</button>
   <span aria-live="polite">Page {page+1}</span>
   <button type="button" className="btn" disabled={!current?.data?.limited||page>=100} onClick={()=>setPage(n=>n+1)}>Next</button>
  </nav>
 </section>;
}
