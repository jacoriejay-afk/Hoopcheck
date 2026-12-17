"use client";

import { useCallback,useEffect,useRef,useState } from "react";
import { supabase } from "../lib/supabase";
import { canChangeBadge,fetchBadgeData,isBadgeProfileId,parseBadgeCase,parseShownBadge,type BadgeAction,type BadgeCase,type PremiumBadge } from "../lib/profile/web-premium-badges";
import styles from "./PremiumBadgeCase.module.css";

const enabled=process.env.NEXT_PUBLIC_HOOPCHECK_PROFILE_BADGES_ENABLED==="true";
async function currentSession(){
 const {data,error}=await supabase.auth.getSession();
 return !error&&data.session?{owner:data.session.user.id,token:data.session.access_token}:null;
}
function startBadgeRequest(){
 const controller=new AbortController();
 const timer=window.setTimeout(()=>controller.abort(),9_000);
 return {controller,finish:()=>window.clearTimeout(timer)};
}
type OwnerState={owner:string;data:BadgeCase|null;busy:boolean;failed:boolean};
export default function PremiumBadgeCase({owner}:{owner:string}){
 const [state,setState]=useState<OwnerState|null>(null);
 const active=useRef<AbortController|null>(null);
 const run=useCallback((data:BadgeCase|null,change?:BadgeAction)=>{
  if(!enabled||!isBadgeProfileId(owner)||active.current||change&&(!data||!canChangeBadge(data,change)))return;
  const {controller,finish}=startBadgeRequest();active.current=controller;
  setState({owner,data,busy:true,failed:false});
  void (async()=>{
   try{
    const received=parseBadgeCase(await fetchBadgeData({getSession:currentSession,signal:controller.signal,owner,change}));
    if(!received)throw Error("Invalid badge response");
    if(active.current===controller&&!controller.signal.aborted)setState({owner,data:received,busy:false,failed:false});
   }catch{
    if(active.current===controller)setState({owner,data:null,busy:false,failed:true});
   }finally{
    finish();
    if(active.current===controller)active.current=null;
   }
  })();
 },[owner]);
 useEffect(()=>{
  if(!enabled||!isBadgeProfileId(owner))return;
  let refresh:number|undefined;
  const invalidate=()=>{active.current?.abort();active.current=null;};
  const focus=()=>{if(document.visibilityState==="visible")run(null);};
  const {data}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="INITIAL_SESSION")return;
   invalidate();
   setState(null);
   window.clearTimeout(refresh);
   if(session?.user.id===owner)refresh=window.setTimeout(()=>run(null),0);
  });
  refresh=window.setTimeout(()=>run(null),0);
  window.addEventListener("focus",focus);
  return()=>{invalidate();window.clearTimeout(refresh);data.subscription.unsubscribe();window.removeEventListener("focus",focus);};
 },[owner,run]);
 if(!enabled||!isBadgeProfileId(owner))return null;
 const view=state?.owner===owner?state:null;
 if(view?.data&&!view.data.eligible)return null;
 return <section className={styles.case} aria-label="Premium badge collection" aria-busy={view?.busy??true}>
   <p className="eyebrow">PROFILE COLLECTION</p>
   <h2>Premium badge collection</h2>
   <p className="muted">Collect badges for your account type. Choose one to display, or hide your selection at any time.</p>
   {view?.failed?<><p role="alert">Badges could not be confirmed. Refresh to check your collection.</p><button type="button" className="btn secondary" onClick={()=>run(null)}>Refresh badges</button></>:null}
   {view?.busy&&!view.data?<p role="status">Loading badges…</p>:null}
   {view?.data?<>
    <p role="status">{view.data.selected?("Showing "+(view.data.catalog.find(b=>b.id===view.data?.selected)?.label??"a badge")):"No Premium badge is shown."}</p>
    <ul className={styles.catalog}>{view.data.catalog.map(b=>{
     const collected=view.data?.collected.includes(b.id), selected=view.data?.selected===b.id;
     return <li key={b.id} className={styles.badge}><strong>{b.label}</strong><p className="muted">{b.description}</p>
       <button type="button" className="btn secondary" aria-label={(selected?"Showing ":collected?"Show ":"Collect ")+b.label} disabled={view.busy||selected}
        onClick={()=>run(view.data,collected?{action:"select",badgeId:b.id}:{action:"collect",badgeId:b.id})}>
        {selected?"Showing":collected?"Show on profile":"Collect badge"}
       </button>
      </li>;
    })}</ul>
    {view.data.selected?<button type="button" className="btn secondary" disabled={view.busy} onClick={()=>run(view.data,{action:"select",badgeId:null})}>Hide displayed badge</button>:null}
   </>:null}
  </section>;
}

export function PublicPremiumBadge({profileId}:{profileId:string}){
 const [view,setView]=useState<{target:string;badge:PremiumBadge}|null>(null);
 useEffect(()=>{
  if(!enabled||!isBadgeProfileId(profileId))return;
  let current:AbortController|null=null;
  let refresh:number|undefined;
  const clear=()=>{current?.abort();current=null;setView(null);};
  const read=()=>{
   clear();
   if(document.visibilityState!=="visible")return;
   const {controller,finish}=startBadgeRequest();current=controller;
   void (async()=>{
    try{
     const badge=parseShownBadge(await fetchBadgeData({getSession:currentSession,signal:controller.signal,target:profileId}));
     if(current===controller&&!controller.signal.aborted)setView(badge?{target:profileId,badge}:null);
    }catch{/* Network, authentication or visibility denial must not produce a mark. */}
    finally{finish();if(current===controller)current=null;}
   })();
  };
  const {data}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="INITIAL_SESSION")return;
   clear();window.clearTimeout(refresh);
   if(session)refresh=window.setTimeout(read,0);
  });
  refresh=window.setTimeout(read,0);
  window.addEventListener("focus",read);
  document.addEventListener("visibilitychange",read);
  return()=>{current?.abort();current=null;window.clearTimeout(refresh);data.subscription.unsubscribe();window.removeEventListener("focus",read);document.removeEventListener("visibilitychange",read);};
 },[profileId]);
 return enabled&&view?.target===profileId?<span className={styles.shown} title={view.badge.description} aria-label={"Premium profile badge: "+view.badge.label}><span aria-hidden="true">✦</span> {view.badge.label}</span>:null;
}
