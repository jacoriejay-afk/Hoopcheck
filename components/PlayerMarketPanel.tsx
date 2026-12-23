"use client";
import { useMarketClubIdentity } from "./useMarketClubIdentity";
import TeamLogo from "./TeamLogo";
import { useMarketPlayerIdentity } from "./useMarketPlayerIdentity";
import { supabase } from "../lib/supabase";
import Link from "next/link";
import MarketPlayerTradingCard from "./MarketPlayerTradingCard";
import playerCardStyles from "./MarketPlayerTradingCard.module.css";
import { countryFlag } from "../lib/countryFlag";
import { marketHeadline, marketInitials } from "../lib/player-market/market-presentation";
import {useLanguage} from "./LanguageProvider";
import {marketDivisionLabel} from "../lib/player-market/market-division-copy";
import {useEffect,useRef,useState} from "react";
import {type MarketDivision,marketDivisions,type MarketTransport,type MarketPlayer,type MarketJob,type MarketApplication,marketPositions,marketPageSize,marketStatusLabel,canWithdraw,normalizeRegions,validAvailability,validMarketId,marketNextPageAllowed} from "../lib/player-market-client";
type Tab="players"|"jobs"|"applications"|"availability";
export default function PlayerMarketPanel({transport,ownerId,canRecruit,canPlay,initialDivision="all"}:{transport:MarketTransport;ownerId:string;canRecruit:boolean;canPlay:boolean;initialDivision?:MarketDivision}){
 const {language}=useLanguage();
 const divisionEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_MARKET_DIVISIONS_ACCEPTED==="true";
 const [division,setDivision]=useState<MarketDivision>(initialDivision);
 const [tab,setTab]=useState<Tab>("jobs"),[position,setPosition]=useState(""),[region,setRegion]=useState("");
 const [players,setPlayers]=useState<MarketPlayer[]>([]),[jobs,setJobs]=useState<MarketJob[]>([]),[applications,setApplications]=useState<MarketApplication[]>([]);
 const [error,setError]=useState(""),[notice,setNotice]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [offset,setOffset]=useState(0),[more,setMore]=useState(false),[share,setShare]=useState<string[]>([]);
 const [days,setDays]=useState(30),[regions,setRegions]=useState(""),[from,setFrom]=useState("");
 const mutation=useRef(false),[revision,setRevision]=useState(0);
 useEffect(()=>{
  const abort=new AbortController();let active=true;
  setError("");setLoading(tab!=="availability");setPlayers([]);setJobs([]);setApplications([]);setMore(false);setShare([]);
  async function load(){try{
   if(tab==="players"){const res=await transport<MarketPlayer[]>(divisionEnabled?{action:"discover_division",position,region,offset,division}:{action:"discover",position,region,offset},abort.signal);if(!active)return;if(res.ok){setPlayers(res.data);setMore(marketNextPageAllowed(offset,res.data.length));}else setError(res.error);}
   else if(tab==="jobs"){const res=await transport<MarketJob[]>(divisionEnabled?{action:"jobs_division",position,offset,division}:{action:"jobs",position,offset},abort.signal);if(!active)return;if(res.ok){setJobs(res.data);setMore(marketNextPageAllowed(offset,res.data.length));}else setError(res.error);}
   else if(tab==="applications"&&canPlay){const res=await transport<MarketApplication[]>({action:"my_applications"},abort.signal);if(!active)return;if(res.ok)setApplications(res.data);else setError(res.error);}
  }catch{if(active)setError("Player Market could not be loaded. Try again.");}finally{if(active)setLoading(false);}}
  void load();return()=>{active=false;abort.abort();};
 },[tab,position,region,offset,revision,transport,canPlay,division,divisionEnabled]);
 async function mutate(op:Parameters<MarketTransport>[0],message:string){
  if(mutation.current)return;mutation.current=true;setBusy(true);setError("");setNotice("");
  try{const result=await transport(op);if(result.ok){setNotice(message);if(op.action==="apply"||op.action==="withdraw"){setTab("applications");setOffset(0);}setRevision(x=>x+1);}else setError(result.error);}catch{setError("The request could not be completed. Please refresh before retrying.");}finally{mutation.current=false;setBusy(false);}
 }
 function changeTab(next:Tab){setOffset(0);setTab(next);setNotice("");}
 const identities=useMarketPlayerIdentity(supabase,ownerId,players,process.env.NEXT_PUBLIC_HOOPCHECK_MARKET_PLAYER_IDENTITY_ACCEPTED==="true"&&tab==="players"&&!loading&&!error,process.env.NEXT_PUBLIC_SUPABASE_URL);
 const clubs=useMarketClubIdentity(supabase,ownerId,jobs,process.env.NEXT_PUBLIC_HOOPCHECK_MARKET_CLUB_CRESTS_ACCEPTED==="true"&&tab==="jobs"&&!loading&&!error,process.env.NEXT_PUBLIC_SUPABASE_URL);
 const headline=marketHeadline(canPlay,canRecruit);
 return <section className="hc-market-court" aria-label="Player Market">
 <header className="hc-market-court__masthead"><p className="eyebrow">{headline.lane}</p><h1>Player Market</h1><p>{headline.detail}</p></header>
 <nav aria-label="Market sections" className="hc-market-court__sections">{([["jobs","Job board"],["players","Open to offers"],...(canPlay?[["applications","Applications"],["availability","Open to offers"]]:[])] as [Tab,string][]).map(([key,label])=><button type="button" className="btn dark" key={key} aria-pressed={tab===key} disabled={busy} onClick={()=>changeTab(key)}>{label}</button>)}</nav>
 {divisionEnabled&&(tab==="players"||tab==="jobs")&&<div className="hc-market-court__position">{marketDivisions.map(value=><button key={value} type="button" className="btn dark" aria-pressed={division===value} disabled={busy} onClick={()=>{setOffset(0);setDivision(value);}}>{marketDivisionLabel(language,value)}</button>)}</div>}
 {(tab==="players"||tab==="jobs")&&<div className="hc-market-court__filters"><div className="hc-market-court__position" role="group" aria-label="Position">{marketPositions.map(p=><button key={p||"all"} type="button" className="btn dark" aria-pressed={position===p} disabled={busy} onClick={()=>{setOffset(0);setPosition(p);}}>{p||"All positions"}</button>)}</div>{tab==="players"&&<label>Preferred region<input maxLength={80} value={region} onChange={e=>{setOffset(0);setRegion(e.target.value);}}/></label>}</div>}
 {error&&<><p role="alert">{error}</p><button type="button" className="btn dark" disabled={busy} onClick={()=>{if(canPlay&&error.startsWith("Application change")){setTab("applications");setOffset(0);}setRevision(n=>n+1);}}>Refresh and check status</button></>}{notice&&<p role="status">{notice}</p>}{loading&&<p role="status">Loading market…</p>}
 {!loading&&!error&&tab==="players"&&<>{!players.length&&<p>No eligible available players found.</p>}{players.length>0&&<div className={playerCardStyles.board} aria-label="Player cards">{players.map(p=><MarketPlayerTradingCard key={p.player_id} player={p} identity={identities[p.player_id]}>{divisionEnabled&&<p>{marketDivisionLabel(language,p.division)}</p>}{validMarketId(p.player_id)&&<Link className="btn dark" href={"/players/"+encodeURIComponent(p.player_id)}>View player profile</Link>}{canRecruit&&<button className="btn dark" disabled={busy||!validMarketId(p.player_id)} onClick={()=>void mutate({action:"save_player",playerId:p.player_id,save:true},"Player saved.")}>Save player</button>}</MarketPlayerTradingCard>)}</div>}</>}
 {!loading&&!error&&tab==="jobs"&&<>{!jobs.length&&<p>No verified opportunities found.</p>}{jobs.map(j=><article className="dashboard-card hc-market-court__result" key={j.id}><div className="hc-market-court__identity">{clubs[j.id]?.logo?<TeamLogo name={j.team_name} logoUrl={clubs[j.id].logo} size={48}/>:(<span className="hc-market-court__monogram" aria-hidden="true">{marketInitials(j.team_name,"CL")}</span>)}<div><span className="eyebrow">OPPORTUNITY</span><h2>{j.title}</h2><p>{j.team_name} · {[countryFlag(j.country),j.country||"Country not listed"].filter(Boolean).join(" ")}</p></div></div><div className="hc-market-court__tags"><span>{j.position}</span>{divisionEnabled&&<span>{marketDivisionLabel(language,j.division)}</span>}</div><p>{j.description}</p><p>Deadline: {j.deadline}</p><button className="btn dark" disabled={busy||!validMarketId(j.id)} onClick={()=>void mutate({action:"save_job",jobId:j.id,save:true},"Opportunity saved.")}>Save</button>{canPlay&&<><label><input type="checkbox" checked={share.includes(j.id)} onChange={e=>setShare(prev=>e.target.checked?[...prev,j.id]:prev.filter(id=>id!==j.id))}/>I consent to sharing my recruiting profile with this recruiter.</label><button className="btn" disabled={busy||!share.includes(j.id)||!validMarketId(j.id)} onClick={()=>void mutate({action:"apply",jobId:j.id,shareConsent:true},"Application submitted.")}>Apply</button></>}</article>)}</>}
 {!loading&&!error&&tab==="applications"&&canPlay&&<>{!applications.length&&<p>No applications yet.</p>}{applications.map(a=><article className="dashboard-card hc-market-court__result" key={a.id}><div className="hc-market-court__tags"><span>{marketStatusLabel(a.status)}</span></div><p>Submitted {a.submitted_at}</p>{canWithdraw(a.status)&&<button className="btn dark" disabled={busy||!validMarketId(a.id)} onClick={()=>void mutate({action:"withdraw",applicationId:a.id},"Application withdrawn.")}>Withdraw</button>}</article>)}</>}
 {tab==="availability"&&canPlay&&<form className="dashboard-card hc-market-court__result" onSubmit={e=>{e.preventDefault();const list=normalizeRegions(regions);if(!validAvailability(days,list,from)){setError("Enter a valid availability date and duration.");return;}void mutate({action:"set_availability",days,regions:list,from},"Availability updated.");}}><h2>Open to offers</h2><p>Opt in to recruiting discovery for up to 90 days. Your public profile visibility still applies.</p><label>Availability from<input type="date" required value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Consent duration (days)<input type="number" min={1} max={90} required value={days} onChange={e=>setDays(Number(e.target.value))}/></label><label>Preferred regions (comma separated)<input maxLength={960} value={regions} onChange={e=>setRegions(e.target.value)}/></label><button className="btn" disabled={busy}>Opt in</button><button className="btn dark" type="button" disabled={busy} onClick={()=>void mutate({action:"set_availability",days:0,regions:[],from:null},"Availability removed.")}>Opt out</button></form>}
 {(tab==="jobs"||tab==="players")&&!loading&&!error&&<div><button className="btn dark" disabled={busy||offset===0} onClick={()=>setOffset(n=>Math.max(0,n-marketPageSize))}>Previous</button><button className="btn dark" disabled={busy||!more} onClick={()=>setOffset(n=>n+marketPageSize)}>Next</button></div>}
 </section>;
}
