"use client";

import {readChatPushPreference} from "../../apps/mobile/src/native/chatPush";
import { useCallback, useEffect, useRef, useState } from "react";
import {refreshGroupAlertsForInbox,readNotifications,readUnreadNotificationCount,markNotificationsRead,verifiedAlertSession,withAlertDeadline,notificationPath,appendNotificationPage,NOTIFICATION_PAGE_SIZE} from "../../apps/mobile/src/native/notifications";
import Link from "next/link";
import { identityTagRequest } from "../../apps/mobile/src/native/identityTags";
import { supabase } from "../../lib/supabase";
import HoopLoading from "../../components/HoopLoading";
import WatchButton from "../../components/WatchButton";
import { HoopIcon } from "../../components/HoopCheckUI";
import HoopChatInbox from "../../components/HoopChatInbox";
import { useLanguage } from "../../components/LanguageProvider";
import { ALERT_FILTERS, matchesAlertFilter, matchesAlertSearch, type AlertFilter } from "../../lib/alerts/list";
import "./notifications-threads.css";

type Notice={id:string;target_type:"team"|"coach"|"league"|"game"|"conversation"|"group_invite"|"group_discussion";target_id:string;notification_type:"review"|"rating"|"update"|"trust_score"|"roster_spot"|"pay_warning"|"game_reminder"|"chat_message"|"group_invitation"|"group_channel_message";title:string;body:string;read_at:string|null;created_at:string};

const pushEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_CHAT_PUSH_PREFERENCES_ENABLED==="true";
const emptyAlertCopy = {
  en: { noMatches: "No matching alerts", noCategory: "No alerts in this category", noAlerts: "No notifications yet", searchOlder: "Load older alerts or clear your filters.", follow: "Follow a team to get updates here.", loadOlder: "Load older alerts", loadingOlder: "Loading older alerts…" },
  es: { noMatches: "No hay alertas que coincidan", noCategory: "No hay alertas en esta categoría", noAlerts: "Todavía no hay notificaciones", searchOlder: "Carga alertas anteriores o borra los filtros.", follow: "Sigue a un equipo para recibir novedades aquí.", loadOlder: "Cargar alertas anteriores", loadingOlder: "Cargando alertas anteriores…" },
};
export default function NotificationsPage(){
  const {language,t}=useLanguage();
  const emptyCopy=emptyAlertCopy[language==="es"?"es":"en"];
  const [items,setItems]=useState<Notice[]>([]);
  const [totalUnread,setTotalUnread]=useState<number|null>(null);
  const unreadRevision=useRef(0);
  const [pushPreference,setPushPreference]=useState<boolean|null>(null),[pushBusy,setPushBusy]=useState(false),[pushMessage,setPushMessage]=useState("");
  const pushLock=useRef<number|null>(null);

  const [tagAlert,setTagAlert]=useState<{owner:string;count:number}|null>(null);
  const generation=useRef(0),owner=useRef<string|null>(null),locked=useRef(false);
  const [loading,setLoading]=useState(true);
  const [errorMessage,setErrorMessage]=useState("");
  const [loadFailed,setLoadFailed]=useState(false);
  const [marking,setMarking]=useState(false);
  const [hasMore,setHasMore]=useState(false);
  const [loadingOlder,setLoadingOlder]=useState(false);
  const [retryKey,setRetryKey]=useState(0);
  const [filter,setFilter]=useState<AlertFilter>("all");
  const [query,setQuery]=useState("");
  const [section,setSection]=useState<"alerts"|"messages">("alerts");
  const refreshUnread=useCallback(async (uid:string, rev:number)=>{
    const request=++unreadRevision.current;
    const count=await withAlertDeadline(async signal=>
      readUnreadNotificationCount(supabase,await verifiedAlertSession(supabase,signal,uid))
    ).catch(()=>null);
    if(rev===generation.current&&owner.current===uid&&request===unreadRevision.current)setTotalUnread(count);
  },[]);
  useEffect(()=>{if(new URLSearchParams(window.location.search).get("tab")==="messages")setSection("messages");},[]);
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    let tagCheck:AbortController|undefined;
    const clear=()=>{tagCheck?.abort();setTagAlert(null);generation.current++;owner.current=null;setPushPreference(null);setPushMessage("");pushLock.current=null;setPushBusy(false);locked.current=false;setItems([]);setTotalUnread(null);setQuery("");setFilter("all");setHasMore(false);setLoadingOlder(false);setMarking(false);};
    async function loadAlerts(){
      tagCheck?.abort();setTagAlert(null);
      const rev=++generation.current;
      owner.current=null;setPushPreference(null);setPushMessage("");pushLock.current=null;setPushBusy(false);locked.current=false;setMarking(false);setLoading(true);setErrorMessage("");setLoadFailed(false);setItems([]);setTotalUnread(null);setHasMore(false);setLoadingOlder(false);
      try{
        const result=await withAlertDeadline(async signal=>{
          const scope=await verifiedAlertSession(supabase,signal);
          if(rev!==generation.current)throw Error("Account changed.");
          const groupsRefreshed=process.env.NEXT_PUBLIC_HOOPGROUPS_ALERTS_ENABLED!=="true"||await refreshGroupAlertsForInbox(supabase,scope);
          if(rev!==generation.current)throw Error("Account changed.");
          return {uid:scope.uid,rows:await readNotifications(supabase,scope.uid,undefined,scope),groupsRefreshed};
        });
        if(rev!==generation.current)return;
        owner.current=result.uid;setItems(result.rows as Notice[]);setHasMore(result.rows.length===NOTIFICATION_PAGE_SIZE);
        if(!result.groupsRefreshed)setErrorMessage("New HoopGroups activity could not be refreshed. Earlier alerts are still available.");
        void refreshUnread(result.uid,rev);
        if(process.env.NEXT_PUBLIC_HOOPCHECK_IDENTITY_TAGS_ENABLED==="true") {
          const controller=new AbortController();tagCheck=controller;
          const deadline=setTimeout(()=>controller.abort(),8000);
          void identityTagRequest(supabase,window.location.origin,result.uid,controller.signal).then(result=>{
            if(rev!==generation.current||controller.signal.aborted)return;
            const uid=owner.current;
            if(uid)setTagAlert({owner:uid,count:result.tags.filter(row=>row.tagged_id===uid&&row.state==="pending").length});
          }).catch(()=>{}).finally(()=>clearTimeout(deadline));
        }
      }catch{
        if(rev===generation.current){setItems([]);setErrorMessage("Alerts could not be loaded. Please try again.");setLoadFailed(true);}
      }finally{if(rev===generation.current)setLoading(false);}
    }
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event!=="SIGNED_OUT"&&!(event==="SIGNED_IN"&&session?.user.id!==owner.current))return;
      clear();clearTimeout(timer);
      if(event==="SIGNED_OUT"){setLoading(false);setLoadFailed(true);setErrorMessage("Sign in to view alerts.");return;}
      timer=setTimeout(()=>void loadAlerts(),0);
    });
    void loadAlerts();
    return ()=>{generation.current++;tagCheck?.abort();owner.current=null;clearTimeout(timer);data.subscription.unsubscribe();};
  },[retryKey,refreshUnread]);
  async function loadOlder(){
    const uid=owner.current,rev=generation.current,cursor=items[items.length-1];
    if(!uid||!cursor||!hasMore||locked.current||loadFailed||loading)return;
    locked.current=true;setLoadingOlder(true);setErrorMessage("");
    try{
      const older=await withAlertDeadline(async signal=>{
        const scope=await verifiedAlertSession(supabase,signal,uid);
        if(rev!==generation.current||owner.current!==uid)throw Error("Account changed.");
        return readNotifications(supabase,uid,cursor,scope);
      });
      if(rev!==generation.current||owner.current!==uid)return;
      const page=appendNotificationPage(items,older as Notice[]);
      setItems(page.rows);setHasMore(page.hasMore);
    }catch{if(rev===generation.current)setErrorMessage("Older alerts could not be loaded. Please retry.");}
    finally{if(rev===generation.current){locked.current=false;setLoadingOlder(false);}}
  }
  async function markRead(notificationId?:string){
    const uid=owner.current,rev=generation.current;
    if(locked.current||loadFailed||!uid)return;
    locked.current=true;setMarking(true);setErrorMessage("");
    try{
      const result=await withAlertDeadline(async signal=>{
        const scope=await verifiedAlertSession(supabase,signal,uid);
        if(rev!==generation.current||owner.current!==uid)throw Error("Account changed.");
        return markNotificationsRead(supabase,uid,new Date(),notificationId,scope);
      });
      if(rev===generation.current&&owner.current===uid){
        const updated=new Set(result.ids);
        setItems(v=>v.map(n=>updated.has(n.id)?{...n,read_at:n.read_at||result.readAt}:n));
        setTotalUnread(null);
        void refreshUnread(uid,rev);
      }
    }catch{if(rev===generation.current)setErrorMessage("Could not mark alerts as read. Please retry.");}
    finally{if(rev===generation.current){locked.current=false;setMarking(false);}}
  }
  async function updatePush(enabled:boolean|null){
    const uid=owner.current,rev=generation.current;
    if(!pushEnabled||!uid||pushLock.current===rev)return;
    pushLock.current=rev;setPushBusy(true);setPushMessage("");
    try{
      const value=await withAlertDeadline(signal=>readChatPushPreference(supabase,uid,enabled,signal));
      if(rev!==generation.current||owner.current!==uid)return;
      setPushPreference(value);setPushMessage(enabled===null?"Preference checked.":value?"Preference saved. Device registration and provider acceptance are required for delivery.":"Push disabled and registered devices revoked.");
    }catch{if(rev===generation.current&&owner.current===uid){setPushPreference(null);setPushMessage("Push preference could not be verified.");}}
    finally{if(pushLock.current===rev){pushLock.current=null;if(rev===generation.current) setPushBusy(false);}}
  }
  const unreadCount=totalUnread??items.filter(n=>!n.read_at).length;
  const searched=items.filter(n=>matchesAlertSearch(n,query));
  const filtered=searched.filter(n=>matchesAlertFilter(n,filter));
  const hasFilters=filter!=="all"||Boolean(query.trim());
  return <main className="page-shell hc-notifications-page hc-unified-inbox"><div className="page-container">
    <header className="hc-alerts-heading">
      <div className="hc-alerts-heading__title"><HoopIcon name="bell" size={21} /><h1>Alerts</h1>{unreadCount>0&&<span className="hc-alerts-heading__count" aria-label={totalUnread===null?"Unread alerts in loaded list":"Unread alerts"}>{unreadCount}</span>}</div>
      {section==="alerts"&&(unreadCount>0||hasMore)&&<button className="hc-alerts-heading__read" type="button" onClick={()=>void markRead()} disabled={marking||loadingOlder||loading||loadFailed}>{marking?"Updating…":"Mark all read"}</button>}
    </header>
    <nav className="hc-notifications-main-tabs" aria-label="Inbox sections">
      {(["alerts","messages"] as const).map(tab=><button key={tab} type="button" aria-pressed={section===tab} onClick={()=>{
        setSection(tab);const next=new URL(window.location.href);next.searchParams.set("tab",tab);window.history.replaceState(null,"",next.pathname+next.search+next.hash);
      }}>{tab==="alerts"?"Alerts":"Messages"}</button>)}
    </nav>
    {section==="alerts"&&loading&&<HoopLoading label="Loading notifications..." />}
    {section==="alerts"&&tagAlert&&tagAlert.count>0&&<aside className="card" aria-label="HoopFeed requests">
      <p>{tagAlert.count} pending tag or collaboration {tagAlert.count===1?"request":"requests"}</p>
      <Link href="/feed?tags=requests" className="btn">Review HoopFeed requests</Link>
    </aside>}
    {section==="messages"&&<><div className="hc-notifications-messages-link"><span>PRIVATE HOOPCHAT</span><Link href="/messages">Open full Courtside inbox</Link></div><HoopChatInbox /></>}
    {section==="alerts"&&errorMessage&&<div role="alert" className="hc-smooth-inbox-error"><span>{errorMessage}</span> {loadFailed&&<button type="button" onClick={()=>setRetryKey(v=>v+1)}>Retry loading alerts</button>}</div>}
    {pushEnabled&&section==="alerts"&&!loading&&!loadFailed&&<section className="dashboard-card" aria-label="Private HoopChat push preference"><strong>Private HoopChat push preference</strong><p>Generic alerts only. Message content stays in HoopChat. Device registration and provider acceptance are required.</p><button type="button" disabled={pushBusy} onClick={()=>void updatePush(pushPreference===null?null:!pushPreference)}>{pushPreference===null?"Check push preference":pushPreference?"Disable chat push":"Allow chat push"}</button>{pushMessage&&<p role="status">{pushMessage}</p>}</section>}
    {section==="alerts"&&!loading&&!loadFailed&&<><div className="hc-alert-search"><label htmlFor="alert-search">Search loaded alerts</label><div><input id="alert-search" type="search" value={query} maxLength={120} placeholder="Search titles and messages" onChange={event=>setQuery(event.target.value)} />{query&&<button type="button" aria-label="Clear alert search" onClick={()=>setQuery("")}>Clear</button>}</div><small role="status">{filtered.length} matching {filtered.length===1?"alert":"alerts"} · {items.length+" loaded"+(hasMore?" · load older alerts to search more":"")}</small></div>
    <nav className="hc-smooth-inbox-tabs hc-alerts-filters" aria-label="Filter alerts">{ALERT_FILTERS.map(([key,label])=><button key={key} type="button" aria-pressed={filter===key} className={filter===key?"is-active":""} onClick={()=>setFilter(key)}>{label}<span>{searched.filter(n=>matchesAlertFilter(n,key)).length}</span></button>)}</nav></>}
    {section==="alerts"&&!loading&&!loadFailed&&<section className="hc-alert-list" aria-label="Basketball notifications">
      {filtered.length ? filtered.map(n => {
        const href=notificationPath(n,"web");
        const meta: Record<string, { label: string; icon: "message-square" | "star" | "external-link" | "shield-check" | "users" | "whistle" | "bell" }> = {
          review: { label: "NEW REVIEW", icon: "message-square" },
          rating: { label: "NEW RATING", icon: "star" },
          update: { label: "PROFILE UPDATE", icon: "external-link" },
          trust_score: { label: "TRUST SCORE CHANGE", icon: "shield-check" },
          roster_spot: { label: "ROSTER SPOT", icon: "users" },
          pay_warning: { label: "PAY WARNING", icon: "whistle" },
          game_reminder: { label: "GAME REMINDER", icon: "bell" },
          chat_message: {label:"HOOPCHAT MESSAGE",icon:"message-square"},
          group_invitation:{label:"HOOPGROUPS INVITATION",icon:"users"},
          group_channel_message:{label:"HOOPGROUPS DISCUSSION",icon:"message-square"},
        };
        const item = meta[n.notification_type] || meta.update;
        const details=<>
            <span className={"hc-alert-type hc-alert-type--" + n.notification_type}><HoopIcon name={item.icon} size={14} />{item.label} · {new Date(n.created_at).toLocaleString()}</span>
            <strong>{n.title}</strong><small>{n.body}</small>
        </>;
        return <article key={n.id} className={"hc-alert-card " + (!n.read_at ? "unread" : "")}>
          {href?<Link href={href} className="hc-alert-card__main">{details}</Link>:<div className="hc-alert-card__main">{details}</div>}
          {(!n.read_at||(href&&(n.target_type==="team"||n.target_type==="coach"||n.target_type==="league")))&&<div className="hc-alert-card__controls">{!n.read_at&&<button type="button" disabled={marking||loadingOlder} onClick={()=>void markRead(n.id)} aria-label={"Mark alert as read: "+n.title}>Mark read</button>}{href&&(n.target_type==="team"||n.target_type==="coach"||n.target_type==="league")&&<WatchButton targetType={n.target_type} targetId={n.target_id} targetName={n.title}/>}</div>}
        </article>;
      }) : <div className="hc-alerts-empty">
        <div role="status"><strong>{query.trim()?emptyCopy.noMatches:hasFilters?emptyCopy.noCategory:emptyCopy.noAlerts}</strong>
          {hasMore?<p>{emptyCopy.searchOlder}</p>:!hasFilters?<p>{emptyCopy.follow}</p>:null}</div>
        {hasFilters?<button type="button" className="hc-alerts-heading__read" onClick={()=>{setQuery("");setFilter("all");}}>{t("clearFilters")}</button>:<Link href="/teams">{t("browseTeams")}</Link>}
      </div>}
      {hasMore&&<button type="button" className="hc-alerts-heading__read" disabled={loadingOlder||marking||loading} onClick={()=>void loadOlder()} aria-busy={loadingOlder}>{loadingOlder?emptyCopy.loadingOlder:emptyCopy.loadOlder}</button>}
    </section>}
  </div></main>;
}
