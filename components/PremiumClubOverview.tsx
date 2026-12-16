"use client";
import {useEffect,useState} from "react";
import {supabase} from "../lib/supabase";
import {useLanguage} from "./LanguageProvider";
import {clubOverviewSessionAction,clubOverviewText,parseClubOverview,type ClubOverviewCopyKey,type ClubOverviewRow} from "../lib/team-hq/premium-club-overview";
export default function PremiumClubOverview({owner}:{owner:string}){
 const {language,formatNumber}=useLanguage();
 const copy=(key:ClubOverviewCopyKey)=>clubOverviewText(language,key);
 const count=(value:number|null)=>value===null?copy("missing"):formatNumber(value);
 const [clubs,setClubs]=useState<ClubOverviewRow[]|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  let live=true;
  const abort=new AbortController();
  const timeout=window.setTimeout(()=>{if(live){abort.abort();setError(true);}},15000);
  const {data}=supabase.auth.onAuthStateChange((event,session)=>{
   const action=clubOverviewSessionAction(event,session?.user.id??null,owner);
   if(!live||action==="keep")return;
   live=false;abort.abort();window.clearTimeout(timeout);setClubs(null);setError(false);
   if(action==="reload")setRetry(n=>n+1);
  });
  void(async()=>{
   try{
    const initial=await supabase.auth.getSession(),s=initial.data.session;
    if(!live||initial.error||s?.user.id!==owner)return;
    const r=await fetch("/api/team-hq/premium-club-overview",{headers:{Authorization:"Bearer "+s.access_token},cache:"no-store",redirect:"error",signal:abort.signal});
    if(r.status===401||r.status===403||r.status===404)return;
    if(!r.ok)throw Error("Unavailable");
    const value=parseClubOverview(await r.json(),owner);
    const final=await supabase.auth.getSession();
    if(live&&!abort.signal.aborted&&!final.error&&final.data.session?.access_token===s.access_token&&value)setClubs(value);
    else if(live&&!abort.signal.aborted)setError(true);
   }catch{if(live)setError(true);}
   finally{window.clearTimeout(timeout);}
  })();
  return()=>{live=false;abort.abort();window.clearTimeout(timeout);data.subscription.unsubscribe();};
 },[owner,retry]);
 if(!clubs&&!error)return null;
 return <section className="dashboard-card" aria-label={copy("premium")} style={{marginTop:12}}>
  <p className="eyebrow">{copy("premium")}</p><h2>{copy("title")}</h2>
  <p className="muted">{copy("description")}</p>
  {error?<p role="status">{copy("unavailable")} <button type="button" className="btn" onClick={()=>{setError(false);setRetry(n=>n+1);}}>{copy("retry")}</button></p>:
   clubs?.length?clubs.map(club=><article key={club.id}><h3>{club.name}</h3>
    <p>{copy("members")}: {count(club.fanMembers)} · {copy("posts")}: {count(club.publishedWeek)}</p>
    <p>{copy("joins")}: {count(club.pendingJoins)} · {copy("reports")}: {count(club.openReports)}</p>
   </article>):<p>{copy("empty")}</p>}
 </section>;
}
