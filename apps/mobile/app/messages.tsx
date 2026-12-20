import {NativeDirectMessages,nativeBasicDmEnabled} from "../components/NativeDirectMessages";
import {offerChatPushAfterFirstValue} from "../src/native/nativeChatPush";
import { ContentLoadingPlaceholder } from "../components/ContentLoadingPlaceholder";
import {socialSurfaceLayout} from "../src/native/socialSurfaceLayout";
import {ConversationList,type ConversationListHandle} from "../components/chat/ConversationList";
import {privateGroupNoticeEvent} from "../../../lib/hoopgroups/private-group-notice-route";
import {privateNativeGroupNotificationsEnabled} from "../src/native/privateGroupNotificationFlags";
import {PrivateGroupChat,privateNativeGroupsEnabled} from "../components/chat/PrivateGroupChat";
import {isAcceptedGroupContact} from "../../../lib/hoopgroups/private-chat";
import {ChatCameraPhoto} from "../components/chat/ChatCameraPhoto";
import {cameraChatPhotoHandoff} from "../src/native/cameraChatPhotoHandoff";
import { storyPhotoHandoff } from "../src/native/storyPhotoHandoff";
import { prepareStoryPhoto, storyPhotoFile } from "../src/native/storyPhotoTransfer";
import {File} from "expo-file-system";
import {discardCameraFile,isCameraCacheFile} from "../src/native/cameraCapture";
import type {Photo} from "../src/native/mediaTypes";
import { useEditorialType } from "../src/editorialType";
import { useNativeChromeHidden } from "../src/native/nativeChromeVisibility";
import { useChatAppearance } from "../src/native/useChatAppearance";
import { chatAppearanceColors, chatPalettes } from "../src/native/chatAppearance";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { replySwipeDisplacement, REPLY_SWIPE_THRESHOLD } from "../src/native/hoopChatReplySwipe";
import { HoopChatShareCard } from "../components/chat/HoopChatShareCard";
import { parseHoopChatShare } from "../src/native/hoopChatShare";
import { HoopChatGroupConversations } from "../components/chat/HoopChatGroupConversations";
import { hoopChatGroupLinksEnabled } from "../src/native/hoopChatGroupLinks";
import { useHoopChatMailbox } from "../src/native/useHoopChatMailbox";
import { invalidateHoopChatUnread } from "../src/native/useHoopChatUnread";
import { GlassSurface } from "../components/GlassSurface";
import { useMotionSetting } from "../src/motion/Provider";
import { inboxView, transcriptLayout } from "../src/native/hoopChatPresentation";
import { messagingCopy } from "../../../lib/mobile-copy/messaging-copy";
import { ProfileAvatar } from "../components/ProfileAvatar";
import { BrandHeading } from "../components/BrandHeading";
import { nativeDirection } from "../src/native/languageCopy";
import { OrangeIdentityHeader } from "../components/OrangeIdentityHeader";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {formatNativeNumber} from "../src/native/languageFormat";
import {nativeFeatureText} from "../src/native/featureCopy";
import {chatControls} from "../../../lib/mobile-copy/chat-controls-copy";
import {groupAccessText} from "../../../lib/mobile-copy/group-access-copy";
import {composerText} from "../../../lib/mobile-copy/feed-composer-copy";
import { useHaptics } from "../src/native/haptics";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { AppState, Image, Keyboard, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import { AppText as Text } from "../components/AppText";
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
import { appendConversationPage, CHAT_HISTORY_PAGE_SIZE, hasConversationSearch, matchesConversationSearch, readConversationPage, refreshConversationPage, type ContactMessage } from "../src/native/hoopChatHistory";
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
import {createTypingController,createPeerTypingIndicator,privateChatTypingTopic,buildTypingPayload,TYPING_EVENT,type TypingController} from "../src/native/hoopChatTyping";
import {hoopChatAttachmentsEnabled,MAX_ATTACHMENT_BYTES,prepareAttachmentMessage,sendAttachmentMessage,attachmentLabel,type OutgoingAttachmentMessage} from "../src/native/hoopChatAttachments";
import {MessageImageAttachment} from "../components/chat/AttachmentImagePreview";
import {hoopChatVoiceEnabled} from "../src/native/hoopChatVoice";
import {VoiceMessageControls,VoicePlaybackButton} from "../components/chat/VoiceMessageControls";
import * as ImagePicker from "expo-image-picker";
const typingEnabled=process.env.EXPO_PUBLIC_HOOPCHAT_TYPING_ENABLED==="true";

type ContactRequest = {
  id: string; requester_id: string; player_id: string; message: string | null;
  status: string; created_at: string;
};
type ContactName = { id: string; display_name: string | null; username: string | null; avatar_url?: string | null; avatar_moderation_status?: string | null; player_verified?: boolean };
const EMPTY_THREAD_MESSAGES: ContactMessage[] = [];
function ChatDraftLabel({owner,thread,label}:{owner:string;thread:string;label:string}){
  const [draft]=useNativeDraft("contact:chat:"+thread,owner);
  const theme=useEntryTheme();
  const type=useEditorialType();
  return draft.trim()?<Text style={{color:theme.accentText,...type("label",label)}}>{label}</Text>:null;
}
function ReplySwipe({enabled,direction,reduced,onReply,children}:{enabled:boolean;direction:"ltr"|"rtl";reduced:boolean;onReply:()=>void;children:ReactElement}){
  const displacement=useSharedValue(0);
  const gesture=useMemo(()=>Gesture.Pan().enabled(enabled)
    .activeOffsetX(direction==="rtl"?-12:12).failOffsetX(direction==="rtl"?12:-12)
    .failOffsetY([-10,10]).maxPointers(1)
    .onUpdate(({translationX})=>{if(!reduced)displacement.set(replySwipeDisplacement(translationX,direction));})
    .onEnd(({translationX},success)=>{if(success&&translationX*(direction==="rtl"?-1:1)>REPLY_SWIPE_THRESHOLD)runOnJS(onReply)();})
    .onFinalize(()=>{displacement.set(reduced?0:withTiming(0,{duration:100}));}),[direction,displacement,enabled,onReply,reduced]);
  const style=useAnimatedStyle(()=>({transform:[{translateX:enabled&&!reduced?displacement.get():0}]}),[enabled,reduced]);
  return <GestureDetector gesture={gesture} touchAction="pan-y"><Animated.View style={style}>{children}</Animated.View></GestureDetector>;
}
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

export default function MessagesScreen(props:{embedded?: boolean; mode?: "all"|"conversations"|"requests"}={}){
 const params=useLocalSearchParams<{dm?:string|string[];peer?:string|string[]}>();
 if(!props.embedded&&nativeBasicDmEnabled&&params.dm==="1")return <NativeDirectMessages peer={typeof params.peer==="string"?params.peer:undefined}/>;
 return <LegacyMessagesScreen {...props}/>;
}
function LegacyMessagesScreen({ embedded = false, mode = "all" }: { embedded?: boolean; mode?: "all" | "conversations" | "requests" } = {}) {
  const {language}=useNativeLanguage(),copy=chatControls(language),words=messagingCopy(language);
  const direction=nativeDirection(language),reduced=useMotionSetting();
  const type=useEditorialType();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const theme = useEntryTheme();
  const {width,height,fontScale}=useWindowDimensions();
  const {compactThread,toolsMaxHeight}=socialSurfaceLayout(width,height,fontScale);
  const haptic = useHaptics();
  const router = useRouter();
  const params=useLocalSearchParams<{thread?:string|string[];conversation?:string|string[];groupNotice?:string|string[];storyPhoto?:string|string[];cameraPhoto?:string|string[]}>();
  const privateNotice=privateNativeGroupNotificationsEnabled&&!embedded?privateGroupNoticeEvent(params.groupNotice,params.thread,params.conversation):null;
  const threadHint=embedded||params.groupNotice!==undefined||params.thread!==undefined&&params.conversation!==undefined?null:parseChatThread(params.conversation??params.thread);
  const consumedLink=useRef<string|null>(null);
  const linkedDestination=useRef<{id:string;owner:string}|null>(null);
  const { offline } = useNetwork();
  const [userId, setUserId] = useState("");
  const storyTicket = !embedded && hoopChatAttachmentsEnabled ? parseChatThread(params.storyPhoto) : null;
  const storyPhoto = storyTicket && userId ? storyPhotoHandoff.read(storyTicket,userId) : null;
  function clearStoryTicket() {
    if (!storyTicket) return;
    storyPhotoHandoff.clear(storyTicket,userId);
    router.setParams({storyPhoto:""});
  }
  const cameraTicket=!embedded&&hoopChatAttachmentsEnabled&&!params.storyPhoto&&!params.groupNotice&&params.thread===undefined&&params.conversation===undefined?parseChatThread(params.cameraPhoto):null;
  const cameraPhoto=cameraTicket&&userId?cameraChatPhotoHandoff.read(cameraTicket,userId):null;
  function clearCameraTicket(){
    if(!cameraTicket)return;
    cameraChatPhotoHandoff.clear(cameraTicket,userId);
    router.setParams({cameraPhoto:""});
  }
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
  const mailbox=useHoopChatMailbox(userId);
  const [search, setSearch] = useState("");
  const [privateGroupsOpen,setPrivateGroupsOpen] = useState(false);
  const [filter,setFilter] = useState<"all"|"unread"|"requests"|"groups"|"archived">("all");
  const [refreshing,setRefreshing] = useState(false);
  const [toolsScope,setToolsScope] = useState("");
  const pendingMedia=useRef<{row:OutgoingAttachmentMessage;bytes:ArrayBuffer;captionDraft:string|null;cameraUri?:string;disposePreview?:()=>void}|null>(null);
  const discardPendingMedia=useCallback(()=>{
    const value=pendingMedia.current;pendingMedia.current=null;
    if(value?.cameraUri)discardCameraFile(value.cameraUri);
    value?.disposePreview?.();
  },[]);
  useEffect(()=>discardPendingMedia,[discardPendingMedia]);
  const [retryMedia,setRetryMedia]=useState<{owner:string;thread:string;preview?:string;attempted:boolean}|null>(null);
  const [messageActions,setMessageActions]=useState<{scope:string;id:string}|null>(null);
  const [settingsScope,setSettingsScope] = useState("");
  const [jumpVisible,setJumpVisible] = useState(false);
  const nearLatest=useRef(true);
  const bottomOnLayout=useRef(false);
  const composerRef=useRef<TextInput>(null);
  const [replyTarget,setReplyTarget]=useState<ReplyTarget|null>(null);
  const [forwardSelection,setForwardSelection]=useState<ForwardSelection|null>(null);
  const writeForwardDraft=useNativeForwardDraft();
  const [threadPage, setThreadPage] = useState<{scope:string;rows:ContactMessage[];hasMore:boolean}|null>(null);
  const [threadError,setThreadError] = useState<{scope:string;message:string}|null>(null);
  const [peerTyping,setPeerTyping]=useState(false);
  const typingRef=useRef<TypingController|null>(null);
  const channelRef=useRef<{scope:string;send:(message:{type:"broadcast";event:string;payload:unknown})=>Promise<unknown>}|null>(null);
  const [historyBusy,setHistoryBusy] = useState(false);
  const historyRequest = useRef(0);
  const historyPaging = useRef(false);
  const generation = useRef(0);
  const authIdentity = useRef<string | null>(null);
  const focused = useRef(false);
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Blur removes private inbox rows. A return with no verified inbox is loading, not empty.
  const inboxPending = loading || (!userId && !offline && !error);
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
          Promise.all(chatInboxBatches(peerIds).map(ids=>supabase.from("profiles").select("id,display_name,username,avatar_url,avatar_moderation_status,player_verified").in("id",ids).setHeader("Authorization",header).abortSignal(signal))),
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
  }, [threadHint,mode,setError]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    void load();
    return () => {
      focused.current = false;consumedLink.current=null;linkedDestination.current=null;
      if (pendingMedia.current?.disposePreview) {discardPendingMedia();setRetryMedia(null);}
      if (reloadTimer.current !== null) clearTimeout(reloadTimer.current);
      reloadTimer.current = null;
      generation.current++;inboxLoading.current=false;
      setServerUnread(null);inboxPages.current=1;setInboxMore(false);setInboxLimit(false);serverQuery.current="";setAppliedServerQuery("");cursorStack.current=[null];setNextCursor(null);setServerPage(1);setAllUnread(null);
      setRequests([]); setMessages([]); setContacts({}); setUserId(""); setSelectedId(""); setOpenedId(""); setSearch(""); setReplyTarget(null); setForwardSelection(null); setThreadPage(null); setThreadError(null); historyRequest.current++; historyPaging.current=false; setHistoryBusy(false);
    };
  }, [load,setReplyTarget,discardPendingMedia,setRetryMedia]));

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
      pendingMessages.current.clear();discardPendingMedia();setRetryMedia(null);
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
  }, [load,discardPendingMedia]);

  const peerId=(request:ContactRequest)=>request.requester_id===userId?request.player_id:request.requester_id;
  const publicAvatar=(request:ContactRequest)=>{
    const person=contacts[peerId(request)];
    return person?.avatar_moderation_status==="approved"?person.avatar_url:undefined;
  };
  const name=(request:ContactRequest)=>{
    const peer=contacts[peerId(request)];
    return peer?.display_name?.trim() || (peer?.username ? "@"+peer.username : "HoopCheck member");
  };
  useEffect(()=>{if(!userId)setPrivateGroupsOpen(false);else if(privateNotice)setPrivateGroupsOpen(true);},[userId,privateNotice]);
  const privateContacts=Array.from(new Map(requests.filter(row=>isAcceptedGroupContact(userId,peerId(row),row)).map(row=>[peerId(row),{id:peerId(row),name:name(row)}])).values());
  const previews=useMemo(()=>{
    const latest=new Map<string,ContactMessage>();
    for (const item of messages) {
      const previous=latest.get(item.request_id);
      if(!previous||item.created_at>previous.created_at)latest.set(item.request_id,item);
    }
    return latest;
  },[messages]);
  const sorted=useMemo(()=>requests.slice().sort((a,b)=>
    (previews.get(b.id)?.created_at||b.created_at).localeCompare(previews.get(a.id)?.created_at||a.created_at)),[requests,previews]);
  // The full /messages route still shows all threads. Alerts only narrows
  // existing owner-scoped records; it does not alter authorization.
  const visibleThreads = sorted.filter(row => mode === "all"
    || (mode === "conversations" && row.status === "accepted")
    || (mode === "requests" && row.status === "pending"));
  const selected = visibleThreads.find(item => item.id === selectedId) || visibleThreads[0];
  const opened = Boolean(selected && selected.id === openedId && openedMode === mode);
  useNativeChromeHidden(!embedded&&opened);
  useEffect(() => { setOpenedId(""); setSearch(""); setForwardSelection(null); }, [mode]);
  // Drafts stay in the existing bounded, in-memory, account-partitioned provider.
  // A closed or nonaccepted thread cannot read or write its draft.
  const draftThread = opened && selected?.status === "accepted" ? selected.id : "";
  const [draft, setDraft] = useNativeDraft(`contact:chat:${draftThread}`, draftThread ? userId : undefined);
  const selectedRequestId = selected?.id;
  const selectedPeer=selected?peerId(selected):null;
  const threadScope = userId && opened && selected?.status==="accepted" && !offline ? JSON.stringify([userId,selected.id,mode]) : "";
  const cameraAttachmentScope=useRef({threadScope,cameraTicket});
  useLayoutEffect(()=>{cameraAttachmentScope.current={threadScope,cameraTicket};},[threadScope,cameraTicket]);
  const currentPage=!loading && threadScope && threadPage?.scope===threadScope ? threadPage : null;
  const currentThreadError=threadScope && threadError?.scope===threadScope ? threadError.message : "";
  const verifiedThreadRows = currentPage?.rows ?? EMPTY_THREAD_MESSAGES;
  const latestIncoming = verifiedThreadRows.find(row=>row.request_id===selectedRequestId&&row.sender_id!==userId);
  const syncedCounts = serverUnread?.owner===userId ? serverUnread.counts : null;
  const history=verifiedThreadRows.slice().reverse();
  const transcript=transcriptLayout(history,userId,selectedRequestId?syncedCounts?.get(selectedRequestId):undefined,language);
  const replyId=structuredReplies?scopedReplyTarget(threadScope,replyTarget,verifiedThreadRows):undefined;
  const motionActive=Boolean(threadScope && currentPage);
  const threadLook=useChatAppearance(userId,opened&&selected?.status==="accepted"?selected.id:null);
  const [appearancePanel,setAppearancePanel]=useState<string|null>(null);
  const lookOpen=Boolean(threadScope&&appearancePanel===threadScope);
  const toolsOpen=Boolean(threadScope&&toolsScope===threadScope);
  const infoOpen=Boolean(threadScope&&settingsScope===threadScope);
  useEffect(()=>{setAppearancePanel(null);setToolsScope("");setSettingsScope("");setMessageActions(null);setJumpVisible(false);nearLatest.current=true;bottomOnLayout.current=true;},[threadScope]);
  const palette=chatAppearanceColors(threadLook.appearance.palette,theme.dark);
  const scrollRef=useRef<ConversationListHandle>(null);
  function scrollToLatest(animated:boolean){
    nearLatest.current=true;setJumpVisible(false);
    scrollRef.current?.scrollToEnd(animated&&!reduced);
  }

  const freshIds=useConfirmedMessageMotion(`${userId}:${openedId}:${mode}`,verifiedThreadRows,motionActive,selectedRequestId);
  const canRetryMedia=retryMedia?.owner===userId&&retryMedia?.thread===selectedRequestId;
  const hasUnread=Boolean(syncedCounts && syncReadMarkers);
  const effectiveFilter=cameraTicket?"all":mode==="all"&&(filter!=="unread"||hasUnread)?filter:"all";
  const isArchived=(id:string)=>mailbox.mailbox.archived.includes(id);
  const isPinned=(id:string)=>mailbox.mailbox.pins.includes(id);
  const searchingInbox=hasConversationSearch(serverInboxEnabled,search,appliedServerQuery);
  const matchingThreads=visibleThreads.filter(row=>
    (!cameraTicket||row.status==="accepted")&&
    (effectiveFilter==="archived"?row.status==="accepted"&&isArchived(row.id)
      :!isArchived(row.id)&&inboxView(row.status,effectiveFilter,syncedCounts?.get(row.id))) &&
    (serverInboxEnabled||matchesConversationSearch(search,name(row),contacts[peerId(row)]?.username)
      || Boolean(search.trim())&&Boolean(previews.get(row.id)?.body.toLocaleLowerCase(language).includes(search.trim().toLocaleLowerCase(language))))).sort((a,b)=>Number(isPinned(b.id))-Number(isPinned(a.id)));
  const refreshInbox=async()=>{
    if(loading||offline||sending||mutationLocked.current)return;
    setRefreshing(true);
    try{await load(true);}finally{setRefreshing(false);}
  };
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
  const invalidateHistory=useCallback(()=>{
    historyRequest.current++;
    historyPaging.current=false;
  },[]);
  useEffect(()=>{
    invalidateHistory();setHistoryBusy(false);setThreadError(null);
    if (!threadScope || !selectedRequestId){setThreadPage(null);return;}
    if (!loading) void loadThread(threadScope,selectedRequestId,userId);
    return invalidateHistory;
  },[threadScope,selectedRequestId,userId,loading,loadThread,invalidateHistory]);

  useEffect(() => {
    if (!userId||offline) return;
    let alive=true;
    const active=()=>alive&&focused.current&&authIdentity.current===userId&&(AppState.currentState==="active"||AppState.currentState===null);
    const queue=createChatRefreshCoordinator(active,()=>mutationLocked.current||inboxLoading.current,()=>{
      void load(true).then(()=>{if(active()&&!mutationLocked.current&&threadScope&&selectedRequestId)void loadThread(threadScope,selectedRequestId,userId,undefined,true);});
    });
    const channel=threadScope&&selectedRequestId?supabase.channel(`native-hoopchat:${selectedRequestId}`)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"player_contact_messages",filter:`request_id=eq.${selectedRequestId}`},()=>queue.request())
      .subscribe(status=>{if(status==="SUBSCRIBED"||status==="CHANNEL_ERROR"||status==="TIMED_OUT"||status==="CLOSED")queue.request();}):null;
    const topic=typingEnabled&&threadScope&&selectedRequestId&&selectedPeer?privateChatTypingTopic(selectedRequestId):null;
    const indicator=topic&&selectedPeer?createPeerTypingIndicator(selectedPeer,setPeerTyping):null;
    const sender=topic?createTypingController(userId):null;
    const typingChannel=topic?supabase.channel(topic,{config:{private:true}})
      .on("broadcast",{event:TYPING_EVENT},(message:{payload:unknown})=>{
        if(active()&&channelRef.current?.scope===threadScope)indicator?.receive(message?.payload);
      }):null;
    if(typingChannel&&sender)typingChannel.subscribe(status=>{
      if(!alive)return;
      if(status==="SUBSCRIBED"){
        typingRef.current=sender;
        channelRef.current={scope:threadScope,send:message=>typingChannel.send(message)};
      }else{
        if(channelRef.current?.scope===threadScope){channelRef.current=null;typingRef.current=null;}
        indicator?.clear();
      }
    });
    const timer=setInterval(queue.request,25_000);
    const appState=AppState.addEventListener("change",state=>{
      if(state==="active")queue.request();
      else{queue.suspend();indicator?.clear();}
    });
    queue.request();
    return()=>{
      alive=false;queue.dispose();clearInterval(timer);appState.remove();indicator?.clear();
      if(channelRef.current?.scope===threadScope){channelRef.current=null;typingRef.current=null;}
      if(channel)void supabase.removeChannel(channel);
      if(typingChannel)void supabase.removeChannel(typingChannel);
    };
  },[threadScope,selectedRequestId,selectedPeer,userId,offline,load,loadThread]);

  function noteDraftChange(next:string){
    setDraft(next);
    if(!typingEnabled||!threadScope||!focused.current||authIdentity.current!==userId||
      (AppState.currentState!=="active"&&AppState.currentState!==null))return;
    if(!next.trim()){typingRef.current?.noteStopped();return;}
    const controller=typingRef.current,channel=channelRef.current;
    if(controller&&channel?.scope===threadScope&&controller.noteKeystrokeNow()){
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
      if (current()) {invalidateHoopChatUnread(userId);await load();}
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
    if(!selected||selected.status!=="accepted"||!opened||sending||offline||mutationLocked.current||pendingMedia.current)return;
    mutationLocked.current=true;setSending(true);setError("");
    const actionGeneration=generation.current;
    try{
      const picked=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],quality:1,allowsMultipleSelection:false});
      if(picked.canceled||!picked.assets?.[0])return;
      const asset=picked.assets[0];
      const mime=asset.mimeType||"image/jpeg";
      if(asset.fileSize&&asset.fileSize>MAX_ATTACHMENT_BYTES)throw Error("Attachments must be between 1 byte and 25 MB.");
      const response=await fetch(asset.uri);const bytes=await response.arrayBuffer();
      const row=prepareAttachmentMessage({requestId:selected.id,senderId:userId,caption:draft.trim()?draft:undefined,
        descriptor:{mime,sizeBytes:bytes.byteLength},createId:randomUUID});
      if(actionGeneration!==generation.current||!focused.current||authIdentity.current!==userId)return;
      pendingMedia.current={row,bytes,captionDraft:draft};
      setRetryMedia({owner:userId,thread:selected.id,preview:asset.uri,attempted:false});
    }catch(failure){if(actionGeneration===generation.current&&focused.current)setError(failure instanceof Error?failure.message:"Attachment failed.");}
    finally{mutationLocked.current=false;setSending(false);}
  }
  function acceptCameraPhoto(photo:Photo){
    if(!hoopChatAttachmentsEnabled||!selected||selected.status!=="accepted"||!opened||!currentPage||offline||sending||
      authIdentity.current!==userId||!focused.current||mutationLocked.current||pendingMedia.current||!isCameraCacheFile(photo.uri)||
      photo.type!=="image/jpeg"||!Number.isSafeInteger(photo.size)||photo.size<1||photo.size>750000)return false;
    const thread=selected.id,revision=generation.current,peer=peerId(selected);
    mutationLocked.current=true;setSending(true);setError("");
    const active=()=>revision===generation.current&&authIdentity.current===userId&&focused.current;
    void (async()=>{
      let retained=false;
      try{
        const bytes=await withHoopChatDeadline(async signal=>{
          await verifyChatPeer(userId,peer,signal);
          if(!active()||signal.aborted)throw Error("Conversation changed.");
          const file=new File(photo.uri);
          const contents=await file.arrayBuffer();
          if(signal.aborted||!active()||contents.byteLength!==photo.size)throw Error("Capture could not be verified.");
          return contents;
        });
        if(!active())return;
        const row=prepareAttachmentMessage({requestId:thread,senderId:userId,caption:draft.trim()?draft:undefined,
          descriptor:{mime:"image/jpeg",sizeBytes:bytes.byteLength},createId:randomUUID});
        pendingMedia.current={row,bytes,captionDraft:draft,cameraUri:photo.uri};retained=true;
        setRetryMedia({owner:userId,thread,preview:photo.uri,attempted:false});
      }catch(failure){if(active())setError(failure instanceof Error?failure.message:"Camera photo could not be kept.");}
      finally{if(!retained)discardCameraFile(photo.uri);mutationLocked.current=false;setSending(false);}
    })();
    return true;
  }
  async function attachStoryPhoto() {
    if (!storyPhoto || !storyTicket || !selected || selected.status !== "accepted" || !opened || !currentPage
      || sending || offline || mutationLocked.current || pendingMedia.current) return;
    const revision = generation.current, thread = selected.id, peer = peerId(selected);
    const active = () => revision === generation.current && authIdentity.current === userId
      && focused.current && AppState.currentState === "active" && storyPhotoHandoff.read(storyTicket,userId) === storyPhoto;
    mutationLocked.current=true;setSending(true);setError("");
    let preview: ReturnType<typeof storyPhotoFile> | undefined;
    try {
      const bytes = await withHoopChatDeadline(async signal => {
        await verifyChatPeer(userId,peer,signal);
        return prepareStoryPhoto(storyPhoto,signal,active);
      });
      if (!active()) return;
      const row = prepareAttachmentMessage({requestId:thread,senderId:userId,caption:draft.trim()?draft:undefined,
        descriptor:{mime:"image/jpeg",sizeBytes:bytes.byteLength},createId:randomUUID});
      preview = storyPhotoFile(bytes);
      pendingMedia.current={row,bytes,captionDraft:draft,disposePreview:preview.dispose};
      setRetryMedia({owner:userId,thread,preview:preview.uri,attempted:false});
      preview=undefined;
      setToolsScope(threadScope);
      clearStoryTicket();
    } catch {
      if (revision===generation.current && focused.current) setError("Couldn’t attach the Story photo. Check the conversation and try again.");
    } finally {
      preview?.dispose();mutationLocked.current=false;setSending(false);
    }
  }
  async function attachHandoffCameraPhoto(){
    if(!hoopChatAttachmentsEnabled||!cameraPhoto||!cameraTicket||!selected||selected.status!=="accepted"
      ||!opened||!currentPage||offline||sending||mutationLocked.current||pendingMedia.current)return;
    const revision=generation.current,thread=selected.id,peer=peerId(selected);
    const sameScope=()=>revision===generation.current&&authIdentity.current===userId&&focused.current
      &&AppState.currentState==="active"&&cameraAttachmentScope.current.threadScope===threadScope
      &&cameraAttachmentScope.current.cameraTicket===cameraTicket;
    const active=()=>sameScope()&&cameraChatPhotoHandoff.read(cameraTicket,userId)===cameraPhoto;
    const reportExpiry=()=>{
      if(sameScope()&&!cameraChatPhotoHandoff.read(cameraTicket,userId)){
        clearCameraTicket();setError(ft("This photo is no longer available. Open HoopCam to select it again."));
      }
    };
    if(!active()){reportExpiry();return;}
    mutationLocked.current=true;setSending(true);setError("");
    let preview:ReturnType<typeof storyPhotoFile>|undefined;
    try{
      await withHoopChatDeadline(signal=>verifyChatPeer(userId,peer,signal));
      if(!active()){reportExpiry();return;}
      const row=prepareAttachmentMessage({requestId:thread,senderId:userId,caption:draft.trim()?draft:undefined,
        descriptor:{mime:"image/jpeg",sizeBytes:cameraPhoto.byteLength},createId:randomUUID});
      preview=storyPhotoFile(cameraPhoto);
      pendingMedia.current={row,bytes:cameraPhoto,captionDraft:draft,disposePreview:preview.dispose};
      setRetryMedia({owner:userId,thread,preview:preview.uri,attempted:false});
      preview=undefined;
      setToolsScope(threadScope);
      clearCameraTicket();
    }catch{
      if(sameScope())setError(ft("Couldn’t attach the photo. Check the conversation and try again."));
    }finally{preview?.dispose();mutationLocked.current=false;setSending(false);}
  }
  async function sendVoice(descriptor:{kind:"image"|"file"|"voice";mime:string;sizeBytes:number;durationMs?:number},uri:string){
    if(!selected||selected.status!=="accepted"||!opened||sending||offline||mutationLocked.current||pendingMedia.current)return;
    mutationLocked.current=true;setSending(true);setError("");
    const actionGeneration=generation.current;
    try{
      const response=await fetch(uri);const bytes=await response.arrayBuffer();
      if(bytes.byteLength!==descriptor.sizeBytes)throw Error("Voice recording size changed. Record it again.");
      const row=prepareAttachmentMessage({requestId:selected.id,senderId:userId,descriptor,createId:randomUUID});
      if(actionGeneration!==generation.current||!focused.current||authIdentity.current!==userId)return;
      pendingMedia.current={row,bytes,captionDraft:null};
      setRetryMedia({owner:userId,thread:selected.id,attempted:true});
      await deliverPendingMedia(actionGeneration,peerId(selected),selected.id);
    }catch(failure){if(actionGeneration===generation.current&&focused.current)setError(failure instanceof Error?failure.message:"Voice message failed.");}
    finally{mutationLocked.current=false;setSending(false);}
  }
  async function deliverPendingMedia(revision:number,peer:string,thread:string){
    const pending=pendingMedia.current;
    const active=()=>revision===generation.current&&authIdentity.current===userId&&focused.current;
    if(!pending||pending.row.sender_id!==userId||pending.row.request_id!==thread||!active())return;
    await withHoopChatDeadline(async signal=>{
      await requireOnline();
      const header=await verifyChatPeer(userId,peer,signal);
      if(signal.aborted||!active())throw Error("Conversation changed.");
      await sendAttachmentMessage(supabase,pending.row,{
        upload:async (path,mime)=>{
          if(signal.aborted||!active())throw Error("Conversation changed.");
          const {error}=await supabase.storage.from("hoopchat-attachments").upload(path,pending.bytes,{contentType:mime,upsert:false,headers:{Authorization:header}});
          if(error)throw Error("Attachment upload could not be confirmed.");
        },
      },signal,header);
    });
    if(pendingMedia.current===pending){discardPendingMedia();setRetryMedia(null);}
    if(active()){
      const caption=pending.captionDraft;
      if(caption!==null)setDraft(current=>current===caption?"":current);
      setToolsScope("");bottomOnLayout.current=true;await load();
    }
  }
  async function retryAttachment(){
    if(!canRetryMedia||!selected||!opened||sending||offline||mutationLocked.current)return;
    mutationLocked.current=true;setSending(true);setError("");
    const revision=generation.current;
    setRetryMedia(current=>current?.owner===userId&&current.thread===selected.id?{...current,attempted:true}:current);
    try{await deliverPendingMedia(revision,peerId(selected),selected.id);}
    catch(failure){if(revision===generation.current&&focused.current)setError(failure instanceof Error?failure.message:"Attachment failed.");}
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
        offerChatPushAfterFirstValue(userId);
        bottomOnLayout.current=true;
        setDraft(current=>current===submittedDraft?"":current);
        setReplyTarget(current=>current?.scope===threadScope&&current.id===replyId?null:current);
        await load();
      }
    }catch(failure){if(actionGeneration===generation.current && focused.current)setError(failure instanceof Error?failure.message:"Message failed.");}
    finally{mutationLocked.current=false;setSending(false);}
  }
  function replyTo(item:ContactMessage){
    if(sending||offline||!selected||!currentPage||selected.status!=="accepted"||item.request_id!==selected.id||!currentPage.rows.some(row=>row.id===item.id))return;
    if(!item.body.trim())return;
    if(structuredReplies){setReplyTarget(makeReplyTarget(threadScope,selected.id,item,currentPage.rows));}
    else {
      const next=quoteConversationMessage(selected.id,item,draft);
      if(next===null){setError("Not enough room to quote this message. Shorten your draft first.");return;}
      setDraft(next);
    }
    setMessageActions(null);setError("");haptic("tab");composerRef.current?.focus();
  }
  const refreshControl=!opened&&!offline?<RefreshControl refreshing={refreshing} onRefresh={()=>void refreshInbox()} tintColor={theme.accentText}/>:undefined;
  function inboxRow(row:ContactRequest){
            const latest=previews.get(row.id);
            const unread=syncedCounts?.get(row.id) ?? 0;
            return <Pressable key={row.id} testID="hoopchat-conversation-row" accessibilityRole="button" accessibilityState={{selected:row.id===selectedId}}
              accessibilityLabel={`Open ${name(row)} conversation${unread ? `, ${unread>99?"99+":unread} unread` : ""}`} disabled={sending} onPress={()=>{haptic("tab");setSelectedId(row.id);setOpenedMode(mode);setOpenedId(row.id);}}
              style={({pressed})=>({paddingVertical:10,paddingHorizontal:10,minHeight:70,flexDirection:"row",alignItems:"center",borderColor:unread>0?theme.accent:theme.border,borderWidth:StyleSheet.hairlineWidth,borderRadius:18,gap:10,backgroundColor:pressed||unread>0?theme.accentSurface:theme.surface,opacity:sending?.6:1})}>
              <ProfileAvatar name={name(row)} url={publicAvatar(row)} size={47}/>
              <View style={{flex:1,minWidth:0,gap:3}}>
                <View style={{flexDirection:"row",alignItems:"center",gap:4}}>
                  <Text numberOfLines={1} style={{flex:1,minWidth:0,color:theme.foreground,...type("name",name(row))}}>{name(row)}</Text>
                  {contacts[peerId(row)]?.player_verified===true?<Ionicons name="checkmark-circle" size={15} accessibilityLabel={ft("Verified player")} color={theme.accentText}/>:null}
                  {isPinned(row.id)?<Ionicons name="pin" size={15} accessibilityLabel={words.pinned} color={theme.accentText}/>:null}
                  {latest?.created_at&&Number.isFinite(Date.parse(latest.created_at))?<Text style={{...theme.type.caption,color:theme.muted}}>{new Date(latest.created_at).toLocaleDateString(language,{month:"short",day:"numeric"})}</Text>:null}
                </View>
                {row.status!=="accepted"?<Text style={{color:theme.accentText,...theme.type.caption,fontWeight:"700"}}>{row.player_id===userId&&row.status==="pending"?"Incoming request":row.status==="pending"?"Awaiting acceptance":row.status}</Text>:null}
                {row.status==="accepted"?<ChatDraftLabel owner={userId} thread={row.id} label={words.draft}/>:null}
                <Text numberOfLines={1} style={{color:unread>0?theme.foreground:theme.muted,...type("label",latest?.body||row.message||"No messages yet")}}>{latest?.body||row.message||"No messages yet"}</Text>
              </View>
              {unread>0?<View style={{minWidth:23,minHeight:23,borderRadius:12,paddingHorizontal:5,alignItems:"center",justifyContent:"center",backgroundColor:theme.button}}><Text style={{color:theme.onButton,fontWeight:"800",fontSize:11}}>{unread>99?"99+":unread}</Text></View>:null}
            </Pressable>;
 }
  function transcriptRow({item,dayLabel,unreadStart,groupStart,groupEnd}:typeof transcript[number],measuring:boolean){
          if(!selected)return null;
          const directoryCard=!item.attachment_kind&&Boolean(parseHoopChatShare(item.body));
          const expanded=messageActions?.scope===threadScope&&messageActions?.id===item.id;
          return <View key={item.id} style={{gap:5}}>
          {dayLabel?<Text style={{alignSelf:"center",color:theme.muted,...type("label",dayLabel),paddingHorizontal:10,paddingVertical:3,borderRadius:12,backgroundColor:theme.surface}}>{dayLabel}</Text>:null}
          {unreadStart?<Text accessibilityRole="header" style={{alignSelf:"center",color:theme.accentText,...type("action",words.unread)}}>{words.unread}</Text>:null}
          <ChatMessageEnter fresh={!measuring&&freshIds.has(item.id)} incoming={item.sender_id!==userId} active={motionActive}><View style={{paddingHorizontal:12,paddingVertical:threadLook.appearance.compact?6:9,borderRadius:19,...(item.sender_id===userId?{borderEndEndRadius:groupEnd?7:19}:{borderEndStartRadius:groupEnd?7:19}),backgroundColor:item.sender_id===userId?(palette?.out??theme.button):theme.elevatedSurface,borderWidth:StyleSheet.hairlineWidth,borderColor:item.sender_id===userId?"rgba(255,255,255,.22)":theme.border,alignSelf:item.sender_id===userId?"flex-end":"flex-start",maxWidth:"88%",minWidth:0,gap:3}}>
            <ReplySwipe enabled={Platform.OS!=="web"&&Boolean(item.body.trim())&&!sending&&!offline} direction={direction} reduced={reduced} onReply={()=>replyTo(item)}><Pressable accessibilityRole="button" accessibilityLabel={item.body?undefined:words.tools} accessibilityHint={words.tools} accessibilityState={{expanded}} aria-expanded={expanded}
              onPress={()=>{setMessageActions(expanded?null:{scope:threadScope,id:item.id});haptic("tab");}}
              onLongPress={()=>{setMessageActions({scope:threadScope,id:item.id});haptic("tab");}} style={{gap:3,minWidth:34}}>
            {groupStart&&item.sender_id!==userId?<Text style={{color:theme.foreground,...type("label",name(selected))}}>{name(selected)}</Text>:null}
            {structuredReplies&&item.reply_to_id?<Text style={{color:item.sender_id===userId?(palette?.outMeta??theme.onButton):theme.muted,fontSize:11}}>Reply to {history.some(row=>row.id===item.reply_to_id)?"a message in this conversation":"an earlier message"}</Text>:null}
            {item.body&&!directoryCard?<Text style={{color:item.sender_id===userId?(palette?.outInk??theme.onButton):theme.foreground,...type("body",item.body)}}>{item.body}</Text>:null}
            </Pressable></ReplySwipe>
            {directoryCard?<HoopChatShareCard body={item.body}/>:null}
            {hoopChatAttachmentsEnabled?(measuring?null:<MessageImageAttachment key={userId+":"+selected.id+":"+item.id} attachment={item} viewerId={userId}/>):null}
            {hoopChatAttachmentsEnabled&&item.attachment_kind!=="image"&&attachmentLabel(item,userId)?<Text style={{color:item.sender_id===userId?(palette?.outMeta??theme.onButton):theme.muted,fontSize:12}}>{attachmentLabel(item,userId)}</Text>:null}
            {!measuring&&hoopChatVoiceEnabled&&item.attachment_kind==="voice"&&item.attachment_path&&item.moderation_status==="approved"?<VoicePlaybackButton path={item.attachment_path} label="Play voice message"/>:null}
            {groupEnd?<Text style={{color:item.sender_id===userId?(palette?.outMeta??theme.onButton):theme.muted,fontSize:11}}>{new Date(item.created_at).toLocaleTimeString(language,{hour:"numeric",minute:"2-digit"})}</Text>:null}
            {expanded?<View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:10}}>
              {item.body.trim()?<Pressable accessibilityRole="button" accessibilityLabel={ft("Reply")} disabled={sending||offline} onPress={()=>replyTo(item)} hitSlop={{top:6,bottom:6,left:8,right:8}} style={({pressed})=>({minHeight:44,justifyContent:"center",opacity:pressed?.65:1})}><Text style={{color:item.sender_id===userId?(palette?.outMeta??theme.onButton):theme.accentText,fontSize:12,fontWeight:"700"}}>{ft("Reply")}</Text></Pressable>:null}
              {item.sender_id===userId&&!item.reply_to_id&&item.body.trim()&&!item.body.trimStart().startsWith(">")?<Pressable accessibilityRole="button" accessibilityLabel="Forward my text" disabled={sending||offline} onPress={()=>{if(currentPage&&selected.status==="accepted"&&currentPage.rows.some(row=>row.id===item.id))setForwardSelection({scope:threadScope,sourceId:selected.id,messageId:item.id});}} hitSlop={{top:6,bottom:6,left:8,right:8}} style={({pressed})=>({minHeight:44,justifyContent:"center",opacity:pressed?.65:1})}><Text style={{color:item.sender_id===userId?(palette?.outMeta??theme.onButton):theme.accentText,fontSize:12,fontWeight:"700"}}>Forward</Text></Pressable>:null}
            </View>:null}
          </View></ChatMessageEnter></View>; }
  return <SafeAreaView edges={embedded ? ["left","right"] : opened?["top","left","right","bottom"]:Platform.OS==="ios"?["left","right","bottom"]:["left","right"]} style={{flex:1,backgroundColor:theme.background}}>
    {!embedded&&!opened?<OrangeIdentityHeader includeTopInset/>:null}
    <KeyboardAvoidingView style={{flex:1,minHeight:0}} behavior={Platform.OS==="ios"?"padding":undefined}>
      {opened&&selected?<GlassSurface navigation branded style={{borderRadius:25,marginHorizontal:9,marginTop:6,marginBottom:5}} testID="hoopchat-thread-heading"><View style={{flexDirection:"row",direction,alignItems:"center",gap:9,paddingHorizontal:9,paddingVertical:5}}>
          <Pressable accessibilityRole="button" accessibilityLabel={words.back} disabled={sending} onPress={()=>{setForwardSelection(null);setOpenedId("");}}
            style={({pressed})=>({width:44,height:44,borderRadius:22,backgroundColor:theme.accentSurface,alignItems:"center",justifyContent:"center",opacity:pressed?.7:1})}><Ionicons accessible={false} name={nativeDirection(language)==="rtl"?"chevron-forward":"chevron-back"} size={21} color={theme.accentText}/></Pressable>
          <ProfileAvatar name={name(selected)} url={publicAvatar(selected)} size={compactThread?30:39}/>
          <View style={{flex:1,minWidth:0,gap:2}}><View style={{flexDirection:"row",alignItems:"center",gap:4}}><Text accessibilityRole="header" numberOfLines={2} style={{flexShrink:1,minWidth:0,color:theme.foreground,...type("name",name(selected))}}>{name(selected)}</Text>{contacts[peerId(selected)]?.player_verified===true?<Ionicons name="checkmark-circle" size={16} accessibilityLabel={ft("Verified player")} color={theme.accentText}/>:null}</View><Text numberOfLines={1} style={{color:theme.muted,...type("label",words.privateChat)}}>{selected.status==="accepted"?words.privateChat:ft("Contact requests")}</Text></View>
          {threadScope?<Pressable accessibilityRole="button" accessibilityLabel={copy.customize} accessibilityState={{expanded:lookOpen}}
            onPress={()=>{Keyboard.dismiss();setSettingsScope("");setToolsScope("");setAppearancePanel(lookOpen?null:threadScope);haptic("tab");}} style={({pressed})=>({width:44,height:44,borderRadius:22,alignItems:"center",justifyContent:"center",backgroundColor:lookOpen||pressed?theme.accentSurface:"transparent"})}>
            <Ionicons accessible={false} name="color-palette-outline" size={21} color={theme.accentText}/>
          </Pressable>:null}
          {threadScope?<Pressable accessibilityRole="button" accessibilityLabel={words.details} accessibilityState={{expanded:infoOpen}} onPress={()=>{Keyboard.dismiss();setAppearancePanel(null);setToolsScope("");setSettingsScope(infoOpen?"":threadScope);haptic("tab");}}
            style={({pressed})=>({width:44,height:44,borderRadius:22,alignItems:"center",justifyContent:"center",backgroundColor:infoOpen||pressed?theme.accentSurface:"transparent"})}><Ionicons accessible={false} name="information-circle-outline" size={23} color={theme.accentText}/></Pressable>:null}
        </View></GlassSurface>:null}
      {lookOpen?<View testID="hoopchat-appearance-panel" style={{gap:5,paddingHorizontal:12,paddingBottom:8,backgroundColor:theme.background,borderBottomWidth:1,borderBottomColor:theme.border}}>
        <Text style={{color:theme.foreground,...type("name","Conversation appearance")}}>{copy.appearance}</Text>
        <Text style={{color:theme.muted,...type("label","Only visible to you on this device.")}}>{words.local}</Text>
        <View style={{flexDirection:"row",flexWrap:"wrap",gap:5}}>
          {chatPalettes.map(choice=>{
            const active=threadLook.appearance.palette===choice;
            const sample=chatAppearanceColors(choice,theme.dark);
            const name=choice==="classic"?copy.classic:choice==="courtside"?"Courtside":"Slate";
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
          <Text style={{color:theme.foreground,...type("action","Compact bubbles")}}>{copy.compact}</Text>
          <Ionicons accessible={false} name={threadLook.appearance.compact?"toggle":"toggle-outline"} size={28} color={theme.accentText}/>
        </Pressable>
        {threadLook.error?<Text accessibilityRole="alert" style={{color:theme.muted}}>This device could not save the appearance.</Text>:null}
      </View>:null}
    {opened&&selected?<ConversationList key={(threadScope||selected.id)+":"+Boolean(currentPage)} listRef={scrollRef} rows={transcript} rowKey={row=>row.item.id}
      renderRow={transcriptRow} itemType={row=>row.item.attachment_kind||"text"} spacing={10} startAtLatest followLatest={!historyBusy}
      testID="hoopchat-transcript-scroll" style={{flex:1,minHeight:0,backgroundColor:palette?.canvas}} keyboardDismissMode={Platform.OS==="ios"?"interactive":"on-drag"}
      onScroll={({nativeEvent})=>{const distance=nativeEvent.contentSize.height-nativeEvent.layoutMeasurement.height-nativeEvent.contentOffset.y;nearLatest.current=distance<72;setJumpVisible(distance>160);}}
      onWebContentChange={()=>{if(currentPage&&(bottomOnLayout.current||(nearLatest.current&&!historyBusy))){bottomOnLayout.current=false;scrollToLatest(false);}}}
      contentStyle={{direction,padding:embedded?12:16,paddingBottom:16}}
      header={<View accessibilityLabel="Conversation history" style={{gap:8,marginBottom:10}}>
        {infoOpen&&contacts[peerId(selected)]?.player_verified===true?<Button secondary onPress={()=>router.push({pathname:"/players/[id]",params:{id:peerId(selected)}})}>{ft("Public profile")}</Button>:null}
        {infoOpen&&mailbox.ready?<GlassSurface style={{borderRadius:16}}><View style={{padding:9,gap:6}}>
          <Text style={{color:theme.muted,...type("label",words.local)}}>{words.local}</Text>
          {!isArchived(selected.id)?<Button secondary onPress={()=>{haptic("tab");mailbox.change(selected.id,"pin");}}>{isPinned(selected.id)?words.unpin:words.pin}</Button>:null}
          <Button secondary onPress={()=>{haptic("tab");mailbox.change(selected.id,"archive");}}>{isArchived(selected.id)?words.restore:words.archive}</Button>
          {mailbox.error?<Text accessibilityRole="alert" style={{color:theme.accentText}}>{ft("Try again")}</Text>:null}
        </View></GlassSurface>:null}
        {infoOpen&&syncReadMarkers&&latestIncoming?<Button secondary disabled={sending||offline} onPress={()=>void markRead()}>{ft("Mark as read")}</Button>:null}
        {infoOpen||selected.status!=="accepted"?<ConversationSafety key={`${userId}:${selected.id}`} uid={userId} requestId={selected.id} peerId={peerId(selected)} onBlocked={()=>{historyRequest.current++;setOpenedId("");setDraft("");setReplyTarget(null);setForwardSelection(null);setThreadPage(null);setRequests(rows=>rows.filter(row=>peerId(row)!==peerId(selected)));void load();}}/>
        :null}
        {selected.message&&(selected.status!=="accepted"||infoOpen)?<View style={{padding:12,borderRadius:12,backgroundColor:theme.chip}}><Text style={{color:theme.foreground}}>Introduction: {selected.message}</Text></View>:null}

          {threadScope && !currentPage && !currentThreadError ? <HoopCheckLoading compact label="Loading conversation history…" /> : null}
          {currentThreadError ? <Text accessibilityRole="alert" style={{color:theme.accentText}}>{currentThreadError}</Text> : null}
          {threadScope && selectedRequestId && (currentPage?.hasMore || currentThreadError) ? <Button secondary disabled={historyBusy || loading || offline || sending} onPress={()=>void loadThread(threadScope,selectedRequestId,userId,currentPage?.hasMore?currentPage.rows[currentPage.rows.length-1]:undefined)}>{historyBusy?"Loading history…":currentThreadError?"Retry history":"Load older messages"}</Button> : null}
          {currentPage && !history.length && !historyBusy && !currentThreadError ? <Text style={{color:theme.muted}}>{ft("No messages yet.")}</Text> : null}
</View>}
      footer={<View style={{gap:8}}>

        {forwardSelection?.scope===threadScope&&currentPage?<View style={{gap:6}}><Text style={{color:theme.foreground,fontWeight:"700"}}>Choose forward recipient</Text><Text style={{color:theme.muted}}>Only your own plain text is copied into a draft. Review it before sending.</Text><Button secondary disabled={sending} onPress={()=>setForwardSelection(null)}>Cancel</Button>{forwardDestinations(visibleThreads,userId,selected.id).map(row=><Button secondary key={row.id} disabled={sending||offline} onPress={()=>void forwardTo(row.id)}>{name(row)}</Button>)}</View>:null}
        {selected.status==="pending"&&selected.player_id===userId?<View style={{gap:8}}><Text style={{color:theme.muted}}>Approve this request to unlock messaging.</Text><Button disabled={sending||offline} onPress={()=>void respond("accepted")}>{copy.accept}</Button><Button secondary disabled={sending||offline} onPress={()=>void respond("rejected")}>{groupAccessText(language,"Decline")}</Button></View>:null}
        {selected.status==="accepted"?<View style={{gap:8}}>
          {process.env.EXPO_PUBLIC_HOOPCHECK_PLAYER_REFERENCES_ENABLED==="true"&&userId?<PlayerReferencePanel key={userId+":"+selected.id} userId={userId} connectionId={selected.id} offline={offline}/>:null}
        </View>:selected.status==="pending"?<Text style={{color:theme.muted}}>Messaging opens once the player accepts.</Text>:<Text style={{color:theme.muted}}>This request is no longer active.</Text>}
</View>}/>
    :privateNativeGroupsEnabled&&!opened&&mode==="all"&&userId&&privateGroupsOpen?
      <PrivateGroupChat key={privateNotice??"group-inbox"} owner={userId} contacts={privateContacts} noticeEvent={privateNotice}
        onClose={()=>{if(params.groupNotice!==undefined)router.setParams({groupNotice:undefined});setPrivateGroupsOpen(false);}}/>
    :<ConversationList key={`inbox:${userId}:${mode}`} rows={matchingThreads} rowKey={row=>row.id} renderRow={inboxRow}
      refreshControl={refreshControl} style={{flex:1}} contentStyle={{direction,padding:embedded?12:16,paddingBottom:embedded?120:Platform.OS==="ios"?100:35}}
      header={<View style={{gap:embedded?8:12}}>      {!opened ? <View testID="hoopchat-inbox-heading" style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10}}>
        <View style={{flex:1,minWidth:0,gap:4}}>
          <Text style={{...type("label",words.privateChat),color:theme.accentText}}>{words.privateChat}</Text>
          <BrandHeading accessibilityRole="header" size={embedded?"page":"hero"}>{embedded?ft(mode==="requests"?"Contact requests":"Conversations"):"HoopChat"}</BrandHeading>
        </View>
        {!embedded?<Pressable accessibilityRole="button" accessibilityLabel={words.find} onPress={()=>{haptic("tab");router.push("/players");}}
          style={({pressed})=>({width:46,height:46,borderRadius:23,backgroundColor:theme.button,alignItems:"center",justifyContent:"center",opacity:pressed?.7:1})}><Ionicons accessible={false} name="create-outline" size={23} color={theme.onButton}/></Pressable>:null}
        <Pressable accessibilityRole="button" accessibilityLabel={ft("Refresh")} disabled={loading||offline||sending}
          onPress={()=>{if(!mutationLocked.current)void load();}} style={({pressed})=>({width:44,height:44,borderRadius:22,backgroundColor:theme.accentSurface,alignItems:"center",justifyContent:"center",opacity:(loading||offline||sending) ? .45 : pressed ? .65 : 1})}>
          <Ionicons accessible={false} name="refresh-outline" size={21} color={theme.accentText}/>
        </Pressable>
      </View>:null}
      {privateNativeGroupsEnabled&&!opened&&mode==="all"&&userId?<Button secondary onPress={()=>{if(privateGroupsOpen&&params.groupNotice!==undefined)router.setParams({groupNotice:undefined});setPrivateGroupsOpen(value=>!value);}}>{privateGroupsOpen?"Back to HoopChat":"Open private group chats"}</Button>:null}
      {!opened&&mode==="all"&&userId?<View accessibilityRole="tablist" style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
        {(["all",...(hasUnread?["unread" as const]:[]),"requests",...(mailbox.mailbox.archived.length||effectiveFilter==="archived"?["archived" as const]:[]),...(hoopChatGroupLinksEnabled?["groups" as const]:[])] as const).map(key=><Pressable key={key} accessibilityRole="tab" accessibilityLabel={key==="all"?ft("All"):words[key]} accessibilityState={{selected:effectiveFilter===key}}
          onPress={()=>{haptic("tab");setFilter(key);}} style={({pressed})=>({minHeight:44,paddingHorizontal:14,alignItems:"center",justifyContent:"center",opacity:pressed?.7:1,borderRadius:22,backgroundColor:effectiveFilter===key?theme.accentSurface:theme.surface,borderWidth:StyleSheet.hairlineWidth,borderColor:effectiveFilter===key?theme.accent:theme.border})}><Text style={{color:effectiveFilter===key?theme.accentText:theme.foreground,...type("action",key==="all"?ft("All"):words[key])}}>{key==="all"?ft("All"):words[key]}</Text></Pressable>)}
      </View>:null}
      {error?<Text accessibilityRole="alert" style={{color:theme.accentText}}>{error}</Text>:null}
      {!opened&&cameraTicket?<View style={{padding:12,gap:5,backgroundColor:theme.accentSurface,borderRadius:theme.radius.control}}>
        <Text style={{color:theme.foreground,fontWeight:"700"}}>{ft(cameraPhoto?"Choose a conversation for your photo":"This photo is no longer available.")}</Text>
        <Button secondary onPress={clearCameraTicket}>{ft("Cancel photo")}</Button>
      </View>:null}
      {!opened&&storyPhoto?<View style={{padding:12,gap:5,backgroundColor:theme.accentSurface,borderRadius:theme.radius.control}}>
        <Text style={{color:theme.foreground,fontWeight:"700"}}>Choose a conversation for your Story photo</Text>
        <Button secondary onPress={clearStoryTicket}>Cancel photo</Button>
      </View>:null}
      {inboxPending&&!visibleThreads.length?<ContentLoadingPlaceholder variant="inbox" label="Loading conversations…" />:null}
      {!opened&&!embedded&&!cameraTicket&&nativeBasicDmEnabled?<Button secondary onPress={()=>router.push({pathname:"/messages",params:{dm:"1"}})}>Direct Messages</Button>:null}
      {offline?<Text style={{color:theme.muted}}>Reconnect to view or send messages.</Text>:null}
      {!opened&&effectiveFilter!=="groups"&&!inboxPending&&!offline&&!error&&!matchingThreads.length&&!searchingInbox?<View style={{gap:10,paddingVertical:28,alignItems:"center",paddingHorizontal:16}}>
        <Ionicons name="chatbubbles-outline" size={32} color={theme.muted}/>
        <Text style={{color:theme.foreground,fontWeight:"800"}}>
          {effectiveFilter==="unread"?words.noUnread:effectiveFilter==="archived"?words.noArchived:mode==="requests"||effectiveFilter==="requests"?words.noRequests:words.noChats}
        </Text>
        {effectiveFilter==="all"?<Text style={{color:theme.muted,textAlign:"center"}}>{words.invite}</Text>:null}
        {effectiveFilter==="all"?<Button secondary onPress={()=>router.push("/players")}>{ft("Find players")}</Button>:null}
      </View>:null}
      {!opened&&(visibleThreads.length>0||serverInboxEnabled||effectiveFilter==="groups")?<View style={{gap:4}}>
        <View style={{borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border,flexDirection:"row",alignItems:"center",paddingHorizontal:11}}>
          <Ionicons accessible={false} name="search-outline" size={19} color={theme.accentText}/>
          <TextInput accessibilityLabel="Search conversations by name or username" value={search} onChangeText={setSearch} maxLength={80} returnKeyType="search" onSubmitEditing={serverInboxEnabled?()=>navigateInbox("search"):undefined} placeholder={words.search} placeholderTextColor={theme.muted} style={{flex:1,minWidth:0,minHeight:46,paddingHorizontal:8,backgroundColor:"transparent",color:theme.foreground,...type("body",search||words.search)}} />
        </View>
        {serverInboxEnabled?<View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}><Button secondary disabled={loading||offline||sending} onPress={()=>navigateInbox("search")}>Search all</Button><Button secondary disabled={loading||offline||sending} onPress={()=>navigateInbox("first")}>Clear search</Button></View>:null}
        {effectiveFilter!=="groups"&&!inboxPending&&!offline&&!error&&!matchingThreads.length&&searchingInbox?<Text accessibilityLiveRegion="polite" style={{color:theme.muted,paddingVertical:10}}>{ft("No matching results.")}</Text>:null}
      </View>:null}</View>}
      footer={<View style={{gap:8}}>

      {!opened&&userId&&!cameraTicket&&mode!=="requests"&&(effectiveFilter==="all"||effectiveFilter==="groups")?<HoopChatGroupConversations ownerId={userId} query={search}/>:null}
      {!opened&&effectiveFilter!=="groups"&&serverInboxEnabled&&(requests.length>0||serverPage>1||Boolean(nextCursor)||Boolean(appliedServerQuery))?<><Text style={{color:theme.muted}}>Page {serverPage} · {formatNativeNumber(language,requests.length)} {requests.length===1?"conversation":"conversations"} · {allUnread===null?"Account unread unavailable":`${allUnread} unread across account`}{appliedServerQuery?` · Search: ${appliedServerQuery}`:""}</Text><Button secondary disabled={loading||offline||sending||serverPage<=1} onPress={()=>navigateInbox("previous")}>Previous page</Button><Button secondary disabled={loading||offline||sending||!nextCursor} onPress={()=>navigateInbox("next")}>Next page</Button></>:null}
      {!opened&&effectiveFilter!=="groups"&&!serverInboxEnabled&&(requests.length>0||inboxMore)?<><Text style={{color:theme.muted}}>{formatNativeNumber(language,requests.length)} {requests.length===1?"conversation":"conversations"} loaded{inboxLimit?" · loading limit reached":inboxMore?" · older conversations available":""}. Search covers loaded conversations.</Text>{inboxMore&&!inboxLimit?<Button secondary disabled={loading||offline||sending} onPress={()=>{if(mutationLocked.current||inboxPages.current>=CHAT_INBOX_MAX_PAGES)return;inboxPages.current++;void load();}}>Load older conversations</Button>:null}{syncReadMarkers&&!syncedCounts?<Text style={{color:theme.muted}}>Synced unread counts unavailable.</Text>:null}</>:null}
</View>}/>}

    {opened&&jumpVisible?<Pressable accessibilityRole="button" accessibilityLabel={words.latest} onPress={()=>scrollToLatest(true)} style={{alignSelf:"center",minHeight:44,paddingHorizontal:13,marginBottom:5,borderRadius:22,backgroundColor:theme.accentSurface,flexDirection:"row",alignItems:"center",gap:6}}><Ionicons accessible={false} name="arrow-down" size={16} color={theme.accentText}/><Text style={{color:theme.accentText,...type("action",words.latest)}}>{words.latest}</Text></Pressable>:null}
    {opened&&selected?.status==="accepted"?<View testID="hoopchat-pinned-composer" style={{gap:5,paddingHorizontal:12,paddingTop:5,paddingBottom:embedded?14:8,backgroundColor:theme.background,borderTopWidth:1,borderTopColor:theme.border}}>
          {cameraPhoto?<View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
            <Button disabled={sending||offline||!currentPage||Boolean(retryMedia)} onPress={()=>void attachHandoffCameraPhoto()}>{ft("Attach photo")}</Button>
            <Button secondary disabled={sending} onPress={clearCameraTicket}>{ft("Cancel photo")}</Button>
          </View>:null}
          {storyPhoto?<View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
            <Button disabled={sending||offline||!currentPage||Boolean(retryMedia)} onPress={()=>void attachStoryPhoto()}>Attach Story photo</Button>
            <Button secondary disabled={sending} onPress={clearStoryTicket}>Cancel photo</Button>
          </View>:null}
          {structuredReplies&&replyTarget?.scope===threadScope?<View style={{gap:4}}><Text style={{color:theme.muted}}>{replyId?"Reply linked to a message":"Reply target unavailable"}</Text><Button secondary disabled={sending} onPress={()=>setReplyTarget(null)}>{copy.removeReply}</Button></View>:null}
          <ChatTypingBasketball active={motionActive && Boolean(draft.trim()) && !sending} />
          <ChatTypingBasketball active={typingEnabled&&peerTyping&&motionActive&&!offline} remote label={`${name(selected)} is typing…`} />
          {toolsOpen?<View style={{borderTopWidth:StyleSheet.hairlineWidth,borderColor:theme.border}} testID="hoopchat-attachment-menu"><ScrollView style={{maxHeight:toolsMaxHeight,flexGrow:0}} contentContainerStyle={{padding:8,gap:6,direction}} keyboardShouldPersistTaps="handled">
            {canRetryMedia?<View style={{gap:5}}>
              {retryMedia?.preview?<Image alt={words.photos} accessibilityLabel={words.photos} source={{uri:retryMedia.preview}} resizeMode="contain" style={{width:"100%",height:110,borderRadius:10,backgroundColor:theme.surface}}/>:null}
              <Button disabled={sending||offline} onPress={()=>void retryAttachment()}>{retryMedia?.attempted?ft("Try again"):composerText(language,"send")}</Button>
              <Button secondary disabled={sending} onPress={()=>{discardPendingMedia();setRetryMedia(null);setError("");}}>{ft("Clear")}</Button>
            </View>:null}
            {hoopChatAttachmentsEnabled&&!retryMedia?<ChatCameraPhoto key={threadScope} disabled={sending||offline||!currentPage} onPhoto={acceptCameraPhoto}/>:null}
            {hoopChatAttachmentsEnabled&&!retryMedia?<Button secondary disabled={sending||offline} onPress={()=>void attachFile()}>{words.photos}</Button>:null}
            {hoopChatAttachmentsEnabled&&hoopChatVoiceEnabled&&Platform.OS!=="web"&&!retryMedia?<VoiceMessageControls disabled={sending||offline} onSend={(descriptor,uri)=>void sendVoice(descriptor,uri)} onError={message=>setError(message)}/>:null}
            {durableDelivery?<Button secondary disabled={sending||offline} onPress={()=>void checkDelivery()}>{copy.delivery}</Button>:null}
          </ScrollView></View>:null}
          <View testID="hoopchat-social-composer" style={{flexDirection:"row",direction,alignItems:"flex-end",gap:7,paddingTop:3}}>
            {threadScope&&(hoopChatAttachmentsEnabled||durableDelivery)?<Pressable accessibilityRole="button" accessibilityLabel={words.tools} accessibilityState={{expanded:toolsOpen}} aria-expanded={toolsOpen} onPress={()=>{if(!toolsOpen)Keyboard.dismiss();setToolsScope(toolsOpen?"":threadScope);haptic("tab");}} style={({pressed})=>({width:46,height:46,borderRadius:23,alignItems:"center",justifyContent:"center",backgroundColor:toolsOpen||pressed?theme.accentSurface:theme.surface})}><Ionicons accessible={false} name={toolsOpen?"close":"add"} size={24} color={theme.accentText}/></Pressable>:null}
            <TextInput ref={composerRef} keyboardAppearance={theme.dark?"dark":"light"} accessibilityLabel={ft("Write a message…")} editable={!sending} multiline maxLength={2000} value={draft} onChangeText={noteDraftChange} placeholder={ft("Write a message…")} placeholderTextColor={theme.muted}
              style={{flex:1,minWidth:0,minHeight:48,maxHeight:120,textAlignVertical:"top",paddingHorizontal:14,paddingVertical:11,backgroundColor:theme.surface,color:theme.foreground,borderRadius:23,borderWidth:StyleSheet.hairlineWidth,borderColor:theme.border,...type("body",draft||ft("Write a message…"))}} />
            <Pressable accessibilityRole="button" accessibilityLabel={sending?copy.sending:composerText(language,"send")} accessibilityState={{disabled:sending||offline||!draft.trim(),busy:sending}} disabled={sending||offline||!draft.trim()} onPress={()=>void send()}
              style={({pressed})=>({width:48,height:48,borderRadius:24,alignItems:"center",justifyContent:"center",backgroundColor:theme.button,opacity:(sending||offline||!draft.trim()) ? .45 : pressed ? .7 : 1})}>
              <Ionicons accessible={false} name="send" size={20} color={theme.onButton}/>
            </Pressable>
          </View>
    </View>:null}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
