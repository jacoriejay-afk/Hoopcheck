"use client";
import {useEffect,useRef,useState} from "react";
import {verified,assertCurrentScope} from "../lib/verified-scope";
import {isUuid} from "../lib/arena-checkin";
import TeamLogo from "./TeamLogo";
import {arenaPublicLogo} from "../apps/mobile/src/native/arenaLogo";
import {ARENA_SHARE_KEY,arenaAttendanceDraft,createArenaShareHandoff} from "../apps/mobile/src/native/arenaShareDraft";
type Attendance={gameId:string;recordedAt:string;status:"self_reported";gameLabel?:string;homeName?:string;awayName?:string;homeLogoUrl?:string|null;awayLogoUrl?:string|null};
const enabled=process.env.NEXT_PUBLIC_HOOPCHECK_ARENA_SELF_CHECKIN_ENABLED==="true";
function stageArenaShare(owner:string,draft:string){
 const handoff=createArenaShareHandoff(owner,draft,Date.now());
 if(!handoff)throw Error("Draft unavailable");
 sessionStorage.setItem(ARENA_SHARE_KEY,JSON.stringify(handoff));
 window.location.assign("/feed#arena-share");
}
function parseHistory(value:unknown):Attendance[]{
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("History unavailable");
 const row=value as Record<string,unknown>;
 if(row.mode!=="self_reported"||!Array.isArray(row.attendance)||row.attendance.length>50)throw Error("History unavailable");
 const seen=new Set<string>();
 return row.attendance.map(item=>{
  if(!item||typeof item!=="object"||Array.isArray(item)||typeof item.gameId!=="string"||!isUuid(item.gameId)||typeof item.recordedAt!=="string"||!Number.isFinite(Date.parse(item.recordedAt))||item.status!=="self_reported"||seen.has(item.gameId.toLowerCase()))throw Error("History unavailable");
  seen.add(item.gameId.toLowerCase());
  const g=item.game;
  const label=g&&typeof g==="object"&&g.gameId===item.gameId&&typeof g.homeName==="string"&&g.homeName.length<=200&&typeof g.awayName==="string"&&g.awayName.length<=200?g.homeName+" vs "+g.awayName:undefined;
  const homeLogo=label?arenaPublicLogo(g?.homeLogoUrl,process.env.NEXT_PUBLIC_SUPABASE_URL):null,awayLogo=label?arenaPublicLogo(g?.awayLogoUrl,process.env.NEXT_PUBLIC_SUPABASE_URL):null;
  return {gameId:item.gameId.toLowerCase(),recordedAt:item.recordedAt,status:"self_reported",...(label?{gameLabel:label}:{}),...(homeLogo||awayLogo?{homeName:g.homeName,awayName:g.awayName,homeLogoUrl:homeLogo,awayLogoUrl:awayLogo}:{})};
 });
}
function bounded<T>(task:()=>PromiseLike<T>,signal:AbortSignal):Promise<T>{
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(Error("Cancelled"));return;}
  const cancel=()=>reject(Error("Cancelled"));
  signal.addEventListener("abort",cancel,{once:true});
  Promise.resolve().then(()=>{if(signal.aborted)throw Error("Cancelled");return task();}).then(value=>{if(signal.aborted)reject(Error("Cancelled"));else resolve(value);},reject).finally(()=>signal.removeEventListener("abort",cancel));
 });
}
export default function ArenaSelfCheckinPanel({gameId,historyOnly=false,expectedOwner}:{gameId:string;historyOnly?:boolean;expectedOwner?:string}){
 if(!enabled)return null;
 return <SelfPanel key={(expectedOwner??"current")+":"+gameId.trim().toLowerCase()} gameId={gameId.trim().toLowerCase()} historyOnly={historyOnly} expectedOwner={expectedOwner}/>;
}
function SelfPanel({gameId,historyOnly,expectedOwner}:{gameId:string;historyOnly:boolean;expectedOwner?:string}){
 const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[recorded,setRecorded]=useState(false),[uncertain,setUncertain]=useState(false),[history,setHistory]=useState<Attendance[]|null>(null),[message,setMessage]=useState("");
 const request=useRef<AbortController|null>(null);
 const historyOwner=useRef<string|null>(null);
 const [canShare,setCanShare]=useState(false);
 useEffect(()=>()=>{request.current?.abort();request.current=null;},[]);
 async function run(action:"checkin"|"history"){
  if(request.current||(action==="checkin"&&(historyOnly||!isUuid(gameId)||!consent||recorded||uncertain)))return;
  const controller=new AbortController(),signal=controller.signal,timer=window.setTimeout(()=>controller.abort(),15000);
  request.current=controller;setBusy(true);setMessage("");
  let attempted=false;
  try{
   const scope=await bounded(verified,signal);
   if(!scope||(expectedOwner&&scope.owner!==expectedOwner))throw Error("Sign in required");
   await bounded(()=>assertCurrentScope(scope),signal);
   if(signal.aborted||request.current!==controller)throw Error("Cancelled");
   attempted=action==="checkin";
   const response=await bounded(()=>fetch("/api/native2/arena-self-checkin",{method:"POST",headers:{Authorization:scope.bearer,"Content-Type":"application/json"},body:JSON.stringify(action==="history"?{action}:{action,gameId,consent:true}),signal,cache:"no-store",redirect:"error"}),signal);
   if(!response.ok||response.redirected)throw Error("Unavailable");
   const body=await bounded(()=>response.json(),signal);
   await bounded(()=>assertCurrentScope(scope),signal);
   if(signal.aborted||request.current!==controller)throw Error("Cancelled");
   if(action==="history"){
    const records=parseHistory(body);historyOwner.current=scope.owner;setCanShare(body.canShareToHoopFeed===true);setHistory(records);
    const found=records.some(item=>item.gameId===gameId);
    if(found){setRecorded(true);setUncertain(false);}
    setMessage(found?"Self-reported attendance recorded.":uncertain?"No matching record in the latest 50. Submission remains unconfirmed.":"Latest self-reported attendance loaded.");
   }else{
    if(body?.mode!=="self_reported"||body?.status!=="self_reported"||body?.gameId!==gameId)throw Error("Unavailable");
    setRecorded(true);setUncertain(false);setMessage("Self-reported attendance recorded — unverified.");
   }
  }catch{
   if(request.current===controller){
    setHistory(null);historyOwner.current=null;setCanShare(false);if(attempted)setUncertain(true);
    setMessage(attempted?"Check-in not confirmed. Review your history before retrying.":"Attendance history unavailable.");
   }
  }finally{
   window.clearTimeout(timer);
   if(request.current===controller){request.current=null;setBusy(false);setConsent(false);}
  }
 }
 async function share(record:Attendance){
  if(!canShare||request.current||!history?.includes(record)||!historyOwner.current)return;
  const owner=historyOwner.current,draft=arenaAttendanceDraft(record);
  if(!draft)return;
  const controller=new AbortController(),signal=controller.signal,timer=window.setTimeout(()=>controller.abort(),15000);
  request.current=controller;setBusy(true);
  try{
   const scope=await bounded(verified,signal);
   if(!scope||scope.owner!==owner||(expectedOwner&&scope.owner!==expectedOwner))throw Error("Session changed");
   await bounded(()=>assertCurrentScope(scope),signal);
   if(signal.aborted||request.current!==controller)throw Error("Cancelled");
   stageArenaShare(owner,draft);
  }catch{if(request.current===controller)setMessage("Unable to prepare an attendance draft.");}
  finally{window.clearTimeout(timer);if(request.current===controller){request.current=null;setBusy(false);}}
 }
 return <section aria-label="Self check-in" className="my-4 space-y-3 rounded-2xl border border-current/15 p-4">
  <h2 className="text-lg font-bold">{historyOnly?"My attendance":"Self Check-in"} <span className="text-sm font-normal">· {historyOnly?"Private":"Unverified"}</span></h2>
  <p>Record your own game attendance privately. No venue approval or GPS is required. Self-reported attendance never earns verified badges or rewards.</p>
  {recorded?<p className="font-semibold">Attendance recorded · Unverified</p>:null}
  {!historyOnly&&!recorded&&!uncertain?<div className="space-y-2">
   <label className="flex items-center gap-2"><input type="checkbox" checked={consent} disabled={busy||!isUuid(gameId)} onChange={event=>setConsent(event.target.checked)}/>I confirm I attended this game and consent to a private self-reported record.</label>
   <button className="rounded-xl border border-current px-4 py-2 font-semibold disabled:opacity-50" type="button" disabled={busy||!consent||!isUuid(gameId)} onClick={()=>void run("checkin")}>Record my attendance</button>
  </div>:null}
  <button className="rounded-xl border border-current px-4 py-2 disabled:opacity-50" type="button" disabled={busy} onClick={()=>void run("history")}>View latest attendance history</button>
  <p className="text-sm"><a className="underline" href="/privacy-center">Attendance privacy requests</a> · Request access, correction, removal or export. A request does not itself delete or export your records.</p>
  {message&&<p role="status">{message}</p>}
  {history!==null&&<div><h3 className="font-semibold">{history.length} self-reported games in the latest 50 records · Not verified attendance</h3>{history.length===0?<p>No recorded attendance.</p>:<ul>{history.map(item=><li key={item.gameId}>{item.homeName&&item.awayName&&<span className="inline-flex items-center gap-1 mr-2"><TeamLogo name={item.homeName} logoUrl={item.homeLogoUrl} size={24}/><TeamLogo name={item.awayName} logoUrl={item.awayLogoUrl} size={24}/></span>}{item.gameLabel??(item.gameId===gameId?"This game":"Game details unavailable")} · {new Date(item.recordedAt).toLocaleDateString()} · Unverified{canShare&&<button type="button" className="ml-2 rounded-lg border border-current px-2 py-1" disabled={busy} onClick={()=>void share(item)}>Prepare HoopFeed post · Unverified</button>}</li>)}</ul>}</div>}
 </section>;
}
