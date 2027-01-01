"use client";
import { useEffect,useState,type ReactNode } from "react";
import Link from "next/link";
import { supabase } from "../lib/supabase";
import { useVolume01,useVolume01Display } from "../lib/rewards/use-volume01";
import { rewardsRequest } from "../lib/rewards/client";
import { rewardsExportDocument } from "../lib/rewards/export";
import { VOLUME01_MEMBERSHIP_COPY } from "../lib/rewards/volume01-membership-copy";
import { EARNING,MILESTONES,SHOP,STYLES,VOLUME01_PREVIEW,weekDays,roleReward,displayLabel,type RewardAction } from "../lib/rewards/volume01";
import styles from "./Volume01Rewards.module.css";

export const volume01WebEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_VOLUME01_ENABLED==="true";
const getSession=()=>supabase.auth.getSession();
const endpoint=()=>typeof window==="undefined"?"https://hoopcheck.online/api/rewards":window.location.origin+"/api/rewards";
function useViewer(){
 const [viewer,setViewer]=useState<string|null>(null);
 useEffect(()=>{
  if(!volume01WebEnabled)return;
  let live=true,revision=0;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{revision++;if(live)setViewer(session?.user.id??null);});
  const before=revision;
  void getSession().then(({data,error})=>{if(live&&before===revision)setViewer(error?null:data.session?.user.id??null);}).catch(()=>{});
  return ()=>{live=false;subscription.unsubscribe();};
 },[]);
 return viewer;
}
export function useWebVolume01Display(profile:string|undefined){
 const viewer=useViewer();
 return useVolume01Display({enabled:volume01WebEnabled&&!!profile,endpoint:endpoint(),owner:viewer,profile:profile??"",active:true,getSession});
}
export function Volume01WebShortcut({owner,showPreview=false}:{owner:string;showPreview?:boolean}){
 const viewer=useViewer(),{state}=useVolume01({enabled:volume01WebEnabled,endpoint:endpoint(),owner:viewer===owner?owner:null,active:true,getSession});
 if(!showPreview&&(!volume01WebEnabled||viewer!==owner))return null;
 return <Link href="/rewards" className={styles.shortcut}><span className={styles.flame} aria-hidden="true">✦</span><span><strong>VOL. 01 · TIP-OFF</strong><small>{state?`${state.streak} day streak · ${state.points} HP`:"Memberships & season details"}</small></span><span aria-hidden="true">›</span></Link>;
}
function Volume01MembershipOptions(){
 return <div className={styles.membershipOptions}>
  <h2>{VOLUME01_MEMBERSHIP_COPY.title}</h2>
  <p>{VOLUME01_MEMBERSHIP_COPY.pro}</p><p>{VOLUME01_MEMBERSHIP_COPY.premium}</p>
  <small>{VOLUME01_MEMBERSHIP_COPY.terms}</small>
  <Link href="/membership" className="btn">{VOLUME01_MEMBERSHIP_COPY.action}</Link>
 </div>;
}
function Volume01SeasonPreview({children}:{children:ReactNode}) {
 return <>
  <section className={styles.hero}>
   <h1>VOL. 01 <em>TIP-OFF</em></h1>
   <p>{VOLUME01_PREVIEW.description}</p>
   {children}
   <Volume01MembershipOptions/>
  </section>
  <section className={styles.card}>
   <h2>How to earn HoopPoints</h2>
   {EARNING.map(e=><div key={e.id} className={styles.line}><div><strong>{e.label}</strong><small>{e.detail}</small></div><strong className={styles.kicker}>+{e.points} HP</strong></div>)}
   <p>{VOLUME01_PREVIEW.activityNote}</p>
  </section>
  <section className={styles.card}>
   <h2>HoopPass streak milestones</h2>
   <div className={styles.collection}>{MILESTONES.map(m=><div key={m.id} className={styles.badge}><strong>{m.days} days · {m.label}</strong><small>{m.bonus}</small></div>)}</div>
   <p>{VOLUME01_PREVIEW.collectionNote}</p>
  </section>
  <section className={styles.card}>
   <h2>HoopPoints shop</h2>
   {SHOP.filter(r=>r.available).map(r=><div key={r.id} className={styles.line}><div><strong>{r.label}</strong><small>{r.detail}</small></div><strong className={styles.kicker}>{r.cost} HP</strong></div>)}
   <p>{VOLUME01_PREVIEW.shopNote}</p>
   <p>{VOLUME01_PREVIEW.pointsNote}</p>
  </section>
 </>;
}
export function Volume01WebScreen(){
 const owner=useViewer(),{state,busy,error,run}=useVolume01({enabled:volume01WebEnabled,endpoint:endpoint(),owner,active:true,getSession});
 const [exporting,setExporting]=useState(false),[exportError,setExportError]=useState(false);
 const [role,setRole]=useState<string|undefined>();
 useEffect(()=>{
  setRole(undefined);
  if(!owner)return;
  let active=true;
  void supabase.from("profiles").select("account_type").eq("id",owner).maybeSingle().then(result=>{if(active&&!result.error)setRole(result.data?.account_type);});
  return ()=>{active=false;};
 },[owner]);
 const perform=(a:RewardAction)=>{void run(a);};
 const button=(label:string,a:RewardAction,disabled=false)=><button type="button" disabled={disabled||busy} onClick={()=>perform(a)}>{label}</button>;
 async function download(){
  if(!owner||exporting)return;
  setExporting(true);setExportError(false);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
   const data=await rewardsRequest({endpoint:endpoint(),owner,action:{action:"export",value:null},signal:controller.signal,getSession});
   const blob=new Blob([JSON.stringify(rewardsExportDocument(data),null,2)],{type:"application/json"}),url=URL.createObjectURL(blob);
   const anchor=document.createElement("a");anchor.href=url;anchor.download="hoopcheck-volume01-rewards.json";
   anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch{setExportError(true);}finally{clearTimeout(timer);setExporting(false);}
 }
 return <main className="page-shell"><div className={styles.shell}>
  <Link href="/" className={styles.back}>‹ Home</Link>
  {!volume01WebEnabled||!owner||!state?<Volume01SeasonPreview>
   {!volume01WebEnabled?<p>{VOLUME01_PREVIEW.status}</p>:!owner?<Link href="/login?returnTo=/rewards">Sign in to open your HoopPass</Link>:<>
    <p>{busy?"Checking your HoopPass…":"Rewards could not be verified yet."}</p>
    {!busy&&<div className={styles.actions}><button type="button" onClick={()=>void run()}>Try again</button></div>}
   </>}
  </Volume01SeasonPreview>:<>
  <section className={styles.hero}>
    <p className={styles.kicker}>INAUGURAL SEASON</p><h1>VOL. 01 <em>TIP-OFF</em></h1>
    <p>{state.status==="active"?"Every day counts. Build your legacy.":state.status==="upcoming"?"Season opens soon.":"Season archived. Keep your collection."}</p>
    <small>{state.startsOn} – {state.endsOn} · UTC</small>
    <div className={styles.stats}><div><strong>{state.streak}</strong><span>Current streak</span></div><div><strong>{state.points}</strong><span>HoopPoints</span></div><div><strong>{state.best}</strong><span>Best streak</span></div></div>
    <div className={styles.days}>{weekDays(state).map(d=><div key={d.day} aria-label={d.day+" "+d.status}><span data-state={d.status}>{d.status==="checked"?"✓":d.status==="protected"?"◇":"○"}</span><small>{d.day.slice(-2)}</small></div>)}</div>
    <div className={styles.actions}>{button(state.checkedIn?"Checked in today":"Daily check-in · +10 HP",{action:"checkin",value:null},state.checkedIn||state.status!=="active")}{button("Refresh earned activity",{action:"sync",value:null},state.status!=="active")}</div>
    {error&&<p role="alert">Could not verify your change. Refresh and try again.</p>}
    <Volume01MembershipOptions/>
  </section>
  <section className={styles.card}><h2>Weekly challenge</h2><p>Check in on 5 days this volume week · +100 HP</p><progress value={Math.min(state.weekly,5)} max={5} aria-label="Weekly check-ins"/><small>{Math.min(state.weekly,5)} / 5 check-ins</small></section>
  <section className={styles.card}><h2>HoopPass · seasonal collection</h2><div className={styles.collection}>{MILESTONES.map(m=><div key={m.id} className={styles.badge} data-earned={state.unlocks.includes(m.id)}><span className={styles.medal} aria-hidden="true">🏀</span><strong>{m.label}</strong><small>{m.days} days · {m.bonus}</small>{state.unlocks.includes(m.id)?button(state.badge===m.id?"Remove":"Display",{action:"badge",value:state.badge===m.id?null:m.id}):<small>Locked</small>}</div>)}</div><p>Seasonal badges remain separate from Founder, Premium and verified status.</p></section>
  <section className={styles.card}><h2>Profile customization</h2>{STYLES.map(s=><div className={styles.line} key={s.id}><span className={styles.ring} style={{borderColor:s.color}}/><strong>{s.label}</strong>{button(state.style===s.id?"Remove":state.unlocks.includes(s.id)?"Equip":"Locked",{action:"style",value:state.style===s.id?null:s.id},!state.unlocks.includes(s.id))}</div>)}</section>
  <section className={styles.card}><h2>HoopPoints shop</h2>{SHOP.map(r=><div className={styles.line} key={r.id}><div><strong>{r.label}{r.cost!==null?` · ${r.cost} HP`:""}</strong><small>{r.detail}</small></div>{r.available?button(state.unlocks.includes(r.id)?"Owned":"Redeem",{action:"redeem",value:r.id},state.unlocks.includes(r.id)||state.points<r.cost||state.status!=="active"):<small>Coming later</small>}</div>)}{state.protectionAvailable&&button("Restore yesterday",{action:"protect",value:null},!state.canProtect)}</section>
  <section className={styles.card}><h2>Earn HoopPoints</h2>{EARNING.map(e=><div key={e.id} className={styles.line}><div><strong>{e.label}</strong><small>{e.detail}{e.id==="reel"&&!state.reelRewards||e.id==="arena"&&!state.arenaRewards?" · held":""}</small></div><strong className={styles.kicker}>+{e.points} HP</strong></div>)}<p>HP is non-transferable, has no cash value and does not change membership access. Unavailable rewards never charge points.</p></section>
  <section className={styles.card}><h2>HoopRank</h2><p>{state.rankOptIn&&state.rank!==null?`Your private rank among opted-in members: #${state.rank}`:"Opt in to see your points rank. Your name and points are not published."}</p>{button(state.rankOptIn?"Opt out":"Opt in",{action:"rank",value:state.rankOptIn?"off":"on"})}</section>
  <section className={styles.card}><h2>Rewards for your role</h2><p>{roleReward(role)} · future offers; no fulfillment promised yet.</p></section>
  <section className={styles.card}><h2>Your reward data</h2><p>Download your own activity, points and collection. This copy covers rewards only.</p><button disabled={exporting} onClick={()=>void download()}>{exporting?"Preparing…":"Download rewards data"}</button>{exportError&&<p role="alert">Export unavailable. Try again.</p>}</section>
  </>}
 </div></main>;
}
export function Volume01WebProfileMark({profile}:{profile:string}){
 const display=useWebVolume01Display(profile),label=displayLabel(display);
 return label?<span className={styles.profileMark}>VOL. 01 · {label}</span>:null;
}
