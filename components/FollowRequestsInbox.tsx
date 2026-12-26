"use client";
import {useEffect,useRef,useState} from "react";
import {useLanguage} from "./LanguageProvider";
import {followPrivacyText} from "../lib/mobile-copy/follow-privacy-copy";
import {readRequests,changeRelationship} from "../lib/follow-account-web";
import {supabase} from "../lib/supabase";
import type {Action} from "../lib/follow-account-web-contract";
export default function FollowRequestsInbox(){
  const {language,formatNumber}=useLanguage(),t=(key:Parameters<typeof followPrivacyText>[1])=>followPrivacyText(language,key);
  const [page,setPage]=useState<Awaited<ReturnType<typeof readRequests>>|null>(null),[error,setError]=useState(false),[busy,setBusy]=useState(false);
  const [retry,setRetry]=useState(0),rev=useRef(0),lock=useRef(false);
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    const refresh=()=>{const run=++rev.current;setPage(null);setError(false);void readRequests().then(r=>{if(run===rev.current)setPage(r);}).catch(()=>{if(run===rev.current)setError(true);});};
    const {data}=supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT"||event==="SIGNED_IN"){rev.current++;setPage(null);clearTimeout(timer);timer=setTimeout(refresh,0);}});
    refresh();return()=>{rev.current++;clearTimeout(timer);data.subscription.unsubscribe();};
  },[retry]);
  async function act(target:string|null,action:Action){
    if(!page||lock.current)return;
    if(action==="approve_all"&&!window.confirm(t("approveAllWarning")))return;
    const run=rev.current;lock.current=true;setBusy(true);setError(false);
    try{await changeRelationship(page.owner,target,action);const result=await readRequests(page.owner);if(run===rev.current)setPage(result);}
    catch{if(run===rev.current){setError(true);setPage(null);}}finally{lock.current=false;setBusy(false);}
  }
  async function next(){
    if(!page||!page.has_more||lock.current)return;
    const cursor=page.rows.at(-1);if(!cursor)return;
    const run=rev.current;lock.current=true;setBusy(true);
    try{const result=await readRequests(page.owner,cursor);if(run===rev.current)setPage(result);}
    catch{if(run===rev.current){setError(true);setPage(null);}}finally{lock.current=false;setBusy(false);}
  }
  return <section className="dashboard-card" aria-label={t("followRequests")}>
    <h2>{t("followRequests")}{page&&" · "+formatNumber(page.pending_count)}</h2>
    <p>{t("messageRequestsIndependent")}</p>
    {!page&&<p role="status">{error?t("unavailable"):t("checking")}</p>}
    {error&&<button onClick={()=>setRetry(v=>v+1)} type="button">{t("retry")}</button>}
    {page&&page.pending_count>0&&<button type="button" disabled={busy} onClick={()=>void act(null,"approve_all")}>{t("approveAll")}</button>}
    {page&&page.pending_count===0&&<p>{t("noRequests")}</p>}
    {page?.rows.map(row=><div className="hc-connection-row" key={row.requester_id}>{row.avatar_url&&<img src={row.avatar_url} alt=""/>}<strong>{row.display_name||t("member")}</strong>
      <button type="button" disabled={busy} onClick={()=>void act(row.requester_id,"approve")}>{t("approve")}</button>
      <button type="button" disabled={busy} onClick={()=>void act(row.requester_id,"decline")}>{t("decline")}</button></div>)}
    {page?.has_more&&<button type="button" disabled={busy} onClick={()=>void next()}>{t("nextPage")}</button>}
    {page&&<button type="button" disabled={busy} onClick={()=>setRetry(v=>v+1)}>{t("retry")}</button>}
  </section>;
}
