"use client";
import {useEffect,useRef,useState} from "react";
import {useLanguage} from "./LanguageProvider";
import {followPrivacyText} from "../lib/mobile-copy/follow-privacy-copy";
import {peopleText} from "../lib/mobile-copy/people-copy";
import {readMode,setMode} from "../lib/follow-account-web";
import {supabase} from "../lib/supabase";
import {usePeoplePublicConsent} from "../lib/social/use-people-consent";
export default function FollowAccountPrivacy({owner}:{owner:string}) {
  const {language}=useLanguage(),t=(key:Parameters<typeof followPrivacyText>[1])=>followPrivacyText(language,key);
  const [value,setValue]=useState<Awaited<ReturnType<typeof readMode>>|null>(null),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0), rev=useRef(0), lock=useRef(false);
  useEffect(()=>{const run=++rev.current;setValue(null);setFailed(false);if(owner)void readMode(owner).then(r=>{if(run===rev.current)setValue(r);}).catch(()=>{if(run===rev.current)setFailed(true);});return()=>{rev.current++;};},[owner,retry]);
  const current=value?.owner===owner?value:null;
  const peopleConsent=usePeoplePublicConsent(supabase,owner,process.env.NEXT_PUBLIC_HOOPCHECK_PEOPLE_DISCOVERY_ENABLED==="true"&&current?.mode==="public");
  async function toggle(){
    if(!current||lock.current||peopleConsent.busy)return;
    const mode=current.mode==="private"?"public":"private";
    const confirmed=mode==="public"?window.confirm(t("makePublicWarning")):false;
    if(mode==="public"&&!confirmed)return;
    const run=rev.current;lock.current=true;setBusy(true);setFailed(false);
    try{const result=await setMode(owner,mode,confirmed);if(run===rev.current)setValue(result);}
    catch{if(run===rev.current){setFailed(true);setValue(null);}}finally{lock.current=false;setBusy(false);}
  }
  return <section className="settings-card" id="follow-account-privacy"><h2>{t("privateAccount")}</h2>
    {current&&<><p>{current.mode==="private"?t("privateExplanation"):t("publicExplanation")}</p><p>{peopleText(language,"discoverable")}</p>
      <button className={"toggle "+(current.mode==="private"?"on":"")} role="switch" aria-checked={current.mode==="private"} disabled={busy||peopleConsent.busy} onClick={()=>void toggle()}>{t("privateAccount")}</button>
      {peopleConsent.result?.status==="ok"&&peopleConsent.result.needs_confirmation?<button type="button" className="btn dark"
        disabled={busy||peopleConsent.busy} onClick={()=>{if(window.confirm(peopleText(language,"discoverable")+"\n"+peopleText(language,"restricted")))void peopleConsent.confirm();}}>{peopleText(language,"confirmPublicDiscovery")}</button>:null}
      {peopleConsent.failed?<><p role="alert">{t("changeUnconfirmed")}</p><button type="button" onClick={peopleConsent.refresh}>{t("retry")}</button></>:peopleConsent.result?.status==="unavailable"?<button type="button" onClick={peopleConsent.refresh}>{t("retry")}</button>:null}</>}
    {!current&&<p role="status">{failed?t("unavailable"):t("checking")}</p>}
    {failed&&<><p role="alert">{t("changeUnconfirmed")}</p><button type="button" onClick={()=>setRetry(v=>v+1)}>{t("retry")}</button></>}
  </section>;
}
