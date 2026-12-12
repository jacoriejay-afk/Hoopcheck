"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {verified,assertCurrentScope} from "../lib/verified-scope";
import {awaitAbortable} from "../apps/mobile/src/native/awaitAbortable";
import {parsePayHistory,type PayMonth} from "../lib/pre-sign/pay-history";
export default function PreSignPayHistory({teamId,owner}:{teamId:string;owner:string}){
 const [months,setMonths]=useState<PayMonth[]|null>(null),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const pending=useRef<AbortController|null>(null),alive=useRef(false);
 useEffect(()=>{
  alive.current=true;
  const clear=()=>{pending.current?.abort();pending.current=null;setMonths(null);setMessage("");setBusy(false);};
  clear();
  const {data}=supabase.auth.onAuthStateChange(event=>{if(event!=="INITIAL_SESSION")clear();});
  return()=>{alive.current=false;data.subscription.unsubscribe();pending.current?.abort();pending.current=null;};
 },[teamId,owner]);
 async function load(){
  if(!alive.current||pending.current)return;
  const c=new AbortController();pending.current=c;setBusy(true);setMonths(null);setMessage("");
  const timer=setTimeout(()=>c.abort(),15000);
  const bounded=<T,>(fn:()=>PromiseLike<T>)=>awaitAbortable(fn,c.signal,"Payment reports unavailable.");
  const active=()=>alive.current&&pending.current===c&&!c.signal.aborted;
  try{
   const scope=await bounded(()=>verified());
   if(!scope||scope.owner!==owner||!active())throw Error();
   const url=new URL("/api/team-pay-checkins",window.location.origin);
   url.searchParams.set("teamId",teamId);
   const response=await bounded(()=>fetch(url.href,{method:"GET",headers:{Authorization:scope.bearer},cache:"no-store",redirect:"error",signal:c.signal}));
   await bounded(()=>assertCurrentScope(scope));
   if(response.redirected||response.url!==url.href||!active())throw Error();
   if(response.status===403){setMessage("Payment reports are unavailable for this account.");return;}
   if(!response.ok)throw Error();
   const rows=parsePayHistory(await bounded(()=>response.json()));
   await bounded(()=>assertCurrentScope(scope));
   if(!active())throw Error();
   setMonths(rows);
  }catch{if(alive.current&&pending.current===c)setMessage("Payment reports could not be loaded. Try again.");}
  finally{clearTimeout(timer);if(alive.current&&pending.current===c){pending.current=null;setBusy(false);}}
 }
 return <section aria-label="Monthly payment reports" style={{marginTop:12}}>
  <button type="button" className="btn dark" disabled={busy} onClick={()=>void load()}>{busy?"Loading payment reports…":"Read monthly payment reports"}</button>
  {months?.length===0?<p role="status">No month has enough reports to display.</p>:null}
  {months?.length?<ul>{months.map(row=><li key={row.month}>{row.month.slice(0,7)} · {row.total} reports · {row.on_time} on time · {row.late} late · {row.missing} missing</li>)}</ul>:null}
  {message?<p role="status">{message}</p>:null}
 </section>;
}
