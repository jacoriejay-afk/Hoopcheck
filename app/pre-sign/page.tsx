"use client";
import {Suspense,useEffect,useState} from "react";
import {useSearchParams} from "next/navigation";
import Link from "next/link";
import ContractRedFlagCheck from "../../components/ContractRedFlagCheck";
import { preSignChecks as checks, preSignTeamFromQuery, preSignTeamPath, preSignResearchHref, preSignChecklistKey, normalizePreSignProgress, type PreSignTeam } from "../../lib/pre-sign/checks";
export default function PreSignPage(){
 return <Suspense fallback={<main className="hc-smooth-presign"><p role="status">Loading research checklist…</p></main>}><PreSignRoute/></Suspense>;
}
function PreSignRoute(){
 const params=useSearchParams();
 const team=preSignTeamFromQuery(new URLSearchParams(params.toString()));
 return <PreSignChecklist key={preSignChecklistKey(team)} team={team}/>;
}
function PreSignChecklist({team}:{team:PreSignTeam|null}){
 const [done,setDone]=useState<string[]>([]);
 const storageKey=preSignChecklistKey(team);
 const [ready,setReady]=useState(false);
 useEffect(()=>{try{const saved=window.localStorage.getItem(storageKey);if(saved)setDone(normalizePreSignProgress(JSON.parse(saved)));}catch{}setReady(true);},[storageKey]);
 useEffect(()=>{if(!ready)return;try{window.localStorage.setItem(storageKey,JSON.stringify(done));}catch{}},[done,ready,storageKey]);
 const progress=Math.round(done.length/checks.length*100);
 return <main className="hc-smooth-presign"><div className="page-container">
  <header className="hc-smooth-presign-hero hc-smooth-reveal"><p className="eyebrow">HOOPCHECK · PLAYER INTELLIGENCE</p><h1>PRE-SIGN CHECK<span>.</span></h1><p>One decision. Six checks. Research the club before you commit.</p><div className="hc-smooth-presign-meter" role="progressbar" aria-label="Pre-sign checklist progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{width:progress+"%"}}/></div><small>{done.length} of {checks.length} checks reviewed · {progress}%</small></header>
  {team?<section className="dashboard-card"><h2>{team.directory==="women"?"Women’s":"Men’s"} club research</h2><p>These links open the selected club’s existing profile and available evidence. Existing membership and review permissions apply. Missing data is not verification.</p><Link href={preSignTeamPath(team)}>Open selected club</Link> · <Link href="/pre-sign">General checklist</Link></section>:null}
  <div className="hc-smooth-presign-list">{checks.map((item,index)=><article className="hc-smooth-presign-item hc-smooth-card" key={item.id}><div className="hc-smooth-presign-number">{String(index+1).padStart(2,"0")}</div><div><h2>{item.title}</h2><p>{item.detail}</p><Link href={preSignResearchHref(item,team)}>{team&&["identity","reviews","pay","roster"].includes(item.id)?"Research selected club":item.link} →</Link></div><label className="hc-smooth-presign-check"><input type="checkbox" checked={done.includes(item.id)} disabled={!ready} onChange={e=>setDone(old=>e.target.checked?normalizePreSignProgress([...old,item.id]):old.filter(x=>x!==item.id))}/><span>Reviewed</span></label></article>)}</div>
  <p className="hc-smooth-presign-note">This is a personal research checklist, not a verification badge or legal advice. Your selections stay in this browser and are not shared with HoopCheck. A completed checklist does not guarantee a safe contract.</p>
  <button type="button" className="hc-smooth-presign-reset" onClick={()=>setDone([])} disabled={!done.length}>Reset checklist</button>
  <ContractRedFlagCheck/>
 </div></main>;
}
