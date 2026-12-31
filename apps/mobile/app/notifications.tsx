import {FollowRequestsSection} from "../components/FollowRequestsSection";
import {nativeFollowPrivacyEnabled} from "../src/native/followPrivacyClient";
import { BrandMoment } from "../components/BrandMoment";
import {feedCheckAlertCopy} from "../../../lib/mobile-copy/feed-check-alert-copy";
import {FEED_COMMENT_ALERT_KINDS,feedCommentAlertCopy,feedCommentNoticeCopy,feedCommentNoticeKind,type FeedCommentAlertKind} from "../../../lib/mobile-copy/feed-comment-alert-copy";
import {updateFeedCommentAlertConsent} from "../src/native/feedCommentAlertConsent";
import {privateGroupNoticeCopy} from "../../../lib/mobile-copy/private-group-notification-copy";
import {privateNativeGroupNotificationsEnabled} from "../src/native/privateGroupNotificationFlags";
import { publishAlertsBadge } from "../src/native/NativeAlertsBadge";
import { OrangeIdentityHeader } from "../components/OrangeIdentityHeader";
import { BrandHeading } from "../components/BrandHeading";
import {localizedAlerts,alertCategory,alertDirection,loadedAlertLabel} from "../../../lib/alerts/localized-copy";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {settingsAlertText} from "../../../lib/mobile-copy/settings-alert-copy";
import {formatNativeDate,formatNativeNumber} from "../src/native/languageFormat";
import { chatPushDeviceSettingsAvailable, refreshNativeChatPush, subscribeChatPushRefresh } from "../src/native/nativeChatPush";
import {readChatPushPreference} from "../src/native/chatPush";
import type {ChatPushRegistrationStatus} from "../src/native/chatPushLifecycle";
import { useHaptics } from "../src/native/haptics";
import { ContentLoadingPlaceholder } from "../components/ContentLoadingPlaceholder";
import { InstantPressable } from "../components/InstantPressable";
import MessagesScreen from "./messages";
import { hoopChatAuthAction } from "../src/native/hoopChatLoad";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FlashList } from "@shopify/flash-list";
import type { NativeLanguage } from "../src/native/languageCopy";
import { AppState, Linking, Platform, Pressable, RefreshControl, TextInput, View, useWindowDimensions } from "react-native";
import { AppText as Text } from "../components/AppText";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { requireOnline, useNetwork } from "../src/native/network";
import { nativeDestination } from "../src/native/deepLinks";
import { identityTagRequest, identityTagsEnabled } from "../src/native/identityTags";
import { firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import { mentionLookupEnabled } from "../src/native/mentionSuggestions";
import { ALERT_FILTERS, type AlertFilter } from "../../../lib/alerts/list";
const tagOrigin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
import { refreshGroupAlertsForInbox,appendNotificationPage, markNotificationsRead, verifiedAlertSession, withAlertDeadline, noticeMatches, noticeSearchMatches, notificationPath, readNotifications, readUnreadNotificationCount, setFeedCheckAlertConsent, NOTIFICATION_PAGE_SIZE, type Notice } from "../src/native/notifications";

const registrationMessage: Record<ChatPushRegistrationStatus,string> = {
  registered: "Device registration confirmed. Actual notification delivery is not yet verified.",
  disabled: "Chat push is no longer enabled.",
  permission_required: "Device notifications are not allowed. Check iPhone or Android notification settings.",
  deferred: "Device registration has not started. Retry when HoopCheck is open and connected.",
  interrupted: "Device registration was interrupted. Retry when ready.",
  preference_unverified: "Chat push preference could not be verified for device registration.",
  permission_unavailable: "Device notification permission could not be checked.",
  token_unavailable: "Device notification service could not provide a registration token.",
  registration_unconfirmed: "Device registration could not be confirmed.",
  timed_out: "Device registration is taking too long. Retry when connected.",
};
const commentAlertsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_FEED_COMMENT_ALERTS_ENABLED==="true";
const pushEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_PREFERENCES_ENABLED==="true";
const checkAlertsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_FEED_CHECK_ALERTS_ENABLED==="true";
const NO_NOTICES: Notice[] = [];
const noticeKey = (item: Notice) => item.id;
const NoticeSeparator = () => <View style={{height:2}} />;
const NoticeRow = memo(function NoticeRow({ item, language, busy, loadingOlder, offline, onOpen }: {
  item: Notice; language: NativeLanguage; busy: boolean; loadingOlder: boolean; offline: boolean;
  onOpen: (item: Notice, navigate?: boolean) => void;
}) {
  const theme=useEntryTheme();
  const ft=(label:string)=>nativeFeatureText(language,label);
      const path = notificationPath(item,"native",privateNativeGroupNotificationsEnabled);
      const noticeWords=item.target_type==="private_group_event"?privateGroupNoticeCopy(language):item.notification_type==="feed_post_check"?feedCheckAlertCopy(language):feedCommentNoticeCopy(language,item);
      const direction=alertDirection(language);
      const haptic=useHaptics();
      const swipe=useMemo(()=>Gesture.Pan().enabled(Platform.OS!=="web"&&!item.read_at&&!busy&&!loadingOlder&&!offline).activeOffsetX([-15,15]).failOffsetY([-10,10]).runOnJS(true).onEnd(({translationX},success)=>{if(success&&translationX*(direction==="rtl"?-1:1)>60){haptic("tab");onOpen(item,false);}}),[item,busy,loadingOlder,offline,direction,onOpen,haptic]);
      return <GestureDetector gesture={swipe} touchAction="pan-y"><View style={{paddingHorizontal:6,borderStartWidth:item.read_at?0:3,borderStartColor:item.read_at?theme.border:theme.accent,backgroundColor:"transparent",borderBottomWidth:theme.rule,borderBottomColor:theme.border}}><InstantPressable accessibilityRole={path ? "link" : undefined} disabled={!path || busy || loadingOlder} accessibilityState={path ? { disabled: busy || loadingOlder } : undefined} onPress={() => void onOpen(item)} scale={1} pressedOpacity={.7} wrapperStyle={{ gap: 4 }} style={{ minHeight: 61, paddingHorizontal: theme.spacing.sm, paddingVertical: theme.spacing.md }}>
        <View style={{flexDirection:"row",alignItems:"center",gap:6}}><Ionicons name={item.read_at?"notifications-outline":"notifications"} size={16} color={theme.accent}/><Text style={{ color: theme.accent, fontWeight: "700",fontSize:11 }}>{item.read_at ? "" : "● "}{feedCommentNoticeCopy(language,item)?.label??alertCategory(language,item.notification_type,item.target_type)}</Text></View>
        <Text style={{ color: theme.foreground, writingDirection:"auto", ...theme.type.body, fontSize: 16, fontWeight: item.read_at ? "600" : "800" }}>{noticeWords?.title??item.title}</Text>
        <Text style={{ ...theme.type.body, color: theme.foreground,writingDirection:"auto" }}>{noticeWords?.body??item.body}</Text>
        <Text style={{ ...theme.type.metadata, color: theme.muted }}>{formatNativeDate(language,item.created_at,{dateStyle:"medium",timeStyle:"short"})}</Text>
      </InstantPressable>{!item.read_at ? <Pressable accessibilityRole="button" accessibilityLabel={`${ft("Mark as read")}: ${noticeWords?.title??item.title}`} disabled={busy || loadingOlder || offline} accessibilityState={{disabled:busy || loadingOlder || offline}} onPress={() => void onOpen(item, false)} hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }} style={{ minHeight:44, alignSelf:"flex-end", justifyContent:"center", paddingHorizontal:8 }}><Text style={{ color:theme.accent, fontWeight:"700", fontSize:12 }}>{ft("Mark as read")}</Text></Pressable> : null}</View></GestureDetector>;
});
export default function Notifications() {
  const {language}=useNativeLanguage();
  const copy=localizedAlerts(language),direction=alertDirection(language);
  const {width,fontScale}=useWindowDimensions();
  const stackActivityAction=width<360||fontScale>=1.4;
  const ft=(label:string)=>nativeFeatureText(language,label);
  const count=(value:number)=>formatNativeNumber(language,value);
  const tabText=(id:"activity"|"chat"|"requests")=>id==="chat"?"HoopChat":copy[id];
  const theme = useEntryTheme();
  const router = useRouter();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const haptic = useHaptics();
  const { offline } = useNetwork();
  const generation = useRef(0);
  const focused = useRef(false);
  const owner = useRef<string | null>(null);
  const marking = useRef(false);
  const reading = useRef<number | null>(null);
  const paging = useRef(false);
  const queuedPushRefresh = useRef<string|null>(null);
  const autoPage = useRef<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [rows, setRows] = useState<Notice[]>([]);
  const [totalUnread,setTotalUnread]=useState<number|null>(null);
  const unreadRevision=useRef(0);
  const [tagAlert,setTagAlert]=useState<{owner:string;count:number}|null>(null);
  const [pushPreference,setPushPreference]=useState<boolean|null>(null);
  const [pushBusy,setPushBusy]=useState(false);
  const [pushMessage,setPushMessage]=useState("");
  const [checkPrefMessage,setCheckPrefMessage]=useState<"saved"|"unavailable"|null>(null);
  const checkWords=feedCheckAlertCopy(language);
  const pushLock=useRef<number|null>(null);
  const [commentPreferences,setCommentPreferences]=useState<Partial<Record<FeedCommentAlertKind,boolean>>>({});
  const [commentPreferenceErrors,setCommentPreferenceErrors]=useState<Partial<Record<FeedCommentAlertKind,boolean>>>({});

  const [followRefresh,setFollowRefresh]=useState(0);
  const [followOwner,setFollowOwner]=useState<string|null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<AlertFilter>("all");
  const [pushSettingsOpen,setPushSettingsOpen]=useState(false);
  const [query, setQuery] = useState("");
  const [section, setSection] = useState<"activity" | "chat" | "requests">(
    tab === "chat" ? "chat" : tab === "requests" ? "requests" : "activity",
  );
  useEffect(() => {
    if (tab === "chat" || tab === "requests" || tab === "activity") setSection(tab);
  }, [tab]);
  const refreshUnread=useCallback(async (uid:string, rev:number, afterConfirmedRead=false)=>{
    const request=++unreadRevision.current;
    const count=await withAlertDeadline(async signal=>{
      const scope=await verifiedAlertSession(supabase,signal,uid);
      const next=await readUnreadNotificationCount(supabase,scope);
      const after=await supabase.auth.getSession();
      if(signal.aborted||after.error||after.data.session?.user.id!==uid||"Bearer "+after.data.session.access_token!==scope.bearer)throw Error("Account changed.");
      return next;
    }).catch(()=>null);
    const current=rev===generation.current&&focused.current&&owner.current===uid&&request===unreadRevision.current;
    if(current){setTotalUnread(count);if(count!==null)publishAlertsBadge(uid,count);}
    // A confirmed read still invalidates the owner badge if its follow-up
    // count failed or the screen left before the exact count arrived.
    if(afterConfirmedRead&&(!current||count===null))publishAlertsBadge(uid);
  },[]);
  const load = useCallback(async (keepVisible = false) => {
    if (reading.current === generation.current || marking.current || paging.current || pushLock.current !== null) return;
    const previousOwner = keepVisible ? owner.current : null;
    const current = ++generation.current;
    reading.current = current;
    queuedPushRefresh.current = null;
    if (previousOwner) {
      setCommentPreferences({});setCommentPreferenceErrors({});setRefreshing(true);
    } else {
      owner.current = null;setFollowOwner(null);
      setTotalUnread(null); setTagAlert(null); setPushPreference(null); setPushMessage("");setCheckPrefMessage(null);
      setHasMore(false); setRows([]);setCommentPreferences({});setCommentPreferenceErrors({}); setLoading(true); setRefreshing(false);
    }
    setError(""); setFailed(false);
    try {
      if (offline) throw new Error("Reconnect to view alerts.");
      const {uid,items,groupsRefreshed}=await withAlertDeadline(async signal=>{
        const scope=await verifiedAlertSession(supabase,signal,previousOwner ?? undefined);
        if(current!==generation.current||!focused.current)throw Error("Account session changed.");
        const groupsRefreshed=process.env.EXPO_PUBLIC_HOOPGROUPS_ALERTS_ENABLED!=="true"||await refreshGroupAlertsForInbox(supabase,scope);
        if(current!==generation.current||!focused.current)throw Error("Account session changed.");
        return {uid:scope.uid,items:await readNotifications(supabase,scope.uid,undefined,scope),groupsRefreshed};
      });
      if (current !== generation.current||!focused.current) return;
      owner.current = uid; setFollowOwner(uid); setRows(items); setHasMore(items.length === NOTIFICATION_PAGE_SIZE);
      if(!groupsRefreshed)setError("New HoopGroups activity could not be refreshed. Earlier alerts are still available.");
      void refreshUnread(uid,current);
      if(identityTagsEnabled&&mentionLookupEnabled){
        void withAlertDeadline(async signal=>{
          const result=await identityTagRequest(supabase,tagOrigin,uid,signal,undefined,undefined,firstPartyJsonFetch);
          return result.tags.filter(row=>row.tagged_id===uid&&row.state==="pending").length;
        }).then(count=>{
          if(current===generation.current&&focused.current&&owner.current===uid)setTagAlert({owner:uid,count});
        }).catch(()=>{
          if(current===generation.current&&owner.current===uid)setTagAlert(null);
        });
      }
    } catch (failure) {
      if (current === generation.current) {
        owner.current = null;setFollowOwner(null);
        setRows([]); setHasMore(false); setTotalUnread(null); setTagAlert(null); setPushPreference(null); setPushMessage("");setCheckPrefMessage(null);
        setCommentPreferences({});setCommentPreferenceErrors({});setFailed(true); setError(failure instanceof Error ? failure.message : "Alerts could not load. Try again.");
      }
    } finally {
      if (reading.current === current) reading.current = null;
      if (current === generation.current) { setLoading(false); setRefreshing(false); }
    }
  }, [offline,refreshUnread,setPushMessage]);
  const flushPushRefresh=useCallback(()=>{
    const uid=queuedPushRefresh.current;
    if(!uid)return;
    if(!focused.current||owner.current!==uid){queuedPushRefresh.current=null;return;}
    // A background push must not invalidate an in-flight read receipt,
    // older-page fetch, or notification preference change.
    if(reading.current===generation.current||marking.current||paging.current||pushLock.current!==null)return;
    queuedPushRefresh.current=null;
    void load(true);
  },[load]);
  useEffect(() => subscribeChatPushRefresh(uid => {
    if(focused.current&&owner.current===uid){
      queuedPushRefresh.current=uid;
      flushPushRefresh();
    }
  }), [flushPushRefresh]);
  useEffect(() => { if (!loading && !refreshing) flushPushRefresh(); }, [loading, refreshing, flushPushRefresh]);
  useFocusEffect(useCallback(() => {
    // Embedded HoopChat owns its own reads. Keep Activity network work and
    // private receipts scoped to the actual Activity tab as well as route focus.
    if(section!=="activity")return;
    focused.current = true; void load();
    let previousAppState=AppState.currentState;
    const foreground = AppState.addEventListener("change", state => {
      const resumed=state==="active"&&previousAppState!=="active";
      previousAppState=state;
      if (!resumed || !owner.current) return;
      queuedPushRefresh.current = owner.current;
      flushPushRefresh();
    });
    return () => { foreground.remove(); focused.current = false; generation.current++; queuedPushRefresh.current=null;owner.current = null;setTotalUnread(null);setFollowOwner(null);setTagAlert(null);setPushPreference(null);setPushMessage("");pushLock.current=null;setPushBusy(false); setRows([]);setCheckPrefMessage(null); marking.current=false;setCommentPreferences({});setCommentPreferenceErrors({});paging.current=false;setBusy(false);setLoadingOlder(false); setQuery(""); setFilter("all"); setLoading(true);setRefreshing(false);setHasMore(false);setFailed(false);setError(""); };
  }, [section,flushPushRefresh, load, setFilter, setQuery, setPushMessage]));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const action = hoopChatAuthAction(event, owner.current, session?.user.id ?? null);
      if (action === "ignore") return;
      setTotalUnread(null);
      generation.current++; queuedPushRefresh.current=null;owner.current = null;setTagAlert(null);setPushPreference(null);setPushMessage("");pushLock.current=null;setPushBusy(false); setRows([]);setCheckPrefMessage(null);setFollowOwner(null); marking.current=false;setCommentPreferences({});setCommentPreferenceErrors({});paging.current=false;setBusy(false);setLoadingOlder(false); setQuery(""); setFilter("all");
      clearTimeout(timer);
      if (action === "clear") {
        setLoading(false); setRefreshing(false); setFailed(true); setError("Sign in to view your alerts.");
        return;
      }
      // Leave the auth callback before querying Supabase again (its session lock is held).
      timer = setTimeout(() => { if (focused.current) void load(); }, 0);
    });
    return () => { clearTimeout(timer); data.subscription.unsubscribe(); };
  }, [load]);
  async function loadOlder() {
    const cursor = rows[rows.length - 1];
    const userId = owner.current;
    if (!cursor || !userId || !hasMore || loading || reading.current === generation.current || paging.current || marking.current || failed || offline || pushLock.current!==null) return;
    const current = generation.current;
    paging.current = true; setLoadingOlder(true); setError("");
    try {
      await requireOnline();
      const older=await withAlertDeadline(async signal=>{
        const scope=await verifiedAlertSession(supabase,signal,userId);
        if(current!==generation.current||owner.current!==userId)throw Error("Account session changed.");
        return readNotifications(supabase,userId,cursor,scope);
      });
      if (current !== generation.current || owner.current !== userId) return;
      const page = appendNotificationPage(rows, older);
      setRows(page.rows);
      setHasMore(page.hasMore);
    } catch (failure) {
      if (current === generation.current) setError(failure instanceof Error ? failure.message : "Older alerts could not load. Try again.");
    } finally {
      if (current === generation.current) { paging.current = false; setLoadingOlder(false); flushPushRefresh(); }
    }
  }
  async function markAll() {
    if (reading.current === generation.current || marking.current || paging.current || failed || offline || !owner.current || pushLock.current!==null) return;
    marking.current = true; setBusy(true); setError("");
    const current = generation.current;
    const userId = owner.current;
    try {
      await requireOnline();
      const result=await withAlertDeadline(async signal=>{
        const scope=await verifiedAlertSession(supabase,signal,userId);
        if(current!==generation.current||owner.current!==userId)throw Error("Account session changed.");
        return markNotificationsRead(supabase,userId,new Date(),undefined,scope);
      });
      if (current === generation.current && owner.current === userId) {
        const updated=new Set(result.ids);
        setRows(previous => previous.map(item => updated.has(item.id) ? { ...item, read_at: item.read_at || result.readAt } : item));
        setTotalUnread(null);
        void refreshUnread(userId,current,true);
      } else {
        publishAlertsBadge(userId);
      }
    } catch (failure) { if (current === generation.current) setError(failure instanceof Error ? failure.message : "Alerts could not be marked as read."); }
    finally { if(current===generation.current){marking.current = false; setBusy(false); flushPushRefresh();} }
  }
  async function openNotice(item: Notice, navigate = true) {
    const path = notificationPath(item,"native",privateNativeGroupNotificationsEnabled);
    if ((navigate && !path) || (!navigate && item.read_at) || reading.current === generation.current || marking.current || paging.current || !owner.current || offline || pushLock.current!==null) return;
    const current = generation.current; const userId = owner.current;
    marking.current = true; setBusy(true); setError("");
    let navigated=false;
    try {
      await requireOnline();
      const result=await withAlertDeadline(async signal=>{
        const scope=await verifiedAlertSession(supabase,signal,userId);
        if(current!==generation.current||owner.current!==userId)throw Error("Account session changed.");
        return item.read_at||(navigate&&item.target_type==="private_group_event")?null:markNotificationsRead(supabase,userId,new Date(),item.id,scope);
      });
      if (result) {
        if (current !== generation.current || owner.current !== userId) { publishAlertsBadge(userId); return; }
        setRows(previous => previous.map(row => result.ids.includes(row.id) ? { ...row, read_at: result.readAt } : row));
        setTotalUnread(null);
        // The destination may blur this screen immediately. Ask the persistent
        // owner-scoped badge for an exact count instead of starting a screen
        // refresh that would be discarded on navigation.
        if(navigate&&path)publishAlertsBadge(userId);
        else void refreshUnread(userId,current,true);
      }
      if (navigate && path && current === generation.current && owner.current === userId) {
        haptic("tab"); router.push(nativeDestination(path) as "/dashboard"); navigated=true;
      }
    } catch (failure) { if (current === generation.current) setError(failure instanceof Error ? failure.message : "Activity could not be opened."); }
    finally { if(current===generation.current){marking.current = false; setBusy(false); if(!navigated)flushPushRefresh();} }
  }
  async function updatePush(enabled:boolean|null,retryDevice=false){
    const uid=owner.current,rev=generation.current;
    if(!pushEnabled||offline||!uid||reading.current===rev||pushLock.current===rev)return;
    pushLock.current=rev;setPushBusy(true);setPushMessage("");
    try{
      const value=await withAlertDeadline(signal=>readChatPushPreference(supabase,uid,enabled,signal));
      if(rev!==generation.current||owner.current!==uid||!focused.current)return;
      setPushPreference(value);
      if (value && chatPushDeviceSettingsAvailable && (enabled===true || retryDevice)) {
        setPushMessage("Preference enabled. Checking device registration…");
        const status=await refreshNativeChatPush(uid,enabled===true,true);
        if(rev!==generation.current||owner.current!==uid||!focused.current)return;
        if(status==="disabled")setPushPreference(false);
        setPushMessage(registrationMessage[status]);
      } else {
        if (enabled===false) void refreshNativeChatPush(uid,false);
        setPushMessage(enabled===null?"Preference checked.":value?"Preference saved. Device registration and provider acceptance are required for delivery.":"Push disabled and registered devices revoked.");
      }
    }catch{if(rev===generation.current&&owner.current===uid){setPushPreference(null);setPushMessage("Push preference could not be verified.");}}
    finally{
      if(pushLock.current===rev){pushLock.current=null;if(rev===generation.current){setPushBusy(false);flushPushRefresh();}}
    }
  }
  async function updateCheckAlerts(enabled:boolean){
    const uid=owner.current,rev=generation.current;
    if(!checkAlertsEnabled||offline||!uid||reading.current===rev||pushLock.current!==null||marking.current||paging.current)return;
    pushLock.current=rev;setPushBusy(true);setCheckPrefMessage(null);
    try{
      await withAlertDeadline(signal=>setFeedCheckAlertConsent(supabase,uid,enabled,signal));
      if(rev!==generation.current||owner.current!==uid||!focused.current)return;
      setCheckPrefMessage("saved");
      if(!enabled){setRows(previous=>previous.filter(n=>n.notification_type!=="feed_post_check"));setTotalUnread(null);publishAlertsBadge(uid);void refreshUnread(uid,rev);}
    }catch{if(rev===generation.current&&owner.current===uid)setCheckPrefMessage("unavailable");}
    finally{if(pushLock.current===rev){pushLock.current=null;if(rev===generation.current){setPushBusy(false);flushPushRefresh();}}}
  }
  async function updateCommentPreference(kind:FeedCommentAlertKind,enabled:boolean|null){
    const uid=owner.current,rev=generation.current;
    if(!commentAlertsEnabled||offline||!uid||!focused.current||reading.current===rev||pushLock.current!==null||marking.current||paging.current)return;
    pushLock.current=rev;setPushBusy(true);setCommentPreferenceErrors(p=>({...p,[kind]:false}));
    try{
      const value=await withAlertDeadline(signal=>updateFeedCommentAlertConsent(supabase,uid,kind,enabled,signal));
      if(rev!==generation.current||owner.current!==uid||!focused.current)return;
      setCommentPreferences(p=>({...p,[kind]:value}));
      if(value===false){setRows(p=>p.filter(n=>feedCommentNoticeKind(n)!==kind));setTotalUnread(null);publishAlertsBadge(uid);void refreshUnread(uid,rev);}
    }catch{if(rev===generation.current&&owner.current===uid&&focused.current){setCommentPreferences(p=>({...p,[kind]:undefined}));setCommentPreferenceErrors(p=>({...p,[kind]:true}));}}
    finally{if(pushLock.current===rev){pushLock.current=null;if(rev===generation.current){setPushBusy(false);flushPushRefresh();}}}
  }
  const items = offline ? NO_NOTICES : rows;
  const hasFilters = filter !== "all" || Boolean(query.trim());
  const unreadCount=offline?0:(totalUnread??items.filter(item=>!item.read_at).length);
  const visibleItems = useMemo(() => items.filter(item => noticeMatches(item, filter) && noticeSearchMatches({...item,...(item.notification_type==="feed_post_check"?feedCheckAlertCopy(language):feedCommentNoticeCopy(language,item))}, query)), [items, filter, query,language]);
  const handleNotice=useRef(openNotice);
  useLayoutEffect(()=>{handleNotice.current=openNotice;},[openNotice]);
  const dispatchNotice=useCallback((item:Notice,navigate?:boolean)=>void handleNotice.current(item,navigate),[]);
  const renderNotice=useCallback(({item}:{item:Notice})=><NoticeRow item={item} language={language} busy={busy || refreshing} loadingOlder={loadingOlder} offline={offline} onOpen={dispatchNotice}/>,
    [language,busy,refreshing,loadingOlder,offline,dispatchNotice]);
  function prefetchOlder() {
    const cursor=rows.at(-1);
    const uid=owner.current;
    // Don't scan more of an inbox just because a local filter has few matches.
    if(!focused.current||!uid||section!=="activity"||filter!=="all"||query.trim()||!cursor||!hasMore||loading||busy||paging.current||marking.current||failed||offline||pushLock.current!==null)return;
    const key=JSON.stringify([generation.current,uid,cursor.id]);
    if(autoPage.current===key)return;
    autoPage.current=key;
    void loadOlder();
  }
  const canMarkAll = !loading && !refreshing && !loadingOlder && !busy && !failed && !offline && (hasMore || unreadCount>0);
  return <SafeAreaView edges={["left","right"]} style={{ flex: 1, backgroundColor: theme.background, direction }}>
    <OrangeIdentityHeader includeTopInset onBack={() => router.canGoBack() ? router.back() : router.replace("/dashboard")} />
    <View style={{marginTop:4,paddingHorizontal:16,paddingTop:14,gap:8}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:10}}><View style={{width:3,height:29,borderRadius:2,backgroundColor:theme.accent}}/><View style={{flex:1}}><BrandHeading accessibilityRole="header" size="hero">{ft("Alerts")}</BrandHeading><Text style={{color:theme.muted,fontSize:12}}>{ft("Your conversations and activity")}</Text></View></View>
      <View accessibilityRole="tablist" style={{ flexDirection: "row", flexWrap:"wrap", gap: 7 }}>
        {([
          { id: "activity", label: "Activity" },
          { id: "chat", label: "HoopChat" },
          { id: "requests", label: "Requests" },
        ] as const).map(tab => <Pressable key={tab.id}
          accessibilityRole="tab" accessibilityLabel={tabText(tab.id)}
          accessibilityState={{ selected: section === tab.id }} aria-selected={section === tab.id}
          onPress={() => { haptic("tab"); setSection(tab.id); router.setParams({ tab: tab.id }); }}
          style={({pressed}) => ({
            minHeight: 44, flexGrow:1, flexBasis:75, minWidth:0, paddingHorizontal:6, paddingVertical:4, alignItems: "center", justifyContent: "center",
            borderBottomWidth:2, borderBottomColor:section===tab.id?theme.accent:"transparent",
            opacity: pressed ? .8 : 1,
          })}>
          <Text style={{ color: section===tab.id?theme.foreground:theme.muted,
            fontSize: 13, fontWeight: "800",textAlign:"center",flexShrink:1 }}>{tabText(tab.id)}</Text>
        </Pressable>)}
      </View>
    </View>
    {section !== "activity"
      ? <MessagesScreen embedded mode={section === "chat" ? "conversations" : "requests"} />
      : <FlashList style={{flex:1}} ListHeaderComponent={<View style={{ gap: 8, paddingBottom: 9 }}>
      {nativeFollowPrivacyEnabled&&followOwner?<FollowRequestsSection key={followOwner} owner={followOwner} refresh={followRefresh}/>:null}
      <View testID="alerts-activity-board" style={{flexDirection:"row",alignItems:"center",gap:stackActivityAction?7:10,flexWrap:stackActivityAction?"wrap":"nowrap",borderBottomWidth:1,borderBottomColor:theme.border,paddingVertical:7}}>
        <View accessible={false} importantForAccessibility="no-hide-descendants" style={{minWidth:49,minHeight:48,paddingHorizontal:5,justifyContent:"center",alignItems:"center",borderBottomWidth:2,borderBottomColor:theme.accent}}>
          <Ionicons accessible={false} name="notifications-outline" size={22} color={theme.accentText}/>
        </View>
        <Text accessibilityLiveRegion="polite" style={{color:theme.foreground,...theme.type.body,flex:stackActivityAction?undefined:1,flexGrow:1,flexBasis:stackActivityAction?"70%":undefined,minWidth:0,minHeight:24,fontWeight:"700"}}>{loading ? copy.checking : failed ? settingsAlertText(language,"alertsUnavailable") : `${totalUnread===null||offline?`${loadedAlertLabel(language)} · `:""}${copy.unread}: ${count(unreadCount)} · ${loadedAlertLabel(language)}: ${count(items.length)}`}</Text>
        <Pressable accessibilityRole="button" disabled={!canMarkAll} accessibilityState={{disabled:!canMarkAll}} onPress={()=>void markAll()} style={{minHeight:44,minWidth:44,maxWidth:stackActivityAction?"100%":"35%",flexBasis:stackActivityAction?"100%":undefined,justifyContent:"center",paddingHorizontal:6}}><Text style={{color:canMarkAll?theme.accentText:theme.muted,fontSize:12,fontWeight:"700",textAlign:"center"}}>{busy?ft("Loading…"):ft("Mark all as read")}</Text></Pressable>
      </View>
      {identityTagsEnabled&&mentionLookupEnabled&&!loading&&!failed&&!offline&&tagAlert&&tagAlert.count>0?<View style={{gap:6,borderWidth:1,borderColor:theme.border,borderRadius:12,padding:10}}><Text style={{color:theme.foreground,fontWeight:"800"}}>HoopFeed tag and collaboration requests</Text><Text style={{color:theme.muted}}>{tagAlert.count} pending {tagAlert.count===1?"request":"requests"} in the loaded list. Review them before accepting.</Text><Button secondary onPress={()=>{if(focused.current&&tagAlert.owner===owner.current)router.push({pathname:"/feed",params:{tags:"requests"}});}}>Review requests</Button></View>:null}
      {checkAlertsEnabled&&!loading&&!failed&&!offline?<View style={{gap:6}}><Text style={{color:theme.foreground,fontWeight:"700"}}>{checkWords.label}</Text><Button secondary disabled={pushBusy||refreshing} onPress={()=>void updateCheckAlerts(true)}>{checkWords.allow}</Button><Button secondary disabled={pushBusy||refreshing} onPress={()=>void updateCheckAlerts(false)}>{checkWords.disable}</Button>{checkPrefMessage?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{checkWords[checkPrefMessage]}</Text>:null}</View>:null}
      {commentAlertsEnabled&&!loading&&!failed&&!offline?FEED_COMMENT_ALERT_KINDS.map(kind=>{const words=feedCommentAlertCopy(language,kind),value=commentPreferences[kind];return <View key={kind} style={{gap:6}}><Text style={{color:theme.foreground,fontWeight:"700"}}>{words.label}</Text><Button secondary disabled={pushBusy||refreshing||busy||loadingOlder} onPress={()=>void updateCommentPreference(kind,null)}>{words.check}</Button><Button secondary disabled={pushBusy||refreshing||busy||loadingOlder} onPress={()=>void updateCommentPreference(kind,true)}>{words.allow}</Button><Button secondary disabled={pushBusy||refreshing||busy||loadingOlder} onPress={()=>void updateCommentPreference(kind,false)}>{words.disable}</Button>{commentPreferenceErrors[kind]?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{words.unavailable}</Text>:value!==undefined?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{value?words.enabled:words.disabled}</Text>:null}</View>;}):null}
      {pushEnabled&&!loading&&!failed&&!offline?<View style={{gap:6}}><Pressable accessibilityRole="button" accessibilityState={{expanded:pushSettingsOpen}} onPress={()=>setPushSettingsOpen(v=>!v)} style={{minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}><Text style={{color:theme.foreground,fontWeight:"700",flex:1}}>Private HoopChat push preference</Text><Ionicons name={pushSettingsOpen?"chevron-up":"chevron-down"} size={18} color={theme.muted}/></Pressable>{pushSettingsOpen?<><Text style={{color:theme.muted}}>Generic alerts only. Message content stays in HoopChat. Device registration and provider acceptance are required.</Text><Button secondary disabled={pushBusy || refreshing} onPress={()=>void updatePush(pushPreference===null?null:!pushPreference)}>{pushPreference===null?"Check push preference":pushPreference?"Disable chat push":"Allow chat push"}</Button>{chatPushDeviceSettingsAvailable&&pushPreference===true?<Button secondary disabled={pushBusy || refreshing} onPress={()=>void updatePush(null,true)}>Retry device registration</Button>:null}{chatPushDeviceSettingsAvailable&&pushPreference===true?<Button secondary onPress={()=>void Linking.openSettings().catch(()=>setPushMessage("Couldn’t open device settings. Open Settings and select HoopCheck."))}>Open device notification settings</Button>:null}{pushMessage?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{pushMessage}</Text>:null}</>:null}</View>:null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{ALERT_FILTERS.map(([value]) => <Pressable key={value} accessibilityRole="button" aria-pressed={filter === value} accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={{ minHeight: 44, minWidth: 44, maxWidth: "100%", alignItems: "center", justifyContent: "center", paddingHorizontal: 9, borderBottomWidth:filter===value?2:1,borderBottomColor:filter===value?theme.accent:theme.border, backgroundColor:filter===value?theme.accentSurface:"transparent" }}><Text style={{ color: filter === value ? theme.accentText : theme.foreground, fontSize: 12, textAlign: "center" }}>{copy[value]}</Text></Pressable>)}</View>
      <View style={{flexDirection:"row",alignItems:"center",gap:8,borderBottomWidth:1,borderBottomColor:theme.border,paddingHorizontal:10}}>
        <Ionicons name="search-outline" size={18} color={theme.muted}/>
        <TextInput keyboardAppearance={theme.dark?"dark":"light"} accessibilityLabel={ft("Search loaded alerts")} placeholder={ft("Search loaded alerts")} placeholderTextColor={theme.muted} value={query} onChangeText={setQuery} autoCorrect={false} autoCapitalize="none" maxLength={160} returnKeyType="search" style={{flex:1,minWidth:0,minHeight:44,color:theme.foreground,fontSize:14,textAlign:direction==="rtl"?"right":"left"}}/>
        {query.length > 0 ? <Pressable accessibilityRole="button" accessibilityLabel={ft("Clear")} onPress={()=>setQuery("")} style={{minHeight:44,minWidth:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="close-circle-outline" size={19} color={theme.muted}/></Pressable> : null}
      </View>
      {query.trim() ? <Text accessibilityLiveRegion="polite" style={{color:theme.muted,fontSize:12}}>{loadedAlertLabel(language)}: {count(visibleItems.length)}{hasMore ? ` · ${copy.searchOlder}` : ""}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={{ color: theme.muted }}>{error}</Text> : null}
    </View>} data={visibleItems} keyboardShouldPersistTaps="handled" keyExtractor={noticeKey} ItemSeparatorComponent={NoticeSeparator} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 5, paddingBottom: 20 }} ListFooterComponent={hasMore && !offline && !failed ? <View style={{ paddingVertical: 12, gap: 6 }}><Button secondary disabled={loadingOlder || loading || refreshing || busy} onPress={() => void loadOlder()}>{loadingOlder ? copy.loadingOlder : copy.loadOlder}</Button>{error ? <Text accessibilityRole="alert" style={{color:theme.muted}}>{error}</Text> : null}</View> : null} refreshControl={<RefreshControl refreshing={loading || refreshing} onRefresh={() => {setFollowRefresh(v=>v+1);void load(true);}} />} renderItem={renderNotice} onEndReached={prefetchOlder} onEndReachedThreshold={0.6} ListEmptyComponent={loading ? <ContentLoadingPlaceholder variant="inbox" label={copy.checking} /> : <View style={{ gap: 12, padding:20,alignItems:"flex-start",borderBottomWidth:1,borderBottomColor:theme.border }}>{!offline && !failed && !hasFilters && !hasMore ? <BrandMoment kind="empty" /> : <Ionicons name="notifications-outline" size={30} color={theme.accentText}/>}<Text style={{ color: theme.foreground,...theme.type.section }}>{offline ? settingsAlertText(language,"alertsOffline") : failed ? settingsAlertText(language,"alertsUnavailable") : hasFilters ? (hasMore ? `${copy.noMatches}. ${copy.searchOlder}` : query.trim() ? copy.noMatches : copy.noCategory) : copy.noAlerts}</Text>{!offline && (failed ? <Button secondary onPress={() => void load()}>{copy.retry}</Button> :
      hasFilters ? <Button secondary onPress={() => { setQuery(""); setFilter("all"); }}>{ft("Clear filters")}</Button> :
      rows.length === 0 && <Button secondary onPress={() => router.push("/teams")}>{language==="en"?"Find teams":ft("Teams")}</Button>)}</View>} />}
  </SafeAreaView>;
}
