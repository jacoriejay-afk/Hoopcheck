import { useEditorialType } from "../src/editorialType";
import { useChatAppearance } from "../src/native/useChatAppearance";
import { chatAppearanceColors, chatPalettes } from "../src/native/chatAppearance";
import { ProfileAvatar } from "../components/ProfileAvatar";
import { BrandHeading } from "../components/BrandHeading";
import { nativeDirection } from "../src/native/languageCopy";
import { orangeIdentity } from "../components/OrangeIdentityHeader";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {chatControls} from "../../../lib/mobile-copy/chat-controls-copy";
import {groupAccessText} from "../../../lib/mobile-copy/group-access-copy";
import {composerText} from "../../../lib/mobile-copy/feed-composer-copy";
import { useHaptics } from "../src/native/haptics";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { randomUUID } from "expo-crypto";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import {parseChatThread,readLinkedChatThread} from "../src/native/hoopChatLink";
import {readChatInbox,chatInboxBatches,CHAT_INBOX_MAX_PAGES} from "../src/native/hoopChatInbox";
import {readServerInbox,readAllUnread,type InboxCursor} from "../src/native/hoopChatServerInbox";
import { Button } from "../src/primitives";
import {PlayerReferencePanel} from "../components/PlayerReferencePanel";
import { ConversationSafety } from "../components/ConversationSafety";
import { readWithDeadline } from "../src/native/readDeadline";
import { ChatMessageEnter, ChatTypingBasketball, useConfirmedMessageMotion } from "../components/chat/ChatMotion";
import { HoopCheckLoading } from "../components/HoopCheckLoading";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { requireOnline, useNetwork } from "../src/native/network";
import {createChatRefreshCoordinator} from "../src/native/hoopChatRefresh";
import { hoopChatAuthAction, withHoopChatDeadline } from "../src/native/hoopChatLoad";
import { appendConversationPage, CHAT_HISTORY_PAGE_SIZE, matchesConversationSearch, readConversationPage, refreshConversationPage, type ContactMessage } from "../src/native/hoopChatHistory";
import {nativeChatOutbox} from "../src/native/hoopChatOutbox";
import {chatDeliveryMessage} from "../src/native/hoopChatOutboxCore";
import { prepareConversationMessage, sendConversationMessage } from "../src/native/hoopChatSend";
import { quoteConversationMessage } from "../src/native/hoopChatQuote";
import { makeReplyTarget, scopedReplyTarget, type ReplyTarget } from "../src/native/hoopChatReply";
import { markServerChatRead, readPagedChatCounts } from "../src/native/hoopChatReadSync";
const durableDelivery=process.env.EXPO_PUBLIC_HOOPCHECK_CHAT_DURABLE_DELIVERY_ENABLED==="true";
const structuredReplies=process.env.EXPO_PUBLIC_HOOPCHECK_STRUCTURED_REPLIES_ENABLED==="true";
const serverInboxEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_SERVER_INBOX_ENABLED==="true";
const syncReadMarkers=serverInboxEnabled||process.env.EXPO_PUBLIC_HOOPCHECK_CHAT_READ_SYNC_ENABLED==="true";
import { useNativeDraft,useNativeForwardDraft } from "../src/native/drafts";
import {forwardDestinations,readForwardDraft,type ForwardSelection} from "../src/native/hoopChatForward";
import {createTypingController,parseTypingPayload,buildTypingPayload,TYPING_EVENT,type TypingController} from "../src/native/hoopChatTyping";
import {hoopChatAttachmentsEnabled,prepareAttachmentMessage,sendAttachmentMessage,attachmentLabel} from "../src/native/hoopChatAttachments";
import {MessageImageAttachment} from "../components/chat/AttachmentImagePreview";
import {hoopChatVoiceEnabled} from "../src/native/hoopChatVoice";
import {VoiceMessageControls,VoicePlaybackButton} from "../components/chat/VoiceMessageControls";
import * as ImagePicker from "expo-image-picker";
const typingEnabled=process.env.EXPO_PUBLIC_HOOPCHAT_TYPING_ENABLED==="true";

type ContactRequest = {
  id: string; requester_id: string; player_id: string; message: string | null;
  status: string; created_at: string;
};
type ContactName = { id: string; display_name: string | null; username: string | null };
const EMPTY_THREAD_MESSAGES: ContactMessage[] = [];
async function verifiedChatBearer(uid:string){
  const session=await readWithDeadline(()=>supabase.auth.getSession());
  if(session.error||!session.data.session||session.data.session.user.id!==uid)throw Error("Verify your account again.");
  return "Bearer "+session.data.session.access_token;
}
async function verifyChatPeer(uid:string,peer:string,signal:AbortSignal){
  const header=await verifiedChatBearer(uid);
  if(signal.aborted)throw Error("Conversation check expired.");
  const result=await supabase.from("user_blocks").select("blocked_id").eq("blocker_id",uid).eq("blocked_id",peer).setHeader("Authorization",header).abortSignal(signal).maybeSingle();
  if(result.error||result.data||signal.aborted)throw Error("Conversation unavailable. Check blocked accounts in Settings.");
  return header;
}

export default function MessagesScreen({ embedded = false, mode = "all" }: { embedded?: boolean; mode?: "all" | "conversations" | "requests" } = {}) {
  const {language}=useNativeLanguage(),copy=chatControls(language);
  const type=useEditorialType();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const theme = useEntryTheme();
  const haptic = useHaptics();
  const router = useRouter();
  const params=useLocalSearchParams<{thread?:string|string[];conversation?:string|string[]}>();
  const threadHint=embedded||params.thread!==undefined&&params.conversation!==undefined?null:parseChatThread(params.conversation??params.thread);
  const consumedLink=useRef<string|null>(null);
  const linkedDestination=useRef<{id:string;owner:string}|null>(null);
  const { offline } = useNetwork();
  const [userId, setUserId] = useState("");
  const [requests, setRequests] = useState<ContactRequest[]>([]);
  const inboxPages=useRef(1);
  const [appliedServerQuery,setAppliedServerQuery]=useState("");
  const serverQuery=useRef(""),cursorStack=useRef<(InboxCursor|null)[]>([null]);
  const [nextCursor,setNextCursor]=useState<InboxCursor|null>(null),[serverPage,setServerPage]=useState(1),[allUnread,setAllUnread]=useState<number|null>(null);
  const [inboxMore,setInboxMore]=useState(false),[inboxLimit,setInboxLimit]=useState(false);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [serverUnread, setServerUnread] = useState<{owner:string;counts:Map<string,number>} | null>(null);
  const [contacts, setContacts] = useState<Record<string,ContactName>>({});
  const [selectedId, setSelectedId] = useState("");
  const [openedId, setOpenedId] = useState("");
  const [openedMode, setOpenedMode] = useState(mode);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  // React state updates are not synchronous; prevent duplicate mutations before the next render.
  const mutationLocked = useRef(false);
  const pendingMessages = useRef(new Map<string, Omit<ContactMessage, "created_at">>());
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [replyTarget,setReplyTarget]=useState<ReplyTarget|null>(null);
  const [forwardSelection,setForwardSelection]=useState<ForwardSelection|null>(null);
  const writeForwardDraft=useNativeForwardDraft();
  const [threadPage, setThreadPage] = useState<{scope:string;rows:ContactMessage[];hasMore:boolean}|null>(null);
  const [threadError,setThreadError] = useState<{scope:string;message:string}|null>(null);
  const [peerTyping,setPeerTyping]=useState(false);
  const typingRef=useRef<TypingController|null>(null);
  const channelRef=useRef<{send:(message:{type:"broadcast";event:string;payload:unknown})=>Promise<unknown>}|null>(null);
  const [historyBusy,setHistoryBusy] = useState(false);
  const historyRequest = useRef(0);
  const historyPaging = useRef(false);
  const generation = useRef(0);
  const authIdentity = useRef<string | null>(null);
  const focused = useRef(false);
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const inboxLoading=useRef(false);
  const load = useCallback(async (background=false) => {
    if(background&&(mutationLocked.current||inboxLoading.current))return;
    const revision = ++generation.current;
    inboxLoading.current=true;
    if(!background){setLoading(true); setError("");}
    try {
      // Auth and request fetches can stall independently. Only the winning,
      // still-current generation is allowed to update the message screen.
      const result = await withHoopChatDeadline(async signal => {
        await requireOnline();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) throw new Error("Sign in to view your messages.");
        const header=await verifiedChatBearer(user.id);
        const blocked=await supabase.from("user_blocks").select("blocked_id").eq("blocker_id",user.id).limit(501).setHeader("Authorization",header).abortSignal(signal);
        if(blocked.error||!Array.isArray(blocked.data)||blocked.data.length>500)throw Error("Blocked accounts could not be verified.");
        const blockedIds=new Set(blocked.data.map(row=>row.blocked_id));
        const inbox=serverInboxEnabled?await readServerInbox(supabase,user.id,header,signal,serverQuery.current,mode,cursorStack.current.at(-1)??null,blockedIds):{...(await readChatInbox(supabase,user.id,header,signal,inboxPages.current,blockedIds)),next:null};
        const rows=inbox.rows;
        const linkKey=threadHint?user.id+":"+threadHint:null;
        if(threadHint&&linkKey!==consumedLink.current){
          const linked=await readLinkedChatThread(supabase,user.id,threadHint,blockedIds,header,signal);
          const index=rows.findIndex(row=>row.id===threadHint);
          if(index>=0)rows.splice(index,1);
          if(linked)rows.unshift(linked);
        }
        const accepted = rows.filter(item => item.status === "accepted").map(item => item.id);
        const peerIds = [...new Set(rows.map(item => item.requester_id === user.id ? item.player_id : item.requester_id))];
        const [historyPages,peoplePages,unread,accountUnread] = await Promise.all([
          Promise.all(chatInboxBatches(accepted).map(ids=>supabase.from("player_contact_messages").select("id,request_id,sender_id,body,created_at").in("request_id",ids).order("created_at",{ascending:false}).limit(500).setHeader("Authorization",header).abortSignal(signal))),
          Promise.all(chatInboxBatches(peerIds).map(ids=>supabase.from("profiles").select("id,display_name,username").in("id",ids).setHeader("Authorization",header).abortSignal(signal))),
          syncReadMarkers ? readPagedChatCounts(supabase,rows.map(row=>row.id),{bearer:header,signal}).catch(()=>null):null,
          serverInboxEnabled?readAllUnread(supabase,header,signal).catch(()=>null):null,
        ]);
        if(historyPages.some(result=>result.error)||peoplePages.some(result=>result.error)||signal.aborted)throw Error("Conversation previews unavailable.");
        const latest=await supabase.auth.getSession();
        if(signal.aborted||latest.error||latest.data.session?.user.id!==user.id||"Bearer "+latest.data.session.access_token!==header)throw Error("Account changed.");
        return {userId:user.id,rows,messages:historyPages.flatMap(result=>(result.data||[]) as ContactMessage[]),contacts:peoplePages.flatMap(result=>(result.data||[]) as ContactName[]),unread,hasMore:inbox.hasMore,atLimit:inbox.atLimit,next:inbox.next,accountUnread};
      });
      if (revision !== generation.current) return;
      authIdentity.current = result.userId;setInboxMore(result.hasMore);setInboxLimit(result.atLimit);setNextCursor(result.next);setServerPage(cursorStack.current.length);setAllUnread(result.accountUnread);
      setUserId(result.userId); setRequests(result.rows); setMessages(result.messages);
      setServerUnread(result.unread ? { owner:result.userId, counts:result.unread } : null);
      setContacts(Object.fromEntries(result.contacts.map(person => [person.id, person])));
      const linkKey=threadHint?result.userId+":"+threadHint:null;
      if(linkKey&&consumedLink.current!==linkKey){
        consumedLink.current=linkKey;
        const linked=result.rows.find(row=>row.id===threadHint&&row.status==="accepted");
        linkedDestination.current=linked?{id:linked.id,owner:result.userId}:null;
        setSelectedId(linked?.id||"");setOpenedId(linked?.id||"");setOpenedMode(mode);
        if(!linked)setError("Conversation unavailable.");
      }else setSelectedId(current => result.rows.some(item => item.id === current) ? current : (result.rows[0]?.id || ""));
    } catch (failure) {
      if (revision === generation.current) { setRequests([]);setMessages([]);setContacts({});setOpenedId("");setThreadPage(null);setServerUnread(null);setAllUnread(null);setNextCursor(null);setError(failure instanceof Error ? failure.message : "Unable to load messages."); }
    } finally {
      if (revision === generation.current) {inboxLoading.current=false;setLoading(false);}
    }
  }, [threadHint,mode]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    void load();
    return () => {
      focused.current = false;consumedLink.current=null;linkedDestination.current=null;
      if (reloadTimer.current !== null) clearTimeout(reloadTimer.current);
      reloadTimer.current = null;
      generation.current++;inboxLoading.current=false;
      setServerUnread(null);inboxPages.current=1;setInboxMore(false);setInboxLimit(false);serverQuery.current="";setAppliedServerQuery("");cursorStack.current=[null];setNextCursor(null);setServerPage(1);setAllUnread(null);
      setRequests([]); setMessages([]); setContacts({}); setUserId(""); setSelectedId(""); setOpenedId(""); setSearch(""); setReplyTarget(null); setForwardSelection(null); setThreadPage(null); setThreadError(null); historyRequest.current++; historyPaging.current=false; setHistoryBusy(false);
    };
  }, [load]));

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUserId = session?.user.id ?? null;
      const action = hoopChatAuthAction(event, authIdentity.current, nextUserId);
      if (action === "ignore") return;
      if (reloadTimer.current !== null) clearTimeout(reloadTimer.current);
      reloadTimer.current = null;
      generation.current++;inboxLoading.current=false;
      setServerUnread(null);
      authIdentity.current = nextUserId;consumedLink.current=null;linkedDestination.current=null;inboxPages.current=1;setInboxMore(false);setInboxLimit(false);serverQuery.current="";setAppliedServerQuery("");cursorStack.current=[null];setNextCursor(null);setServerPage(1);setAllUnread(null);
      pendingMessages.current.clear();
      setRequests([]); setMessages([]); setContacts({}); setUserId(""); setSelectedId(""); setOpenedId(""); setSearch(""); setReplyTarget(null); setForwardSelection(null); setThreadPage(null); setThreadError(null); historyRequest.current++; historyPaging.current=false; setHistoryBusy(false);
      if (action === "clear") {
        setLoading(false);
        setError("Sign in to view your messages.");
      } else {
        setError("");
        if (focused.current) {
          setLoading(true);
          // Never start a Supabase request synchronously from its Auth callback.
          reloadTimer.current = setTimeout(() => {
            reloadTimer.current = null;
            if (focused.current && authIdentity.current === nextUserId) void load();
          }, 0);
        } else {
          setLoading(false);
        }
      }
    });
    return () => {
      data.subscription.unsubscribe();
      if (reloadTimer.current !== null) clearTimeout(reloadTimer.current);
    };
  }, [load]);

  const peerId=(request:ContactRequest)=>request.requester_id===userId?request.player_id:request.requester_id;
  const name=(request:ContactRequest)=>{
    const peer=contacts[peerId(request)];
    return peer?.display_name?.trim() || (peer?.username ? "@"+peer.username : "HoopCheck member");
  };
  const sorted=useMemo(()=>requests.slice().sort((a,b)=>
    (messages.find(item=>item.request_id===b.id)?.created_at||b.created_at)
      .localeCompare(messages.find(item=>item.request_id===a.id)?.created_at||a.created_at)),[requests,messages]);
  // The full /messages route still shows all threads. Alerts only narrows
  // existing owner-scoped records; it does not alter authorization.
  const visibleThreads = sorted.filter(row => mode === "all"
    || (mode === "conversations" && row.status === "accepted")
    || (mode === "requests" && row.status === "pending"));
  const selected = visibleThreads.find(item => item.id === selectedId) || visibleThreads[0];
  const opened = Boolean(selected && selected.id === openedId && openedMode === mode);
  useEffect(() => { setOpenedId(""); setSearch(""); setForwardSelection(null); }, [mode]);
  // Drafts stay in the existing bounded, in-memory, account-partitioned provider.
  // A closed or nonaccepted thread cannot read or write its draft.
  const draftThread = opened && selected?.status === "accepted" ? selected.id : "";
  const [draft, setDraft] = useNativeDraft(`contact:chat:${draftThread}`, draftThread ? userId : undefined);
  const selectedRequestId = selected?.id;
  const threadScope = userId && opened && selected?.status==="accepted" && !offline ? JSON.stringify([userId,selected.id,mode]) : "";
  const currentPage=!loading && threadScope && threadPage?.scope===threadScope ? threadPage : null;
  const currentThreadError=threadScope && threadError?.scope===threadScope ? threadError.message : "";
  const verifiedThreadRows = currentPage?.rows ?? EMPTY_THREAD_MESSAGES;
  const latestIncoming = verifiedThreadRows.find(row=>row.request_id===selectedRequestId&&row.sender_id!==userId);
  const syncedCounts = serverUnread?.owner===userId ? serverUnread.counts : null;
  const history=verifiedThreadRows.slice().reverse();
  const replyId=structuredReplies?scopedReplyTarget(threadScope,replyTarget,verifiedThreadRows):undefined;
  const motionActive=Boolean(threadScope && currentPage);
  const threadLook=useChatAppearance(userId,opened&&selected?.status==="accepted"?selected.id:null);
  const [appearancePanel,setAppearancePanel]=useState<string|null>(null);
  const lookOpen=Boolean(threadScope&&appearancePanel===threadScope);
  useEffect(()=>{setAppearancePanel(null);},[threadScope]);
  const palette=chatAppearanceColors(threadLook.appearance.palette,theme.dark);
  const scrollRef=useRef<ScrollView>(null);
  const positionedThread=useRef("");
  useEffect(()=>{
    if(!threadScope){positionedThread.current="";return;}
    if(!currentPage||positionedThread.current===threadScope)return;
    positionedThread.current=threadScope;
    const frame=requestAnimationFrame(()=>scrollRef.current?.scrollToEnd({animated:false}));
    return()=>cancelAnimationFrame(frame);
  },[threadScope,currentPage]);

  const freshIds=useConfirmedMessageMotion(`${userId}:${openedId}:${mode}`,verifiedThreadRows,motionActive,selectedRequestId);
  const matchingThreads=visibleThreads.filter(row=>serverInboxEnabled||matchesConversationSearch(search,name(row),contacts[peerId(row)]?.username));
  function navigateInbox(direction:"search"|"next"|"previous"|"first"){
    if(!serverInboxEnabled||loading||offline||sending||mutationLocked.current)return;
    if(direction==="next"){if(!nextCursor)return;cursorStack.current.push(nextCursor);}
    else if(direction==="previous"){if(cursorStack.current.length<=1)return;cursorStack.current.pop();}
    else {cursorStack.current=[null];serverQuery.current=direction==="search"?search.trim().slice(0,80):"";setAppliedServerQuery(serverQuery.current);if(direction==="first")setSearch("");}
    setOpenedId("");setReplyTarget(null);setForwardSelection(null);setNextCursor(null);void load();
  }
  const loadThread=useCallback(async (scope:string,requestId:string,viewerId:string,older?:ContactMessage,refresh=false) => {
    if (historyPaging.current || !scope || !focused.current) return;
    const revision=++historyRequest.current;
    const accountRevision=generation.current;
    historyPaging.current=true;
    if (!refresh) setHistoryBusy(true);
    setThreadError(null);
    const active=()=>revision===historyRequest.current && accountRevision===generation.current && focused.current && authIdentity.current===viewerId;
    try {
      const rows=await withHoopChatDeadline(async signal=>{
        await requireOnline();
        const {data:{user},error:authError}=await supabase.auth.getUser();
        if (authError || user?.id!==viewerId || !active()) throw Error("Your session changed.");
        const header=await verifiedChatBearer(viewerId);
        const target=await supabase.from("player_contact_requests").select("requester_id,player_id,status").eq("id",requestId).setHeader("Authorization",header).abortSignal(signal).maybeSingle();
        if(target.error||target.data?.status!=="accepted"||![target.data.requester_id,target.data.player_id].includes(viewerId))throw Error("Conversation unavailable.");
        const verifiedHeader=await verifyChatPeer(viewerId,target.data.requester_id===viewerId?target.data.player_id:target.data.requester_id,signal);
        const linked=linkedDestination.current;
        if(linked?.id===requestId&&(linked.owner!==viewerId||!await readLinkedChatThread(supabase,viewerId,requestId,new Set(),verifiedHeader,signal)))throw Error("Conversation unavailable.");
        if(!active())throw Error("Your session changed.");
        const page=await readConversationPage(supabase,requestId,signal,older,verifiedHeader,structuredReplies,hoopChatAttachmentsEnabled);
        const latest=await supabase.auth.getSession();
        if(signal.aborted||!active()||latest.error||latest.data.session?.user.id!==viewerId||"Bearer "+latest.data.session.access_token!==verifiedHeader)throw Error("Your session changed.");
        return page;
      });
      if (!active()) return;
      setThreadPage(previous => {
        const hasMore = rows.length === CHAT_HISTORY_PAGE_SIZE;
        if (previous?.scope !== scope) return { scope, rows, hasMore };
        if (older) return { scope, rows: appendConversationPage(previous.rows, rows), hasMore };
        if (!refresh) return { scope, rows, hasMore };
        const latest = refreshConversationPage(previous.rows, rows);
        return { scope, rows: latest, hasMore: latest.length > rows.length ? previous.hasMore : hasMore };
      });
    } catch (failure) {
      if(active()){setThreadPage(null);setThreadError({scope,message:failure instanceof Error?failure.message:"Conversation history could not load."});}
    } finally {
      if (revision===historyRequest.current){historyPaging.current=false;setHistoryBusy(false);}
    }
  },[]);
  useEffect(()=>{
    historyRequest.current++;historyPaging.current=false;setHistoryBusy(false);setThreadError(null);
    if (!threadScope || !selectedRequestId){setThreadPage(null);return;}
    if (!loading) void loadThread(threadScope,selectedRequestId,userId);
    return ()=>{historyRequest.current++;historyPaging.current=false;};
  },[threadScope,selectedRequestId,userId,loading,loadThread]);

  useEffect(() => {
    if (!userId||offline) return;
    let alive=true;
    const active=()=>alive&&focused.current&&authIdentity.current===userId&&(AppState.currentState==="active"||AppState.currentState===null);
    const queue=createChatRefreshCoordinator(active,()=>mutationLocked.current||inboxLoading.current,()=>{
      void load(true).then(()=>{if(active()&&!mutationLocked.current&&threadScope&&selectedRequestId)void loadThread(threadScope,selectedRequestId,userId,undefined,true);});
    });
    let channel=threadScope&&selectedRequestId?supabase.channel(`native-hoopchat:${selectedRequestId}`)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"player_contact_messages",filter:`request_id=eq.${selectedRequestId}`},()=>queue.request()):null;
    if(channel&&typingEnabled){
      const controller=createTypingController(userId);typingRef.current=controller;
      channel=channel.on("broadcast",{event:TYPING_EVENT},(message:{payload:unknown})=>{
        const payload=parseTypingPayload(message?.payload);
        if(!payload)return;
        controller.noteRemote(payload,Date.now());
        setPeerTyping(controller.typingPeers(Date.now()).length>0);
      });
    }
    if(channel){channelRef.current=channel as unknown as typeof channelRef.current;
      channel.subscribe(status=>{if(status==="SUBSCRIBED"||status==="CHANNEL_ERROR"||status==="TIMED_OUT"||status==="CLOSED")queue.request();});}
    const timer=setInterval(queue.request,25_000);
    const appState=AppState.addEventListener("change",state=>{if(state==="active")queue.request();else queue.suspend();});
    queue.request();
    return()=>{alive=false;queue.dispose();clearInterval(timer);appState.remove();channelRef.current=null;typingRef.current=null;setPeerTyping(false);if(channel)void supabase.removeChannel(channel);};
  },[threadScope,selectedRequestId,userId,offline,load,loadThread]);

  function noteDraftChange(next:string){
    setDraft(next);
    if(!typingEnabled||!next.trim())return;
    const controller=typingRef.current,channel=channelRef.current;
    if(controller&&channel&&controller.noteKeystrokeNow()){
      void channel.send({type:"broadcast",event:TYPING_EVENT,payload:buildTypingPayload(userId)}).catch(()=>undefined);
    }
  }
  async function markRead() {
    if (!syncReadMarkers || !latestIncoming || !threadScope || offline || mutationLocked.current) return;
    const revision = generation.current, historyRevision = historyRequest.current;
    const current = () => revision===generation.current && historyRevision===historyRequest.current
      && authIdentity.current===userId && focused.current;
    mutationLocked.current = true; setSending(true); setError("");
    try {
      await withHoopChatDeadline(async signal=>{
        await requireOnline();
        const bearer=await verifiedChatBearer(userId);
        if (!current() || signal.aborted) throw Error("Your conversation changed.");
        await markServerChatRead(supabase, latestIncoming.request_id, latestIncoming.id, { bearer, signal });
      });
      if (current()) await load();
    } catch (failure) {
      if (current()) setError(failure instanceof Error ? failure.message : "Read marker could not be synchronized.");
    } finally {
      mutationLocked.current = false;
      setSending(false);
    }
  }

  async function forwardTo(destination:string){
    if(!selected||!currentPage||!forwardSelection||forwardSelection.scope!==threadScope||forwardSelection.sourceId!==selected.id||sending||offline||mutationLocked.current||!userId)return;
    if(!forwardDestinations(visibleThreads,userId,selected.id).some(row=>row.id===destination))return;
    const revision=generation.current;
    mutationLocked.current=true;setSending(true);setError("");
    try{
      const body=await withHoopChatDeadline(signal=>readForwardDraft(supabase,userId,selected.id,forwardSelection.messageId,destination,signal));
      if(revision!==generation.current||authIdentity.current!==userId||!focused.current)return;
      if(!writeForwardDraft(userId,destination,body))throw Error("Finish or clear the recipient’s existing draft first.");
      setReplyTarget(null);setForwardSelection(null);setSelectedId(destination);setOpenedMode(mode);setOpenedId(destination);
    }catch(e){if(revision===generation.current&&focused.current)setError(e instanceof Error?e.message:"Forward unavailable.");}
    finally{mutationLocked.current=false;setSending(false);}
  }
  async function respond(status:"accepted"|"rejected") {
    if(!selected || selected.player_id!==userId || selected.status!=="pending" || !opened || sending || offline || mutationLocked.current) return;
    mutationLocked.current=true;
    const actionGeneration = generation.current;
    setSending(true);setError("");
    try {
      await withHoopChatDeadline(async signal=>{
        await requireOnline();
        const {data:{user}}=await supabase.auth.getUser();
        if(signal.aborted||user?.id!==userId || actionGeneration!==generation.current || !focused.current)throw new Error("Your session changed.");
        const header=await verifyChatPeer(userId,peerId(selected),signal);
        if(signal.aborted||actionGeneration!==generation.current||!focused.current)throw Error("Your session changed.");
        const {data:updated,error:updateError}=await supabase.from("player_contact_requests")
          .update({status,responded_at:new Date().toISOString()})
          .eq("id",selected.id).eq("player_id",userId).eq("status","pending").setHeader("Authorization",header).select("id").abortSignal(signal);
        if(signal.aborted||updateError||!updated?.length)throw new Error("Could not confirm the request update. Refresh before retrying.");
      });
      if(actionGeneration===generation.current && focused.current) await load();
    }catch(failure){if(actionGeneration===generation.current && focused.current)setError(failure instanceof Error?failure.message:"Unable to update request.");}
    finally{mutationLocked.current=false;setSending(false);}
  }
  async function checkDelivery(){
    if(!selected||selected.status!=="accepted"||!opened||offline||sending||mutationLocked.current)return;
    mutationLocked.current=true;setSending(true);setError("");
    const rev=generation.current;
    try{
      const status=await withHoopChatDeadline(async signal=>{
        const header=await verifyChatPeer(userId,peerId(selected),signal);
        if(signal.aborted||rev!==generation.current||authIdentity.current!==userId||!focused.current)throw Error("Conversation changed.");
        return nativeChatOutbox.status(supabase,userId,selected.id,header,signal,structuredReplies);
      });
      if(rev===generation.current&&focused.current){setError(chatDeliveryMessage(status));if(status==="delivered")await load();}
    }catch(e){if(rev===generation.current&&focused.current)setError(e instanceof Error?e.message:"Delivery unavailable.");}
    finally{mutationLocked.current=false;setSending(false);}
  }
  async function attachFile(){
    if(!selected||selected.status!=="accepted"||!opened||sending||offline||mutationLocked.current)return;
    mutationLocked.current=true;setSending(true);setError("");
    const actionGeneration=generation.current;
    try{
      const picked=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],quality:1,allowsMultipleSelection:false});
      if(picked.canceled||!picked.assets?.[0])return;
      const asset=picked.assets[0];
      const mime=asset.mimeType||"image/jpeg";
      const response=await fetch(asset.uri);const blob=await response.blob();
      await withHoopChatDeadline(async signal=>{
        await requireOnline();
        const header=await verifyChatPeer(userId,peerId(selected),signal);
        const message=prepareAttachmentMessage({requestId:selected.id,senderId:userId,caption:draft.trim()?draft:undefined,
          descriptor:{mime,sizeBytes:asset.fileSize??blob.size},createId:randomUUID});
        await sendAttachmentMessage(supabase,message,{
          upload:async path=>{const {error}=await supabase.storage.from("hoopchat-attachments").upload(path,blob,{contentType:mime,upsert:false});if(error)throw Error("Attachment upload failed. Nothing was sent.");},
          remove:async path=>{await supabase.storage.from("hoopchat-attachments").remove([path]);},
        },signal,header);
      });
      if(actionGeneration===generation.current&&focused.current){setDraft("");await load();}
    }catch(failure){if(actionGeneration===generation.current&&focused.current)setError(failure instanceof Error?failure.message:"Attachment failed.");}
    finally{mutationLocked.current=false;setSending(false);}
  }
  async function sendVoice(descriptor:{kind:"image"|"file"|"voice";mime:string;sizeBytes:number;durationMs?:number},uri:string){
    if(!selected||selected.status!=="accepted"||!opened||sending||offline||mutationLocked.current)return;
    mutationLocked.current=true;setSending(true);setError("");
    const actionGeneration=generation.current;
    try{
      const response=await fetch(uri);const blob=await response.blob();
      await withHoopChatDeadline(async signal=>{
        await requireOnline();
        const header=await verifyChatPeer(userId,peerId(selected),signal);
        const message=prepareAttachmentMessage({requestId:selected.id,senderId:userId,descriptor,createId:randomUUID});
        await sendAttachmentMessage(supabase,message,{
          upload:async path=>{const {error}=await supabase.storage.from("hoopchat-attachments").upload(path,blob,{contentType:descriptor.mime,upsert:false});if(error)throw Error("Voice upload failed. Nothing was sent.");},
          remove:async path=>{await supabase.storage.from("hoopchat-attachments").remove([path]);},
        },signal,header);
      });
      if(actionGeneration===generation.current&&focused.current)await load();
    }catch(failure){if(actionGeneration===generation.current&&focused.current)setError(failure instanceof Error?failure.message:"Voice message failed.");}
    finally{mutationLocked.current=false;setSending(false);}
  }
  async function send(){
    if(!selected || selected.status!=="accepted" || !opened || !draft.trim() || sending || offline || mutationLocked.current) return;
    mutationLocked.current=true;
    const submittedDraft=draft;
    if(structuredReplies&&replyTarget?.scope===threadScope&&!replyId){mutationLocked.current=false;setError("Reply target unavailable. Cancel the reply or reload history.");return;}
    const actionGeneration = generation.current;
    setSending(true);setError("");
    try{
      await withHoopChatDeadline(async signal=>{
        await requireOnline();
        const {data:{user}}=await supabase.auth.getUser();
        if(signal.aborted||user?.id!==userId||actionGeneration!==generation.current||!focused.current)throw new Error("Your session changed.");
        const header=await verifyChatPeer(userId,peerId(selected),signal);
        if(signal.aborted||actionGeneration!==generation.current||!focused.current)throw new Error("Your session changed.");
        if(durableDelivery){const result=await nativeChatOutbox.send(supabase,userId,selected.id,submittedDraft,replyId,header,signal,structuredReplies);if(result==="previous_delivered")throw Error("Previous message delivered. Your current draft is kept; review the conversation before sending.");}
        else {const message=prepareConversationMessage(pendingMessages.current,selected.id,userId,submittedDraft,randomUUID,replyId);
        await sendConversationMessage(supabase,message,signal,header);}
      });
      if(actionGeneration===generation.current && focused.current){
        pendingMessages.current.delete(selected.id);
        setDraft(current=>current===submittedDraft?"":current);
        setReplyTarget(current=>current?.scope===threadScope&&current.id===replyId?null:current);
        await load();
      }
    }catch(failure){if(actionGeneration===generation.current && focused.current)setError(failure instanceof Error?failure.message:"Message failed.");}
    finally{mutationLocked.current=false;setSending(false);}
  }
  return <SafeAreaView edges={embedded ? ["left","right"] : ["bottom","left","right"]} style={{flex:1,backgroundColor:theme.dark||embedded?theme.background:orangeIdentity.lightBackground}}>
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==="ios"?"padding":undefined}>
      {opened&&selected?<View testID="hoopchat-thread-heading" style={{flexDirection:"row",alignItems:"center",gap:9,borderBottomWidth:1,borderBottomColor:theme.border,paddingHorizontal:12,paddingVertical:7,backgroundColor:theme.background}}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to conversations" disabled={sending} onPress={()=>{setForwardSelection(null);setOpenedId("");}}
            style={({pressed})=>({width:44,height:44,borderRadius:22,backgroundColor:theme.accentSurface,alignItems:"center",justifyContent:"center",opacity:pressed?.7:1})}><Ionicons accessible={false} name={nativeDirection(language)==="rtl"?"chevron-forward":"chevron-back"} size={21} color={theme.accentText}/></Pressable>
          <ProfileAvatar name={name(selected)} size={39}/>
          <View style={{flex:1,minWidth:0,gap:2}}><BrandHeading accessibilityRole="header">{name(selected)}</BrandHeading><Text style={{color:theme.muted,...type("label","Private HoopChat")}}>{selected.status==="accepted"?"Private HoopChat":"Player contact request"}</Text></View>
          {threadScope?<Pressable accessibilityRole="button" accessibilityLabel="Customize this conversation" accessibilityState={{expanded:lookOpen}}
            onPress={()=>setAppearancePanel(lookOpen?null:threadScope)} style={({pressed})=>({width:44,height:44,borderRadius:22,alignItems:"center",justifyContent:"center",backgroundColor:lookOpen||pressed?theme.accentSurface:"transparent"})}>
            <Ionicons accessible={false} name="color-palette-outline" size={21} color={theme.accentText}/>
          </Pressable>:null}
        </View>:null}
      {lookOpen?<View testID="hoopchat-appearance-panel" style={{gap:5,paddingHorizontal:12,paddingBottom:8,backgroundColor:theme.background,borderBottomWidth:1,borderBottomColor:theme.border}}>
        <Text style={{color:theme.foreground,...type("name","Conversation appearance")}}>Conversation appearance</Text>
        <Text style={{color:theme.muted,...type("label","Only visible to you on this device.")}}>Only visible to you on this device.</Text>
        <View style={{flexDirection:"row",flexWrap:"wrap",gap:5}}>
          {chatPalettes.map(choice=>{
            const active=threadLook.appearance.palette===choice;
            const sample=chatAppearanceColors(choice,theme.dark);
            const name=choice==="classic"?"Classic":choice==="courtside"?"Courtside":"Slate";
            return <Pressable key={choice} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{selected:active,disabled:!threadLook.ready}} aria-selected={active}
              disabled={!threadLook.ready} onPress={()=>threadLook.save({...threadLook.appearance,palette:choice})}
              style={({pressed})=>({minHeight:44,flexDirection:"row",alignItems:"center",gap:5,paddingHorizontal:9,borderRadius:12,borderWidth:1,borderColor:active?theme.accentText:theme.border,backgroundColor:pressed?theme.accentSurface:theme.surface})}>
              <View accessible={false} style={{width:13,height:13,borderRadius:7,backgroundColor:sample?.out??theme.button}}/>
              <Text style={{color:theme.foreground,...type("label",name)}}>{name}</Text>
            </Pressable>;
          })}
        </View>
        <Pressable accessibilityRole="switch" accessibilityLabel="Compact message bubbles" aria-checked={threadLook.appearance.compact} accessibilityState={{checked:threadLook.appearance.compact,disabled:!threadLook.ready}} disabled={!threadLook.ready}
          onPress={()=>threadLook.save({...threadLook.appearance,compact:!threadLook.appearance.compact})} style={{minHeight:44,flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:8}}>
          <Text style={{color:theme.foreground,...type("action","Compact bubbles")}}>Compact bubbles</Text>
          <Ionicons accessible={false} name={threadLook.appearance.compact?"toggle":"toggle-outline"} size={28} color={theme.accentText}/>
        </Pressable>
        {threadLook.error?<Text accessibilityRole="alert" style={{color:theme.muted}}>This device could not save the appearance.</Text>:null}
      </View>:null}
    <ScrollView ref={scrollRef} testID="hoopchat-transcript-scroll" style={{flex:1,backgroundColor:opened?palette?.canvas:undefined}}
      keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:embedded?12:16,gap:embedded?8:12,paddingBottom:opened?16:embedded?120:35}}>
      {!opened ? <View testID="hoopchat-inbox-heading" style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10}}>
        <View style={{flex:1,minWidth:0,gap:4}}>
          <BrandHeading accessibilityRole="header" size="page">{ft(mode==="requests"?"Contact requests":"Conversations")}</BrandHeading>
          {!embedded ? <Text style={{color:theme.muted,...theme.type.caption}}>Private player connections. Players must accept before messaging opens.</Text> : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={ft("Refresh")} disabled={loading||offline||sending}
          onPress={()=>{if(!mutationLocked.current)void load();}} style={({pressed})=>({width:44,height:44,borderRadius:22,backgroundColor:theme.accentSurface,alignItems:"center",justifyContent:"center",opacity:(loading||offline||sending) ? .45 : pressed ? .65 : 1})}>
          <Ionicons accessible={false} name="refresh-outline" size={21} color={theme.accentText}/>
        </Pressable>
      </View>:null}
      {error?<Text accessibilityRole="alert" style={{color:theme.accent}}>{error}</Text>:null}
      {loading&&!visibleThreads.length?<HoopCheckLoading compact label="Loading conversations…" />:null}
      {offline?<Text style={{color:theme.muted}}>Reconnect to view or send messages.</Text>:null}
      {!opened&&!loading&&!offline&&!error&&!visibleThreads.length?<View style={{gap:7,paddingVertical:12,alignItems:"center",paddingHorizontal:16}}>
        <Ionicons name="chatbubbles-outline" size={32} color={theme.muted}/>
        <Text style={{color:theme.foreground,fontWeight:"800"}}>
          {mode==="requests"?"No pending requests":mode==="conversations"?"No conversations yet":"No message threads yet"}
        </Text>
        <Text style={{color:theme.muted}}>Approved player connections and incoming requests will appear here.</Text>
        <Button secondary onPress={()=>router.push("/players")}>{ft("Find players")}</Button>
      </View>:null}
      {!opened&&(visibleThreads.length>0||serverInboxEnabled)?<View style={{gap:4}}>
        <View style={{borderWidth:1,borderColor:theme.border,backgroundColor:theme.input,borderRadius:22,flexDirection:"row",alignItems:"center",paddingHorizontal:11}}>
          <Ionicons accessible={false} name="search-outline" size={19} color={theme.accentText}/>
          <TextInput accessibilityLabel="Search conversations by name or username" value={search} onChangeText={setSearch} maxLength={80} placeholder={serverInboxEnabled?"Search all conversations":"Search by name or @username"} placeholderTextColor={theme.muted} style={{flex:1,minWidth:0,minHeight:46,paddingHorizontal:8,backgroundColor:"transparent",color:theme.foreground}} />
        </View>
        {serverInboxEnabled?<View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}><Button secondary disabled={loading||offline||sending} onPress={()=>navigateInbox("search")}>Search all</Button><Button secondary disabled={loading||offline||sending} onPress={()=>navigateInbox("first")}>Clear search</Button></View>:null}
        {!loading&&!offline&&!error&&!matchingThreads.length&&visibleThreads.length>0?<Text style={{color:theme.muted,paddingVertical:10}}>No matching conversations in your loaded inbox.</Text>:null}
        <View style={{gap:0}}>
          {matchingThreads.map(row=>{
            const latest=messages.find(message=>message.request_id===row.id);
            const unread=syncedCounts?.get(row.id) ?? 0;
            return <Pressable key={row.id} testID="hoopchat-conversation-row" accessibilityRole="button" accessibilityState={{selected:row.id===selectedId}}
              accessibilityLabel={`Open ${name(row)} conversation${unread ? `, ${unread>99?"99+":unread} unread` : ""}`} disabled={sending} onPress={()=>{haptic("tab");setSelectedId(row.id);setOpenedMode(mode);setOpenedId(row.id);}}
              style={({pressed})=>({paddingVertical:10,paddingHorizontal:3,minHeight:70,flexDirection:"row",alignItems:"center",borderBottomColor:theme.border,borderBottomWidth:StyleSheet.hairlineWidth,gap:9,backgroundColor:pressed?theme.accentSurface:"transparent",opacity:sending?.6:1})}>
              <ProfileAvatar name={name(row)} size={47}/>
              <View style={{flex:1,minWidth:0,gap:3}}>
                <View style={{flexDirection:"row",alignItems:"center",gap:4}}>
                  <Text numberOfLines={1} style={{flex:1,minWidth:0,color:theme.foreground,...type("name",name(row))}}>{name(row)}</Text>
                  {latest?.created_at&&Number.isFinite(Date.parse(latest.created_at))?<Text style={{...theme.type.caption,color:theme.muted}}>{new Date(latest.created_at).toLocaleDateString(language,{month:"short",day:"numeric"})}</Text>:null}
                </View>
                {row.status!=="accepted"?<Text style={{color:theme.accentText,...theme.type.caption,fontWeight:"700"}}>{row.player_id===userId&&row.status==="pending"?"Incoming request":row.status==="pending"?"Awaiting acceptance":row.status}</Text>:null}
                <Text numberOfLines={1} style={{color:unread>0?theme.foreground:theme.muted,...type("label",latest?.body||row.message||"No messages yet")}}>{latest?.body||row.message||"No messages yet"}</Text>
              </View>
              {unread>0?<View style={{minWidth:23,minHeight:23,borderRadius:12,paddingHorizontal:5,alignItems:"center",justifyContent:"center",backgroundColor:theme.accentSurface}}><Text style={{color:theme.accentText,fontWeight:"800",fontSize:11}}>{unread>99?"99+":unread}</Text></View>:null}
            </Pressable>;
          })}
        </View>
      </View>:null}
      {!opened&&serverInboxEnabled&&(requests.length>0||serverPage>1||Boolean(nextCursor)||Boolean(appliedServerQuery))?<><Text style={{color:theme.muted}}>Page {serverPage} · {requests.length} conversations · {allUnread===null?"Account unread unavailable":`${allUnread} unread across account`}{appliedServerQuery?` · Search: ${appliedServerQuery}`:""}</Text><Button secondary disabled={loading||offline||sending||serverPage<=1} onPress={()=>navigateInbox("previous")}>Previous page</Button><Button secondary disabled={loading||offline||sending||!nextCursor} onPress={()=>navigateInbox("next")}>Next page</Button></>:null}
      {!opened&&!serverInboxEnabled&&(requests.length>0||inboxMore)?<><Text style={{color:theme.muted}}>{requests.length} conversations loaded{inboxLimit?" · loading limit reached":inboxMore?" · older conversations available":""}. Search covers loaded conversations.</Text>{inboxMore&&!inboxLimit?<Button secondary disabled={loading||offline||sending} onPress={()=>{if(mutationLocked.current||inboxPages.current>=CHAT_INBOX_MAX_PAGES)return;inboxPages.current++;void load();}}>Load older conversations</Button>:null}{syncReadMarkers&&!syncedCounts?<Text style={{color:theme.muted}}>Synced unread counts unavailable.</Text>:null}</>:null}
      {opened&&selected?<View style={{gap:8}}>
        {syncReadMarkers&&latestIncoming?<Button secondary disabled={sending||offline} onPress={()=>void markRead()}>{ft("Mark as read")}</Button>:null}
        <ConversationSafety key={`${userId}:${selected.id}`} uid={userId} requestId={selected.id} peerId={peerId(selected)} onBlocked={()=>{historyRequest.current++;setOpenedId("");setDraft("");setReplyTarget(null);setForwardSelection(null);setThreadPage(null);setRequests(rows=>rows.filter(row=>peerId(row)!==peerId(selected)));void load();}}/>
        {selected.message?<View style={{padding:12,borderRadius:12,backgroundColor:theme.chip}}><Text style={{color:theme.foreground}}>Introduction: {selected.message}</Text></View>:null}
        <View accessibilityLabel="Conversation history" style={{gap:10,marginVertical:10}}>
          {threadScope && !currentPage && !currentThreadError ? <HoopCheckLoading compact label="Loading conversation history…" /> : null}
          {currentThreadError ? <Text accessibilityRole="alert" style={{color:theme.accent}}>{currentThreadError}</Text> : null}
          {threadScope && selectedRequestId && (currentPage?.hasMore || currentThreadError) ? <Button secondary disabled={historyBusy || loading || offline || sending} onPress={()=>void loadThread(threadScope,selectedRequestId,userId,currentPage?.hasMore?currentPage.rows[currentPage.rows.length-1]:undefined)}>{historyBusy?"Loading history…":currentThreadError?"Retry history":"Load older messages"}</Button> : null}
          {currentPage && !history.length && !historyBusy && !currentThreadError ? <Text style={{color:theme.muted}}>{ft("No messages yet.")}</Text> : null}
          {history.map(item=><ChatMessageEnter key={item.id} fresh={freshIds.has(item.id)} incoming={item.sender_id!==userId} active={motionActive}><View style={{padding:threadLook.appearance.compact?8:12,borderRadius:18,borderBottomRightRadius:item.sender_id===userId?5:18,borderBottomLeftRadius:item.sender_id===userId?18:5,backgroundColor:item.sender_id===userId?(palette?.out??theme.accentSurface):theme.elevatedSurface,alignSelf:item.sender_id===userId?"flex-end":"flex-start",maxWidth:"92%",minWidth:0,gap:5}}>
            <Text style={{fontSize:12,fontWeight:"800",color:item.sender_id===userId?(palette?.outInk??theme.foreground):theme.foreground}}>{item.sender_id===userId?"You":name(selected)}</Text>
            {structuredReplies&&item.reply_to_id?<Text style={{color:item.sender_id===userId?(palette?.outMeta??theme.muted):theme.muted,fontSize:11}}>Reply to {history.some(row=>row.id===item.reply_to_id)?"a message in this conversation":"an earlier message"}</Text>:null}
            {item.body?<Text style={{color:item.sender_id===userId?(palette?.outInk??theme.foreground):theme.foreground,...type("body",item.body)}}>{item.body}</Text>:null}
            {hoopChatAttachmentsEnabled?<MessageImageAttachment attachment={item} viewerId={userId}/>:null}
            {hoopChatAttachmentsEnabled&&item.attachment_kind!=="image"&&attachmentLabel(item,userId)?<Text style={{color:item.sender_id===userId?(palette?.outMeta??theme.muted):theme.muted,fontSize:12}}>{attachmentLabel(item,userId)}</Text>:null}
            {hoopChatVoiceEnabled&&item.attachment_kind==="voice"&&item.attachment_path&&item.moderation_status==="approved"?<VoicePlaybackButton path={item.attachment_path} label="Play voice message"/>:null}
            <Text style={{color:item.sender_id===userId?(palette?.outMeta??theme.muted):theme.muted,fontSize:11}}>{new Date(item.created_at).toLocaleString()}</Text>
            <View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:10}}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Quote message from ${item.sender_id===userId?"you":name(selected)}`} disabled={sending||offline} onPress={()=>{
              if(!currentPage||selected.status!=="accepted"||item.request_id!==selected.id||!currentPage.rows.some(row=>row.id===item.id))return;
              const next=quoteConversationMessage(selected.id,item,draft);
              if(next===null){setError("Not enough room to quote this message. Shorten your draft first.");return;}
              setDraft(next);setError("");
              if(structuredReplies)setReplyTarget(makeReplyTarget(threadScope,selected.id,item,currentPage.rows));
            }} style={({pressed})=>({minHeight:44,justifyContent:"center",opacity:pressed?.65:1})}><Text style={{color:item.sender_id===userId?(palette?.outMeta??theme.accentText):theme.accentText,fontSize:12,fontWeight:"700"}}>Quote reply</Text></Pressable>
            {item.sender_id===userId&&!item.reply_to_id&&!item.body.trimStart().startsWith(">")?<Pressable accessibilityRole="button" accessibilityLabel="Forward my text" disabled={sending||offline} onPress={()=>{if(currentPage&&selected.status==="accepted"&&currentPage.rows.some(row=>row.id===item.id))setForwardSelection({scope:threadScope,sourceId:selected.id,messageId:item.id});}} style={({pressed})=>({minHeight:44,justifyContent:"center",opacity:pressed?.65:1})}><Text style={{color:item.sender_id===userId?(palette?.outMeta??theme.accentText):theme.accentText,fontSize:12,fontWeight:"700"}}>Forward</Text></Pressable>:null}
            </View>
          </View></ChatMessageEnter>)}
        </View>
        {forwardSelection?.scope===threadScope&&currentPage?<View style={{gap:6}}><Text style={{color:theme.foreground,fontWeight:"700"}}>Choose forward recipient</Text><Text style={{color:theme.muted}}>Only your own plain text is copied into a draft. Review it before sending.</Text><Button secondary disabled={sending} onPress={()=>setForwardSelection(null)}>Cancel</Button>{forwardDestinations(visibleThreads,userId,selected.id).map(row=><Button secondary key={row.id} disabled={sending||offline} onPress={()=>void forwardTo(row.id)}>{name(row)}</Button>)}</View>:null}
        {selected.status==="pending"&&selected.player_id===userId?<View style={{gap:8}}><Text style={{color:theme.muted}}>Approve this request to unlock messaging.</Text><Button disabled={sending||offline} onPress={()=>void respond("accepted")}>{copy.accept}</Button><Button secondary disabled={sending||offline} onPress={()=>void respond("rejected")}>{groupAccessText(language,"Decline")}</Button></View>:null}
        {selected.status==="accepted"?<View style={{gap:8}}>
          {process.env.EXPO_PUBLIC_HOOPCHECK_PLAYER_REFERENCES_ENABLED==="true"&&userId?<PlayerReferencePanel key={userId+":"+selected.id} userId={userId} connectionId={selected.id} offline={offline}/>:null}
        </View>:selected.status==="pending"?<Text style={{color:theme.muted}}>Messaging opens once the player accepts.</Text>:<Text style={{color:theme.muted}}>This request is no longer active.</Text>}
      </View>:null}
    </ScrollView>
    {opened&&selected?.status==="accepted"?<View testID="hoopchat-pinned-composer" style={{gap:5,paddingHorizontal:12,paddingTop:5,paddingBottom:embedded?14:8,backgroundColor:theme.background,borderTopWidth:1,borderTopColor:theme.border}}>
          {structuredReplies&&replyTarget?.scope===threadScope?<View style={{gap:4}}><Text style={{color:theme.muted}}>{replyId?"Reply linked to a message":"Reply target unavailable"}</Text><Button secondary disabled={sending} onPress={()=>setReplyTarget(null)}>{copy.removeReply}</Button></View>:null}
          <ChatTypingBasketball active={motionActive && Boolean(draft.trim()) && !sending} />
          {typingEnabled&&peerTyping?<Text accessibilityLiveRegion="polite" style={{color:theme.muted,fontSize:12}}>{name(selected)} is typing…</Text>:null}
          {hoopChatAttachmentsEnabled?<Button secondary disabled={sending||offline} onPress={()=>void attachFile()}>{copy.attachment}</Button>:null}
          {hoopChatVoiceEnabled?<VoiceMessageControls disabled={sending||offline} onSend={(descriptor,uri)=>void sendVoice(descriptor,uri)} onError={message=>setError(message)}/>:null}
          {durableDelivery?<Button secondary disabled={sending||offline} onPress={()=>void checkDelivery()}>{copy.delivery}</Button>:null}
          <View testID="hoopchat-social-composer" style={{flexDirection:"row",alignItems:"flex-end",gap:7,borderTopWidth:1,borderTopColor:theme.border,paddingTop:8}}>
            <TextInput accessibilityLabel="Write private HoopChat message" editable={!sending && !offline} multiline maxLength={2000} value={draft} onChangeText={noteDraftChange} placeholder={ft("Write a message…")} placeholderTextColor={theme.muted}
              style={{flex:1,minWidth:0,minHeight:48,maxHeight:120,textAlignVertical:"top",paddingHorizontal:14,paddingVertical:11,backgroundColor:theme.input,color:theme.foreground,borderWidth:1,borderColor:theme.border,borderRadius:23,...type("body",draft||ft("Write a message…"))}} />
            <Pressable accessibilityRole="button" accessibilityLabel={sending?copy.sending:composerText(language,"send")} accessibilityState={{disabled:sending||offline||!draft.trim(),busy:sending}} disabled={sending||offline||!draft.trim()} onPress={()=>void send()}
              style={({pressed})=>({width:48,height:48,borderRadius:24,alignItems:"center",justifyContent:"center",backgroundColor:theme.button,opacity:(sending||offline||!draft.trim()) ? .45 : pressed ? .7 : 1})}>
              <Ionicons accessible={false} name="send" size={20} color={theme.onButton}/>
            </Pressable>
          </View>
    </View>:null}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
