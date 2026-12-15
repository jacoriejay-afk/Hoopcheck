"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabase";
import {requestClubReviewAlert} from "../lib/team-hq/review-alerts";

export default function ClubReviewAlertPreference({owner,teamId}:{owner:string;teamId:string}){
 const [value,setValue]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<AbortController|null>(null);
 const mounted=useRef(false);
 async function run(next?:boolean){
   if(pending.current||!mounted.current)return;
   const c=new AbortController();pending.current=c;
   const timer=setTimeout(()=>c.abort(),12000);
   setBusy(true);setMessage("");
   try{
     const confirmed=await requestClubReviewAlert(supabase,owner,teamId,next,c.signal);
     if(!c.signal.aborted&&mounted.current){setValue(confirmed);if(next!==undefined)setMessage("Preference saved.");}
   }catch{if(mounted.current&&pending.current===c){setValue(null);setMessage(next===undefined?"Preference unavailable.":"Change not confirmed. Reload your preference before retrying.");}}
   finally{clearTimeout(timer);if(pending.current===c){pending.current=null;if(mounted.current)setBusy(false);}}
 }
 useEffect(()=>{
   mounted.current=true;setValue(null);void run();
   const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
     if(!session||session.user.id!==owner||event==="SIGNED_OUT"||event==="USER_UPDATED"){mounted.current=false;pending.current?.abort();pending.current=null;setValue(null);setMessage("Verify your account again.");setBusy(false);}
   });
   return()=>{mounted.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};
   // The parent keys the control to owner and team.
   // eslint-disable-next-line react-hooks/exhaustive-deps
 },[owner,teamId]);
 return <section className="dashboard-card"><h2>Club review notifications</h2>
   <p className="muted">Choose whether to receive in-app alerts for newly approved reviews of this claimed club. Your global notification settings still apply.</p>
   {value===null?<button type="button" className="btn" disabled={busy} onClick={()=>void run()}>{busy?"Loading…":"Reload preference"}</button>:<button type="button" className="btn" aria-pressed={value} disabled={busy} onClick={()=>void run(!value)}>{busy?"Saving…":value?"Review alerts: On":"Review alerts: Off"}</button>}
   {message&&<p role="status">{message}</p>}
 </section>;
}
