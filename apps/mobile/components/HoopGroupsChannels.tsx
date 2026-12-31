import { discussionMemberColor } from "../../../lib/hoopgroups/discussion-presentation";
import { InstantPressable } from "./InstantPressable";
import { CommunityCardPress } from "./CommunityCardPress";
import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import {readGroupActivity,createGroupActivityRefresh,type GroupActivity} from "../src/native/groupActivity";
import {groupActivityCountText} from "../../../lib/mobile-copy/group-activity-copy";
import { canPostInGroupCategory } from "../../../lib/hoopgroups/posting-role";
import {groupCommentUrl,readExactGroupComment,useCommentChecks} from "../src/native/commentActions";
import {findReplyGif,ReplyGif} from "./ReplyGif";
import {isLegacyGifOnlyReply} from "../src/native/replyGifs";
import { Ionicons } from "@expo/vector-icons";
import {socialSurfaceLayout} from "../src/native/socialSurfaceLayout";
import { BrandMoment } from "./BrandMoment";
import {ConversationList,type ConversationListHandle} from "./chat/ConversationList";
import {useMotionSetting} from "../src/motion/Provider";
import type {ReactNode} from "react";
import {communityDialogText,type CommunityDialogKey} from "../../../lib/mobile-copy/community-dialog-copy";
import {nativeDirection} from "../src/native/languageCopy";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { formatNativeDate,formatNativeNumber } from "../src/native/languageFormat";
import { blockNativeAccount } from "../src/native/accountBlocking";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Alert, AppState, Keyboard, KeyboardAvoidingView, Platform, Pressable, Share, Text, TextInput, View, useWindowDimensions } from "react-native";
import { appendGroupPostAccent, appendGroupPostMarker, groupPostAccents, groupPostMarkers } from "../src/native/groupPostAccents.mjs";
import { useFocusEffect, useRouter } from "expo-router";
import { HeaderHeightContext } from "@react-navigation/elements";
import { BrandHeading } from "./BrandHeading";
import { GlassSurface } from "./GlassSurface";
import { Button, GlassCard } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { supabase } from "../src/lib/supabase";
import { requireOnline, useNetwork } from "../src/native/network";
import { useMfaSession } from "../src/native/mfa";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useNativeDraft } from "../src/native/drafts";
import { GroupModerationPanel } from "./GroupModerationPanel";
import { Skeleton } from "./Motion";
import { HoopCheckLoading } from "./HoopCheckLoading";
import { randomUUID } from "expo-crypto";
import { deleteItemAsync, getItemAsync, setItemAsync, WHEN_UNLOCKED_THIS_DEVICE_ONLY } from "../src/lib/scopedSecureStore";
import { createGroupOutbox } from "../src/native/hoopGroupsOutbox";
import { readGroupUnread,markGroupVisibleRead,type GroupUnread } from "../src/native/hoopGroupsRead";
import { prepareGroupSend, submitGroupSend, type GroupSend } from "../src/native/hoopGroupsSend";
import {GroupAccessPanel} from "./GroupAccessPanel";
import {groupDirectorySearching,readGroupDirectoryPage,type DirectoryMode} from "../src/native/groupDirectoryPage";
import {resolveGroupChannelLink} from "../src/native/groupAlertLinks";
import {readGroupChannelAccess,readGroupBlockedIds} from "../src/native/hoopGroupsChannelAccess";
import { readGroupChannelBatch } from "../src/native/hoopGroupsReadBatch";
import { createGroupRefreshQueue } from "../src/native/hoopGroupsRefresh";
import { awaitAbortable } from "../src/native/awaitAbortable";
import { readWithDeadline } from "../src/native/readDeadline";
import { withHoopChatDeadline } from "../src/native/hoopChatLoad";
import { setGroupMembership } from "../src/native/groupMembership";
import { confirmGroupMutation, groupCreationSlug, groupChannelSlug } from "../src/native/groupMutation";
import { findInvitedGroup, parseGroupInvite } from "../src/native/deepLinks";
import { orderGroupsForRole, recommendedGroupIds } from "../../../lib/hoopgroups/discovery";

type Space = { id:string;slug:string;name:string;category:string;description:string;owner_id:string|null;accent_color:string;icon_key:string };
type Channel = { id:string;space_id:string;name:string;slug:string;sort_index:number };
const GROUP_POST_FIELDS: string = "id,author_id,body,moderation_status,created_at";
const GROUP_POST_REPLY_FIELDS: string = GROUP_POST_FIELDS+",reply_to_id,was_reply";
type Post = { id:string;author_id:string;body:string;moderation_status:string;created_at:string;reply_to_id?:string|null;was_reply?:boolean };
function validateGroupPostRows(value:unknown,replies:boolean):Post[]{
 if(!Array.isArray(value)||value.length>100)throw Error("Invalid group post response.");
 return value.map(row=>{
  if(!row||typeof row!=="object"||typeof row.id!=="string"||typeof row.author_id!=="string"||typeof row.body!=="string"||typeof row.moderation_status!=="string"||typeof row.created_at!=="string"||!Number.isFinite(Date.parse(row.created_at))||(replies&&(typeof row.was_reply!=="boolean"||!(row.reply_to_id===null||typeof row.reply_to_id==="string"))))throw Error("Invalid group post response.");
  return {id:row.id,author_id:row.author_id,body:row.body,moderation_status:row.moderation_status,created_at:row.created_at,...(replies?{reply_to_id:row.reply_to_id,was_reply:row.was_reply}:{})};
 });
}

import {DestructiveActionSheet} from "./DestructiveActionSheet";
const ownerWithdrawalEnabled=process.env.EXPO_PUBLIC_HOOPGROUPS_WITHDRAW_ENABLED==="true";
const commentActionsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_COMMENT_ACTIONS==="true";
const groupAlertsEnabled=process.env.EXPO_PUBLIC_HOOPGROUPS_ALERTS_ENABLED==="true";
const privateAccessEnabled=process.env.EXPO_PUBLIC_HOOPGROUPS_PRIVATE_ACCESS_ENABLED==="true";
const directoryEnabled=privateAccessEnabled&&process.env.EXPO_PUBLIC_HOOPGROUPS_DIRECTORY_ENABLED==="true";
const outbox = Platform.OS === "web" ? null : createGroupOutbox({
  getItem: key => getItemAsync(key),
  setItem: (key, value) => setItemAsync(key, value, { keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  removeItem: key => deleteItemAsync(key),
});
const repliesEnabled=process.env.EXPO_PUBLIC_HOOPGROUPS_REPLIES_ENABLED==="true";
const readStateEnabled=process.env.EXPO_PUBLIC_HOOPGROUPS_READ_STATE_ENABLED==="true";
const colorOptions = { orange:"#FF873C", blue:"#60A5FA", purple:"#A78BFA", green:"#4ADE80", pink:"#F472B6", gold:"#FBBF24" } as const;
const iconOptions = { basketball:"🏀", flame:"🔥", globe:"🌐", star:"⭐", trophy:"🏆", users:"👥" } as const;
const accent = (name:string) => colorOptions[name as keyof typeof colorOptions] ?? colorOptions.orange;
const emblem = (name:string) => iconOptions[name as keyof typeof iconOptions] ?? iconOptions.basketball;
const EMPTY_CHANNEL_POSTS: Post[]=[];

export default function HoopGroupsChannels({inviteSlug = null,invitationHint=null,discussionHint=null,commentParent=null,commentHint=null,fromChat=false,header}:{inviteSlug?:string|null;invitationHint?:string|null;discussionHint?:string|null;commentParent?:string|null;commentHint?:string|null;fromChat?:boolean;header?:ReactNode}) {
  const {account}=useNativeAccount();
  const {offline}=useNetwork();
  const security = useMfaSession();
  const [previous,setPrevious] = useState<{id:string;role:string}|null>(null);
  const verifiedId = account?.user.id;
  const verifiedRole = account?.user.accountType || "";
  useEffect(() => {
    if (verifiedId) setPrevious({id:verifiedId,role:verifiedRole});
    else if (previous?.id !== security.owner) setPrevious(null);
  }, [previous?.id, security.owner, verifiedId, verifiedRole]);
  const expiresAt = security.state?.expiresAt;
  useEffect(() => {
    if (verifiedId || !previous || !expiresAt) return;
    const expiry = setTimeout(() => setPrevious(null), Math.max(0, expiresAt - Date.now()));
    const resume = AppState.addEventListener("change", state => {
      if (state === "active" && expiresAt <= Date.now()) setPrevious(null);
    });
    return () => { clearTimeout(expiry); resume.remove(); };
  }, [expiresAt, previous, verifiedId]);
  const cached = outbox && security.phase === "ready" && expiresAt
    && previous?.id === security.owner ? previous : null;
  // Cached identity only retains local composer state. Replay always uses the
  // live caller and the existing membership/RLS boundary.
  const userId = verifiedId || cached?.id || "";
  // Never carry a previous account's local membership, drafts or requests across identities.
  return <ScopedHoopGroups key={JSON.stringify([userId,privateAccessEnabled&&(offline||!verifiedId),inviteSlug,discussionHint,invitationHint,fromChat,commentParent,commentHint])} userId={userId} offline={offline||!verifiedId} role={verifiedRole||cached?.role||""} inviteSlug={inviteSlug} invitationHint={invitationHint} discussionHint={discussionHint} commentParent={commentParent} commentHint={commentHint} fromChat={fromChat} header={header} />;
}
function ScopedHoopGroups({userId,offline,role,inviteSlug,invitationHint,discussionHint,commentParent,commentHint,fromChat,header}:{userId:string;offline:boolean;role:string;inviteSlug:string|null;invitationHint:string|null;discussionHint:string|null;commentParent:string|null;commentHint:string|null;fromChat:boolean;header?:ReactNode}) {
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const ct=(key:CommunityDialogKey)=>communityDialogText(language,key);
  const direction=nativeDirection(language);
  const theme=useEntryTheme(),router=useRouter();
  const headerHeight=useContext(HeaderHeightContext)??0;
  const {width,height,fontScale}=useWindowDimensions();
  const {wrapTabs}=socialSurfaceLayout(width,height,fontScale);
  const [spaces,setSpaces]=useState<Space[]>([]);
  const [channels,setChannels]=useState<Channel[]>([]);
  const [joined,setJoined]=useState<string[]>([]);
  const [joinIntent,setJoinIntent]=useState<string|null>(null);
  const [unconfirmedJoin,setUnconfirmedJoin]=useState<string|null>(null);
  const [spaceId,setSpaceId]=useState("");
  const [handledInvite,setHandledInvite]=useState<string|null>(null);
  const [inviteUnavailable,setInviteUnavailable]=useState(false);
  const [channelId,setChannelId]=useState("");
  const [postSnapshot,setPostSnapshot]=useState<{channelId:string;posts:Post[];activity?:GroupActivity|null}|null>(null);
  const list=useRef<ConversationListHandle>(null);
  const reduced=useMotionSetting();
  const jumpToVisiblePost = useCallback((id:string) => list.current?.scrollToKey("post:"+id,!reduced),[reduced]);
  const [postLoading,setPostLoading]=useState(false);
  const [unreadSnapshot,setUnreadSnapshot]=useState<{channelId:string;counts:GroupUnread}|null>(null);
  const [postError,setPostError]=useState("");
  const [postRefresh,setPostRefresh]=useState(0);
  const [composerChannel,setComposerChannel]=useState<string|null>(null);
  const [quickReplyPost,setQuickReplyPost]=useState<string|null>(null);
  const [accentChannel,setAccentChannel]=useState<string|null>(null);
  const [submitIssue,setSubmitIssue]=useState<{channelId:string;message:string}|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [withdrawTarget,setWithdrawTarget]=useState<{owner:string;channel:string;id:string}|null>(null);
  const mutationLocked=useRef(false);
  const groupMutationController=useRef<AbortController|null>(null);
  const pendingCreation=useRef<{draft:string;slug:string}|null>(null);
  useFocusEffect(useCallback(()=>()=>groupMutationController.current?.abort(),[]));
  const pendingSend=useRef<GroupSend|null>(null);
  const delivery=useRef<AbortController|null>(null);
  const activeOutbox=useRef<AbortController|null>(null);
  const [queued,setQueued]=useState<GroupSend|null>(null);
  const [outboxReady,setOutboxReady]=useState<string|null>(null);
  const [delivering,setDelivering]=useState(false);
  const [outboxEpoch,setOutboxEpoch]=useState(0);
  const [error,setError]=useState("");
  const [revision,setRevision]=useState(0);
  const [query,setQuery]=useState("");
  const ignoredDirectoryLink=useRef<{invite:string|null;discussion:string|null}>({invite:null,discussion:null});
  const directoryInput=useRef<{query:string;mode:DirectoryMode;stack:(string|null)[];slug:string|null}>({query:"",mode:"all",stack:[null],slug:null});
  const [directoryNext,setDirectoryNext]=useState<string|null>(null),[directoryPage,setDirectoryPage]=useState(1),[directoryApplied,setDirectoryApplied]=useState("");
  const [filter,setFilter]=useState<"discover"|"recommended"|"joined"|"mine">("discover");
  const [creating,setCreating]=useState(false);
  const [newName,setNewName]=useState("");
  const [newDescription,setNewDescription]=useState("");
  const [newCategory,setNewCategory]=useState("global");
  const [newChannel,setNewChannel]=useState("");
  const [editing,setEditing]=useState(false);
  const [editingGroupId,setEditingGroupId]=useState("");
  const [editName,setEditName]=useState("");
  const [editDescription,setEditDescription]=useState("");
  const [editColor,setEditColor]=useState<keyof typeof colorOptions>("orange");
  const [editIcon,setEditIcon]=useState<keyof typeof iconOptions>("basketball");

  const safetyToken=useCallback(async function safetyToken() {
    await requireOnline();
    const session=await readWithDeadline(()=>supabase.auth.getSession());
    if(session.error||session.data.session?.user.id!==userId)throw Error("Sign in again.");
    const token=session.data.session.access_token;
    if(!token||token.length>16384||/\s/.test(token))throw Error("Sign in again.");
    const verified=await readWithDeadline(()=>supabase.auth.getUser(token));
    if(verified.error||verified.data.user?.id!==userId)throw Error("Sign in again.");
    const latest=await readWithDeadline(()=>supabase.auth.getSession());
    if(latest.error||latest.data.session?.user.id!==userId||latest.data.session.access_token!==token)throw Error("Sign in again.");
    return token;
  },[userId]);

  useFocusEffect(useCallback(()=> {
    if(!userId || offline) {if(privateAccessEnabled||!userId){setSpaces([]);setChannels([]);setJoined([]);}setPostSnapshot(null);setUnreadSnapshot(null);setLoading(false);return;}
    let alive=true;
    const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),15000);
    async function load() {
      setLoading(true);setError("");setDirectoryNext(null);
      try{
        const token=await safetyToken();
        if(!alive||controller.signal.aborted)return;
        const header="Bearer "+token;
        const shouldOpenDiscussion=Boolean((groupAlertsEnabled||fromChat||(commentActionsEnabled&&commentHint&&commentParent))&&discussionHint&&(!directoryEnabled||discussionHint!==ignoredDirectoryLink.current.discussion));
        const [listed,linked]=await Promise.all([
          (async()=>{
            let directory:Awaited<ReturnType<typeof readGroupDirectoryPage>>|null=null;
            if(directoryEnabled){
              const d=directoryInput.current;
              directory=await readGroupDirectoryPage(supabase,userId,header,{query:d.query,mode:d.mode,after:d.stack.at(-1)??null},controller.signal);
              const shared=d.slug||(inviteSlug!==ignoredDirectoryLink.current.invite?inviteSlug:null);
              if(shared&&/^[a-z0-9-]{3,60}$/.test(shared)&&!directory.spaces.some(s=>s.slug===shared)){
                const linked=await readGroupDirectoryPage(supabase,userId,header,{query:"",mode:"all",after:null,slug:shared},controller.signal);
                directory.spaces.unshift(...linked.spaces);directory.channels.unshift(...linked.channels);directory.joined.push(...linked.joined);
              }
              if(!alive||controller.signal.aborted)return null;
            }
            const [a,b,c]=directory?[
              {data:directory.spaces,error:null},{data:directory.channels,error:null},{data:directory.joined.map(space_id=>({space_id})),error:null}
            ]:await Promise.all([
              supabase.from("hoop_group_spaces").select("id,slug,name,category,description,owner_id,accent_color,icon_key").order("name").setHeader("Authorization",header).abortSignal(controller.signal),
              supabase.from("hoop_group_channels").select("id,space_id,name,slug,sort_index").order("sort_index").setHeader("Authorization",header).abortSignal(controller.signal),
              supabase.from("hoop_group_members").select("space_id").eq("user_id",userId).setHeader("Authorization",header).abortSignal(controller.signal),
            ]);
            if(a.error||b.error||c.error||controller.signal.aborted)throw Error("HoopGroups channels are not available yet.");
            return {directory,spaces:(a.data||[]) as Space[],channels:(b.data||[]) as Channel[],memberIds:(c.data||[]).map(row=>row.space_id)};
          })(),
          shouldOpenDiscussion&&discussionHint?resolveGroupChannelLink(supabase,userId,discussionHint,header,controller.signal):Promise.resolve(null),
        ]);
        if(!alive||!listed||controller.signal.aborted)return;
        // Neither lookup publishes until the original authenticated owner and
        // exact bearer are verified again, including private linked channels.
        const current=await safetyToken();
        if(!alive||controller.signal.aborted||current!==token)throw Error("Account changed. Refresh HoopGroups.");
        const {directory,spaces,channels,memberIds}=listed;
        if(linked){if(!spaces.some(s=>s.id===linked.space.id))spaces.unshift(linked.space);if(!channels.some(c=>c.id===linked.channel.id))channels.unshift(linked.channel);if(!memberIds.includes(linked.space.id))memberIds.push(linked.space.id);setSpaceId(linked.space.id);setChannelId(linked.channel.id);setQuery("");setFilter("discover");}
        else {if(shouldOpenDiscussion)setError("This discussion is no longer available.");setSpaceId(current=>spaces.some(row=>row.id===current)?current:"");}
        setSpaces(spaces);setChannels(channels);setJoined(memberIds);
        setUnconfirmedJoin(current=>current&&spaces.some(space=>space.id===current)?null:current);
        if(directory){setDirectoryNext(directory.next);setDirectoryPage(directoryInput.current.stack.length);setDirectoryApplied(directoryInput.current.query);}
      }catch(failure){controller.abort();if(alive){setSpaces([]);setChannels([]);setJoined([]);setPostSnapshot(null);setError(failure instanceof Error?failure.message:"Could not open HoopGroups.");}}
      finally{clearTimeout(deadline);if(alive)setLoading(false);}
    }
    void load();
    return ()=>{alive=false;clearTimeout(deadline);controller.abort();setPostSnapshot(null);if(privateAccessEnabled)setJoined([]);};
  },[userId,offline,revision,safetyToken,discussionHint,inviteSlug,fromChat]));

  useEffect(()=>{
    if(!inviteSlug){setHandledInvite(null);setInviteUnavailable(false);return;}
    if(loading||error||offline||!userId||handledInvite===inviteSlug)return;
    const invited=findInvitedGroup(spaces,inviteSlug);
    setHandledInvite(inviteSlug);
    setInviteUnavailable(!invited);
    if(invited){setQuery("");setFilter("discover");setSpaceId(invited.id);}
  },[inviteSlug,spaces,loading,error,offline,userId,handledInvite]);

  const ordered=useMemo(()=>orderGroupsForRole(spaces,role),[spaces,role]);
  const recommendations=useMemo(()=>recommendedGroupIds(spaces,role,userId,joined),[spaces,role,userId,joined]);
  const filtered=ordered.filter(space=>{
    if(filter==="recommended" && !recommendations.has(space.id))return false;
    if(filter==="joined" && !joined.includes(space.id))return false;
    if(filter==="mine" && space.owner_id!==userId)return false;
    const needle=query.trim().toLocaleLowerCase();
    return directoryEnabled || !needle || [space.name,space.description,space.category].some(value=>value.toLocaleLowerCase().includes(needle));
  });
  // A requested slug only resolves to an authorized visible row. Never fall back to another group.
  const selected=inviteSlug?spaces.find(item=>item.slug===inviteSlug):spaces.find(item=>item.id===spaceId);
  const showDirectory=!inviteSlug&&!discussionHint&&!selected;
  const roleCanPost=Boolean(selected&&canPostInGroupCategory(role,selected.category));
  const availableChannels=channels.filter(item=>item.space_id===selected?.id);
  const channel=availableChannels.find(item=>item.id===channelId)||availableChannels[0];
  const member=Boolean(selected&&joined.includes(selected.id));
  const posts=!offline&&member&&channel&&postSnapshot?.channelId===channel.id?postSnapshot.posts:EMPTY_CHANNEL_POSTS;
  const approvedDiscussionPosts=useMemo(()=>new Map(posts.filter(post=>post.moderation_status==="approved").map(post=>[post.id,post])),[posts]);
  const jumpedComment=useRef<string|null>(null);
  const sharedCommentVisible=Boolean(commentActionsEnabled&&channel?.id===discussionHint&&commentHint&&posts.some(post=>post.id===commentHint&&post.reply_to_id===commentParent&&post.moderation_status==="approved"));
  useEffect(()=>{
    if(!sharedCommentVisible||!commentHint||jumpedComment.current===commentHint)return;
    const frame=requestAnimationFrame(()=>{jumpedComment.current=commentHint;jumpToVisiblePost(commentHint);});
    return ()=>cancelAnimationFrame(frame);
  },[sharedCommentVisible,commentHint,jumpToVisiblePost]);
  const unread=!offline&&member&&channel&&unreadSnapshot?.channelId===channel.id?unreadSnapshot.counts:null;
  const draftOwner=member&&channel&&roleCanPost?userId:undefined;
  const [draft,setDraft]=useNativeDraft("hoopgroups:draft:"+(channel?.id??""),draftOwner);
  const [replyId,setReply]=useNativeDraft("hoopgroups:reply:"+(channel?.id??""),draftOwner);
  const clearDraft=useCallback(()=>{setDraft("");setReply("");},[setDraft,setReply]);
  const submitError=submitIssue?.channelId===channel?.id?submitIssue?.message:"";
  const replyParent=approvedDiscussionPosts.get(replyId);
  const discussionAuthor=(post:Post)=>post.author_id===userId?"You":"Community member";
  const discussionExcerpt=(post:Post)=>findReplyGif(post.body)?"GIF":post.body.trim().replace(/\s+/g," ").slice(0,120);
  function selectChannel(next:string) {
    setQuickReplyPost(null);
    if (channel?.id===next||busy) return;
    Keyboard.dismiss();
    setChannelId(next);
    setAccentChannel(null);
    setComposerChannel(null);
  }
  const managing=editing&&editingGroupId===selected?.id;
  function navigateDirectory(direction:"search"|"clear"|"next"|"previous",mode:"discover"|"recommended"|"joined"|"mine"=filter){
    if(!directoryEnabled||offline||loading||busy||mutationLocked.current||draft.trim())return;
    const current=directoryInput.current;
    if(direction==="next"){if(!directoryNext)return;current.stack.push(directoryNext);}
    else if(direction==="previous"){if(current.stack.length<=1)return;current.stack.pop();}
    else {current.stack=[null];current.query=direction==="clear"?"":query.trim().slice(0,80);if(direction==="clear")setQuery("");current.mode=mode==="discover"?"all":mode;setFilter(mode);}
    ignoredDirectoryLink.current={invite:inviteSlug,discussion:discussionHint};current.slug=null;setDirectoryNext(null);setSpaceId("");setChannelId("");setPostSnapshot(null);setUnreadSnapshot(null);setEditing(false);setRevision(v=>v+1);
  }
  const queueScope = member && roleCanPost && channel && userId && (!privateAccessEnabled||!offline) ? channel.id : null;
  const saved = queued?.channel === queueScope && queued.owner===userId && outboxReady===queueScope ? queued : null;

  const deliverQueued = useCallback(async (message: GroupSend, spaceId: string, controller: AbortController) => {
    if (!outbox || message.owner!==userId || controller.signal.aborted || delivery.current || (AppState.currentState!==null&&AppState.currentState!=="active")) return;
    setSubmitIssue(current=>current?.channelId===message.channel?null:current);
    delivery.current = controller;
    setDelivering(true);
    const signal = controller.signal;
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const token = await safetyToken();
      if (signal.aborted) return;
      const bearer = "Bearer " + token;
      const membership = await supabase.from("hoop_group_members").select("space_id")
        .eq("space_id", spaceId).eq("user_id", message.owner)
        .setHeader("Authorization", bearer).abortSignal(signal).maybeSingle();
      if (signal.aborted) return;
      if (membership.error || membership.data?.space_id !== spaceId) throw Error("Group membership could not be verified.");
      if(privateAccessEnabled){
        const access=await readGroupChannelAccess(supabase,spaceId,message.channel,bearer,signal);
        if(signal.aborted||!access.channelVisible)throw Error("Channel access changed.");
      }
      if(signal.aborted||await safetyToken()!==token||signal.aborted)throw Error("Session changed.");
      await submitGroupSend(supabase, message, bearer, signal);
      if (signal.aborted) return;
      const currentToken = await safetyToken();
      if (signal.aborted || currentToken !== token) return;
      await outbox.remove(message);
      if (!signal.aborted) {
        setQueued(current => current?.id === message.id ? null : current);
        setPostRefresh(value => value + 1);
      }
    } catch {
      if (!signal.aborted) setSubmitIssue({channelId:message.channel,message:"Saved message could not be confirmed. Retry or remove it."});
    } finally {
      clearTimeout(timeout);
      if (delivery.current === controller) {
        delivery.current = null;
        setDelivering(false);
      }
    }
  }, [safetyToken,userId]);

  useFocusEffect(useCallback(() => {
    if (!outbox || !queueScope || !channel) return;
    const controller = new AbortController();
    activeOutbox.current = controller;
    setOutboxReady(null);
    const appState=AppState.addEventListener("change",state=>{
      if(state!=="active"){controller.abort();delivery.current?.abort();setQueued(null);setOutboxReady(null);}
      else setOutboxEpoch(value=>value+1);
    });
    async function loadSaved(){
      if(AppState.currentState!==null&&AppState.currentState!=="active")return null;
      if(privateAccessEnabled){
        const token=await safetyToken();
        const access=await readGroupChannelAccess(supabase,channel!.space_id,queueScope!,"Bearer "+token,controller.signal);
        if(controller.signal.aborted||!access.channelVisible||await safetyToken()!==token||controller.signal.aborted)throw Error("Channel access changed.");
      }
      return outbox!.load(userId,queueScope!);
    }
    void loadSaved().then(message => {
      if (controller.signal.aborted || (AppState.currentState!==null&&AppState.currentState!=="active")) return;
      if(message&&message.owner!==userId)return;
      setQueued(message);
      setOutboxReady(queueScope);
      if (message && !offline) void deliverQueued(message, channel.space_id, controller);
    }).catch(() => {
      if (!controller.signal.aborted) setSubmitIssue({channelId:queueScope,message:"Saved messages could not be opened. Retry loading saved messages."});
    });
    return () => {
      appState.remove();
      controller.abort();
      activeOutbox.current = null;
      setQueued(null);setOutboxReady(null);
      delivery.current?.abort();
      delivery.current = null;
      setDelivering(false);
    };
  }, [userId, queueScope, channel?.space_id, offline, deliverQueued, safetyToken, outboxEpoch]));

  useFocusEffect(useCallback(()=>{
    if(!userId||offline||!member||!channel?.id){setPostSnapshot(null);setPostLoading(false);setPostError("");return;}
    let alive=true;
    let activeController:AbortController|null=null;
    const activityRefresh=createGroupActivityRefresh();
    let running=false;
    let initial=true;
    let resumePending=false;
    // No raw Realtime channel without a verified explicit public classification.
    let socketAllowed=false;
    let realtime:ReturnType<typeof supabase.channel>|null=null;
    setPostSnapshot(null);setUnreadSnapshot(null);setPostError("");
    const queue=createGroupRefreshQueue(()=>alive&&(AppState.currentState==="active"||AppState.currentState===null),()=>{
      if(running)resumePending=true;else void loadPosts();
    });
    function stopRealtime(){
      const previous=realtime;realtime=null;queue.cancel();resumePending=false;
      if(previous)void supabase.removeChannel(previous);
    }
    function startRealtime(){
      if(realtime||!socketAllowed||!alive||(AppState.currentState!=="active"&&AppState.currentState!==null)||process.env.EXPO_PUBLIC_HOOPGROUPS_REALTIME_ENABLED!=="true")return;
      const filter="channel_id=eq."+channel!.id;
      const subscription=supabase.channel("hoopgroups-native:"+userId+":"+channel!.id)
        .on("postgres_changes",{event:"INSERT",schema:"public",table:"hoop_group_posts",filter},()=>{if(realtime===subscription)queue.request();})
        .on("postgres_changes",{event:"UPDATE",schema:"public",table:"hoop_group_posts",filter},()=>{if(realtime===subscription)queue.request();});
      realtime=subscription;
      subscription.subscribe(status=>{
        if(realtime!==subscription)return;
        if(status==="SUBSCRIBED")queue.request();
        else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"||status==="CLOSED"){
          // Drop a dead subscription. The existing verified polling read is
          // the only path to reconnect, and must recheck membership first.
          stopRealtime();
        }
      });
    }
    async function loadPosts(){
      if(!alive||running||!(AppState.currentState==="active"||AppState.currentState===null))return;
      running=true;activityRefresh.cancel();
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
      activeController=controller;
      const read = <T,>(task:()=>PromiseLike<T>) => awaitAbortable(task,controller.signal,"Channel read canceled");
      if(initial)setPostLoading(true);
      try{
        const token=await read(()=>safetyToken());
        if(!alive||controller.signal.aborted)return;
        const membership=await read(()=>supabase.from("hoop_group_members").select("space_id")
          .eq("space_id",channel!.space_id).eq("user_id",userId)
          .setHeader("Authorization","Bearer "+token).abortSignal(controller.signal).maybeSingle());
        if(!alive||controller.signal.aborted)return;
        if(membership.error)throw Error("Membership could not be verified.");
        if(membership.data?.space_id!==channel!.space_id){
          stopRealtime();setJoined(current=>current.filter(id=>id!==channel!.space_id));setPostSnapshot(null);setUnreadSnapshot(null);clearDraft();pendingSend.current=null;activeOutbox.current?.abort();delivery.current?.abort();setQueued(null);setOutboxReady(null);if(privateAccessEnabled){setSpaces(previous=>previous.filter(s=>s.id!==channel!.space_id));setChannels(previous=>previous.filter(c=>c.space_id!==channel!.space_id));}return;
        }
        if(privateAccessEnabled){
          const access=await read(()=>readGroupChannelAccess(supabase,channel!.space_id,channel!.id,"Bearer "+token,controller.signal));
          if(!alive||controller.signal.aborted)return;
          socketAllowed=access.channelVisible&&!access.private;
          if(!socketAllowed)stopRealtime();
          if(!access.channelVisible){
            setPostSnapshot(null);setUnreadSnapshot(null);clearDraft();pendingSend.current=null;activeOutbox.current?.abort();delivery.current?.abort();setQueued(null);setOutboxReady(null);
            setChannels(previous=>previous.filter(c=>access.spaceVisible?c.id!==channel!.id:c.space_id!==channel!.space_id));
            if(!access.spaceVisible){setSpaces(previous=>previous.filter(s=>s.id!==channel!.space_id));setJoined(previous=>previous.filter(id=>id!==channel!.space_id));}
            throw Error("Channel access changed.");
          }
        }
        const blocked=await read(()=>readGroupBlockedIds(supabase,userId,"Bearer "+token,controller.signal));
        if(!alive||controller.signal.aborted)return;
        const [{data},counts]=await readGroupChannelBatch(
          ()=>read(async()=>{
            const result=await supabase.from("hoop_group_posts")
              .select(repliesEnabled?GROUP_POST_REPLY_FIELDS:GROUP_POST_FIELDS)
              .eq("channel_id",channel!.id).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100)
              .setHeader("Authorization","Bearer "+token).abortSignal(controller.signal);
            if(result.error)throw Error("Channel messages could not be loaded.");
            return result;
          }),
          readStateEnabled?()=>read(()=>readGroupUnread(supabase,channel!.space_id,"Bearer "+token,controller.signal)):undefined);
        if(controller.signal.aborted)throw Error("Channel read canceled");
        if(privateAccessEnabled){
          const access=await read(()=>readGroupChannelAccess(supabase,channel!.space_id,channel!.id,"Bearer "+token,controller.signal));
          if(!alive||controller.signal.aborted)return;
          socketAllowed=access.channelVisible&&!access.private;
          if(!socketAllowed)stopRealtime();
          if(!access.channelVisible){
            setPostSnapshot(null);setUnreadSnapshot(null);clearDraft();pendingSend.current=null;activeOutbox.current?.abort();delivery.current?.abort();setQueued(null);setOutboxReady(null);
            setChannels(previous=>previous.filter(c=>access.spaceVisible?c.id!==channel!.id:c.space_id!==channel!.space_id));
            if(!access.spaceVisible){setSpaces(previous=>previous.filter(s=>s.id!==channel!.space_id));setJoined(previous=>previous.filter(id=>id!==channel!.space_id));}
            throw Error("Channel access changed.");
          }
        }
        const validated=validateGroupPostRows(data??[],repliesEnabled);
        const exact=commentActionsEnabled&&channel!.id===discussionHint&&commentParent&&commentHint&&!validated.some(row=>row.id===commentHint&&row.reply_to_id===commentParent&&row.moderation_status==="approved")
          ?await read(()=>readExactGroupComment(supabase,channel!.id,commentParent,commentHint,"Bearer "+token,controller.signal)).catch(()=>null):null;
        const current=await read(()=>safetyToken());
        if(!alive||controller.signal.aborted||current!==token)throw Error("Session changed. Refresh the channel.");
        if(AppState.currentState!=="active"&&AppState.currentState!==null)return;
        if(alive)setUnreadSnapshot(counts?{channelId:channel!.id,counts}:null);
        if(alive)setPostSnapshot({channelId:channel!.id,activity:null,posts:[...(exact&&!blocked.has(exact.author_id)?[exact]:[]),...validated.filter(post=>!blocked.has(post.author_id)).filter(post=>post.moderation_status==="approved"||post.author_id===userId&&post.moderation_status==="pending").reverse()]});
        if(process.env.EXPO_PUBLIC_HOOPGROUPS_MEMBER_COUNT_ENABLED==="true") activityRefresh.run(async signal=>{
          const value=await readGroupActivity(supabase,channel!.space_id,"community","Bearer "+token,signal);
          return !signal.aborted&&await safetyToken()===token?value:null;
        },value=>{if(alive&&(AppState.currentState==="active"||AppState.currentState===null))setPostSnapshot(previous=>previous?.channelId===channel!.id?{...previous,activity:value}:previous);});
        startRealtime();
        setPostError("");
      }catch{if(alive){const refreshAfterCancel=controller.signal.aborted&&resumePending;stopRealtime();if(refreshAfterCancel)resumePending=true;setUnreadSnapshot(null);setPostError("Channel messages or block status could not be verified.");setPostSnapshot(null);}}
      finally{
        clearTimeout(timer);if(activeController===controller)activeController=null;running=false;initial=false;
        if(alive){setPostLoading(false);if(resumePending){resumePending=false;void loadPosts();}}
      }
    }
    void loadPosts();
    const refreshTimer=setInterval(()=>void loadPosts(),25000);
    const appState=AppState.addEventListener("change",state=>{
      if(state==="active"){if(running)resumePending=true;else void loadPosts();}
      else {activityRefresh.cancel();stopRealtime();resumePending=false;activeController?.abort();setUnreadSnapshot(null);setPostSnapshot(null);}
    });
    return()=>{alive=false;activityRefresh.dispose();stopRealtime();queue.dispose();clearInterval(refreshTimer);appState.remove();activeController?.abort();setPostSnapshot(null);};
  },[userId,offline,member,channel?.id,revision,postRefresh,safetyToken,clearDraft]));

  async function join() {
    if(!selected||!userId||offline||busy||member||unconfirmedJoin===selected.id)return;
    const spaceId=selected.id;
    if(mutationLocked.current)return;
    mutationLocked.current=true;setBusy(true);setJoinIntent(spaceId);setError("");
    const controller=new AbortController();groupMutationController.current=controller;
    const deadline=setTimeout(()=>controller.abort(),15000);
    try{
      await awaitAbortable(()=>requireOnline(),controller.signal,"Group membership could not be verified.");
      const result=await awaitAbortable(()=>setGroupMembership(supabase,userId,spaceId,true,controller.signal),controller.signal,"Group membership change could not be confirmed. Refresh before retrying.");
      if(controller.signal.aborted||groupMutationController.current!==controller)return;
      if(!result.joined||result.spaceId!==spaceId)throw Error("Group membership change could not be confirmed. Refresh before retrying.");
      setJoined(current=>[...new Set([...current,result.spaceId])]);
      setUnconfirmedJoin(null);
    }catch(failure){setUnconfirmedJoin(spaceId);setError(failure instanceof Error?failure.message:"Join failed.");setRevision(value=>value+1);}
    finally{
      clearTimeout(deadline);
      if(groupMutationController.current===controller)groupMutationController.current=null;
      setJoinIntent(null);mutationLocked.current=false;setBusy(false);
    }
  }
  async function runGroupWrite<T>(write:(token:string,signal:AbortSignal)=>PromiseLike<T>):Promise<T>{
    const controller=new AbortController();groupMutationController.current=controller;
    try{return await confirmGroupMutation(safetyToken,write,controller);}
    finally{if(groupMutationController.current===controller)groupMutationController.current=null;}
  }
  async function createGroup() {
    const name=newName.trim();
    const description=newDescription.trim();
    if(!userId || offline || busy || name.length<3 || name.length>80 || description.length>300)return;
    if(!["global","players","fans","coaches","agents","womens"].includes(newCategory))return;
    if(mutationLocked.current)return;
    mutationLocked.current=true;setBusy(true);setError("");
    try{
      const base=name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"")
        .replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,40).replace(/-+$/g,"")||"court";
      const attempt=groupCreationSlug(pendingCreation.current,JSON.stringify([name,description,newCategory]),()=> (base+"-"+randomUUID().replace(/-/g,"").slice(0,12)).slice(0,60));
      pendingCreation.current=attempt;
      const slug=attempt.slug;
      const {data:created,error:createError}=await runGroupWrite((token,signal)=>supabase.from("hoop_group_spaces")
        .insert({slug,name,description,category:newCategory,owner_id:userId,accent_color:"orange",icon_key:"basketball"}).setHeader("Authorization","Bearer "+token)
        .select("id,slug,name,category,description,owner_id,accent_color,icon_key").abortSignal(signal).single());
      let data=created;
      if(createError||!data){
        // A timed-out response may have committed the exact slug. Recover
        // only our own matching group, never create a second one or bypass RLS.
        const recovered=await runGroupWrite((token,signal)=>supabase.from("hoop_group_spaces")
          .select("id,slug,name,category,description,owner_id,accent_color,icon_key")
          .eq("slug",slug).eq("owner_id",userId).setHeader("Authorization","Bearer "+token).abortSignal(signal).maybeSingle());
        if(recovered.error||!recovered.data)throw Error("Group creation was not confirmed. Retry to check the same group.");
        data=recovered.data;
      }
      if(data.slug!==slug||data.owner_id!==userId||data.name!==name||data.description!==description||data.category!==newCategory||!parseGroupInvite(data.slug))throw Error("Group creation could not be confirmed. Refresh the community before retrying.");
      pendingCreation.current=null;
      setSpaces(current=>[...current.filter(item=>item.id!==data!.id),data as Space]);setSpaceId(data.id);
      if(directoryEnabled)directoryInput.current={query:"",mode:"all",stack:[null],slug:data.slug};
      setFilter("discover");setQuery("");setCreating(false);setNewName("");setNewDescription("");
      router.push({pathname:"/hoopgroups/[slug]",params:{slug:data.slug}});
      setRevision(value=>value+1);
    }catch(failure){setError(failure instanceof Error?failure.message:"Could not create group.");}
    finally{mutationLocked.current=false;setBusy(false);}
  }
  function beginManage() {
    if (!selected || selected.owner_id !== userId) return;
    setEditName(selected.name);setEditDescription(selected.description);
    setEditColor(selected.accent_color in colorOptions
      ? selected.accent_color as keyof typeof colorOptions : "orange");
    setEditIcon(selected.icon_key in iconOptions
      ? selected.icon_key as keyof typeof iconOptions : "basketball");
    setEditingGroupId(selected.id);setEditing(true);
  }
  async function saveGroup() {
    const name=editName.trim();
    const description=editDescription.trim();
    if(!selected || !managing || !userId || selected.owner_id!==userId || offline || busy
      || name.length<3 || name.length>80 || description.length>300
      || !(editColor in colorOptions) || !(editIcon in iconOptions))return;
    const id=selected.id;
    if(mutationLocked.current)return;
    mutationLocked.current=true;setBusy(true);setError("");
    try{
      const {data,error:updateError}=await runGroupWrite((token,signal)=>supabase.from("hoop_group_spaces")
        .update({name,description,accent_color:editColor,icon_key:editIcon})
        .eq("id",id).eq("owner_id",userId).setHeader("Authorization","Bearer "+token)
        .select("id,slug,name,category,description,owner_id,accent_color,icon_key").abortSignal(signal).single());
      if(updateError || !data || data.id!==id || data.owner_id!==userId || data.name!==name || data.description!==description || data.accent_color!==editColor || data.icon_key!==editIcon)
        throw Error("Group settings could not be saved.");
      setSpaces(current=>current.map(space=>space.id===id?data as Space:space));
      setEditing(false);
    }catch(failure){setError(failure instanceof Error?failure.message:"Could not update community.");}
    finally{mutationLocked.current=false;setBusy(false);}
  }

  async function leaveGroup() {
    if(!selected||!userId||offline||busy||!member)return;
    if(mutationLocked.current)return;
    mutationLocked.current=true;setBusy(true);setError("");
    try{
      await requireOnline();
      const result=await withHoopChatDeadline(signal=>setGroupMembership(supabase,userId,selected.id,false,signal));
      setJoined(current=>current.filter(id=>id!==result.spaceId));setPostSnapshot(null);clearDraft();
    }catch(failure){setError(failure instanceof Error?failure.message:"Could not leave group.");}
    finally{mutationLocked.current=false;setBusy(false);}
  }
  async function createChannel() {
    const name=newChannel.trim().replace(/\s+/g," ");
    if(!selected||selected.owner_id!==userId||!userId||offline||busy||name.length<2||name.length>50||availableChannels.length>=12)return;
    if(mutationLocked.current)return;
    mutationLocked.current=true;setBusy(true);setError("");
    try{
      const slug=groupChannelSlug(name);
      const {data,error:channelError}=await runGroupWrite((token,signal)=>supabase.from("hoop_group_channels")
        .insert({space_id:selected.id,slug,name,sort_index:availableChannels.length}).setHeader("Authorization","Bearer "+token)
        .select("id,space_id,name,slug,sort_index").abortSignal(signal).single());
      if(channelError||!data||data.space_id!==selected.id||data.slug!==slug||data.name!==name||data.sort_index!==availableChannels.length)throw Error("Could not create a new discussion topic.");
      setChannels(current=>[...current,data as Channel]);setChannelId(data.id);setNewChannel("");
    }catch(failure){setError(failure instanceof Error?failure.message:"Topic creation failed.");}
    finally{mutationLocked.current=false;setBusy(false);}
  }
  async function shareGroup() {
    if(!selected||!parseGroupInvite(selected.slug))return;
    try { await guardNativeExternalAction(()=>Share.share({message:`Join ${selected.name} on HoopGroups: https://hoopcheck.online/hoopgroups/${encodeURIComponent(selected.slug)}`})); }
    catch { setError("Could not share the group invitation. Please try again."); }
  }

  async function markVisibleRead(){
    if(!readStateEnabled||!member||!channel||offline||busy||postLoading||postError||mutationLocked.current)return;
    const ids=posts.filter(p=>p.author_id!==userId&&p.moderation_status==="approved").map(p=>p.id);
    if(!ids.length)return;
    mutationLocked.current=true;setBusy(true);
    const abort=new AbortController(),deadline=setTimeout(()=>abort.abort(),15000);
    try{const token=await safetyToken();await markGroupVisibleRead(supabase,channel.id,ids,"Bearer "+token,abort.signal);if(await safetyToken()!==token)throw Error("Session changed.");setPostRefresh(value=>value+1);}
    catch{setError("Read state could not be confirmed.");}
    finally{clearTimeout(deadline);mutationLocked.current=false;setBusy(false);}
  }
  async function send() {
    if (!channel || !member || !roleCanPost || !userId || busy || !draft.trim() || isLegacyGifOnlyReply(draft) || mutationLocked.current) return;
    const active = activeOutbox.current;
    if (outbox ? !active || outboxReady !== channel.id || Boolean(saved) : offline) return;
    mutationLocked.current = true;
    setBusy(true);
    setSubmitIssue(null);
    try {
      if (repliesEnabled && replyId && !replyParent && !offline) throw Error("Reply unavailable. Clear the reply or refresh.");
      const submittedReply = repliesEnabled ? replyParent?.id ?? (offline && replyId ? replyId : undefined) : undefined;
      const message = prepareGroupSend(outbox ? null : pendingSend.current, userId, channel.id, draft, randomUUID, submittedReply);
      if (outbox) {
        if (!offline) await safetyToken();
        if (!active || active.signal.aborted) return;
        await outbox.save(message);
        if (active.signal.aborted) return;
        setQueued(message);
        if (!offline) void deliverQueued(message, channel.space_id, new AbortController());
      } else {
        const token = await safetyToken();
        pendingSend.current = message;
        const abort = new AbortController(), deadline = setTimeout(() => abort.abort(), 15000);
        try {
          if(privateAccessEnabled){const access=await readGroupChannelAccess(supabase,channel.space_id,channel.id,"Bearer "+token,abort.signal);if(abort.signal.aborted||!access.channelVisible||await safetyToken()!==token||abort.signal.aborted)throw Error("Channel access changed.");}
          await submitGroupSend(supabase, message, "Bearer " + token, abort.signal);
          if (await safetyToken() !== token) throw Error("Session changed.");
          pendingSend.current = null;
        } finally { clearTimeout(deadline); }
        setPostRefresh(value => value + 1);
      }
      setDraft(current => current===draft?"":current);
      setReply(current => current===submittedReply?"":current);
      setComposerChannel(current => current===channel.id ? null : current);
      setAccentChannel(current => current===channel.id ? null : current);
      Keyboard.dismiss();
    } catch (failure) {
      setSubmitIssue({channelId:channel.id,message:failure instanceof Error && !outbox ? failure.message : "Message could not be saved or submitted."});
    } finally {
      mutationLocked.current = false;
      setBusy(false);
    }
  }

  async function withdrawPost(id:string){
    if(!ownerWithdrawalEnabled||!userId||offline||busy||!member||!channel||postLoading||postError||mutationLocked.current||!posts.some(p=>p.id===id&&p.author_id===userId&&["pending","approved"].includes(p.moderation_status)))return;
    const activeChannel=channel.id;
    mutationLocked.current=true;setBusy(true);setError("");
    try{
      await runGroupWrite(async(token,signal)=>{
        const {data,error}=await supabase.rpc("withdraw_own_hoop_group_post",{p_space:channel.space_id,p_channel:activeChannel,p_post:id}).setHeader("Authorization","Bearer "+token).abortSignal(signal);
        if(error||data!==id)throw Error("Removal unconfirmed.");
      });
      setPostSnapshot(current=>current?.channelId===activeChannel?{...current,posts:current.posts.filter(p=>p.id!==id)}:current);
      setReply(current=>current===id?"":current);
      setWithdrawTarget(null);setPostRefresh(v=>v+1);setError("Post removed from the discussion.");
    }catch{setError("Removal could not be confirmed. Refresh and try again.");}
    finally{mutationLocked.current=false;setBusy(false);}
  }
  async function removeSaved(message: GroupSend) {
    if (!outbox || delivery.current || mutationLocked.current) return;
    mutationLocked.current = true;
    setBusy(true);
    try {
      await outbox.remove(message);
      setQueued(current => current?.id === message.id ? null : current);
      setSubmitIssue(current => current?.channelId === message.channel ? null : current);
    } catch {
      setError("Saved message could not be removed.");
    } finally {
      mutationLocked.current = false;
      setBusy(false);
    }
  }
  async function report(item:Post,reason:string) {
    if(!userId||offline||busy||!member||!posts.some(post=>post.id===item.id))return;
    if(mutationLocked.current)return;
    mutationLocked.current=true;setBusy(true);setError("");
    try{
      const token=await safetyToken();
      const {error:reportError}=await supabase.from("hoop_group_reports")
        .insert({post_id:item.id,reporter_id:userId,reason})
        .setHeader("Authorization", "Bearer "+token);
      if(reportError)throw Error("This message could not be reported or was already reported.");
      setError("Report submitted to HoopCheck moderators.");
    }catch(failure){setError(failure instanceof Error?failure.message:"Report could not be confirmed.");}
    finally{mutationLocked.current=false;setBusy(false);}
  }
  async function block(item:Post) {
    if(!userId||offline||busy||!member||item.author_id===userId||!posts.some(post=>post.id===item.id))return;
    if(mutationLocked.current)return;
    mutationLocked.current=true;setBusy(true);setError("");
    try{
      const token=await safetyToken();
      const {error:blockError}=await supabase.from("hoop_group_blocks")
        .insert({blocker_id:userId,blocked_id:item.author_id})
        .setHeader("Authorization", "Bearer "+token);
      if(blockError)throw Error("Could not block this account.");
      setPostSnapshot(current=>current?{...current,posts:current.posts.filter(post=>post.author_id!==item.author_id)}:null);
      setPostRefresh(value=>value+1);
    }catch(failure){setError(failure instanceof Error?failure.message:"Block could not be confirmed.");}
    finally{mutationLocked.current=false;setBusy(false);}
  }
  async function blockAccount(item:Post){
    if(!userId||offline||busy||!member||item.author_id===userId||!posts.some(post=>post.id===item.id))return;
    if(mutationLocked.current)return;
    mutationLocked.current=true;setBusy(true);setError("");
    try{
      await blockNativeAccount(supabase,userId,item.author_id,()=>!offline&&member);
      setPostSnapshot(current=>current?{...current,posts:current.posts.filter(post=>post.author_id!==item.author_id)}:null);
      setRevision(v=>v+1);
    }catch{setError("Account block could not be confirmed. Check Settings.");}
    finally{mutationLocked.current=false;setBusy(false);}
  }
  function actions(item:Post) {
    Alert.alert(ct("safety"),ct("chooseAction"),[
      {text:ft("Cancel"),style:"cancel"},
      {text:ct("report"),onPress:()=>Alert.alert(ct("reportTitle"),ct("chooseReason"),[
        {text:ft("Cancel"),style:"cancel"},
        {text:ct("spam"),onPress:()=>void report(item,"Spam or unwanted messages")},
        {text:ct("harassment"),onPress:()=>void report(item,"Harassment or hateful content")},
      ])},
      {text:ct("block"),onPress:()=>Alert.alert(ct("blockTitle"),ct("blockChoice"),[
        {text:ft("Cancel"),style:"cancel"},
        {text:ct("hide"),onPress:()=>void block(item)},
        {text:ct("blockAccount"),style:"destructive",onPress:()=>void blockAccount(item)},
      ])},
    ]);
  }

  type ListRow={kind:"space";space:Space}|{kind:"post";post:Post};
  const rows:ListRow[]=showDirectory&&!offline
    ?filtered.filter(space=>parseGroupInvite(space.slug)).map(space=>({kind:"space",space}))
    :selected&&member&&channel&&(!offline||(!privateAccessEnabled&&Boolean(outbox)))
      ?posts.map(post=>({kind:"post",post})):[];
  const canCompose=!busy&&(!offline||Boolean(outbox));
  const composerVisible=Boolean(selected&&member&&roleCanPost&&channel&&(!offline||(!privateAccessEnabled&&Boolean(outbox))));
  const composerOpen=Boolean(channel&&composerChannel===channel.id);
  const accessPanel=privateAccessEnabled&&!offline&&userId&&(showDirectory||selected||invitationHint)?<GroupAccessPanel key={userId+":"+(selected?.id||"")} uid={userId} space={selected?.id||null} channel={channel?.id||null} invitationHint={invitationHint} alertsEnabled={groupAlertsEnabled} onChanged={()=>setRevision(v=>v+1)} onLeave={member&&!busy?()=>void leaveGroup():undefined}/>:null;
  function renderSpace(space:Space) {
    return <CommunityCardPress key={space.id} accessibilityRole="button"
      accessibilityLabel={`Open ${space.name} group`}
      onPress={()=>router.push({pathname:"/hoopgroups/[slug]",params:{slug:space.slug}})}
      cardStyle={{minHeight:88,marginHorizontal:12,marginVertical:5,borderWidth:1,borderColor:theme.border,
        borderRadius:20,backgroundColor:theme.surface,padding:14,flexDirection:"row",alignItems:"center",gap:12}}>
      <View accessible={false} style={{width:52,height:52,borderRadius:17,alignItems:"center",justifyContent:"center",
        backgroundColor:theme.accentSurface,borderBottomWidth:3,borderColor:accent(space.accent_color)}}>
        <Text accessible={false} style={{fontSize:22}}>{emblem(space.icon_key)}</Text>
      </View>
      <View style={{minWidth:0,flex:1,gap:3}}>
        <Text style={{color:theme.accentText,fontSize:10,fontWeight:"800",letterSpacing:.6}}>
          {space.category.toUpperCase()} · {space.owner_id===userId?"Your group":joined.includes(space.id)?"Joined":"Discover"}
        </Text>
        <Text numberOfLines={2} style={{color:theme.foreground,fontWeight:"800",fontSize:17}}>{space.name}</Text>
        {space.description ? <Text numberOfLines={2} style={{color:theme.muted,fontSize:13,lineHeight:18}}>{space.description}</Text> : null}
      </View>
      <Ionicons accessible={false} name="chevron-forward" size={18} color={theme.muted}/>
    </CommunityCardPress>;
  }
  function renderPost(post:Post) {
    const nested = repliesEnabled && post.was_reply === true;
    const parent = nested && post.reply_to_id && post.reply_to_id!==post.id ? approvedDiscussionPosts.get(post.reply_to_id) : undefined;
    const own = post.author_id === userId;
    const approved = post.moderation_status === "approved";
    const canReply=Boolean(approved && repliesEnabled && roleCanPost && channel);
    const quickOpen=quickReplyPost===post.id;
    return <View key={post.id} testID="hoopgroups-discussion-post"
      style={{marginStart:nested?12:0,borderStartWidth:nested?2:0,marginHorizontal:4,marginVertical:5,borderRadius:19,
        borderWidth:1,borderColor:sharedCommentVisible&&commentHint===post.id?theme.accent:theme.border,
        borderTopWidth:3,borderTopColor:accent(selected?.accent_color||"orange"),borderStartColor:theme.accent,
        backgroundColor:own?theme.accentSurface:theme.surface, padding:12,gap:9}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:10}}>
        <View accessible={false} style={{width:40,height:40,borderRadius:14,backgroundColor:discussionMemberColor(post.author_id),
          alignItems:"center",justifyContent:"center"}}>
          <Ionicons accessible={false} name={own?"person-outline":"basketball-outline"} size={22} color="#ffffff"/>
        </View>
        <View style={{flex:1,minWidth:0,gap:2}}>
          <Text style={{color:theme.foreground,...theme.type.ui,fontWeight:"800",fontSize:15}}>{own?"You":"Community member"}</Text>
          <Text style={{color:theme.muted,fontSize:12}}>{formatNativeDate(language,post.created_at,{dateStyle:"medium",timeStyle:"short"})}</Text>
        </View>
        {approved && !own?<Pressable accessibilityRole="button" accessibilityLabel={ct("safety")} onPress={()=>actions(post)}
          style={({pressed})=>({minHeight:44,minWidth:44,alignItems:"center",justifyContent:"center",borderRadius:22,backgroundColor:pressed?theme.accentSurface:"transparent"})}>
          <Ionicons accessible={false} name="ellipsis-horizontal" size={22} color={theme.muted}/>
        </Pressable>:null}
      </View>
      {nested?(parent?<Pressable accessibilityRole="button" accessibilityLabel={ct("originalMessage")}
        onPress={()=>jumpToVisiblePost(parent.id)}
        style={({pressed})=>({minHeight:44,justifyContent:"center",paddingHorizontal:10,paddingVertical:7,
          borderStartWidth:3,borderStartColor:theme.accent,borderRadius:10,backgroundColor:pressed?theme.accentSurface:theme.elevatedSurface})}>
        <Text style={{color:theme.accentText,fontWeight:"700",fontSize:12}} numberOfLines={1}>In reply to {discussionAuthor(parent)}</Text>
        <Text style={{color:theme.muted,fontSize:13}} numberOfLines={2}>{discussionExcerpt(parent)}</Text>
      </Pressable>:<Text style={{color:theme.muted}}>Original message unavailable</Text>):null}
      {findReplyGif(post.body)?<ReplyGif body={post.body}/>:<Text style={{...theme.type.body,color:theme.foreground,fontSize:16,lineHeight:24}}>{post.body}</Text>}
      {!approved?<Text style={{color:theme.accentText,fontSize:12,fontWeight:"700"}}>Pending review · visible only to you</Text>:null}
      {approved?<View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:7,borderTopWidth:1,borderColor:theme.border,paddingTop:5}}>
        {approved && repliesEnabled && roleCanPost?<View style={{flexDirection:"row",alignItems:"center",gap:7}}>
        {canReply?<InstantPressable feedbackColor={theme.accentText} feedbackRadius={22} pressedOpacity={0.85} wrapperStyle={{flexDirection:"row",alignItems:"center",gap:6}} accessibilityRole="button" accessibilityState={{disabled:busy}} disabled={busy}
          style={({pressed})=>({minHeight:44,flexDirection:"row",alignItems:"center",gap:6,paddingHorizontal:11,borderRadius:22,
            backgroundColor:pressed?theme.accentSurface:theme.elevatedSurface})}
          onPress={()=>{setQuickReplyPost(null);setReply(post.id);setComposerChannel(channel!.id);}}>
          <Ionicons accessible={false} name="chatbubble-outline" size={17} color={theme.accentText}/>
          <Text style={{color:theme.accentText,fontWeight:"800",fontSize:13}}>{ft("Reply")}</Text>
        </InstantPressable>:null}
        {canReply&&!draft&&!replyId?<Pressable accessibilityRole="button" accessibilityLabel="Quick reply with emoji"
          accessibilityState={{expanded:quickOpen,disabled:busy}} disabled={busy}
          onPress={()=>setQuickReplyPost(quickOpen?null:post.id)}
          style={({pressed})=>({minHeight:44,minWidth:44,alignItems:"center",justifyContent:"center",borderRadius:22,
            backgroundColor:quickOpen||pressed?theme.accentSurface:theme.elevatedSurface})}>
          <Ionicons accessible={false} name="happy-outline" size={21} color={theme.accentText}/>
        </Pressable>:null}
        </View>:null}
        {ownerWithdrawalEnabled&&own&&channel?<Pressable accessibilityRole="button" disabled={busy||postLoading||Boolean(postError)}
          onPress={()=>setWithdrawTarget({owner:userId,channel:channel.id,id:post.id})}
          style={{minHeight:44,justifyContent:"center",paddingHorizontal:8}}>
          <Text style={{color:theme.accentText,fontWeight:"700",fontSize:13}}>Remove my post</Text>
        </Pressable>:null}
      </View>:null}
      {quickOpen&&canReply&&!draft&&!replyId?<View accessibilityLabel="Choose an emoji to start a reply" style={{flexDirection:"row",flexWrap:"wrap",gap:7}}>
        {groupPostAccents.map(item=><Pressable key={item.emoji} accessibilityRole="button" accessibilityLabel={item.label}
          disabled={busy} onPress={()=>{setDraft(appendGroupPostAccent("",item.emoji));setReply(post.id);setComposerChannel(channel!.id);setQuickReplyPost(null);}}
          style={({pressed})=>({minWidth:44,minHeight:44,borderRadius:22,alignItems:"center",justifyContent:"center",backgroundColor:pressed?theme.accentSurface:theme.input})}>
          <Text accessible={false} style={{fontSize:22}}>{item.emoji}</Text>
        </Pressable>)}
        <Text style={{alignSelf:"center",fontSize:12,color:theme.muted}}>Start a reply</Text>
      </View>:null}
      {commentActionsEnabled&&approved&&post.reply_to_id&&channel?<GroupReplyActions key={userId+":"+post.id} owner={userId} channel={channel.id} parent={post.reply_to_id} comment={post.id}/>:null}
      {post.moderation_status==="pending"&&ownerWithdrawalEnabled&&own&&channel?<Button secondary disabled={busy||postLoading||Boolean(postError)}
        onPress={()=>setWithdrawTarget({owner:userId,channel:channel.id,id:post.id})}>Remove my post</Button>:null}
    </View>;
  }
  return <KeyboardAvoidingView testID="hoopgroups-keyboard-frame" style={{flex:1,minHeight:0}} keyboardVerticalOffset={Platform.OS==="ios"?headerHeight:0} behavior={Platform.OS==="ios"?"padding":undefined}><ConversationList accessibilityLabel={showDirectory?"Community directory":undefined} listRef={list} key={showDirectory?"directory":channel?.id??"community-detail"} rows={rows}
    rowKey={row=>row.kind==="space"?"space:"+row.space.id:"post:"+row.post.id} itemType={row=>row.kind}
    renderRow={row=>row.kind==="space"?renderSpace(row.space):renderPost(row.post)}
    style={{flex:1}} spacing={showDirectory?8:2} keyboardDismissMode={Platform.OS==="ios"?"interactive":"on-drag"}
    contentStyle={{direction,paddingHorizontal:showDirectory?theme.spacing.md:theme.spacing.sm,paddingTop:theme.spacing.sm,paddingBottom:theme.spacing.xl}}
    header={<View style={{direction,gap:9}}>{header}
    {loading && !spaces.length ? <Skeleton compact rows={3} label="Finding HoopGroups" /> : null}
    {!selected&&invitationHint?accessPanel:null}
    {(!showDirectory&&!selected&&!loading&&!offline&&!error)?<GlassCard><Text accessibilityRole="header" style={{color:theme.foreground,fontSize:20,fontWeight:"800"}}>Group unavailable</Text><Text style={{color:theme.muted}}>This community may not exist or may require an invitation.</Text><Button secondary onPress={()=>router.replace("/hoopgroups")}>Browse HoopGroups</Button></GlassCard>:null}
    {inviteUnavailable?<Text accessibilityRole="alert" style={{color:theme.muted}}>This invited community is unavailable or you do not have access.</Text>:null}
    {error?<View style={{gap:6}}><Text accessibilityRole="alert" style={{color:theme.error}}>{error}</Text>{!offline&&userId?<Button secondary disabled={busy||loading} onPress={()=>{setHandledInvite(null);setRevision(v=>v+1);}}>Retry communities</Button>:null}</View>:null}
    {offline?<Text accessibilityRole="alert" style={{color:theme.muted}}>Reconnect to see your groups.</Text>:null}
    {!userId&&!loading?<Text style={{color:theme.muted}}>Sign in to discover HoopGroups.</Text>:null}
    {showDirectory&&Boolean(userId)&&!offline?<>
      <TextInput accessibilityLabel="Search HoopGroups" placeholder="Search group names and topics…" placeholderTextColor={theme.muted} keyboardAppearance={theme.dark?"dark":"light"} selectionColor={theme.accent}
        value={query} maxLength={directoryEnabled?80:100} onChangeText={setQuery} returnKeyType="search"
        onSubmitEditing={directoryEnabled?()=>navigateDirectory("search"):undefined}
        style={{minHeight:46,paddingHorizontal:12,color:theme.foreground,backgroundColor:theme.input,
          borderColor:theme.glassBorder,borderWidth:1,borderRadius:14}} />
      {directoryEnabled?<View style={{gap:6}}><Button secondary disabled={loading||busy||!!draft.trim()} onPress={()=>navigateDirectory("search")}>Search all communities</Button>{query.trim()||directoryApplied?<Button secondary disabled={loading||busy||!!draft.trim()} onPress={()=>navigateDirectory("clear")}>{ft("Clear")}</Button>:null}<Text style={{color:theme.muted}}>Page {formatNativeNumber(language,directoryPage)}{directoryApplied?` · Search: ${directoryApplied}`:""}</Text><View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}><Button secondary disabled={loading||busy||!!draft.trim()||directoryPage<=1} onPress={()=>navigateDirectory("previous")}>Previous page</Button><Button secondary disabled={loading||busy||!!draft.trim()||!directoryNext} onPress={()=>navigateDirectory("next")}>Next page</Button></View>{draft.trim()?<Text style={{color:theme.muted}}>Finish or clear the discussion draft before changing directory pages.</Text>:null}</View>:null}
      <GlassSurface navigation branded motionKey={filter} style={{borderRadius:20}}><View accessibilityRole="tablist" style={{flexDirection:"row",flexWrap:wrapTabs?"wrap":"nowrap",gap:3,padding:3}}>
        {(["discover","recommended","joined","mine"] as const).map(value=><InstantPressable key={value} feedbackColor={theme.accentText} feedbackRadius={14} pressedOpacity={0.85} wrapperStyle={{alignSelf:"stretch",flex:1,alignItems:"center",justifyContent:"center"}}
          accessibilityRole="tab" accessibilityState={{selected:filter===value}}
          accessibilityLabel={value==="discover"?"Discover groups":value==="recommended"?"Groups for your role":value==="joined"?"Joined groups":"My groups"}
          disabled={directoryEnabled&&(loading||busy||!!draft.trim())} onPress={()=>{if(directoryEnabled)navigateDirectory("search",value);else setFilter(value);}}
          style={{minHeight:44,flexGrow:1,flexBasis:wrapTabs?"46%":0,minWidth:0,paddingHorizontal:4,paddingVertical:3,justifyContent:"center",alignItems:"center",borderRadius:14,
            backgroundColor:filter===value?theme.accentSurface:"transparent",
            borderBottomWidth:2,borderColor:filter===value?theme.accent:"transparent"}}>
          <Text style={{width:"100%",textAlign:"center",color:filter===value?theme.accentText:theme.foreground,fontWeight:"800",fontSize:12}}>
            {value==="discover"?"Discover":value==="recommended"?"For you":value==="joined"?"Joined":"My groups"}
          </Text>
        </InstantPressable>)}
      </View></GlassSurface>
      {!invitationHint?accessPanel:null}
      <Pressable accessibilityRole="button" accessibilityLabel={creating?"Cancel new group":"Create a group"}
        onPress={()=>setCreating(value=>!value)}
        style={{minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8,
          borderRadius:13,borderWidth:0,backgroundColor:theme.accentSurface}}>
        <Text style={{color:theme.accentText,fontWeight:"800"}}>{creating?"Cancel":"＋ Create your group"}</Text>
      </Pressable>
      {creating?<GlassCard style={{gap:9}}>
        <Text style={{color:theme.foreground,fontWeight:"900",fontSize:17}}>Create an independent group</Text>
        <Text style={{color:theme.muted,fontSize:12}}>Choose a name, description and basketball topic. You can own up to three groups.</Text>
        <TextInput accessibilityLabel={ft("Group name")} placeholder={ft("Group name")} placeholderTextColor={theme.muted} keyboardAppearance={theme.dark?"dark":"light"} selectionColor={theme.accent}
          maxLength={80} value={newName} onChangeText={setNewName}
          style={{color:theme.foreground,minHeight:44,backgroundColor:theme.input,borderRadius:10,paddingHorizontal:10}} />
        <TextInput accessibilityLabel={ft("Group description")} placeholder="What is this group for?" placeholderTextColor={theme.muted} keyboardAppearance={theme.dark?"dark":"light"} selectionColor={theme.accent}
          maxLength={300} value={newDescription} onChangeText={setNewDescription} multiline
          style={{color:theme.foreground,minHeight:62,backgroundColor:theme.input,borderRadius:10,padding:10,textAlignVertical:"top"}} />
        <Text style={{color:theme.muted,fontSize:12}}>Basketball topic</Text>
        <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
          {([{value:"global",label:"Basketball"},{value:"players",label:"Players"},{value:"fans",label:"Supporters"},
             {value:"coaches",label:"Coaches"},{value:"agents",label:"Scouting"},{value:"womens",label:"Women’s hoops"}]).map(item=>
            <Pressable key={item.value} accessibilityRole="radio" accessibilityState={{checked:newCategory===item.value}}
              onPress={()=>setNewCategory(item.value)}
              style={{minHeight:44,justifyContent:"center",paddingHorizontal:10,borderRadius:12,
                borderWidth:1,borderColor:newCategory===item.value?theme.accent:theme.glassBorder}}>
              <Text style={{color:newCategory===item.value?theme.accentText:theme.foreground,fontSize:12}}>{item.label}</Text>
            </Pressable>)}
        </View>
        <Button disabled={busy||newName.trim().length<3||newDescription.trim().length>300}
          onPress={()=>void createGroup()}>{busy?"Creating…":"Create group"}</Button>
      </GlassCard>:null}
    </>:null}
    {showDirectory&&Boolean(filtered.length)&&!offline&&<>
      <Text accessibilityRole="header" style={{color:theme.foreground,fontSize:17,fontWeight:"900"}}>
        {filter==="recommended"?"Groups for your role":filter==="joined"?"Joined groups":filter==="mine"?"Your groups":"Discover communities"}
      </Text>
      </>}


    {selected&&(!offline||(!privateAccessEnabled&&Boolean(outbox)))&&<>
      <View style={{gap:8,paddingHorizontal:12,paddingVertical:12,backgroundColor:theme.accentSurface,borderRadius:20,marginHorizontal:4}}>
        <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10}}>
          <View style={{width:36,height:36,alignItems:"center",justifyContent:"center",borderRadius:10,backgroundColor:theme.input,borderBottomWidth:2,borderColor:accent(selected.accent_color)}}>
            <Text accessible={false} style={{fontSize:20}}>{emblem(selected.icon_key)}</Text>
          </View>
          <View style={{flex:1,minWidth:0}}><BrandHeading accessibilityRole="header" size="page">{selected.name}</BrandHeading></View>
          <Pressable accessibilityRole="button" accessibilityLabel={ct("inviteLink")} onPress={()=>void shareGroup()}
            style={{minHeight:44,minWidth:44,justifyContent:"center",alignItems:"center"}}>
            <Text style={{color:theme.accentText,fontSize:12,fontWeight:"800"}}>{ft("Share")}</Text>
          </Pressable>
        </View>
        {selected.description?<Text style={{color:theme.muted}}>{selected.description}</Text>:null}
        {member&&postSnapshot?.channelId===channel?.id&&postSnapshot?.activity?<Text style={{color:theme.muted,minHeight:18}}>{groupActivityCountText(language,"visible",formatNativeNumber(language,postSnapshot.activity.memberCount))}{postSnapshot.activity.recentMembers!==null&&postSnapshot.activity.coverage!=="unavailable"?` · ${groupActivityCountText(language,postSnapshot.activity.coverage,formatNativeNumber(language,postSnapshot.activity.recentMembers))}`:""}</Text>:member&&channel&&!offline&&process.env.EXPO_PUBLIC_HOOPGROUPS_MEMBER_COUNT_ENABLED==="true"?<View accessible={false} style={{minHeight:18}}/>:null}
        {accessPanel}
        {selected?.owner_id===userId?<Pressable accessibilityRole="button"
          accessibilityLabel={managing?"Close group settings":"Manage group appearance"}
          onPress={()=>managing?setEditing(false):beginManage()}
          style={{minHeight:44,justifyContent:"center",alignSelf:"flex-start"}}>
          <Text style={{color:theme.accentText,fontWeight:"800"}}>
            {managing?"Close settings":"Customize your group"}
          </Text>
        </Pressable>:null}
        {managing && selected?.owner_id===userId?<View style={{gap:10,paddingVertical:10,borderTopWidth:1,borderColor:theme.glassBorder}}>
          <Text style={{color:theme.foreground,fontWeight:"900"}}>{ft("Group appearance")}</Text>
          <TextInput accessibilityLabel={ct("editName")} keyboardAppearance={theme.dark?"dark":"light"} selectionColor={theme.accent} maxLength={80} value={editName} onChangeText={setEditName}
            style={{color:theme.foreground,backgroundColor:theme.input,minHeight:44,borderRadius:11,paddingHorizontal:10}} />
          <TextInput accessibilityLabel={ct("editDescription")} keyboardAppearance={theme.dark?"dark":"light"} selectionColor={theme.accent} maxLength={300} multiline value={editDescription}
            onChangeText={setEditDescription} style={{color:theme.foreground,backgroundColor:theme.input,minHeight:62,
              borderRadius:11,paddingHorizontal:10,paddingVertical:8,textAlignVertical:"top"}} />
          <Text style={{color:theme.muted,fontSize:12}}>Community color</Text>
          <View style={{flexDirection:"row",gap:10,flexWrap:"wrap"}}>
            {(Object.keys(colorOptions) as (keyof typeof colorOptions)[]).map(name=><Pressable key={name}
              accessibilityRole="radio" accessibilityLabel={name+" group color"}
              accessibilityState={{checked:editColor===name}}
              onPress={()=>setEditColor(name)}
              style={{width:40,height:40,borderRadius:20,backgroundColor:colorOptions[name],
                borderWidth:editColor===name?3:0,borderColor:theme.foreground,alignItems:"center",justifyContent:"center"}}>
              {editColor===name?<Text style={{color:"#111827",fontWeight:"900"}}>✓</Text>:null}
            </Pressable>)}
          </View>
          <Text style={{color:theme.muted,fontSize:12}}>Community emblem</Text>
          <View style={{flexDirection:"row",gap:7,flexWrap:"wrap"}}>
            {(Object.keys(iconOptions) as (keyof typeof iconOptions)[]).map(name=><Pressable key={name}
              accessibilityRole="radio" accessibilityLabel={name+" group emblem"}
              accessibilityState={{checked:editIcon===name}}
              onPress={()=>setEditIcon(name)}
              style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center",
                borderWidth:editIcon===name?1:0,borderColor:theme.accent,borderRadius:12,
                backgroundColor:editIcon===name?theme.accentSurface:"transparent"}}>
              <Text style={{fontSize:24}}>{iconOptions[name]}</Text>
            </Pressable>)}
          </View>
          <Button disabled={busy||offline||editName.trim().length<3||editDescription.trim().length>300}
            onPress={()=>void saveGroup()}>{busy?"Saving…":"Save group settings"}</Button>
        </View>:null}
        {managing && selected.owner_id===userId && !offline?<GroupModerationPanel key={userId+":"+selected.id} userId={userId} spaceId={selected.id} onChanged={()=>setRevision(value=>value+1)}/>:null}
        {!member?<Button disabled={busy||offline||loading} accessibilityState={{busy:joinIntent===selected?.id}} onPress={()=>{if(selected&&unconfirmedJoin===selected.id){setRevision(value=>value+1);return;}void join();}}>{joinIntent===selected?.id?ft("Loading…"):unconfirmedJoin===selected?.id?ft("Refresh"):"Join group"}</Button>:!accessPanel?
          <Pressable accessibilityRole="button" accessibilityLabel={ft("Leave group")} disabled={busy||offline}
            onPress={()=>void leaveGroup()} style={{minHeight:44,justifyContent:"center",alignSelf:"flex-start"}}>
            <Text style={{color:theme.accentText,fontSize:12,fontWeight:"800"}}>{ft("Leave group")}</Text>
          </Pressable>:null}
        {member&&availableChannels.length>1?<>
          <Text accessibilityRole="header" style={{color:theme.muted,fontSize:12,fontWeight:"800",letterSpacing:1}}>DISCUSSION CHANNELS</Text>
          <View accessibilityLabel="Discussion channels" style={{flexDirection:"row",flexWrap:"wrap",gap:4}}>
            {availableChannels.map(item=><InstantPressable key={item.id} feedbackColor={theme.accentText} feedbackRadius={22} pressedOpacity={0.85} accessibilityRole="button"
              accessibilityLabel={item.name+(unread&&unread[item.id]>0?"; "+unread[item.id]+" unread":"")}
              accessibilityState={{selected:channel?.id===item.id}}
              disabled={busy} onPress={()=>selectChannel(item.id)}
              style={{minHeight:44,justifyContent:"center",paddingHorizontal:10,borderRadius:22,borderWidth:1,borderColor:channel?.id===item.id?theme.accent:theme.border,
                backgroundColor:channel?.id===item.id?theme.accentSurface:"transparent"}}>
              <Text style={{color:channel?.id===item.id?theme.accentText:theme.foreground,fontWeight:"700",fontSize:13}}># {item.name}{unread&&unread[item.id]>0?` · ${unread[item.id]} unread`:""}</Text>
            </InstantPressable>)}
          </View>
        </>:null}
        {member&&managing&&selected.owner_id===userId&&availableChannels.length<12?<View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
            <TextInput accessibilityLabel="New discussion channel" placeholder="New channel name" placeholderTextColor={theme.muted} keyboardAppearance={theme.dark?"dark":"light"} selectionColor={theme.accent}
              maxLength={50} value={newChannel} onChangeText={setNewChannel}
              style={{flex:1,minHeight:44,color:theme.foreground,backgroundColor:theme.input,
                borderRadius:11,paddingHorizontal:10}} />
            <Button secondary disabled={busy||newChannel.trim().length<2} onPress={()=>void createChannel()}>Add topic</Button>
        </View>:null}
      </View>
      {member&&channel?<View style={{gap:10,padding:12,borderRadius: 0,borderBottomWidth: 1,borderColor:theme.border,backgroundColor: "transparent"}}>
        <View style={{flexDirection:"row",alignItems:"center",gap:10}}><Text accessibilityRole="header" style={{flex:1,color:theme.foreground,fontSize:17,fontWeight:"800"}}># {channel.name}</Text><Pressable accessibilityRole="button" accessibilityLabel={ct("refreshMessages")} disabled={postLoading||busy||offline} onPress={()=>setPostRefresh(value=>value+1)} style={{minHeight:44,minWidth:44,justifyContent:"center",alignItems:"center",borderRadius:12}}><Ionicons accessible={false} name="refresh" size={19} color={theme.accentText}/></Pressable></View>
        {readStateEnabled&&unread&&unread[channel.id]>0&&posts.length?<Pressable accessibilityRole="button" disabled={busy||postLoading||Boolean(postError)} onPress={()=>void markVisibleRead()} style={{alignSelf:"flex-start",minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accentText,fontWeight:"700"}}>Mark loaded messages read</Text></Pressable>:null}
        {postLoading?<HoopCheckLoading compact label="Loading channel messages…" />:null}
        {postError?<Text accessibilityRole="alert" style={{color:theme.error}}>{postError}</Text>:null}
      </View>:null}
    </>}
</View>}
    footer={<View style={{direction,gap:9}}>
       {selected&&member&&channel&&(!offline||(!privateAccessEnabled&&Boolean(outbox)))?<View style={{gap:10,padding:12,borderRadius:16,backgroundColor: "transparent"}}>
        {!posts.length&&(!postLoading&&!postError&&postSnapshot?.channelId===channel.id?<View style={{alignItems:"center",paddingVertical:24,paddingHorizontal:12,gap:7,borderWidth:1,borderColor:theme.border,borderRadius:19,backgroundColor:theme.surface}}>
          <View accessible={false} style={{width:48,height:48,borderRadius:16,alignItems:"center",justifyContent:"center",backgroundColor:theme.accentSurface}}>
            <Ionicons name="basketball-outline" size={25} color={theme.accentText}/>
          </View>
          <Text style={{color:theme.foreground,fontSize:16,fontWeight:"800",textAlign:"center"}}>Start the conversation</Text>
          <Text style={{color:theme.muted,fontSize:13,textAlign:"center"}}>Approved posts will appear here.</Text>
        </View>:null)}
        {saved&&!submitError?<View accessibilityLiveRegion="polite" style={{gap:6}}>
          <Text style={{color:theme.foreground}}>{posts.some(post=>post.id===saved.id)?"Saved copy for this message":saved.body}</Text>
          <Text style={{color:theme.muted}}>{delivering?"Submitting…":offline?"Queued until you reconnect":"Saved on this device · delivery unconfirmed"}</Text>
          <Button secondary disabled={offline||busy||delivering} onPress={()=>void deliverQueued(saved, channel.space_id, new AbortController())}>Retry submission</Button>
          <Button secondary disabled={busy||delivering} onPress={()=>void removeSaved(saved)}>Remove saved copy</Button>
        </View>:null}

      </View>:null}
    {showDirectory&&Boolean(userId)&&!loading&&!filtered.length&&!error&&!offline?<View style={{gap:6}}>{userId && filter==="discover" && !spaces.length && !query.trim() && !directoryApplied && directoryPage===1 && !directoryNext ? <BrandMoment kind="empty" size={40} /> : null}<Text style={{color:theme.muted}}>
      {groupDirectorySearching(directoryEnabled,query,directoryApplied)?ft("No matching results."):filter==="recommended"?"No role-matched groups found here. Try Discover to explore other communities.":filter==="joined"?"You haven’t joined any groups yet.":filter==="mine"?"You haven’t created a group yet.":"No communities are available yet."}
    </Text></View>:null}</View>}/>
    {member&&channel&&!roleCanPost?<Text accessibilityLiveRegion="polite" style={{color:theme.muted,padding:12}}>Only matching account types can post or reply in this group.</Text>:null}
    {composerVisible&&channel&&submitError?<View testID="hoopgroups-submit-error" style={{paddingHorizontal:theme.spacing.md,gap:4}}>
      <Text accessibilityRole="alert" style={{color:theme.accentText}}>{submitError}</Text>
      {saved?<View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
        <Button secondary disabled={offline||busy||delivering} onPress={()=>void deliverQueued(saved,channel.space_id,new AbortController())}>Retry submission</Button>
        <Button secondary disabled={busy||delivering} onPress={()=>void removeSaved(saved)}>Remove saved copy</Button>
      </View>:outbox&&outboxReady!==channel.id?<Button secondary disabled={offline||busy} onPress={()=>{setSubmitIssue(null);setOutboxEpoch(value=>value+1);}}>Retry saved messages</Button>:null}
    </View>:null}
    {composerVisible&&channel&&!composerOpen?<Pressable testID="hoopgroups-open-composer" accessibilityRole="button"
      disabled={!canCompose} onPress={()=>setComposerChannel(channel.id)}
      style={({pressed})=>({minHeight:50,flexDirection:"row",direction,alignItems:"center",gap:10,marginHorizontal:theme.spacing.md,marginVertical:5,paddingHorizontal:14,borderRadius:25,backgroundColor:theme.accentSurface,opacity:pressed?0.8:1})}>
      <View style={{width:32,height:32,borderRadius:16,backgroundColor:theme.surface,alignItems:"center",justifyContent:"center"}}>
        <Ionicons name="create-outline" accessible={false} size={18} color={theme.accentText}/>
      </View>
      <Text style={{flex:1,color:theme.accentText,fontWeight:"800"}}>{draft||replyId?"Continue draft":ft("Join the discussion")}</Text>
    </Pressable>:null}
    {composerVisible&&channel&&composerOpen?<View testID="hoopgroups-composer" style={{direction,paddingHorizontal:theme.spacing.md,paddingVertical:8,borderTopWidth:1,borderColor:theme.border,gap:5,backgroundColor:theme.surface}}>
        <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
          <Text accessibilityRole="header" style={{flex:1,color:theme.foreground,fontSize:13,fontWeight:"800"}}>{replyId?"Reply to discussion":ft("Join the discussion")}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={ft("Close")} disabled={busy}
            onPress={()=>{Keyboard.dismiss();setComposerChannel(null);setAccentChannel(null);}}
            style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}>
            <Ionicons accessible={false} name="close" size={22} color={theme.foreground}/>
          </Pressable>
        </View>
        {repliesEnabled&&replyId?<View style={{flexDirection:"row",alignItems:"center",gap:8}}><View style={{flex:1,minWidth:0,borderStartWidth:2,borderStartColor:theme.accent,paddingStart:8}}><Text numberOfLines={1} style={{color:theme.accentText,fontWeight:"700"}}>{replyParent?"Replying to "+discussionAuthor(replyParent):"Original message unavailable"}</Text>{replyParent?<Text numberOfLines={2} style={{color:theme.muted}}>{discussionExcerpt(replyParent)}</Text>:null}</View><Pressable accessibilityRole="button" disabled={busy} onPress={()=>setReply("")} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accentText,fontWeight:"700"}}>Clear reply</Text></Pressable></View>:null}
        <TextInput keyboardAppearance={theme.dark?"dark":"light"} accessibilityLabel={"Message in "+channel.name} selectionColor={theme.accent} multiline maxLength={1200} autoFocus
          editable={canCompose} value={draft} onChangeText={setDraft} placeholder={ft("What’s on your mind?")} placeholderTextColor={theme.muted}
          style={{backgroundColor:theme.input,color:theme.foreground,borderWidth:1,borderColor:theme.border,
            padding:9,minHeight:48,maxHeight:84,textAlignVertical:"top",borderRadius:14}} />
        {accentChannel===channel.id?<View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:4}}>
          {groupPostAccents.map(item=>{
            const next=appendGroupPostAccent(draft,item.emoji);
            return <Pressable key={item.emoji} accessibilityRole="button" accessibilityLabel={item.label} accessibilityState={{disabled:!canCompose||next===draft}}
              disabled={!canCompose||next===draft} onPress={()=>{setDraft(next);setAccentChannel(null);}}
              style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center",borderRadius:9,backgroundColor:theme.accentSurface}}>
              <Text accessible={false} style={{fontSize:17}}>{item.emoji}</Text>
            </Pressable>;
          })}
          {groupPostMarkers.map(item=>{
            const next=appendGroupPostMarker(draft,item.id);
            return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.label}
              disabled={!canCompose||next===draft} accessibilityState={{disabled:!canCompose||next===draft}}
              onPress={()=>{setDraft(next);setAccentChannel(null);}}
              style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center",borderRadius:9,backgroundColor:theme.accentSurface}}>
              <Text accessible={false} style={{fontSize:17,color:theme.accentText}}>{item.glyph}</Text>
            </Pressable>;
          })}
        </View>:null}
        <Text style={{color:theme.muted,fontSize:11}}>Reviewed before publication · {formatNativeNumber(language,draft.length)}/{formatNativeNumber(language,1200)}</Text>
        <View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:8}}>
        <Pressable accessibilityRole="button" accessibilityLabel="Post text options" accessibilityState={{expanded:accentChannel===channel.id,disabled:!canCompose}} disabled={!canCompose}
          onPress={()=>setAccentChannel(current=>current===channel.id?null:channel.id)}
          style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}>
          <Ionicons accessible={false} name="happy-outline" size={21} color={theme.accentText}/>
        </Pressable>
        <View style={{flexGrow:1}}><Button disabled={busy||!draft.trim()||isLegacyGifOnlyReply(draft)||(outbox?outboxReady!==channel.id||Boolean(saved):offline)} onPress={()=>void send()}>{busy?"Saving…":offline?"Queue for review":"Submit for review"}</Button></View></View></View>:null}<DestructiveActionSheet open={Boolean(withdrawTarget&&withdrawTarget.owner===userId&&withdrawTarget.channel===channel?.id&&member&&posts.some(p=>p.id===withdrawTarget.id&&p.author_id===userId))} title="Remove your discussion post?" body="The post will be hidden from the discussion. Other members’ replies are not deleted." actionLabel="Confirm removal" cancelLabel="Keep post" busyLabel="Removing…" busy={busy} onCancel={()=>setWithdrawTarget(null)} onConfirm={()=>{if(withdrawTarget)void withdrawPost(withdrawTarget.id);}}/></KeyboardAvoidingView>;
}

function GroupReplyActions({owner,channel,parent,comment}:{owner:string;channel:string;parent:string;comment:string}){
 const [notice,setNotice]=useState("");
 const theme=useEntryTheme(),checks=useCommentChecks(supabase,"hoopgroups",owner,parent,[comment],true,true);
 const row=checks.rows[comment];
 async function share(){const url=groupCommentUrl(channel,parent,comment);if(url)try{await guardNativeExternalAction(()=>Share.share({message:url}));}catch{setNotice("Could not share comment.");}}
 return <View style={{flexDirection:"row",gap:8,alignItems:"center",flexWrap:"wrap"}}>
  <InstantPressable feedbackColor={theme.accentText} feedbackRadius={22} pressedOpacity={0.85} accessibilityRole="button" accessibilityLabel="Check comment" accessibilityState={{selected:row?.checked,disabled:checks.pending[comment]}} disabled={checks.pending[comment]} onPress={()=>void checks.toggle(comment)} style={({pressed})=>({minHeight:44,flexDirection:"row",alignItems:"center",gap:5,paddingHorizontal:10,borderRadius:22,
    backgroundColor:row?.checked||pressed?theme.accentSurface:theme.elevatedSurface})}><Text style={{color:theme.accentText,fontWeight:"700"}}>✓ Check{row?.total?" · "+row.total:""}</Text></InstantPressable>
  <InstantPressable feedbackColor={theme.accentText} feedbackRadius={12} pressedOpacity={0.85} accessibilityRole="button" accessibilityLabel="Share comment" onPress={()=>void share()} style={{minHeight:44,justifyContent:"center",paddingHorizontal:8}}><Text style={{color:theme.accentText,fontWeight:"700"}}>Share</Text></InstantPressable>
  {(notice||checks.failure)?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{notice||"Check not confirmed."}</Text>:null}
 </View>;
}


