"use client";
import { useEffect,useRef,useState } from "react";
import VerifiedClubChanges from "./VerifiedClubChanges";
import {supabase} from "../lib/supabase";
import {parseCareerSeason} from "../lib/career/claim-input";
import {verifiedCareerPassport,requestCareer,careerHistoryPage,confirmCareerClaim,type History} from "../apps/mobile/src/native/careerClaims";
import {awaitAbortable} from "../apps/mobile/src/native/awaitAbortable";

type Club={id:string;team_id:string|null;womens_team_id:string|null;historical_name:string;historical_league:string;historical_division:string|null;historical_country:string;club_state:string};

export const careerIntakeEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_CAREER_CLAIMS_ENABLED==="true";

export default function CareerClaimIntake({userId,initialCategory="mens"}:{userId:string;initialCategory?:"mens"|"womens"}){
 const [name,setName]=useState(""),[season,setSeason]=useState(""),[category,setCategory]=useState(initialCategory);
 const [searchCountry,setSearchCountry]=useState(""),[searchLeague,setSearchLeague]=useState("");
 const [country,setCountry]=useState(""),[city,setCity]=useState(""),[league,setLeague]=useState(""),[division,setDivision]=useState("");
 const [results,setResults]=useState<Club[]>([]),[searched,setSearched]=useState(false),[more,setMore]=useState(false),[missing,setMissing]=useState(false),[offset,setOffset]=useState(0);
 const [history,setHistory]=useState<History|null>(null),[historyError,setHistoryError]=useState(""),[historyOffset,setHistoryOffset]=useState(0);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 const active=useRef(true),lock=useRef(false),sessionVersion=useRef(0);
 const [sessionInvalidated,setSessionInvalidated]=useState(false);
 const requests=useRef(new Set<AbortController>());
 function cancelRequests(){for(const c of requests.current)c.abort();requests.current.clear();}
 async function api<T>(path:"claims"|"historical-clubs",options:{query?:URLSearchParams;body?:object}={}){
  const version=sessionVersion.current,c=new AbortController(),timer=setTimeout(()=>c.abort(),12000);requests.current.add(c);
  const bound=<R,>(fn:()=>PromiseLike<R>)=>awaitAbortable(fn,c.signal,"Career request interrupted. Reload saved history before retrying.");
  try{
   const {data:{session},error}=await bound(()=>supabase.auth.getSession());
   if(error||!active.current||version!==sessionVersion.current||session?.user.id!==userId)throw Error("Your session changed. Reopen career history.");
   const data=await requestCareer<T>(window.location.origin,session.access_token,path,{...options,signal:c.signal});
   const {data:{session:after},error:afterError}=await bound(()=>supabase.auth.getSession());
   if(afterError||c.signal.aborted||!active.current||version!==sessionVersion.current||after?.user.id!==userId||after.access_token!==session.access_token)throw Error("Your session changed.");
   return data;
  }finally{clearTimeout(timer);requests.current.delete(c);}
 }
 async function refresh(page=0){
  try{const data=await api<History>("claims",{query:careerHistoryPage(page)});if(active.current){setHistory(data);setHistoryOffset(page);setHistoryError("");return data;}return null;}
  catch{if(active.current){setHistory(null);setHistoryError("Saved career history could not load.");}return null;}
 }
 useEffect(()=>{
  active.current=true;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
   if(session?.user.id!==userId){active.current=false;sessionVersion.current++;setSessionInvalidated(true);cancelRequests();setHistory(null);setResults([]);setSearched(false);setMore(false);setOffset(0);setMissing(false);setName("");setSeason("");setSearchCountry("");setSearchLeague("");setCountry("");setCity("");setLeague("");setDivision("");setCategory(initialCategory);setMessage("");setError("");setHistoryError("");setBusy(false);}
  });
  void refresh();
  return()=>{active.current=false;sessionVersion.current++;cancelRequests();subscription.unsubscribe();};
 // remount by user ID at callers; the session check also fails closed.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[userId]);
 function resetSearch(){setResults([]);setSearched(false);setMore(false);setOffset(0);setMessage("");setError("");}
 async function perform(action:()=>Promise<void>){
  if(lock.current)return;if(!active.current)return;lock.current=true;setBusy(true);setError("");setMessage("");
  try{await action();}catch(e){if(active.current)setError(e instanceof Error?e.message:"Unable to complete the request.");}
  finally{lock.current=false;if(active.current)setBusy(false);}
 }
 async function search(nextOffset=0){
  if(!parseCareerSeason(season,new Date().getUTCFullYear())){setError("Enter one season, for example 2023-24 or 2024.");return;}
  await perform(async()=>{setResults([]);setSearched(false);const data=await api<{results:Club[];hasMore:boolean}>("historical-clubs",{query:new URLSearchParams({q:name,season,basketballType:category,offset:String(nextOffset),country:searchCountry,league:searchLeague})});setResults(data.results);setOffset(nextOffset);setMore(Boolean(data.hasMore));setSearched(true);});
 }
 async function save(body:object){
  await perform(async()=>{const ack=await api<{id:string;kind:string;status:string}>("claims",{body});const saved=await refresh();if(!confirmCareerClaim(body,ack,saved))throw Error("Claim could not be confirmed. Reload saved history before retrying.");setMessage("Saved privately. Verification is pending; this does not unlock reviews yet.");});
 }
 function seasonLabel(row:{season_start_year:number;season_end_year:number}){return row.season_start_year===row.season_end_year?String(row.season_start_year):row.season_start_year+"–"+row.season_end_year;}
 const passport=history?verifiedCareerPassport(history.claims,history.hasMore||historyOffset>0):null;
 if(sessionInvalidated)return <p role="alert">Your session changed. Reopen career history.</p>;
 return <section aria-label="Private career history">
  <p className="muted">Add teams you played for, including clubs that changed names or divisions, or stopped operating. Career claims are private until separately verified.</p>
  <fieldset disabled={busy}>
   <legend>Find a team for one season</legend>
   <label>Basketball category<select value={category} onChange={e=>{setCategory(e.target.value==="womens"?"womens":"mens");resetSearch();}}><option value="mens">Men’s</option><option value="womens">Women’s</option></select></label>
   <label>Team name at the time<input value={name} maxLength={100} onChange={e=>{setName(e.target.value);resetSearch();}}/></label>
   <label>Season<input value={season} maxLength={24} placeholder="2023-24" onChange={e=>{setSeason(e.target.value);resetSearch();}}/></label>
   <label>Historical country (optional)<input value={searchCountry} maxLength={100} onChange={e=>{setSearchCountry(e.target.value);resetSearch();}}/></label>
   <label>Historical league (optional)<input value={searchLeague} maxLength={160} onChange={e=>{setSearchLeague(e.target.value);resetSearch();}}/></label>
   <button className="btn" type="button" onClick={()=>void search()} disabled={name.trim().length<2||!season.trim()}>Search historical teams</button>
   {searched&&<div aria-live="polite">{results.length?results.map(row=><div key={row.id}><strong>{row.historical_name}</strong><p className="muted">{[row.historical_league,row.historical_division,row.historical_country,row.club_state==="archived"?"Archived":row.club_state==="renamed"?"Renamed":""].filter(Boolean).join(" · ")}</p><button className="btn dark" type="button" onClick={()=>void save({kind:"claim",id:row.team_id||row.womens_team_id,source:row.team_id?"teams":"womens_teams",season})}>Add pending claim</button></div>):<p>No historical match. You can request the missing club below.</p>}<div><button className="btn dark" type="button" disabled={offset===0||busy} onClick={()=>void search(Math.max(0,offset-30))}>Previous results</button><button className="btn dark" type="button" disabled={!more||busy} onClick={()=>void search(offset+30)}>Next results</button></div>{offset>=3000&&<p>Search limit reached. Refine the team name, country or league.</p>}</div>}
   <button className="btn dark" type="button" aria-expanded={missing} onClick={()=>setMissing(v=>!v)}> {missing?"Hide missing club request":"Team not listed? Request a club"}</button>
   {missing&&<div><label>Country<input value={country} maxLength={100} onChange={e=>setCountry(e.target.value)}/></label><label>City (optional)<input value={city} maxLength={100} onChange={e=>setCity(e.target.value)}/></label><label>League at the time<input value={league} maxLength={160} onChange={e=>setLeague(e.target.value)}/></label><label>Division (optional)<input value={division} maxLength={100} onChange={e=>setDivision(e.target.value)}/></label><button className="btn" type="button" disabled={!name.trim()||!country.trim()||!league.trim()||!season.trim()} onClick={()=>void save({kind:"missing_club",name,country,city,league,division,basketballType:category,season})}>Request historical club</button></div>}
  </fieldset>
  {busy&&<p role="status">Working…</p>}{error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  {passport?<section className="dashboard-card" aria-label="My Career Passport"><h2>My Career Passport</h2><p>Private summary of separately verified club-season records. Pending or revoked claims do not count. This is not a government passport.</p><dl><dt>Verified clubs</dt><dd>{passport.clubs}</dd><dt>Club-season records</dt><dd>{passport.seasons}</dd><dt>Recorded countries</dt><dd>{passport.countries.length}</dd></dl>{passport.countries.length?<ul>{passport.countries.map(country=><li key={country}>{country}</li>)}</ul>:<p>No verified country records to display.</p>}{passport.partial||passport.unresolved>0?<p>This summary is incomplete. Some historical records or labels are unavailable.</p>:null}</section>:null}
  {history?<VerifiedClubChanges claims={history.claims} partial={history.hasMore||historyOffset>0}/>:null}
  <h2>Saved career claims</h2>
  {historyError&&<><p role="alert">{historyError}</p><button className="btn dark" type="button" disabled={busy} onClick={()=>void perform(async()=>{await refresh(historyOffset);})}>Retry history</button></>}
  {history&&<>{!history.claims.length&&!history.missingClubs.length&&<p>No claims yet.</p>}{[...history.claims].sort((a,b)=>b.season_start_year-a.season_start_year||b.season_end_year-a.season_end_year).map(row=><div key={row.id}><strong>{row.historicalClub?.name||"Historical club name unavailable"}</strong><p className="muted">{[seasonLabel(row),row.womens_team_id?"Women’s":"Men’s",row.historicalClub?.league,row.historicalClub?.division,row.historicalClub?.country,row.verification_status].filter(Boolean).join(" · ")}</p></div>)}{history.missingClubs.map(row=><p key={row.id}>{row.historical_name} · {seasonLabel(row)} · {row.status}</p>)}<p>History page {historyOffset/100+1}. Passport totals cover this page only when history spans multiple pages.</p><button type="button" className="btn dark" disabled={busy||historyOffset===0} onClick={()=>void perform(async()=>{await refresh(Math.max(0,historyOffset-100));})}>Previous history</button><button type="button" className="btn dark" disabled={busy||!history.hasMore} onClick={()=>void perform(async()=>{await refresh(historyOffset+100);})}>Next history</button></>}
 </section>;
}
