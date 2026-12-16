"use client";
import {useEffect,useState} from "react";
import {supabase} from "../lib/supabase";
import {parseClubOverview,type ClubOverviewRow} from "../lib/team-hq/premium-club-overview";
export default function PremiumClubOverview({owner}:{owner:string}){
 const [clubs,setClubs]=useState<ClubOverviewRow[]|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  let live=true;
  const abort=new AbortController();
  const {data}=supabase.auth.onAuthStateChange(event=>{if(event!=="INITIAL_SESSION"){live=false;abort.abort();setClubs(null);setError(false);}});
  void(async()=>{
   try{
    const initial=await supabase.auth.getSession(),s=initial.data.session;
    if(!live||initial.error||s?.user.id!==owner)return;
    const r=await fetch("/api/team-hq/premium-club-overview",{headers:{Authorization:"Bearer "+s.access_token},cache:"no-store",redirect:"error",signal:abort.signal});
    if(r.status===401||r.status===403||r.status===404)return;
    if(!r.ok)throw Error("Unavailable");
    const value=parseClubOverview(await r.json(),owner);
    const final=await supabase.auth.getSession();
    if(live&&!final.error&&final.data.session?.access_token===s.access_token&&value)setClubs(value);
   }catch{if(live)setError(true);}
  })();
  return()=>{live=false;abort.abort();data.subscription.unsubscribe();};
 },[owner,retry]);
 if(!clubs&&!error)return null;
 return <section className="dashboard-card" aria-label="Club Admin Premium overview" style={{marginTop:12}}>
  <p className="eyebrow">CLUB ADMIN PREMIUM</p><h2>Multi-team overview</h2>
  <p className="muted">Community totals for your active, approved men’s clubs. Unavailable counts are not zeros.</p>
  {error?<p role="status">Overview unavailable. <button type="button" className="btn" onClick={()=>{setError(false);setRetry(n=>n+1);}}>Retry</button></p>:
   clubs?.length?clubs.map(club=><article key={club.id}><h3>{club.name}</h3>
    <p>Fan group members: {club.fanMembers??"Unavailable"} · Published community posts, last 7 days: {club.publishedWeek??"Unavailable"}</p>
    <p>Pending join requests: {club.pendingJoins??"Unavailable"} · Open reports: {club.openReports??"Unavailable"}</p>
   </article>):<p>No active approved men’s club claims.</p>}
 </section>;
}
