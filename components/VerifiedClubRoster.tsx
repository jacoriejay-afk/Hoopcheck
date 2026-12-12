"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {verified,assertCurrentScope} from "../lib/verified-scope";
import VerifiedAccountBoundary from "./VerifiedAccountBoundary";
import {parseRosterRows,confirmAffiliationChange} from "../apps/mobile/src/native/verifiedClubRoster";
import {awaitAbortable} from "../apps/mobile/src/native/awaitAbortable";
const enabled=process.env.NEXT_PUBLIC_HOOPCHECK_VERIFIED_ROSTER_ENABLED==="true";
type Props={kind:"player"|"club"|"admin";teamId?:string};
type Entry={affiliation_id:string;team_id?:string;team_name?:string;relationship?:string;verified?:boolean;shared?:boolean;dispute_status?:string;player_name?:string;dispute_id?:string;owner_id?:string;reason?:string};
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const text=(v:unknown,max:number):v is string=>typeof v==="string"&&v.trim().length>0&&v.length<=max;
function parseRows(value:unknown,kind:Props["kind"]):Entry[]{
 if(kind!=="admin")return parseRosterRows(value,kind);
 if(!Array.isArray(value)||value.length>100)throw Error();
 const seen=new Set<string>();
 return value.map(e=>{
  if(!e||typeof e!=="object"||Array.isArray(e)||Object.keys(e).length!==5||!uuid(e.affiliation_id)||!uuid(e.dispute_id)||!uuid(e.owner_id)||!text(e.team_name,200)||!text(e.reason,1000)||seen.has(e.dispute_id.toLowerCase()))throw Error();
  seen.add(e.dispute_id.toLowerCase());
  return {affiliation_id:e.affiliation_id,dispute_id:e.dispute_id,owner_id:e.owner_id,team_name:e.team_name,reason:e.reason};
 });
}
export default function VerifiedClubRoster(props:Props){
 return enabled?<VerifiedAccountBoundary><Panel key={props.kind+":"+(props.teamId??"")} {...props}/></VerifiedAccountBoundary>:null;
}
function Panel({kind,teamId}:Props){
 const [rows,setRows]=useState<Entry[]>([]),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false);
 const [reasons,setReasons]=useState<Record<string,string>>({});
 const pending=useRef<AbortController|null>(null);
 const alive=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;pending.current?.abort();pending.current=null;};},[]);
 async function run(action:string,id?:string,reason?:string){
  if(pending.current||!alive.current)return;
  if(id!==undefined&&!uuid(id))return;
  const c=new AbortController();pending.current=c;setBusy(true);setRows([]);setLoaded(false);setMessage("");
  const timer=window.setTimeout(()=>c.abort(),15000);
  try{
   const bounded=<T,>(fn:()=>PromiseLike<T>)=>awaitAbortable(fn,c.signal,"Roster request not confirmed");
   const scope=await bounded(()=>verified());if(!scope||c.signal.aborted)throw Error();
   const call=async(a:string,i?:string,r?:string)=>{
    await bounded(()=>assertCurrentScope(scope));
    if(c.signal.aborted)throw Error();
    const result=await bounded(()=>supabase.rpc("club_roster_execute",{p_action:a,p_id:i??null,p_reason:r??null}).setHeader("Authorization",scope.bearer).abortSignal(c.signal));
    await bounded(()=>assertCurrentScope(scope));
    if(result.error||c.signal.aborted||!alive.current)throw Error();
    return result.data as unknown;
   };
   const read=kind==="player"?"mine":kind==="club"?"club":"queue";
   let ack:Record<string,unknown>|null=null;
   if(action!==read){
    ack=await call(action,id,reason) as Record<string,unknown>|null;
    if(!ack||Array.isArray(ack)||Object.keys(ack).length!==2||!uuid(ack.id)||((action==="share"||action==="unshare")?(ack.id!==id||ack.shared!==(action==="share")):action==="dispute"?ack.status!=="pending":ack.id!==id||ack.status!==(action==="uphold"?"upheld":"rejected")))throw Error();
    setReasons({});
   }
   const data=await call(read,kind==="club"?teamId:undefined);
   const parsed=parseRows(data,kind);
   if(kind==="player"&&(action==="share"||action==="unshare"||action==="dispute")){
    if(!id||!confirmAffiliationChange(ack,parseRosterRows(data,"player"),action,id))throw Error();
   }
   if(kind==="admin"&&action!==read&&parsed.some(row=>row.dispute_id===id))throw Error();
   setRows(parsed);setLoaded(true);setMessage(action===read?"":kind==="admin"?"Decision acknowledged; pending queue refreshed.":"Confirmed.");
  }catch{
   if(alive.current){setRows([]);setLoaded(false);setReasons({});setMessage("Roster request not confirmed. Refresh before retrying.");}
  }finally{
   window.clearTimeout(timer);
   if(pending.current===c){pending.current=null;if(alive.current)setBusy(false);}
  }
 }
 const read=kind==="player"?"mine":kind==="club"?"club":"queue";
 return <section className="dashboard-card" aria-label={kind==="admin"?"Confidential roster disputes":"Verified club roster"}>
  <h2>{kind==="admin"?"Roster disputes":kind==="player"?"My verified affiliations":"Verified club roster"}</h2>
  <p className="muted">{kind==="club"?"Current verified players who consented to share with this club's approved representatives. This is not a complete public team roster.":kind==="player"?"Share your profile name with approved representatives of your verified current club, or privately dispute an incorrect affiliation. A dispute withdraws sharing.":"Confidential review. Uphold only after an independently authorized canonical affiliation correction; rejection does not restore consent."}</p>
  <button type="button" className="btn" disabled={busy} onClick={()=>void run(read,kind==="club"?teamId:undefined)}>{busy?"Checking…":"Refresh"}</button>
  {message&&<p role="status">{message}</p>}
  {loaded&&rows.length===0&&<p>No matching records.</p>}
  {loaded&&rows.map(row=><article className="card" key={row.dispute_id??row.affiliation_id} style={{marginTop:12}}>
   {kind==="club"?<strong>{row.player_name}</strong>:<strong>{row.team_name}</strong>}
   {kind==="player"&&<><p>{row.relationship} · {row.shared?"Shared":"Private"} · {row.dispute_status}</p>
   <button type="button" className="btn" disabled={busy||(!row.shared&&(!row.verified||row.relationship!=="current"||row.dispute_status==="pending"))} onClick={()=>void run(row.shared?"unshare":"share",row.affiliation_id)}>{row.shared?"Withdraw sharing":"Share with verified club"}</button>
   {row.verified&&row.dispute_status!=="pending"&&<><label>Private dispute reason<textarea value={reasons[row.affiliation_id]??""} maxLength={1000} onChange={e=>setReasons(x=>({...x,[row.affiliation_id]:e.target.value}))}/></label>
   <button type="button" className="btn" disabled={busy||(reasons[row.affiliation_id]??"").trim().length<10} onClick={()=>void run("dispute",row.affiliation_id,(reasons[row.affiliation_id]??"").trim())}>Submit dispute</button></>}</>}
   {kind==="admin"&&<><p className="muted">Player: {row.owner_id} · Affiliation: {row.affiliation_id}</p><p style={{whiteSpace:"pre-wrap"}}>{row.reason}</p><button type="button" className="btn" disabled={busy} onClick={()=>void run("uphold",row.dispute_id)}>Uphold after correction</button> <button type="button" className="btn dark" disabled={busy} onClick={()=>void run("reject",row.dispute_id)}>Reject</button></>}
  </article>)}
 </section>;
}
