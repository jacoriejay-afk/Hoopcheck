"use client";
import {useEffect,useRef,useState} from "react";
import {verified,assertCurrentScope} from "../lib/verified-scope";
import {isUuid} from "../lib/arena-checkin";
const enabled=process.env.NEXT_PUBLIC_HOOPCHECK_ARENA_CLUB_STATUS_ENABLED==="true";
type Setup="venue_required"|"issuer_required"|"mapping_and_issuer_present";
type Game={gameId:string;opponentName:string;scheduledAt:string;setup:Setup};
const labels:Record<Setup,string>={venue_required:"Confirmed venue required",issuer_required:"Authorized attendance issuer required",mapping_and_issuer_present:"Venue mapping and enabled issuer present · operational acceptance required"};
function parse(value:unknown,teamId:string):{games:Game[];limited:boolean}{
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Unavailable");
 const row=value as Record<string,unknown>;
 if(row.teamId!==teamId||typeof row.limited!=="boolean"||!Array.isArray(row.games)||row.games.length>50)throw Error("Unavailable");
 const seen=new Set<string>();
 const games:Game[]=row.games.map(g=>{
  if(!g||typeof g!=="object"||!isUuid(g.gameId)||seen.has(g.gameId)||typeof g.opponentName!=="string"||g.opponentName.length>200||typeof g.scheduledAt!=="string"||!Number.isFinite(Date.parse(g.scheduledAt))||!Object.hasOwn(labels,g.setup))throw Error("Unavailable");
  seen.add(g.gameId);
  return {gameId:g.gameId,opponentName:g.opponentName,scheduledAt:g.scheduledAt,setup:g.setup};
 });
 return {games,limited:row.limited};
}
export default function ArenaClubSetup({owner,teamId}:{owner:string;teamId:string}){
 if(!enabled||!isUuid(owner)||!isUuid(teamId))return null;
 return <ClubSetup key={owner+":"+teamId} owner={owner} teamId={teamId}/>;
}
function ClubSetup({owner,teamId}:{owner:string;teamId:string}){
 const [result,setResult]=useState<{games:Game[];limited:boolean}|null>(null),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const request=useRef<AbortController|null>(null);
 useEffect(()=>()=>{request.current?.abort();request.current=null;},[]);
 async function load(){
  if(request.current)return;
  const controller=new AbortController(),timer=window.setTimeout(()=>controller.abort(),15000);
  request.current=controller;setBusy(true);setResult(null);setMessage("");
  try{
   const scope=await verified();if(!scope||scope.owner!==owner||controller.signal.aborted)throw Error("Session changed");
   await assertCurrentScope(scope);if(controller.signal.aborted||request.current!==controller)throw Error("Cancelled");
   const response=await fetch("/api/native2/arena-club-status",{method:"POST",headers:{Authorization:scope.bearer,"Content-Type":"application/json"},body:JSON.stringify({teamId}),cache:"no-store",redirect:"error",signal:controller.signal});
   if(!response.ok||response.redirected)throw Error("Unavailable");
   const value=parse(await response.json(),teamId);
   await assertCurrentScope(scope);
   if(controller.signal.aborted||request.current!==controller)throw Error("Cancelled");
   setResult(value);
  }catch{if(request.current===controller)setMessage("Club venue setup status is unavailable.");}
  finally{window.clearTimeout(timer);if(request.current===controller){request.current=null;setBusy(false);}}
 }
 return <section className="dashboard-card" style={{marginTop:12}} aria-label="Arena venue setup">
  <h2>Arena Check-in · Club setup</h2>
  <p className="muted">View setup status for your claimed club’s home fixtures over the next seven days. A club claim does not grant attendance verification authority. No individual attendance records are shared here.</p>
  <button type="button" className="btn" disabled={busy} onClick={()=>void load()}>{busy?"Checking…":"Check venue setup"}</button>
  {message&&<p role="status">{message}</p>}
  {result&&<div><p className="muted">{result.limited?"First 50 home fixtures.":"Current home fixture setup."}</p>{result.games.length===0?<p>No upcoming home fixtures found.</p>:<ul>{result.games.map(game=><li key={game.gameId}><strong>vs {game.opponentName}</strong> · {new Date(game.scheduledAt).toLocaleString()} · {labels[game.setup]}</li>)}</ul>}</div>}
  <p>Venue and verifier enrollment requires separate HoopCheck approval. <a href="/support">Contact support</a>.</p>
 </section>;
}
