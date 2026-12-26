"use client";
import {useEffect,useRef,useState} from "react";
import {useLanguage} from "./LanguageProvider";
import {followPrivacyText} from "../lib/mobile-copy/follow-privacy-copy";
import {changeRelationship,useAccountView,followNotifications} from "../lib/follow-account-web";
import {followAction} from "../lib/follow-account-web-contract";

export default function AccountFollowButton({targetId,showCount=true,showNotifications=true,onFollowingChange,onCountChange,compact=false}:{targetId:string;showCount?:boolean;showNotifications?:boolean;onFollowingChange?:(v:boolean)=>void;onCountChange?:(n:number)=>void;compact?:boolean}) {
  const {language,formatNumber,t:existing}=useLanguage(), t=(key:Parameters<typeof followPrivacyText>[1])=>followPrivacyText(language,key);
  const {value,loading}=useAccountView(targetId);
  const [busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
  const lock=useRef(false);
  const [notify,setNotify]=useState<boolean|null>(null);
  const rel=value?.relationship;
  useEffect(()=>{let active=true;setNotify(null);if(showNotifications&&rel==="following"&&value?.owner)void followNotifications(value.owner,targetId).then(v=>{if(active)setNotify(v);}).catch(()=>{});return()=>{active=false;};},[showNotifications,rel,value?.owner,targetId]);
  useEffect(()=>{if(value?.followers_count!=null)onCountChange?.(value.followers_count);},[value?.followers_count,onCountChange]);
  const label=loading?t("checking"):!value?t("unavailable"):rel==="following"?t("following"):rel==="requested"?t("requested"):value.target_mode==="private"?t("request"):t("follow");
  async function toggle(){
    if(lock.current||!value)return;
    if(!value.owner){window.location.href="/login";return;}
    if(value.owner===targetId||!rel)return;
    lock.current=true;setBusy(true);setFailed(false);
    try{const next=await changeRelationship(value.owner,targetId,followAction(rel));onFollowingChange?.(next.relationship==="following");}
    catch{setFailed(true);}finally{lock.current=false;setBusy(false);}
  }
  async function toggleNotify(){
    if(lock.current||!value?.owner||notify===null||rel!=="following")return;
    lock.current=true;setBusy(true);
    try{setNotify(await followNotifications(value.owner,targetId,!notify));}catch{setNotify(null);setFailed(true);}finally{lock.current=false;setBusy(false);}
  }
  // The server-confirmed view is authoritative; no optimistic changes or legacy fallback.
  return <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}} className={compact?"hc-follow-compact":undefined}>
    {value?.owner!==targetId&&<button type="button" className="btn dark" disabled={!value||busy||loading} aria-pressed={rel==="following"||rel==="requested"} onClick={()=>void toggle()}>{label}</button>}
    {showCount&&value?.followers_count!=null&&<span className="muted">{existing("followerCount").replace("{count}",formatNumber(value.followers_count))}</span>}
    {showNotifications&&rel==="following"&&notify!==null&&<button className="btn" type="button" disabled={busy} aria-label={existing("toggleNotifications")} onClick={()=>void toggleNotify()}>{notify?existing("on"):existing("off")}</button>}
    {failed&&<span role="alert">{t("changeUnconfirmed")}</span>}
  </div>;
}
