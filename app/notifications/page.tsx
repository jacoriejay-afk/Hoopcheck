"use client";

import {feedCheckAlertCopy} from "../../lib/mobile-copy/feed-check-alert-copy";
import {FEED_COMMENT_ALERT_KINDS,feedCommentAlertCopy,feedCommentNoticeCopy,feedCommentNoticeKind,type FeedCommentAlertKind} from "../../lib/mobile-copy/feed-comment-alert-copy";
import {updateFeedCommentAlertConsent} from "../../apps/mobile/src/native/feedCommentAlertConsent";
import {privateGroupNoticeCopy} from "../../lib/mobile-copy/private-group-notification-copy";
import {privateWebGroupNotificationsEnabled} from "../../lib/hoopgroups/private-group-web-flags";
import {readChatPushPreference} from "../../apps/mobile/src/native/chatPush";
import { useCallback, useEffect, useRef, useState } from "react";
import {refreshGroupAlertsForInbox,readNotifications,readUnreadNotificationCount,markNotificationsRead,verifiedAlertSession,withAlertDeadline,notificationPath,appendNotificationPage,NOTIFICATION_PAGE_SIZE,setFeedCheckAlertConsent} from "../../apps/mobile/src/native/notifications";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { identityTagRequest } from "../../apps/mobile/src/native/identityTags";
import { supabase } from "../../lib/supabase";
import HoopLoading from "../../components/HoopLoading";
import WatchButton from "../../components/WatchButton";
import { HoopIcon } from "../../components/HoopCheckUI";
import FollowRequestsInbox from "../../components/FollowRequestsInbox";
import {followAccountsEnabled,useFollowPendingCount} from "../../lib/follow-account-web";
import {followPrivacyText} from "../../lib/mobile-copy/follow-privacy-copy";
import HoopChatInbox from "../../components/HoopChatInbox";
import {settingsAlertText} from "../../lib/mobile-copy/settings-alert-copy";
import {localizedAlerts,alertCategory,alertDirection,loadedAlertLabel} from "../../lib/alerts/localized-copy";
import {nativeFeatureText} from "../../apps/mobile/src/native/featureCopy";
import { useLanguage } from "../../components/LanguageProvider";
import { ALERT_FILTERS, matchesAlertFilter, matchesAlertSearch, type AlertFilter } from "../../lib/alerts/list";
import "./notifications-threads.css";

type Notice={id:string;target_type:"team"|"coach"|"league"|"game"|"conversation"|"group_invite"|"group_discussion"|"private_group_event"|"fan_career"|"follow_event"|"contact_request"|"feed_post"|"dm2_conversation";target_id:string;notification_type:"review"|"rating"|"update"|"trust_score"|"roster_spot"|"pay_warning"|"game_reminder"|"chat_message"|"group_invitation"|"group_channel_message"|"private_group_message"|"player_team_change"|"new_follower"|"new_contact_request"|"feed_post_check"|"feed_post_comment"|"feed_post_reply"|"dm2_message"|"dm2_request";title:string;body:string;read_at:string|null;created_at:string};

const commentAlertsEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_FEED_COMMENT_ALERTS_ENABLED==="true";
const pushEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_CHAT_PUSH_PREFERENCES_ENABLED==="true";
const checkAlertsEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_FEED_CHECK_ALERTS_ENABLED==="true";
export default function NotificationsPage(){
  const router=useRouter();
  const {language,t,formatDate,formatNumber}=useLanguage();
  const emptyCopy=localizedAlerts(language);
  const ft=(label:string)=>nativeFeatureText(language,label);
  const [items,setItems]=useState<Notice[]>([]);
  const [totalUnread,setTotalUnread]=useState<number|null>(null);
  const unreadRevision=useRef(0);
  const [pushPreference,setPushPreference]=useState<boolean|null>(null),[pushBusy,setPushBusy]=useState(false),[pushMessage,setPushMessage]=useState("");
  const pushLock=useRef<number|null>(null);
  const [checkPrefMessage,setCheckPrefMessage]=useState<"saved"|"unavailable"|null>(null);
  const checkWords=feedCheckAlertCopy(language);
  const [commentPreferences,setCommentPreferences]=useState<Partial<Record<FeedCommentAlertKind,boolean>>>({});
  const [commentPreferenceErrors,setCommentPreferenceErrors]=useState<Partial<Record<FeedCommentAlertKind,boolean>>>({});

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
  const [section,setSection]=useState<"alerts"|"messages"|"follows">("alerts");
  const pendingFollows=useFollowPendingCount();
  const refreshUnread=useCallback(async (uid:string, rev:number)=>{
    const request=++unreadRevision.current;
    const count=await withAlertDeadline(async signal=>
      readUnreadNotificationCount(supabase,await verifiedAlertSession(supabase,signal,uid))
    ).catch(()=>null);
    if(rev===generation.current&&owner.current===uid&&request===unreadRevision.current)setTotalUnread(count);
  },[]);
  useEffect(()=>{const tab=new URLSearchParams(window.location.search).get("tab");if(tab==="messages")setSection("messages");else if(followAccountsEnabled&&tab==="follows")setSection("follows");},[]);
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    let tagCheck:AbortController|undefined;
    const clear=()=>{tagCheck?.abort();setTagAlert(null);generation.current++;owner.current=null;setPushPreference(null);setPushMessage("");pushLock.current=null;setPushBusy(false);locked.current=false;setCheckPrefMessage(null);setItems([]);setCommentPreferences({});setCommentPreferenceErrors({});setTotalUnread(null);setQuery("");setFilter("all");setHasMore(false);setLoadingOlder(false);setMarking(false);};
    async function loadAlerts(){
      tagCheck?.abort();setTagAlert(null);
      const rev=++generation.current;
      owner.current=null;setPushPreference(null);setPushMessage("");pushLock.current=null;setPushBusy(false);locked.current=false;setCheckPrefMessage(null);setMarking(false);setLoading(true);setErrorMessage("");setLoadFailed(false);setItems([]);setCommentPreferences({});setCommentPreferenceErrors({});setTotalUnread(null);setHasMore(false);setLoadingOlder(false);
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
    if(!uid||!cursor||!hasMore||locked.current||loadFailed||loading||pushLock.current!==null)return;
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
  async function markRead(notificationId?:string, destination?:string){
    const uid=owner.current,rev=generation.current;
    if(locked.current||loadFailed||!uid||pushLock.current!==null)return;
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
        window.dispatchEvent(new Event("hoopcheck:alerts-changed"));
        if(destination)router.push(destination);
        else void refreshUnread(uid,rev);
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
  async function updateCheckAlerts(enabled:boolean){
    const uid=owner.current,rev=generation.current;
    if(!checkAlertsEnabled||!uid||pushLock.current!==null||locked.current||loading||loadFailed)return;
    pushLock.current=rev;setPushBusy(true);setCheckPrefMessage(null);
    try{
      await withAlertDeadline(signal=>setFeedCheckAlertConsent(supabase,uid,enabled,signal));
      if(rev!==generation.current||owner.current!==uid)return;
      setCheckPrefMessage("saved");
      if(!enabled){setItems(previous=>previous.filter(n=>n.notification_type!=="feed_post_check"));setTotalUnread(null);window.dispatchEvent(new Event("hoopcheck:alerts-changed"));void refreshUnread(uid,rev);}
    }catch{if(rev===generation.current&&owner.current===uid)setCheckPrefMessage("unavailable");}
    finally{if(pushLock.current===rev){pushLock.current=null;if(rev===generation.current)setPushBusy(false);}}
  }
  async function updateCommentPreference(kind:FeedCommentAlertKind,enabled:boolean|null){
    const uid=owner.current,rev=generation.current;
    if(!commentAlertsEnabled||!uid||pushLock.current!==null||locked.current||loading||loadFailed)return;
    pushLock.current=rev;setPushBusy(true);setCommentPreferenceErrors(p=>({...p,[kind]:false}));
    try{
      const value=await withAlertDeadline(signal=>updateFeedCommentAlertConsent(supabase,uid,kind,enabled,signal));
      if(rev!==generation.current||owner.current!==uid)return;
      setCommentPreferences(p=>({...p,[kind]:value}));
      if(value===false){setItems(p=>p.filter(n=>feedCommentNoticeKind(n)!==kind));setTotalUnread(null);window.dispatchEvent(new Event("hoopcheck:alerts-changed"));void refreshUnread(uid,rev);}
    }catch{if(rev===generation.current&&owner.current===uid){setCommentPreferences(p=>({...p,[kind]:undefined}));setCommentPreferenceErrors(p=>({...p,[kind]:true}));}}
    finally{if(pushLock.current===rev){pushLock.current=null;if(rev===generation.current)setPushBusy(false);}}
  }
  const unreadCount=totalUnread??items.filter(n=>!n.read_at).length;
  const searched=items.filter(n=>matchesAlertSearch({...n,...(n.notification_type==="feed_post_check"?feedCheckAlertCopy(language):feedCommentNoticeCopy(language,n))},query));
  const filtered=searched.filter(n=>matchesAlertFilter(n,filter));
  const hasFilters=filter!=="all"||Boolean(query.trim());
  return <main className="page-shell hc-notifications-page" dir={alertDirection(language)}><div className="page-container">
    <header className="hc-alerts-heading">
      <div className="hc-alerts-heading__title"><HoopIcon name="bell" size={21} /><h1>{ft("Alerts")}</h1>{unreadCount>0&&<span className="hc-alerts-heading__count" aria-label={totalUnread===null?`${loadedAlertLabel(language)} · ${emptyCopy.unread}`:emptyCopy.unread}>{formatNumber(unreadCount)}</span>}</div>
      {section==="alerts"&&(unreadCount>0||hasMore)&&<button className="hc-alerts-heading__read" type="button" onClick={()=>void markRead()} disabled={marking||loadingOlder||loading||loadFailed}>{marking?t("loading"):ft("Mark all as read")}</button>}
    </header>
    <nav className="hc-notifications-main-tabs" aria-label={emptyCopy.activity}>
      {(["alerts","messages"] as const).map(tab=><button key={tab} type="button" aria-pressed={section===tab} onClick={()=>{
        setSection(tab);const next=new URL(window.location.href);next.searchParams.set("tab",tab);window.history.replaceState(null,"",next.pathname+next.search+next.hash);
      }}>{tab==="alerts"?ft("Alerts"):emptyCopy.messages}</button>)}
      {followAccountsEnabled&&<button type="button" aria-pressed={section==="follows"} onClick={()=>{setSection("follows");const next=new URL(window.location.href);next.searchParams.set("tab","follows");window.history.replaceState(null,"",next.pathname+next.search+next.hash);}}>{followPrivacyText(language,"followRequests")}{pendingFollows>0&&" · "+formatNumber(pendingFollows)}</button>}
    </nav>
    {followAccountsEnabled&&section==="follows"&&<FollowRequestsInbox/>}
    {section==="alerts"&&loading&&<HoopLoading label={emptyCopy.checking} />}
    {section==="alerts"&&tagAlert&&tagAlert.count>0&&<aside className="card" aria-label="HoopFeed requests">
      <p>{tagAlert.count} pending tag or collaboration {tagAlert.count===1?"request":"requests"}</p>
      <Link href="/feed?tags=requests" className="btn">Review HoopFeed requests</Link>
    </aside>}
    {section==="messages"&&<><div className="hc-notifications-messages-link"><span>PRIVATE HOOPCHAT</span><Link href="/messages">{settingsAlertText(language,"openChat")}</Link></div><HoopChatInbox /></>}
    {section==="alerts"&&errorMessage&&<div role="alert" className="hc-smooth-inbox-error"><span>{errorMessage}</span> {loadFailed&&<button type="button" onClick={()=>setRetryKey(v=>v+1)}>{emptyCopy.retry}</button>}</div>}
    {checkAlertsEnabled&&section==="alerts"&&!loading&&!loadFailed&&<section className="dashboard-card" aria-label={checkWords.label}><strong>{checkWords.label}</strong><button type="button" disabled={pushBusy} onClick={()=>void updateCheckAlerts(true)}>{checkWords.allow}</button><button type="button" disabled={pushBusy} onClick={()=>void updateCheckAlerts(false)}>{checkWords.disable}</button>{checkPrefMessage&&<p role="status">{checkWords[checkPrefMessage]}</p>}</section>}
    {commentAlertsEnabled&&section==="alerts"&&!loading&&!loadFailed&&FEED_COMMENT_ALERT_KINDS.map(kind=>{const words=feedCommentAlertCopy(language,kind),value=commentPreferences[kind];return <section key={kind} className="dashboard-card" aria-label={words.label}><strong>{words.label}</strong><button type="button" disabled={pushBusy||marking||loadingOlder} onClick={()=>void updateCommentPreference(kind,null)}>{words.check}</button><button type="button" disabled={pushBusy||marking||loadingOlder} onClick={()=>void updateCommentPreference(kind,true)}>{words.allow}</button><button type="button" disabled={pushBusy||marking||loadingOlder} onClick={()=>void updateCommentPreference(kind,false)}>{words.disable}</button>{commentPreferenceErrors[kind]?<p role="status">{words.unavailable}</p>:value!==undefined?<p role="status">{value?words.enabled:words.disabled}</p>:null}</section>;})}
    {pushEnabled&&section==="alerts"&&!loading&&!loadFailed&&<section className="dashboard-card" aria-label="Private HoopChat push preference"><strong>Private HoopChat push preference</strong><p>Generic alerts only. Message content stays in HoopChat. Device registration and provider acceptance are required.</p><button type="button" disabled={pushBusy} onClick={()=>void updatePush(pushPreference===null?null:!pushPreference)}>{pushPreference===null?"Check push preference":pushPreference?"Disable chat push":"Allow chat push"}</button>{pushMessage&&<p role="status">{pushMessage}</p>}</section>}
    {section==="alerts"&&!loading&&!loadFailed&&<><div className="hc-alert-search"><label htmlFor="alert-search">{ft("Search loaded alerts")}</label><div><input id="alert-search" type="search" value={query} maxLength={120} placeholder={ft("Search loaded alerts")} onChange={event=>setQuery(event.target.value)} />{query&&<button type="button" onClick={()=>setQuery("")}>{ft("Clear")}</button>}</div><small role="status">{loadedAlertLabel(language)}: {formatNumber(filtered.length)}{hasMore?` · ${emptyCopy.searchOlder}`:""}</small></div>
    <nav className="hc-smooth-inbox-tabs hc-alerts-filters" aria-label={ft("Alerts")}>{ALERT_FILTERS.map(([key])=><button key={key} type="button" aria-pressed={filter===key} className={filter===key?"is-active":""} onClick={()=>setFilter(key)}>{emptyCopy[key]}<span>{formatNumber(searched.filter(n=>matchesAlertFilter(n,key)).length)}</span></button>)}</nav></>}
    {section==="alerts"&&!loading&&!loadFailed&&<section className="hc-alert-list" aria-label={ft("Alerts")}>
      {filtered.length ? filtered.map(n => {
        const href=notificationPath(n,"web",privateWebGroupNotificationsEnabled);
        const noticeWords=n.target_type==="private_group_event"?privateGroupNoticeCopy(language):n.notification_type==="feed_post_check"?feedCheckAlertCopy(language):feedCommentNoticeCopy(language,n);
        const meta: Record<string, {icon: "message-square" | "star" | "external-link" | "shield-check" | "users" | "whistle" | "bell" }> = {
          new_follower: {icon: "users"},
          new_contact_request: {icon: "users"},
          review: {icon: "message-square" },
          rating: {icon: "star" },
          update: {icon: "external-link" },
          trust_score: {icon: "shield-check" },
          roster_spot: {icon: "users" },
          pay_warning: {icon: "whistle" },
          game_reminder: {icon: "bell" },
          chat_message: {icon:"message-square"},
          group_invitation:{icon:"users"},
          group_channel_message:{icon:"message-square"},
          private_group_message:{icon:"message-square"},
        };
        const item = meta[n.notification_type] || meta.update;
        const details=<>
            <span className={"hc-alert-type hc-alert-type--" + n.notification_type}><HoopIcon name={item.icon} size={14} />{feedCommentNoticeCopy(language,n)?.label??alertCategory(language,n.notification_type,n.target_type)} · {formatDate(n.created_at,{dateStyle:"medium",timeStyle:"short"})}</span>
            <strong dir="auto">{noticeWords?.title??n.title}</strong><small dir="auto">{noticeWords?.body??n.body}</small>
        </>;
        return <article key={n.id} className={"hc-alert-card " + (!n.read_at ? "unread" : "")}>
          {href?<Link href={href} className="hc-alert-card__main" onClick={event=>{
            if(n.read_at||n.target_type==="private_group_event"||event.defaultPrevented||event.button!==0||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
            // Match the native inbox on an ordinary tap. Leave modified
            // clicks alone, and let HoopChat verify private-group membership.
            event.preventDefault();
            void markRead(n.id,href);
          }}>{details}</Link>:<div className="hc-alert-card__main">{details}</div>}
          {(!n.read_at||(href&&(n.target_type==="team"||n.target_type==="coach"||n.target_type==="league")))&&<div className="hc-alert-card__controls">{!n.read_at&&<button type="button" disabled={marking||loadingOlder} onClick={()=>void markRead(n.id)} aria-label={`${ft("Mark as read")}: ${n.title}`}>{ft("Mark as read")}</button>}{href&&(n.target_type==="team"||n.target_type==="coach"||n.target_type==="league")&&<WatchButton targetType={n.target_type} targetId={n.target_id} targetName={n.title}/>}</div>}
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
