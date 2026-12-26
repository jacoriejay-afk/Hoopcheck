"use client";
import {useEffect,useRef,useState} from "react";
import {useLanguage} from "./LanguageProvider";
import {followPrivacyText} from "../lib/mobile-copy/follow-privacy-copy";
import {peopleText} from "../lib/mobile-copy/people-copy";
import {readMode,setMode} from "../lib/follow-account-web";
export default function FollowAccountPrivacy({owner}:{owner:string}) {
  const {language}=useLanguage(),t=(key:Parameters<typeof followPrivacyText>[1])=>followPrivacyText(language,key);
  const [value,setValue]=useState<Awaited<ReturnType<typeof readMode>>|null>(null),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0), rev=useRef(0), lock=useRef(false);
  useEffect(()=>{const run=++rev.current;setValue(null);setFailed(false);if(owner)void readMode(owner).then(r=>{if(run===rev.current)setValue(r);}).catch(()=>{if(run===rev.current)setFailed(true);});return()=>{rev.current++;};},[owner,retry]);
  const current=value?.owner===owner?value:null;
  async function toggle(){
    if(!current||lock.current)return;
    const mode=current.mode==="private"?"public":"private";
    const confirmed=mode==="public"?window.confirm(t("makePublicWarning")):false;
    if(mode==="public"&&!confirmed)return;
    const run=rev.current;lock.current=true;setBusy(true);setFailed(false);
    try{const result=await setMode(owner,mode,confirmed);if(run===rev.current)setValue(result);}
    catch{if(run===rev.current){setFailed(true);setValue(null);}}finally{lock.current=false;setBusy(false);}
  }
  return <section className="settings-card" id="follow-account-privacy"><h2>{t("privateAccount")}</h2>
    {current&&<><p>{current.mode==="private"?t("privateExplanation"):t("publicExplanation")}</p><p>{peopleText(language,"discoverable")}</p>
      <button className={"toggle "+(current.mode==="private"?"on":"")} role="switch" aria-checked={current.mode==="private"} disabled={busy} onClick={()=>void toggle()}>{t("privateAccount")}</button></>}
    {!current&&<p role="status">{failed?t("unavailable"):t("checking")}</p>}
    {failed&&<><p role="alert">{t("changeUnconfirmed")}</p><button type="button" onClick={()=>setRetry(v=>v+1)}>{t("retry")}</button></>}
  </section>;
}
