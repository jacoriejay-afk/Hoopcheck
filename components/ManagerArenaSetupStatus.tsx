"use client";
import Link from "next/link";
import {arenaEnrollmentRoute} from "../lib/team-hq/arena-enrollment-request";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {parseClubSetup,clubSetupLabels,type ClubSetupGame} from "../apps/mobile/src/native/arenaClubSetup";

export default function ManagerArenaSetupStatus({teamId}:{teamId:string}){
 const [data,setData]=useState<{games:ClubSetupGame[];limited:boolean}|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>{
  const reset=()=>{pending.current?.abort();pending.current=null;setData(null);setError("");setBusy(false);};
  reset();
  const auth=supabase.auth.onAuthStateChange(event=>{if(event!=="INITIAL_SESSION")reset();});
  return()=>{pending.current?.abort();pending.current=null;auth.data.subscription.unsubscribe();};
 },[teamId]);
 async function load(){
  if(pending.current)return;
  const ctrl=new AbortController();pending.current=ctrl;
  const timer=setTimeout(()=>ctrl.abort(),12000);
  setBusy(true);setError("");setData(null);
  try{
   const initial=await supabase.auth.getSession(),session=initial.data.session,token=session?.access_token;
   if(initial.error||!session||!token||!/^\S{1,8192}$/.test(token)||ctrl.signal.aborted)throw Error();
   const endpoint=new URL("/api/native2/arena-club-status",window.location.origin).href;
   const response=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({teamId}),signal:ctrl.signal,redirect:"error",credentials:"omit",cache:"no-store"});
   if(!response.ok||response.redirected||response.url!==endpoint||ctrl.signal.aborted)throw Error();
   const result=parseClubSetup(await response.json(),teamId);
   const current=await supabase.auth.getSession();
   if(current.error||current.data.session?.user.id!==session.user.id||current.data.session.access_token!==token||pending.current!==ctrl||ctrl.signal.aborted)throw Error();
   setData(result);
  }catch{if(pending.current===ctrl)setError("Arena setup status unavailable. Verify club access and try again.");}
  finally{clearTimeout(timer);if(pending.current===ctrl){pending.current=null;setBusy(false);}}
 }
 return <section className="card">
  <h2>Arena setup status</h2>
  <p>Status and requests for approved home fixtures. Venue and attendance issuer enrollment require separate approval.</p>
  <button className="btn" type="button" onClick={()=>void load()} disabled={busy}>{busy?"Loading…":"Load arena setup status"}</button>
  {error?<p role="alert">{error}</p>:null}
  {data?<><p>{data.limited?"Showing the first 50 fixtures.":"Upcoming fixtures."}</p>
   {data.games.length?<ul>{data.games.map(g=>{const params=arenaEnrollmentRoute(teamId,g.gameId,g.setup);return <li key={g.gameId}>{g.opponentName} · {new Date(g.scheduledAt).toLocaleString()} · {clubSetupLabels[g.setup]}{params?<> · <Link href={{pathname:"/support",query:params}} prefetch={false}>{g.setup==="venue_required"?"Request venue review":"Request issuer review"}</Link></>:null}</li>})}</ul>:<p>No upcoming home fixtures found.</p>}
  </>:null}
 </section>;
}
