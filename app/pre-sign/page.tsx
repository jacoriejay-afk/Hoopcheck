"use client";
import {Suspense,useEffect,useRef,useState} from "react";
import {useSearchParams} from "next/navigation";
import Link from "next/link";
import {supabase} from "../../lib/supabase";
import {createNativePreSignProgress,nativePreSignProgressKey} from "../../apps/mobile/src/native/preSignProgress";
import ContractRedFlagCheck from "../../components/ContractRedFlagCheck";
import PreSignPayHistory from "../../components/PreSignPayHistory";
import { preSignChecks as checks, preSignTeamFromQuery, preSignTeamPath, preSignResearchHref, preSignChecklistKey, type PreSignTeam } from "../../lib/pre-sign/checks";
export default function PreSignPage(){
 return <Suspense fallback={<main className="hc-smooth-presign hc-unified-pro"><p role="status">Loading research checklist…</p></main>}><PreSignRoute/></Suspense>;
}
function PreSignRoute(){
 const params=useSearchParams();
 const team=preSignTeamFromQuery(new URLSearchParams(params.toString()));
 const [owner,setOwner]=useState<string|null|undefined>(undefined);
 useEffect(()=>{
  const {data}=supabase.auth.onAuthStateChange((_event,session)=>setOwner(session?.user.id??null));
  return ()=>data.subscription.unsubscribe();
 },[]);
 if(owner===undefined)return <p role="status">Loading research checklist…</p>;
 const storageKey=nativePreSignProgressKey(owner,team)??preSignChecklistKey(team);
 return <PreSignChecklist key={storageKey} storageKey={storageKey} team={team} owner={owner}/>;
}
const checklistStorage=createNativePreSignProgress({
 getItem:async key=>window.localStorage.getItem(key),
 setItem:async(key,value)=>window.localStorage.setItem(key,value),
 removeItem:async key=>window.localStorage.removeItem(key),
});
function PreSignChecklist({team,storageKey,owner}:{team:PreSignTeam|null;storageKey:string;owner:string|null}){
 const [done,setDone]=useState<string[]>([]),[ready,setReady]=useState(false),[busy,setBusy]=useState(false);
 const [error,setError]=useState(""),[revision,setRevision]=useState(0);
 const mounted=useRef(false),locked=useRef(false);
 useEffect(()=>{
  let live=true;mounted.current=true;setReady(false);setError("");
  void checklistStorage.load(storageKey).then(items=>{if(live){setDone(items);setReady(true);}})
   .catch(()=>{if(live)setError("Saved checklist unavailable. Reload or reset it.");});
  return ()=>{live=false;mounted.current=false;};
 },[storageKey,revision]);
 async function change(id:(typeof checks)[number]["id"]|null){
  if(locked.current||(!ready&&id!==null))return;
  locked.current=true;setBusy(true);setError("");
  try{
   const items=await (id===null?checklistStorage.reset(storageKey):checklistStorage.toggle(storageKey,id));
   if(mounted.current){setDone(items);setReady(true);}
  }catch{if(mounted.current){setReady(false);setError("Checklist update unconfirmed. Reload before retrying.");}}
  finally{locked.current=false;if(mounted.current)setBusy(false);}
 }
 const progress=Math.round(done.length/checks.length*100);
 return <main className="hc-smooth-presign"><div className="page-container">
  <header className="hc-smooth-presign-hero hc-smooth-reveal"><p className="eyebrow">HOOPCHECK · PLAYER INTELLIGENCE</p><h1>Pre-Sign Check<span>.</span></h1><p>One decision. Six checks. Research the club before you commit.</p><div className="hc-smooth-presign-meter" role="progressbar" aria-label="Pre-sign checklist progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{width:progress+"%"}}/></div><small>{done.length} of {checks.length} checks reviewed · {progress}%</small></header>
  {team?<section className="dashboard-card"><h2>{team.directory==="women"?"Women’s":"Men’s"} club research</h2><p>These links open the selected club’s existing profile and available evidence. Existing membership and review permissions apply. Missing data is not verification.</p><Link href={preSignTeamPath(team)}>Open selected club</Link> · <Link href="/pre-sign">General checklist</Link></section>:null}
  <div className="hc-smooth-presign-list">{checks.map((item,index)=><article className="hc-smooth-presign-item hc-smooth-card" key={item.id}><div className="hc-smooth-presign-number">{String(index+1).padStart(2,"0")}</div><div><h2>{item.title}</h2><p>{item.detail}</p><Link href={preSignResearchHref(item,team)}>{team&&["identity","reviews","pay","roster"].includes(item.id)?"Research selected club":item.link} →</Link>{item.id==="pay"&&team?.directory==="men"&&owner?<PreSignPayHistory key={owner+team.id} teamId={team.id} owner={owner}/>:null}{item.id==="references"&&owner&&process.env.NEXT_PUBLIC_HOOPCHECK_PLAYER_REFERENCES_ENABLED==="true"?<p>For accepted, eligible verified player connections, request consent privately in HoopChat. <Link href="/messages">Open private reference conversations</Link>. Consent is not an endorsement.</p>:null}</div><label className="hc-smooth-presign-check"><input type="checkbox" checked={done.includes(item.id)} disabled={!ready||busy} onChange={()=>void change(item.id)}/><span>Reviewed</span></label></article>)}</div>
  <p className="hc-smooth-presign-note">This is a personal research checklist, not a verification badge or legal advice. Your selections stay in this browser and are not shared with HoopCheck. A completed checklist does not guarantee a safe contract.</p>
  <button type="button" className="hc-smooth-presign-reset" onClick={()=>void change(null)} disabled={busy||(!error&&!done.length)}>Reset checklist</button>
  {error?<div role="alert">{error} <button type="button" disabled={busy} onClick={()=>setRevision(value=>value+1)}>Reload checklist</button></div>:null}
  <ContractRedFlagCheck/>
 </div></main>;
}
