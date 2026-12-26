"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import {PRIVATE_GROUP_ALERTS_CHANGED,privateGroupNoticeCopy} from "../lib/mobile-copy/private-group-notification-copy";
import {privateWebGroupNotificationsEnabled} from "../lib/hoopgroups/private-group-web-flags";
import {readNotifications,readUnreadNotificationCount,markNotificationsRead,verifiedAlertSession,withAlertDeadline,notificationPath} from "../apps/mobile/src/native/notifications";

import {useFollowPendingCount} from "../lib/follow-account-web";
import {followPrivacyText} from "../lib/mobile-copy/follow-privacy-copy";
import {useLanguage} from "./LanguageProvider";

type Watch = { id: string; target_type: "team" | "coach" | "league"; target_id: string; notify: boolean; follow: boolean };
type Notice = Awaited<ReturnType<typeof readNotifications>>[number];

export default function NotificationBell() {
  const {language,formatNumber}=useLanguage();
  const [badgeOwner,setBadgeOwner]=useState<string|null>(null);
  const pendingFollows=useFollowPendingCount(badgeOwner);
  const groupCopy=privateGroupNoticeCopy(language);
  const [unreadTotal,setUnreadTotal]=useState<number|null>(null);
  const [open, setOpen] = useState(false);
  const [watches, setWatches] = useState<Watch[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const ref = useRef<HTMLDivElement>(null);

  const generation=useRef(0),owner=useRef<string|null>(null),marking=useRef(false);
  const badgeRevision=useRef(0),badgeBusy=useRef(false);
  function clear(){owner.current=null;setBadgeOwner(null);badgeRevision.current++;setUnreadTotal(null);setNotices([]);setWatches([]);setNames({});}
  async function load(){
    const rev=++generation.current;
    clear();
    try{
      const result=await withAlertDeadline(async signal=>{
        const scope=await verifiedAlertSession(supabase,signal);
        if(rev!==generation.current)throw Error("Account changed.");
        const [watchData,alerts,total]=await Promise.all([
          supabase.from("user_watchlists").select("id,target_type,target_id,notify,follow").eq("user_id",scope.uid).order("created_at",{ascending:false}).limit(100).setHeader("Authorization",scope.bearer).abortSignal(signal),
          readNotifications(supabase,scope.uid,undefined,scope),
          readUnreadNotificationCount(supabase,scope).catch(()=>null)
        ]);
        if(watchData.error)throw Error("Alerts unavailable.");
        const rows=(watchData.data||[]) as Watch[];
        const preview=alerts.slice(0,12) as Notice[];
        const names:Record<string,string>={};
        await Promise.all((["team","coach","league"] as const).map(async type=>{
          const ids=[...new Set([...rows,...preview].filter(row=>row.target_type===type).map(row=>row.target_id))].filter(id=>/^[A-Za-z0-9_-]{1,100}$/.test(id));
          if(!ids.length)return;
          const table=type==="team"?"teams":type==="coach"?"coaches":"leagues";
          const result=await supabase.from(table).select("id,name").in("id",ids).setHeader("Authorization",scope.bearer).abortSignal(signal);
          if(!result.error)for(const row of result.data||[])if(typeof row.name==="string"&&ids.includes(row.id))names[row.id]=row.name;
        }));
        return {uid:scope.uid,rows,alerts:preview,names,total};
      });
      if(rev!==generation.current)return;
      owner.current=result.uid;setBadgeOwner(result.uid);setUnreadTotal(result.total);setWatches(result.rows);setNotices(result.alerts);setNames(result.names);
    }catch{if(rev===generation.current)clear();}
  }
  async function refreshUnread(){
    const uid=owner.current,currentGeneration=generation.current;
    if(!uid||badgeBusy.current||marking.current||document.visibilityState!=="visible")return;
    badgeBusy.current=true;const rev=++badgeRevision.current;
    try{
      const count=await withAlertDeadline(async signal=>{
        const scope=await verifiedAlertSession(supabase,signal,uid);
        return readUnreadNotificationCount(supabase,scope);
      });
      if(owner.current===uid&&generation.current===currentGeneration&&badgeRevision.current===rev)setUnreadTotal(count);
    }catch{
      if(owner.current===uid&&generation.current===currentGeneration&&badgeRevision.current===rev)setUnreadTotal(null);
    }finally{badgeBusy.current=false;}
  }
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event!=="SIGNED_OUT"&&!(event==="SIGNED_IN"&&session?.user.id!==owner.current))return;
      generation.current++;clear();setOpen(false);clearTimeout(timer);
      if(event!=="SIGNED_OUT")timer=setTimeout(()=>void load(),0);
    });
    void load();
    const reload=()=>void load();window.addEventListener(PRIVATE_GROUP_ALERTS_CHANGED,reload);
    const focus=()=>void refreshUnread();
    const poll=privateWebGroupNotificationsEnabled?setInterval(focus,45000):null;
    window.addEventListener("focus",focus);
    return ()=>{window.removeEventListener(PRIVATE_GROUP_ALERTS_CHANGED,reload);window.removeEventListener("focus",focus);if(poll)clearInterval(poll);generation.current++;owner.current=null;clearTimeout(timer);data.subscription.unsubscribe();};
  },[]);
  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const unread = unreadTotal ?? 0;

  async function markRead(id?:string){
    const uid=owner.current,rev=generation.current;
    if(!uid||marking.current)return;
    marking.current=true;
    const badgeRev=++badgeRevision.current;
    try{
      const result=await withAlertDeadline(async signal=>{
        const scope=await verifiedAlertSession(supabase,signal,uid);
        if(rev!==generation.current||owner.current!==uid)throw Error("Account changed.");
        const change=await markNotificationsRead(supabase,uid,new Date(),id,scope);
        const total=await readUnreadNotificationCount(supabase,scope).catch(()=>null);
        return {...change,total};
      });
      if(rev===generation.current&&owner.current===uid){
        setNotices(items=>items.map(n=>result.ids.includes(n.id)?{...n,read_at:n.read_at||result.readAt}:n));
        if(badgeRevision.current===badgeRev)setUnreadTotal(result.total);
      }
    }catch{/* Keep unconfirmed read state. Full Alerts has retry. */}
    finally{marking.current=false;}
  }

  return (
    <div className="notification-wrap" ref={ref}>
      <button className="notification-button" type="button" aria-label="Notifications" onClick={() => { setOpen((v) => !v); load(); }}>
        <span aria-hidden="true">◉</span>
        {unread+pendingFollows > 0 && <b>{formatNumber(unread+pendingFollows)}</b>}
      </button>
      {open && (
        <div className="notification-panel">
          <div className="notification-panel-head"><strong>NOTIFICATIONS</strong><span style={{display:"flex",gap:10}}>{unread > 0 && <button type="button" onClick={()=>void markRead()}>Mark all read</button>}<a href="/notifications">View all</a><a href="/settings">Settings</a></span></div>
          {pendingFollows>0&&<a href="/notifications?tab=follows" className="notification-item"><strong>{followPrivacyText(language,"followRequests")} · {formatNumber(pendingFollows)}</strong></a>}
          {notices.length > 0 && <div className="notification-section-title">NEW</div>}
          {notices.slice(0, 8).map((notice) => {
            const path=notificationPath(notice,"web",privateWebGroupNotificationsEnabled);
            const privateGroup=notice.target_type==="private_group_event";
            return <a key={notice.id} href={path||"/notifications"} onClick={() => {if(!privateGroup)void markRead(notice.id);}} className={"notification-item " + (!notice.read_at ? "unread" : "")}>{!privateGroup?<span>{notice.notification_type.toUpperCase()}</span>:null}<strong>{privateGroup?groupCopy.title:notice.title}</strong><small>{privateGroup?groupCopy.body:notice.body}</small></a>;
          })}
          <div className="notification-section-title">FOLLOWING</div>
          {watches.filter((w) => w.follow).slice(0, 8).map((watch) => {
            const path = notificationPath(watch);
            return path && <a key={watch.id} href={path} className="notification-item"><span>{watch.target_type.toUpperCase()}</span><strong>{names[watch.target_id] || "Basketball organization"}</strong><small>{watch.notify ? "Alerts on" : "Following"}</small></a>;
          })}
          {!notices.length && !watches.filter((w) => w.follow).length && <p className="muted">Follow a team, coach, or league manually. Alerts only come from organizations you choose to follow.</p>}
        </div>
      )}
    </div>
  );
}
