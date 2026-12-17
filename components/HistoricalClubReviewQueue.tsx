"use client";

import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {verified,assertCurrentScope} from "../lib/verified-scope";

type RequestRow={id:string;historical_name:string;country:string;league_name:string;basketball_type:"mens"|"womens";season_start_year:number;season_end_year:number};
type Snapshot={id:string;historical_name:string;historical_league:string;historical_country:string};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default function HistoricalClubReviewQueue(){
 const [rows,setRows]=useState<RequestRow[]|null>(null),[selected,setSelected]=useState<RequestRow|null>(null);
 const [choices,setChoices]=useState<Snapshot[]>([]),[snapshot,setSnapshot]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const work=useRef<AbortController|null>(null);
 useEffect(()=>{
  const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{
   if(event==="INITIAL_SESSION"||event==="TOKEN_REFRESHED")return;
   work.current?.abort();work.current=null;setBusy(false);setRows(null);setSelected(null);setChoices([]);setSnapshot("");setMessage("");
  });
  return ()=>{work.current?.abort();work.current=null;subscription.unsubscribe();};
 },[]);
 async function run(action:"load"|"lookup"|"resolved"|"rejected",row?:RequestRow){
  if(work.current)return;
  const controller=new AbortController();
  const current=()=>work.current===controller&&!controller.signal.aborted;
  work.current=controller;setBusy(true);setMessage("");
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
   const scope=await verified();
   if(!scope||!current())throw Error("Unable to verify admin access");
   if(action==="load"){
    setRows(null);setSelected(null);setChoices([]);setSnapshot("");
    const result=await supabase.rpc("owner_list_historical_club_requests",{p_limit:50}).setHeader("Authorization",scope.bearer).abortSignal(controller.signal);
    await assertCurrentScope(scope);
    if(!current()||result.error||!Array.isArray(result.data)||result.data.length>50||!result.data.every(item=>
      uuid.test(item.id)&&typeof item.historical_name==="string"&&typeof item.country==="string"&&typeof item.league_name==="string"&&
      ["mens","womens"].includes(item.basketball_type)&&Number.isInteger(item.season_start_year)&&Number.isInteger(item.season_end_year)))throw Error("Unavailable");
    setRows(result.data);
   }else if(action==="lookup"&&row&&rows?.some(item=>item.id===row.id)){
    setSelected(row);setSnapshot("");setChoices([]);
    const result=await supabase.from("historical_club_seasons").select("id,historical_name,historical_league,historical_country")
     .eq("season_start_year",row.season_start_year).eq("season_end_year",row.season_end_year)
     .eq("historical_country",row.country).not(row.basketball_type==="mens"?"team_id":"womens_team_id","is",null)
     .order("historical_name").order("id").limit(50).setHeader("Authorization",scope.bearer).abortSignal(controller.signal);
    await assertCurrentScope(scope);
    if(!current()||result.error)throw Error("Unavailable");
    setChoices(result.data??[]);
   }else if((action==="resolved"||action==="rejected")&&row&&selected?.id===row.id){
    if(action==="resolved"&&(!uuid.test(snapshot)||!choices.some(item=>item.id===snapshot)))throw Error("Choose a reviewed snapshot");
    const result=await supabase.rpc("decide_historical_club_request",{p_request:row.id,p_decision:action,p_snapshot:action==="resolved"?snapshot:null})
     .setHeader("Authorization",scope.bearer).abortSignal(controller.signal);
    await assertCurrentScope(scope);
    if(!current()||result.error||result.data!==action)throw Error("Decision not confirmed");
    setRows(old=>old?.filter(item=>item.id!==row.id)??null);setSelected(null);setChoices([]);setSnapshot("");
    setMessage(action==="resolved"?"Directory request resolved. The player's affiliation is unchanged.":"Directory request rejected.");
   }
  }catch{
   if(work.current===controller)setMessage("Could not confirm this action. Reload the queue before retrying.");
  }finally{
   clearTimeout(timer);
   if(work.current===controller){work.current=null;setBusy(false);}
  }
 }
 return <section className="dashboard-card">
  <h2>Historical club requests</h2><p className="muted">Review missing directory entries. A match here does not verify that a player played for the club.</p>
  <button className="btn dark" type="button" disabled={busy} onClick={()=>void run("load")}>Load pending requests</button>
  {rows?.length===0?<p>No pending requests.</p>:null}
  {rows?.map(row=><div className="hc-claim-admin-card" key={row.id}>
   <strong>{row.historical_name}</strong><p>{row.country} · {row.league_name} · {row.season_start_year}–{row.season_end_year} · {row.basketball_type==="mens"?"Men’s":"Women’s"}</p>
   <button className="btn dark" type="button" disabled={busy} onClick={()=>void run("lookup",row)}>Review request</button>
   {selected?.id===row.id?<div>
    <label>Published historical snapshot<select value={snapshot} disabled={busy} onChange={e=>setSnapshot(e.target.value)}>
     <option value="">Choose a reviewed snapshot</option>
     {choices.map(item=><option key={item.id} value={item.id}>{item.historical_name} · {item.historical_league}</option>)}
    </select></label>
    {!choices.length&&!busy?<p>No published snapshot matched this country, basketball directory and season.</p>:null}
    <button className="btn" type="button" disabled={busy||!snapshot} onClick={()=>void run("resolved",row)}>Resolve directory request</button>{" "}
    <button className="btn dark" type="button" disabled={busy} onClick={()=>void run("rejected",row)}>Reject request</button>
   </div>:null}
  </div>)}
  {message?<p role="status">{message}</p>:null}
 </section>;
}
