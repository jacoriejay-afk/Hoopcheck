"use client";
import { useEffect,useRef,useState } from "react";
import VerifiedClubChanges from "./VerifiedClubChanges";
import {supabase} from "../lib/supabase";
import {parseCareerSeason} from "../lib/career/claim-input";
import {careerHistoryPage,confirmCareerClaim,validCareerReply,verifiedCareerPassport,type History,type DirectoryClub} from "../apps/mobile/src/native/careerClaims";

type Club={id:string;team_id:string|null;womens_team_id:string|null;historical_name:string;historical_league:string;historical_division:string|null;historical_country:string;club_state:string};
export const careerIntakeEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_CAREER_CLAIMS_ENABLED==="true";

export default function CareerClaimIntake({userId,initialCategory="mens"}:{userId:string;initialCategory?:"mens"|"womens"}){
 const [name,setName]=useState(""),[season,setSeason]=useState(""),[category,setCategory]=useState(initialCategory);
 const [country,setCountry]=useState(""),[city,setCity]=useState(""),[league,setLeague]=useState(""),[division,setDivision]=useState("");
 const [results,setResults]=useState<Club[]>([]),[searched,setSearched]=useState(false),[more,setMore]=useState(false),[missing,setMissing]=useState(false),[offset,setOffset]=useState(0);
 const [directoryResults,setDirectoryResults]=useState<DirectoryClub[]>([]);
 const [history,setHistory]=useState<History|null>(null),[historyOffset,setHistoryOffset]=useState(0),[historyError,setHistoryError]=useState("");
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 const active=useRef(true),lock=useRef(false),sessionVersion=useRef(0);
 const [sessionInvalidated,setSessionInvalidated]=useState(false);
 async function api(path:string,method="GET",body?:object){
  const version=sessionVersion.current;
  const {data:{session}}=await supabase.auth.getSession();
  if(!active.current||version!==sessionVersion.current||session?.user.id!==userId)throw Error("Your session changed. Reopen career history.");
  const response=await fetch("/api/career/"+path,{method,cache:"no-store",headers:{Authorization:"Bearer "+session.access_token,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json();
  const {data:{session:after}}=await supabase.auth.getSession();
  if(!active.current||version!==sessionVersion.current||after?.user.id!==userId||after.access_token!==session.access_token)throw Error("Your session changed.");
  if(!response.ok)throw Error(typeof data.error==="string"?data.error:"Career history is unavailable.");
  const operation=path.startsWith("claims")?"claims":"historical-clubs";
  if(!validCareerReply(data,operation,body))throw Error("Career service returned an unexpected response. Reload before retrying.");
  return data;
 }
 async function refresh(page=0){
  try{const data=await api("claims?"+careerHistoryPage(page));if(active.current){setHistory(data as History);setHistoryOffset(page);setHistoryError("");return data as History;}return null;}
  catch{if(active.current){setHistoryError("Saved career history could not load.");}return null;}
 }
 useEffect(()=>{
  active.current=true;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
   if(session?.user.id!==userId){active.current=false;sessionVersion.current++;setSessionInvalidated(true);setHistory(null);setResults([]);setDirectoryResults([]);setSearched(false);setMore(false);setOffset(0);setMissing(false);setName("");setSeason("");setCountry("");setCity("");setLeague("");setDivision("");setCategory(initialCategory);setMessage("");setError("");setHistoryError("");setBusy(false);}
  });
  void refresh();
  return()=>{active.current=false;sessionVersion.current++;subscription.unsubscribe();};
 // remount by user ID at callers; the session check also fails closed.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[userId]);
 function resetSearch(){setResults([]);setDirectoryResults([]);setSearched(false);setMore(false);setOffset(0);setMessage("");setError("");}
 async function perform(action:()=>Promise<void>){
  if(lock.current)return;if(!active.current)return;lock.current=true;setBusy(true);setError("");setMessage("");
  try{await action();}catch(e){if(active.current)setError(e instanceof Error?e.message:"Unable to complete the request.");}
  finally{lock.current=false;if(active.current)setBusy(false);}
 }
 async function search(nextOffset=0){
  if(!parseCareerSeason(season,new Date().getUTCFullYear())){setError("Enter one season, for example 2023-24 or 2024.");return;}
  await perform(async()=>{setResults([]);setDirectoryResults([]);setSearched(false);const data=await api("historical-clubs?"+new URLSearchParams({q:name,season,basketballType:category,offset:String(nextOffset)}));setResults(data.results);setDirectoryResults(data.directoryResults||[]);setOffset(nextOffset);setMore(Boolean(data.hasMore));setSearched(true);});
 }
 async function save(body:object){
  await perform(async()=>{const ack=await api("claims","POST",body);const saved=await refresh();if(!confirmCareerClaim(body,ack,saved))throw Error("Claim could not be confirmed. Reload saved history before retrying.");setMessage("Saved privately. Verification is pending; this does not unlock reviews yet.");});
 }
 function seasonLabel(row:{season_start_year:number;season_end_year:number}){return row.season_start_year===row.season_end_year?String(row.season_start_year):row.season_start_year+"–"+row.season_end_year;}
 const passport=history?verifiedCareerPassport(history.claims,history.hasMore||historyOffset>0):null;
 if(sessionInvalidated)return <p role="alert">Your session changed. Reopen career history.</p>;
 return <section aria-label="Private career history">
  <p className="muted">Add teams you played for, including clubs that changed names or divisions, or stopped operating. Career claims are private until separately verified.</p>
  <fieldset disabled={busy}>
   <legend>Find a team for one season</legend>
   <label>Basketball category<select value={category} onChange={e=>{setCategory(e.target.value==="womens"?"womens":"mens");resetSearch();}}><option value="mens">Men’s</option><option value="womens">Women’s</option></select></label>
   <label>Team name at the time<input value={name} maxLength={160} onChange={e=>{setName(e.target.value);resetSearch();}}/></label>
   <label>Season<input value={season} maxLength={24} placeholder="2023-24" onChange={e=>{setSeason(e.target.value);resetSearch();}}/></label>
   <button className="btn" type="button" onClick={()=>void search()} disabled={name.trim().length<2||!season.trim()}>Search historical teams</button>
   {searched&&<div aria-live="polite">{results.length?results.map(row=><div key={row.id}><strong>{row.historical_name}</strong><p className="muted">{[row.historical_league,row.historical_division,row.historical_country,row.club_state==="archived"?"Archived":row.club_state==="renamed"?"Renamed":""].filter(Boolean).join(" · ")}</p><button className="btn dark" type="button" onClick={()=>void save({kind:"claim",id:row.team_id||row.womens_team_id,source:row.team_id?"teams":"womens_teams",season})}>Add pending claim</button></div>):<p>No exact historical match.</p>}{directoryResults.length>0&&<section><p>Current directory matches (not verified for this season)</p>{directoryResults.map(row=><div key={row.source+":"+row.id}><strong>{row.name}</strong><p className="muted">{[row.league_name,row.country].filter(Boolean).join(" · ")}</p><button className="btn dark" type="button" onClick={()=>void save({kind:"claim",id:row.id,source:row.source,season})}>Add pending claim</button></div>)}</section>}<div><button className="btn dark" type="button" disabled={offset===0||busy} onClick={()=>void search(Math.max(0,offset-30))}>Previous results</button><button className="btn dark" type="button" disabled={!more||busy} onClick={()=>void search(offset+30)}>Next results</button></div>{offset>=3000&&<p>Search limit reached. Refine the team name.</p>}</div>}
   <button className="btn dark" type="button" aria-expanded={missing} onClick={()=>setMissing(v=>!v)}> {missing?"Hide missing club request":"Team not listed? Request a club"}</button>
   {missing&&<div><label>Country<input value={country} maxLength={100} onChange={e=>setCountry(e.target.value)}/></label><label>City (optional)<input value={city} maxLength={100} onChange={e=>setCity(e.target.value)}/></label><label>League at the time<input value={league} maxLength={160} onChange={e=>setLeague(e.target.value)}/></label><label>Division (optional)<input value={division} maxLength={100} onChange={e=>setDivision(e.target.value)}/></label><button className="btn" type="button" disabled={!name.trim()||!country.trim()||!league.trim()||!season.trim()} onClick={()=>void save({kind:"missing_club",name,country,city,league,division,basketballType:category,season})}>Request historical club</button></div>}
  </fieldset>
  {busy&&<p role="status">Working…</p>}{error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  {passport?<section className="dashboard-card" aria-label="My Career Passport"><h2>My Career Passport</h2><p>Private summary of separately verified club-season records. Pending or revoked claims do not count. This is not a government passport.</p><dl><dt>Verified clubs</dt><dd>{passport.clubs}</dd><dt>Club-season records</dt><dd>{passport.seasons}</dd><dt>Recorded countries</dt><dd>{passport.countries.length}</dd></dl>{passport.countries.length?<ul>{passport.countries.map(country=><li key={country}>{country}</li>)}</ul>:<p>No verified country records to display.</p>}{passport.partial||passport.unresolved>0?<p>This summary is incomplete. Some historical records or labels are unavailable.</p>:null}</section>:null}
  {history?<VerifiedClubChanges claims={history.claims} partial={history.hasMore||historyOffset>0}/>:null}
  <h2>Saved career claims</h2>
  {historyError&&<><p role="alert">{historyError}</p><button className="btn dark" type="button" disabled={busy} onClick={()=>void perform(async()=>{await refresh(historyOffset);})}>Retry history</button></>}
  {history&&<>{!history.claims.length&&!history.missingClubs.length&&<p>No claims yet.</p>}{[...history.claims].sort((a,b)=>b.season_start_year-a.season_start_year||b.season_end_year-a.season_end_year).map(row=><div key={row.id}><strong>{row.historicalClub?.name||(row.verification_status==="pending"&&row.currentDirectoryClub?.name?row.currentDirectoryClub.name+" (current directory; season unverified)":"Historical club name unavailable")}</strong><p className="muted">{[seasonLabel(row),row.womens_team_id?"Women’s":"Men’s",row.historicalClub?.league,row.historicalClub?.division,row.historicalClub?.country,row.verification_status].filter(Boolean).join(" · ")}</p></div>)}{history.missingClubs.map(row=><p key={row.id}>{row.historical_name} · {seasonLabel(row)} · {row.status}</p>)}{(historyOffset>0||history.hasMore)&&<div><button className="btn dark" type="button" disabled={busy||historyOffset===0} onClick={()=>void perform(async()=>{await refresh(historyOffset-100);})}>Newer claims</button><button className="btn dark" type="button" disabled={busy||!history.hasMore} onClick={()=>void perform(async()=>{await refresh(historyOffset+100);})}>Older claims</button></div>}</>}
 </section>;
}
