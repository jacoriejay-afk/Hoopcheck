"use client";
import {readGroupActivity,createGroupActivityRefresh,type GroupActivity} from "../../apps/mobile/src/native/groupActivity";
import {groupActivityCountText} from "../../lib/mobile-copy/group-activity-copy";
import HoopGroupTextOptions from "../../components/HoopGroupTextOptions";
import {discussionMemberColor} from "../../lib/hoopgroups/discussion-presentation";
import {appendGroupPostAccent,groupPostAccents} from "../../apps/mobile/src/native/groupPostAccents.mjs";
import {canPostInGroupCategory} from "../../lib/hoopgroups/posting-role";
import {groupCommentUrl,readExactGroupComment,useCommentChecks} from "../../apps/mobile/src/native/commentActions";
import {DestructiveActionDialog} from "../../components/DestructiveActionDialog";

import {findReplyGif,ReplyGif} from "../../components/ReplyGif";
import {isLegacyGifOnlyReply} from "../../apps/mobile/src/native/replyGifs";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useLanguage } from "../../components/LanguageProvider";
import { composerText } from "../../lib/mobile-copy/feed-composer-copy";
import {usePathname,useRouter} from "next/navigation";
import { supabase } from "../../lib/supabase";
import { readGroupUnread,markGroupVisibleRead,type GroupUnread } from "../../apps/mobile/src/native/hoopGroupsRead";
import { prepareGroupSend, submitGroupSend, type GroupSend } from "../../apps/mobile/src/native/hoopGroupsSend";
import {groupDirectorySearching,readGroupDirectoryPage,type DirectoryMode} from "../../apps/mobile/src/native/groupDirectoryPage";
import {groupAlertId,resolveGroupChannelLink} from "../../apps/mobile/src/native/groupAlertLinks";
import {readGroupChannelAccess,readGroupBlockedIds} from "../../apps/mobile/src/native/hoopGroupsChannelAccess";
import { createGroupRefreshQueue } from "../../apps/mobile/src/native/hoopGroupsRefresh";
import { withHoopChatDeadline } from "../../apps/mobile/src/native/hoopChatLoad";
import { submitGroupSafetyAction } from "../../apps/mobile/src/native/hoopGroupsSafety";
import { setGroupMembership } from "../../apps/mobile/src/native/groupMembership";
import { groupChannelScope, scopedGroupValue, visibleGroupPosts } from "../../lib/hoopgroups-channel-scope";
import HoopGroupsManage, { GROUP_COLORS, GROUP_ICONS, type GroupSpace, type GroupChannel } from "../../components/HoopGroupsManage";
import HoopGroupsChatSettings, { type ChatPrefs } from "../../components/HoopGroupsChatSettings";
import HoopGroupsOwnerModeration from "../../components/HoopGroupsOwnerModeration";
import HoopGroupsAccessPanel from "../../components/HoopGroupsAccessPanel";
import { orderGroupsForRole, recommendedGroupIds } from "../../lib/hoopgroups-discovery";
import "./hoopgroups.css";

type Space = GroupSpace;
type Channel = GroupChannel;
const GROUP_POST_FIELDS: string = "id,author_id,body,moderation_status,created_at";
const GROUP_POST_REPLY_FIELDS: string = GROUP_POST_FIELDS+",reply_to_id,was_reply";
type Post = { id: string; author_id: string; body: string; moderation_status: string; created_at: string; reply_to_id?:string|null; was_reply?:boolean };
function validateGroupPostRows(value:unknown,replies:boolean):Post[]{
 if(!Array.isArray(value)||value.length>100)throw Error("Invalid group post response.");
 return value.map(row=>{
  if(!row||typeof row!=="object"||typeof row.id!=="string"||typeof row.author_id!=="string"||typeof row.body!=="string"||typeof row.moderation_status!=="string"||typeof row.created_at!=="string"||!Number.isFinite(Date.parse(row.created_at))||(replies&&(typeof row.was_reply!=="boolean"||!(row.reply_to_id===null||typeof row.reply_to_id==="string"))))throw Error("Invalid group post response.");
  return {id:row.id,author_id:row.author_id,body:row.body,moderation_status:row.moderation_status,created_at:row.created_at,...(replies?{reply_to_id:row.reply_to_id,was_reply:row.was_reply}:{})};
 });
}

const enabled = process.env.NEXT_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED === "true";
const commentActionsEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_COMMENT_ACTIONS==="true";
function parsedCommentIntent() {
 if(!commentActionsEnabled||typeof window==="undefined")return null;
 const q=new URLSearchParams(window.location.search),channel=groupAlertId(q.get("channel")),parent=groupAlertId(q.get("parent")),comment=groupAlertId(q.get("comment"));
 return channel&&parent&&comment?{channel,parent,comment}:null;
}
const groupAlertsEnabled=process.env.NEXT_PUBLIC_HOOPGROUPS_ALERTS_ENABLED==="true";
const privateAccessEnabled=process.env.NEXT_PUBLIC_HOOPGROUPS_PRIVATE_ACCESS_ENABLED==="true";
const directoryEnabled=privateAccessEnabled&&process.env.NEXT_PUBLIC_HOOPGROUPS_DIRECTORY_ENABLED==="true";
const repliesEnabled=process.env.NEXT_PUBLIC_HOOPGROUPS_REPLIES_ENABLED==="true";
const readStateEnabled=process.env.NEXT_PUBLIC_HOOPGROUPS_READ_STATE_ENABLED==="true";
const planned = [
  { slug:"world-basketball", name:"World Basketball", category:"global", description:"All leagues, all levels, one basketball world." },
  { slug:"players-network", name:"Players Network", category:"players", description:"Player-to-player community and career experiences." },
  { slug:"fans-courtside", name:"Fans Courtside", category:"fans", description:"Basketball fans beyond one club." },
  { slug:"coaches-corner", name:"Coaches Corner", category:"coaches", description:"Coaching ideas and player development." },
  { slug:"scouting-room", name:"Scouting Room", category:"agents", description:"Professional basketball scouting conversations." },
  { slug:"womens-hoops", name:"Women’s Hoops", category:"womens", description:"Women’s basketball worldwide." },
];

const validGroupSlug=(value:unknown):value is string=>typeof value==="string"&&/^[a-z0-9][a-z0-9-]{0,59}$/.test(value);
const groupPath=(slug:string)=>"/hoopgroups/"+encodeURIComponent(slug);
export default function HoopGroupsPage() {
  const {language,formatNumber}=useLanguage();
  const pathname=usePathname()||"/hoopgroups",router=useRouter();
  const isGroupPage=pathname!=="/hoopgroups"&&pathname!=="/hoopgroups/";
  const pathSlug=pathname.split("/")[2];
  const requestedSlug=isGroupPage&&validGroupSlug(pathSlug)?pathSlug:null;
  const [userId, setUserId] = useState("");
  const [accountRole, setAccountRole] = useState("");
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [memberships, setMemberships] = useState<string[]>([]);
  const [spaceId, setSpaceId] = useState("");
  const [channelId, setChannelId] = useState("");
  const [postSnapshot, setPostSnapshot] = useState<{scope:string;value:Post[];activity?:GroupActivity|null}|null>(null);
  const [replySnapshot,setReplySnapshot]=useState<{scope:string;value:string}|null>(null);
  const [quickReplyPost,setQuickReplyPost]=useState<{scope:string;id:string}|null>(null);
  const [draftSnapshot, setDraftSnapshot] = useState<{scope:string;value:string}|null>(null);
  const [postRevision,setPostRevision]=useState(0);
  const [postLoading,setPostLoading]=useState(false);
  const [unreadSnapshot,setUnreadSnapshot]=useState<{scope:string;value:GroupUnread}|null>(null);
  const [postError,setPostError]=useState("");
  const sendingPost=useRef(false);
  const pendingSend=useRef<GroupSend|null>(null);
  const membershipMutation=useRef(false);
  const safetyRequest=useRef<AbortController|null>(null);
  useEffect(()=>()=>{safetyRequest.current?.abort();safetyRequest.current=null;},[]);
  const [busy, setBusy] = useState(false);
  const [withdrawTarget,setWithdrawTarget]=useState<{scope:string;id:string}|null>(null);
  const [feedback, setFeedback] = useState("");
  const [ready, setReady] = useState(false);
  const [backendReady, setBackendReady] = useState(false);
  const [sessionRevision, setSessionRevision] = useState(0);
  const [returnTo,setReturnTo] = useState("/hoopgroups");
  const [invitationHint,setInvitationHint]=useState<string|null>(null);
  const [discoverQuery,setDiscoverQuery] = useState("");
  const directoryInput=useRef<{query:string;mode:DirectoryMode;stack:(string|null)[];slug:string|null}>({query:"",mode:"all",stack:[null],slug:null});
  const [directoryNext,setDirectoryNext]=useState<string|null>(null),[directoryPage,setDirectoryPage]=useState(1),[directoryApplied,setDirectoryApplied]=useState("");
  const [discoverFilter,setDiscoverFilter] = useState<"all"|"joined"|"mine"|"recommended">("all");
  const [chatPrefs,setChatPrefs] = useState<ChatPrefs>({density:"cozy",style:"cards",scale:"normal"});
  const loadGeneration = useRef(0);
  const channelRef = useRef("");

  const load = useCallback(async () => {
    // A session transition invalidates every outstanding account-specific read.
    const generation = ++loadGeneration.current;
    safetyRequest.current?.abort();safetyRequest.current=null;
    setDirectoryNext(null);
    pendingSend.current=null;sendingPost.current=false;setUnreadSnapshot(null);setReplySnapshot(null);
    setReady(false); setBackendReady(false); setBusy(false);
    setUserId(""); setAccountRole(""); setSpaces([]); setChannels([]);
    setMemberships([]); setSpaceId(""); setChannelId(""); setPostSnapshot(null);
    setDraftSnapshot(null); setFeedback("");
    if (!enabled) { setReady(true); return; }
    const { data: { user }, error: authError } = await withHoopChatDeadline(()=>supabase.auth.getUser());
    if (generation !== loadGeneration.current) return;
    if (authError && authError.name !== "AuthSessionMissingError") throw Error("Community access could not be verified.");
    if (authError || !user) { setReady(true); return; }
    setUserId(user.id);
    const header = await withHoopChatDeadline(signal=>verifiedHeader(user.id,signal));
    const { data: profile, error: profileError } = await withHoopChatDeadline(async signal=>supabase.from("profiles").select("account_type").eq("id", user.id).setHeader("Authorization",header).abortSignal(signal).maybeSingle());
    if(profileError||!profile)throw Error("Community account unavailable.");
    if (generation !== loadGeneration.current) return;
    setAccountRole(profile?.account_type || "");
    let directory:Awaited<ReturnType<typeof readGroupDirectoryPage>>|null=null;
    if(directoryEnabled){
      try{
        directory=await withHoopChatDeadline(async signal=>{
          const d=directoryInput.current;
          if(await verifiedHeader(user.id,signal)!==header)throw Error("Account changed.");
          const result=await readGroupDirectoryPage(supabase,user.id,header,{query:d.query,mode:d.mode,after:d.stack.at(-1)??null},signal);
          const shared=requestedSlug||d.slug||new URLSearchParams(window.location.search).get("group");
          if(validGroupSlug(shared)&&!result.spaces.some(s=>s.slug===shared)){
            const linked=await readGroupDirectoryPage(supabase,user.id,header,{query:"",mode:"all",after:null,slug:shared},signal);
            result.spaces.unshift(...linked.spaces);result.channels.unshift(...linked.channels);result.joined.push(...linked.joined);
          }
          return result;
        });
      }catch{if(generation===loadGeneration.current){setFeedback("Community directory unavailable. Refresh to retry.");setReady(true);}return;}
      if(generation!==loadGeneration.current)return;
      setDirectoryNext(directory.next);setDirectoryPage(directoryInput.current.stack.length);setDirectoryApplied(directoryInput.current.query);
    }
    const [spaceResult, channelResult, memberResult] = directory?[
      {data:directory.spaces,error:null},{data:directory.channels,error:null},{data:directory.joined.map(space_id=>({space_id})),error:null}
    ]:await withHoopChatDeadline(signal=>Promise.all([
      supabase.from("hoop_group_spaces").select("id,slug,name,category,description,owner_id,accent_color,icon_key").order("name").setHeader("Authorization",header).abortSignal(signal),
      supabase.from("hoop_group_channels").select("id,space_id,slug,name,sort_index").order("sort_index").setHeader("Authorization",header).abortSignal(signal),
      supabase.from("hoop_group_members").select("space_id").eq("user_id", user.id).setHeader("Authorization",header).abortSignal(signal),
    ]));
    if (generation !== loadGeneration.current) return;
    if (spaceResult.error || channelResult.error || memberResult.error) {
      setFeedback("HoopGroups could not load. Please check your connection and try again.");
      setReady(true); return;
    }
    const discovered=(spaceResult.data || []) as Space[];
    const channelRows=(channelResult.data||[]) as Channel[];
    const memberIds=(memberResult.data||[]).map(item=>item.space_id);
    const target=(groupAlertsEnabled||parsedCommentIntent())&&!isGroupPage?groupAlertId(new URLSearchParams(window.location.search).get("channel")):null;
    let linked:Awaited<ReturnType<typeof resolveGroupChannelLink>>=null;
    if(target){
      try{linked=await withHoopChatDeadline(async signal=>{const header=await verifiedHeader(user.id,signal);return resolveGroupChannelLink(supabase,user.id,target,header,signal);});}catch{/* Show generic unavailable state. */}
      if(generation!==loadGeneration.current)return;
      if(linked){if(!discovered.some(s=>s.id===linked!.space.id))discovered.unshift(linked.space);if(!channelRows.some(c=>c.id===linked!.channel.id))channelRows.unshift(linked.channel);if(!memberIds.includes(linked.space.id))memberIds.push(linked.space.id);}
      else setFeedback("This discussion is no longer available.");
    }
    if(await withHoopChatDeadline(signal=>verifiedHeader(user.id,signal))!==header||generation!==loadGeneration.current)throw Error("Account changed.");
    setBackendReady(true);
    setSpaces(discovered);
    // Shared links select a server while retaining the sign-in requirement.
    const shared=requestedSlug||directoryInput.current.slug||new URLSearchParams(window.location.search).get("group");
    if(linked){setSpaceId(linked.space.id);setChannelId(linked.channel.id);setDiscoverQuery("");setDiscoverFilter("all");}
    else if(shared) setSpaceId(discovered.find(space=>space.slug===shared)?.id||"");
    setChannels(channelRows);
    setMemberships(memberIds);
    setReady(true);
  }, [sessionRevision,requestedSlug,isGroupPage]);

  useEffect(() => {
    if(isGroupPage){setReturnTo(requestedSlug?groupPath(requestedSlug):"/hoopgroups");return;}
    const params=new URLSearchParams(window.location.search),invite=groupAlertId(params.get("invitation")),discussion=groupAlertId(params.get("channel"));
    if(groupAlertsEnabled&&invite){setInvitationHint(invite);setReturnTo("/hoopgroups?invitation="+invite);return;}
    const commentIntent=parsedCommentIntent();
    if(commentIntent){const url=groupCommentUrl(commentIntent.channel,commentIntent.parent,commentIntent.comment);if(url)setReturnTo(new URL(url).pathname+new URL(url).search);return;}
    if(groupAlertsEnabled&&discussion){setReturnTo("/hoopgroups?channel="+discussion);return;}
    const query=params.get("group");
    if(query && /^[a-z0-9-]{3,60}$/.test(query))
      setReturnTo("/hoopgroups?group="+encodeURIComponent(query));
  },[isGroupPage,requestedSlug]);
  useEffect(() => {
    const generation = loadGeneration.current + 1;
    void load().catch(() => {
      if (generation === loadGeneration.current) { setFeedback("Community access could not be verified. Retry to reconnect."); setReady(true); setBackendReady(false); }
    });
    return () => { loadGeneration.current += 1; };
  }, [load]);
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      // Never await a Supabase request inside the auth callback.
      loadGeneration.current += 1;
      safetyRequest.current?.abort();safetyRequest.current=null;
      pendingSend.current=null;sendingPost.current=false;setUnreadSnapshot(null);setReplySnapshot(null);setReady(false); setBackendReady(false); setUserId(""); setPostSnapshot(null);
      setMemberships([]); setDraftSnapshot(null); setAccountRole(""); setSpaces([]); setChannels([]);
      setSpaceId(""); setChannelId(""); setFeedback(""); setBusy(false);
      setDiscoverQuery(""); setDiscoverFilter("all");directoryInput.current={query:"",mode:"all",stack:[null],slug:null};setDirectoryNext(null);setDirectoryPage(1);setDirectoryApplied("");
      setSessionRevision(value => value + 1);
    });
    return () => subscription.unsubscribe();
  }, []);

  const ordered = useMemo(() => orderGroupsForRole(spaces, accountRole), [spaces,accountRole]);
  const recommendations = useMemo(() => recommendedGroupIds(spaces, accountRole, userId, memberships), [spaces,accountRole,userId,memberships]);
  const visibleSpaces=ordered.filter(space=>{
    if(discoverFilter==="recommended" && !recommendations.has(space.id)) return false;
    if(discoverFilter==="joined" && !memberships.includes(space.id)) return false;
    if(discoverFilter==="mine" && space.owner_id!==userId) return false;
    const q=discoverQuery.trim().toLocaleLowerCase();
    return directoryEnabled || !q || [space.name,space.description,space.category].some(value=>value.toLocaleLowerCase().includes(q));
  });
  const selected = isGroupPage ? spaces.find(item=>requestedSlug!==null&&item.slug===requestedSlug)||null : spaces.find(item=>item.id===spaceId)||null;
  const showDirectory=!isGroupPage&&!selected;
  const availableChannels = channels.filter(item => item.space_id === selected?.id);
  const channel = availableChannels.find(item => item.id === channelId) || availableChannels[0] || null;
  const joined = Boolean(selected && memberships.includes(selected.id));
  const roleCanPost = Boolean(selected && canPostInGroupCategory(accountRole,selected.category));
  const scope = groupChannelScope(userId,channel?.id,joined&&backendReady&&ready);
  const posts = scopedGroupValue(postSnapshot,scope,[]);
  const unread=scopedGroupValue<GroupUnread|null>(unreadSnapshot,scope,null);
  const draft = scopedGroupValue(draftSnapshot,scope,"");
  const replyId=scopedGroupValue(replySnapshot,scope,"");
  const approvedPostsById=useMemo(()=>new Map(posts.filter(p=>p.moderation_status==="approved").map(p=>[p.id,p])),[posts]);
  const replyParent=approvedPostsById.get(replyId);
  function setDraft(value:string){if(scope)setDraftSnapshot({scope,value});}
  useEffect(() => { channelRef.current = channel?.id || ""; return ()=>{if(safetyRequest.current){safetyRequest.current.abort();safetyRequest.current=null;setBusy(false);}}; }, [channel?.id]);
  async function verifiedHeader(uid:string,signal:AbortSignal){
    const {data:{session},error}=await supabase.auth.getSession();
    if(error||session?.user.id!==uid||!session.access_token||!/^[^\s]{1,16384}$/.test(session.access_token)||signal.aborted)throw Error("Verify your account.");
    const {data:{user},error:authError}=await supabase.auth.getUser(session.access_token);
    if(authError||user?.id!==uid||user.is_anonymous===true||signal.aborted)throw Error("Verify your account.");
    return "Bearer "+session.access_token;
  }
  async function shareInvite() {
    if(!selected) return;
    if(!validGroupSlug(selected.slug))return;
    const url=window.location.origin+groupPath(selected.slug);
    try {await navigator.clipboard.writeText(url);setFeedback("Invite link copied. Members must sign in to join.");}
    catch {setFeedback("Copy this invite link: "+url);}
  }

  useEffect(() => {
    if (!enabled || !scope || !channel?.id) {setPostSnapshot(null);setPostLoading(false);setPostError("");return;}
    let active = true;
    let running:AbortController|null=null;
    let realtime:ReturnType<typeof supabase.channel>|null=null;
    const activityRefresh=createGroupActivityRefresh();
    let pending=false;
    // No raw Realtime channel without a verified explicit public classification.
    let socketAllowed=false;
    const currentChannel=channel.id,currentSpace=channel.space_id;
    const generation=loadGeneration.current;
    const current=()=>active&&generation===loadGeneration.current&&channelRef.current===currentChannel;
    setPostSnapshot(null);setUnreadSnapshot(null);setPostLoading(true);setPostError("");
    // Visibility can change during awaited Auth or PostgREST calls.
    const isHidden=()=>document.visibilityState==="hidden";
    const queue=createGroupRefreshQueue(()=>current()&&!isHidden(),()=>{
      if(running)pending=true;else void readMessages();
    });
    function stopRealtime(){
      const previous=realtime;realtime=null;queue.cancel();pending=false;
      if(previous)void supabase.removeChannel(previous);
    }
    function startRealtime(){
      if(realtime||!socketAllowed||!current()||isHidden()||process.env.NEXT_PUBLIC_HOOPGROUPS_REALTIME_ENABLED!=="true")return;
      // Only after a caller-bound membership and RLS read succeeded. Do not
      // consume payloads, publish tables, or subscribe across channels.
      const filter="channel_id=eq."+currentChannel;
      const subscription=supabase.channel("hoopgroups-web:"+userId+":"+currentChannel)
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
    async function readMessages() {
      if(isHidden()||running||!current())return;
      const request=new AbortController();running=request;activityRefresh.cancel();
      try{
        const {rows,header:activityHeader}=await withHoopChatDeadline(async signal=>{
          const header=await verifiedHeader(userId,signal);
          if(!current()||signal.aborted)throw Error("Channel changed.");
          const membership=await supabase.from("hoop_group_members").select("space_id")
            .eq("space_id",currentSpace).eq("user_id",userId).setHeader("Authorization",header).abortSignal(signal).maybeSingle();
          if(membership.error)throw Error("Group membership could not be verified.");
          if(membership.data?.space_id!==currentSpace){if(current()&&!signal.aborted){stopRealtime();setMemberships(previous=>previous.filter(id=>id!==currentSpace));setUnreadSnapshot(null);setReplySnapshot(null);setPostSnapshot(null);setDraftSnapshot(null);pendingSend.current=null;if(privateAccessEnabled){setSpaces(previous=>previous.filter(s=>s.id!==currentSpace));setChannels(previous=>previous.filter(c=>c.space_id!==currentSpace));}}throw Error("Group membership could not be verified.");}
          if(privateAccessEnabled){
            const access=await readGroupChannelAccess(supabase,currentSpace,currentChannel,header,signal);
            if(!current()||signal.aborted)throw Error("Channel changed.");
            socketAllowed=access.channelVisible&&!access.private;
            if(!socketAllowed)stopRealtime();
            if(!access.channelVisible){
              setPostSnapshot(null);setUnreadSnapshot(null);setDraftSnapshot(null);setReplySnapshot(null);pendingSend.current=null;
              setChannels(previous=>previous.filter(c=>access.spaceVisible?c.id!==currentChannel:c.space_id!==currentSpace));
              if(!access.spaceVisible){setSpaces(previous=>previous.filter(s=>s.id!==currentSpace));setMemberships(previous=>previous.filter(id=>id!==currentSpace));}
              throw Error("Channel access changed.");
            }
          }
          const postsRead=supabase.from("hoop_group_posts")
            .select(repliesEnabled?GROUP_POST_REPLY_FIELDS:GROUP_POST_FIELDS).eq("channel_id",currentChannel)
            .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100).setHeader("Authorization",header).abortSignal(signal);
          const [{data,error},counts]=await Promise.all([
            postsRead,
            readStateEnabled?readGroupUnread(supabase,currentSpace,header,signal).catch(()=>null):Promise.resolve(null),
          ]);
          if(error||!Array.isArray(data)||!current()||signal.aborted)throw Error("Could not load group discussion posts.");
          // Read both block lists after loading the posts; never cache a block ACL.
          const [blocked,groupBlocked,latestMembership]=await Promise.all([
            readGroupBlockedIds(supabase,userId,header,signal),
            readGroupBlockedIds(supabase,userId,header,signal,"hoop_group_blocks"),
            supabase.from("hoop_group_members").select("space_id").eq("space_id",currentSpace).eq("user_id",userId).setHeader("Authorization",header).abortSignal(signal).maybeSingle(),
          ]);
          if(!current()||signal.aborted||latestMembership.error||latestMembership.data?.space_id!==currentSpace)throw Error("Group membership changed.");
          for(const id of groupBlocked)blocked.add(id);
          if(privateAccessEnabled){
            const access=await readGroupChannelAccess(supabase,currentSpace,currentChannel,header,signal);
            if(!current()||signal.aborted)throw Error("Channel changed.");
            socketAllowed=access.channelVisible&&!access.private;
            if(!socketAllowed)stopRealtime();
            if(!access.channelVisible){
              setPostSnapshot(null);setUnreadSnapshot(null);setDraftSnapshot(null);setReplySnapshot(null);pendingSend.current=null;
              setChannels(previous=>previous.filter(c=>access.spaceVisible?c.id!==currentChannel:c.space_id!==currentSpace));
              if(!access.spaceVisible){setSpaces(previous=>previous.filter(s=>s.id!==currentSpace));setMemberships(previous=>previous.filter(id=>id!==currentSpace));}
              throw Error("Channel access changed.");
            }
          }
          const validated=validateGroupPostRows(data??[],repliesEnabled);
          const intent=parsedCommentIntent();
          const exact=intent?.channel===currentChannel&&!validated.some(row=>row.id===intent.comment&&row.reply_to_id===intent.parent&&row.moderation_status==="approved")?await readExactGroupComment(supabase,currentChannel,intent.parent,intent.comment,header,signal).catch(()=>null):null;
          const after=await verifiedHeader(userId,signal);
          if(after!==header||!current()||signal.aborted)throw Error("Session changed. Refresh messages.");
          if(current()&&!isHidden()&&!signal.aborted)setUnreadSnapshot(counts?{scope,value:counts}:null);
          return {rows:[...(exact&&!blocked.has(exact.author_id)?[exact]:[]),...visibleGroupPosts(validated,userId,blocked).reverse()],header};
        },undefined,request);
        if(current()&&running===request&&!isHidden()){
          setPostSnapshot({scope,value:rows,activity:null});setPostError("");startRealtime();
          if(process.env.NEXT_PUBLIC_HOOPGROUPS_MEMBER_COUNT_ENABLED==="true")activityRefresh.run(async signal=>{
            const value=await readGroupActivity(supabase,currentSpace,"community",activityHeader,signal);
            return !signal.aborted&&await verifiedHeader(userId,signal)===activityHeader?value:null;
          },value=>{if(current()&&!isHidden())setPostSnapshot(previous=>previous?.scope===scope?{...previous,activity:value}:previous);});
        }
      }catch{if(current()&&running===request){stopRealtime();setUnreadSnapshot(null);setPostSnapshot(null);setPostError("Messages or membership could not be verified. Refresh to retry.");}}
      finally{if(running===request){running=null;if(current()){setPostLoading(false);if(pending){pending=false;queue.request();}}}}
    }
    const visibility=()=>{if(document.visibilityState==="hidden"){activityRefresh.cancel();stopRealtime();running?.abort();running=null;setUnreadSnapshot(null);setPostSnapshot(null);}else{setPostLoading(true);void readMessages();}};
    void readMessages();
    const interval=window.setInterval(()=>{void readMessages();},15000);
    document.addEventListener("visibilitychange",visibility);
    return () => {active=false;activityRefresh.dispose();stopRealtime();queue.dispose();running?.abort();window.clearInterval(interval);document.removeEventListener("visibilitychange",visibility);};
  }, [scope,channel?.id,channel?.space_id,userId,postRevision]);

  async function changeMembership(joining:boolean) {
    if (!selected || !userId || busy || !backendReady || membershipMutation.current || (!joining&&!joined)) return;
    const generation=loadGeneration.current,groupId=selected.id,owner=userId;
    membershipMutation.current=true;setBusy(true);setFeedback("");
    try{
      const result=await withHoopChatDeadline(signal=>setGroupMembership(supabase,owner,groupId,joining,signal));
      if (generation !== loadGeneration.current) return;
      setMemberships(items=>result.joined?[...new Set([...items,result.spaceId])]:items.filter(id=>id!==result.spaceId));
      if(!result.joined){setPostSnapshot(null);setDraftSnapshot(null);setUnreadSnapshot(null);setReplySnapshot(null);pendingSend.current=null;}
      setFeedback(result.joined?"You joined this community.":"You left this community.");
    }catch(error){
      if(generation===loadGeneration.current)setFeedback(error instanceof Error?error.message:"Group membership change could not be confirmed.");
    }finally{
      membershipMutation.current=false;
      if (generation === loadGeneration.current) setBusy(false);
    }
  }
  async function join() { await changeMembership(true); }
  async function leave() { await changeMembership(false); }
  async function refresh() {
    if (!channel || !joined || busy || !backendReady) return;
    setPostRevision(value=>value+1);
  }
  async function markVisibleRead(){
    if(!readStateEnabled||!scope||!channel||!joined||busy||postLoading||postError||sendingPost.current)return;
    const rev=loadGeneration.current,channelId=channel.id;
    const ids=posts.filter(p=>p.author_id!==userId&&p.moderation_status==="approved").map(p=>p.id);
    if(!ids.length)return;
    sendingPost.current=true;setBusy(true);
    try{await withHoopChatDeadline(async signal=>{
      const header=await verifiedHeader(userId,signal);
      if(rev!==loadGeneration.current||channelRef.current!==channelId||signal.aborted)throw Error("Channel changed.");
      await markGroupVisibleRead(supabase,channelId,ids,header,signal);
    });if(rev===loadGeneration.current&&channelRef.current===channelId)setPostRevision(value=>value+1);}
    catch{if(rev===loadGeneration.current&&channelRef.current===channelId)setFeedback("Read state could not be confirmed.");}
    finally{if(rev===loadGeneration.current){sendingPost.current=false;setBusy(false);}}
  }
  async function send() {
    if (!channel || !userId || !scope || !joined || !roleCanPost || !draft.trim() || isLegacyGifOnlyReply(draft) || busy || !backendReady || sendingPost.current) return;
    const generation = loadGeneration.current;
    const activeChannel = channel.id,activeSpace=channel.space_id,submitted=draft;
    if(repliesEnabled&&replyId&&!replyParent){setFeedback("Reply unavailable. Clear the reply or refresh.");return;}
    const submittedReply=repliesEnabled&&replyParent?replyParent.id:undefined;
    const current=()=>generation===loadGeneration.current&&channelRef.current===activeChannel;
    sendingPost.current=true;setBusy(true);setFeedback("");
    try{
      await withHoopChatDeadline(async signal=>{
        const header=await verifiedHeader(userId,signal);
        if(!current()||signal.aborted)throw Error("Channel changed.");
        const membership=await supabase.from("hoop_group_members").select("space_id").eq("space_id",activeSpace).eq("user_id",userId).setHeader("Authorization",header).abortSignal(signal).maybeSingle();
        if(membership.error||membership.data?.space_id!==activeSpace||!current()||signal.aborted)throw Error("Group membership could not be verified.");
        const message=prepareGroupSend(pendingSend.current,userId,activeChannel,submitted,()=>crypto.randomUUID(),submittedReply);
        pendingSend.current=message;
        await submitGroupSend(supabase,message,header,signal);
        if(current()&&pendingSend.current===message)pendingSend.current=null;
      });
      if(current()){
        setDraftSnapshot(previous=>previous?.scope===scope&&previous.value===submitted?null:previous);
        setReplySnapshot(previous=>previous?.scope===scope&&previous.value===submittedReply?null:previous);
        setFeedback("Post submitted for approval. It is visible only to you until approved.");
        setPostRevision(value=>value+1);
      }
    }catch{if(current())setFeedback("Post could not be confirmed. Retry the unchanged draft to reconcile the same message.");}
    finally{if(generation===loadGeneration.current){sendingPost.current=false;setBusy(false);}}
  }
  async function withdrawPost(id:string){
    if(process.env.NEXT_PUBLIC_HOOPGROUPS_WITHDRAW_ENABLED!=="true"||!scope||!joined||!channel||!userId||busy||postLoading||postError||safetyRequest.current||!posts.some(p=>p.id===id&&p.author_id===userId&&["pending","approved"].includes(p.moderation_status)))return;
    const generation=loadGeneration.current,activeChannel=channel.id;
    const request=new AbortController();safetyRequest.current=request;setBusy(true);setFeedback("");
    const current=()=>generation===loadGeneration.current&&channelRef.current===activeChannel&&safetyRequest.current===request;
    try{
      await withHoopChatDeadline(async signal=>{
        const header=await verifiedHeader(userId,signal);
        if(!current()||signal.aborted)throw Error("Channel changed.");
        const {data,error}=await supabase.rpc("withdraw_own_hoop_group_post",{p_space:channel.space_id,p_channel:activeChannel,p_post:id}).setHeader("Authorization",header).abortSignal(signal);
        if(error||data!==id||!current()||await verifiedHeader(userId,signal)!==header)throw Error("Removal unconfirmed.");
      },undefined,request);
      if(!current())return;
      setPostSnapshot(previous=>previous?.scope===scope?{scope,value:previous.value.filter(item=>item.id!==id)}:previous);
      setReplySnapshot(previous=>previous?.scope===scope&&previous.value===id?null:previous);
      setWithdrawTarget(null);setPostRevision(value=>value+1);setFeedback("Post removed from the discussion.");
    }catch{if(current())setFeedback("Removal could not be confirmed. Refresh and try again.");}
    finally{if(safetyRequest.current===request){safetyRequest.current=null;if(generation===loadGeneration.current)setBusy(false);}}
  }
  async function safetyAction(post:Post,action:"report"|"block",reason?:string){
    if(!scope||!joined||!channel||!userId||busy||postLoading||postError||safetyRequest.current||post.author_id===userId||post.moderation_status!=="approved"||!posts.some(p=>p.id===post.id&&p.author_id===post.author_id))return;
    const generation=loadGeneration.current,activeChannel=channel.id,activeSpace=channel.space_id;
    const request=new AbortController();safetyRequest.current=request;setBusy(true);setFeedback("");
    const current=()=>generation===loadGeneration.current&&channelRef.current===activeChannel&&safetyRequest.current===request;
    try{
      await withHoopChatDeadline(async signal=>{
        const header=await verifiedHeader(userId,signal);
        await submitGroupSafetyAction(supabase,{owner:userId,space:activeSpace,channel:activeChannel,post:post.id,author:post.author_id,action,reason},header,signal,async()=>current()&&await verifiedHeader(userId,signal)===header);
      },undefined,request);
      if(!current())return;
      if(action==="block"){
        setPostSnapshot(previous=>previous?.scope===scope?{scope,value:previous.value.filter(item=>item.author_id!==post.author_id)}:previous);
        setPostRevision(value=>value+1);
      }
      setFeedback(action==="report"?"Report submitted for review.":"Member blocked.");
    }catch{if(current())setFeedback("Action could not be confirmed. Refresh before retrying.");}
    finally{if(safetyRequest.current===request){safetyRequest.current=null;if(generation===loadGeneration.current)setBusy(false);}}
  }
  async function report(post:Post){
    if(busy||safetyRequest.current)return;
    const reason=window.prompt("Why are you reporting this message? (3–350 characters)")?.trim();
    if(reason&&reason.length>=3&&reason.length<=350)await safetyAction(post,"report",reason);
  }
  function navigateDirectory(direction:"search"|"clear"|"next"|"previous",mode:DirectoryMode=discoverFilter){
    if(!directoryEnabled||!ready||busy||postLoading||sendingPost.current||membershipMutation.current||draft.trim())return;
    const current=directoryInput.current;
    if(direction==="next"){if(!directoryNext)return;current.stack.push(directoryNext);}
    else if(direction==="previous"){if(current.stack.length<=1)return;current.stack.pop();}
    else {current.stack=[null];current.query=direction==="clear"?"":discoverQuery.trim().slice(0,80);if(direction==="clear")setDiscoverQuery("");current.mode=mode;setDiscoverFilter(mode);}
    current.slug=null;
    const url=new URL(window.location.href);url.searchParams.delete("group");url.searchParams.delete("channel");window.history.replaceState(null,"",url.pathname+url.search+url.hash);
    setDirectoryNext(null);retryCatalog();
  }
  function retryCatalog(){const generation=loadGeneration.current+1;void load().catch(()=>{if(generation===loadGeneration.current){setFeedback("Community access could not be verified. Retry to reconnect.");setBackendReady(false);setReady(true);}});}
  async function block(post:Post){
    if(busy||safetyRequest.current||!userId||post.author_id===userId||!window.confirm("Hide this member's messages from your HoopGroups?"))return;
    await safetyAction(post,"block");
  }

  function focusDiscussionComposer() {
    requestAnimationFrame(()=>document.getElementById("hc-group-post")?.focus());
  }

  function renderDiscussionPost(post:Post) {
    const own=post.author_id===userId;
    const approved=post.moderation_status==="approved";
    const nested=repliesEnabled&&post.was_reply===true;
    const parent=nested&&post.reply_to_id?approvedPostsById.get(post.reply_to_id):undefined;
    const canReply=Boolean(scope&&roleCanPost&&repliesEnabled&&post.moderation_status==="approved");
    const quickOpen=quickReplyPost?.scope===scope&&quickReplyPost?.id===post.id;
    return <article key={post.id} id={"group-post-"+post.id}
      className={["hc-group-message",own?"is-own":"",nested?"is-reply":""].filter(Boolean).join(" ")}
      style={{"--hc-member-color":discussionMemberColor(post.author_id)} as CSSProperties}
      ref={node=>{const intent=parsedCommentIntent();if(node&&intent&&intent.channel===channel?.id&&intent.comment===post.id&&intent.parent===post.reply_to_id&&approved)node.scrollIntoView({block:"nearest"});}}>
      <div className="hc-hoopgroups-post-head">
        <span className="hc-hoopgroups-post-avatar" aria-hidden="true">{own?"YOU":"HC"}</span>
        <div><strong>{own?"You":"Community member"}</strong><small><time dateTime={post.created_at}>{new Date(post.created_at).toLocaleString()}</time></small></div>
      </div>
      {nested&&(parent?<button className="hc-group-reply-preview" type="button" onClick={()=>document.getElementById("group-post-"+parent.id)?.scrollIntoView({block:"nearest"})}>
        <strong>In reply to {parent.author_id===userId?"you":"a community member"}</strong><span>{findReplyGif(parent.body)?"GIF":parent.body.slice(0,120)}</span>
      </button>:<small>Original message unavailable</small>)}
      {findReplyGif(post.body)?<ReplyGif body={post.body}/>:<p>{post.body}</p>}
      {!approved&&<small className="hc-group-pending">Pending review · Only you can see this</small>}
      {approved&&<div className="hc-group-post-actions">
        {canReply&&<button type="button" className="hc-group-reply-button" disabled={busy}
          onClick={()=>{if(scope){setQuickReplyPost(null);setReplySnapshot({scope,value:post.id});focusDiscussionComposer();}}}>
          <DiscussionIcon name="reply"/> Reply
        </button>}
        {canReply&&!draft&&!replyId&&<button type="button" className="hc-group-quick-button" aria-label="Quick reply with emoji"
          aria-expanded={quickOpen} disabled={busy} onClick={()=>scope&&setQuickReplyPost(quickOpen?null:{scope,id:post.id})}>
          <DiscussionIcon name="smile"/>
        </button>}
        {process.env.NEXT_PUBLIC_HOOPGROUPS_WITHDRAW_ENABLED==="true"&&scope&&own&&<button type="button"
          disabled={busy||postLoading||Boolean(postError)} onClick={()=>setWithdrawTarget({scope,id:post.id})}>Remove my post</button>}
        {!own&&<details className="hc-group-safety">
          <summary aria-label="Post safety actions">•••</summary>
          <div>
            <button type="button" disabled={busy||postLoading||Boolean(postError)} onClick={()=>void report(post)}>Report</button>
            <button type="button" disabled={busy||postLoading||Boolean(postError)} onClick={()=>void block(post)}>Block member</button>
          </div>
        </details>}
      </div>}
      {quickOpen&&canReply&&!draft&&!replyId&&<div className="hc-group-quick-options" aria-label="Start a reply with an emoji">
        {groupPostAccents.map(item=><button key={item.emoji} type="button" aria-label={item.label} disabled={busy}
          onClick={()=>{if(!scope||draft||replyId)return;setDraft(appendGroupPostAccent("",item.emoji));setReplySnapshot({scope,value:post.id});setQuickReplyPost(null);focusDiscussionComposer();}}>{item.emoji}</button>)}
        <small>Start a reply</small>
      </div>}
      {commentActionsEnabled&&approved&&post.reply_to_id&&channel&&<GroupReplyActions key={userId+":"+post.id} owner={userId} channel={channel.id} parent={post.reply_to_id} comment={post.id}/>}
      {post.moderation_status==="pending"&&process.env.NEXT_PUBLIC_HOOPGROUPS_WITHDRAW_ENABLED==="true"&&scope&&own&&<button type="button"
        disabled={busy||postLoading||Boolean(postError)} onClick={()=>setWithdrawTarget({scope,id:post.id})}>Remove my post</button>}
    </article>;
  }

  return <main className="page-shell hc-hoopgroups-page hc-groups-v3 hc-unified-community"><div className="page-container">
    {!isGroupPage&&!selected&&<header className="hc-hoopgroups-header hc-remodel-groups-banner"><div><p className="eyebrow">HOOPCHECK / THE COMMUNITY</p><h1 className="hc-owner-community-title"><span className="hc-owner-community-icon" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M16 3 28 10v12L16 29 4 22V10Z"/><circle cx="16" cy="11" r="3"/><circle cx="10" cy="20" r="3"/><circle cx="22" cy="20" r="3"/><path d="m14 13-3 4m7-4 3 4m-8 3h6"/></svg></span>HoopGroups</h1><p className="muted">{composerText(language,"groupTagline")}</p></div><Link className="btn" href="/messages">Private HoopChat</Link></header>}
    {!ready && <p role="status">Loading communities…</p>}
    {ready && enabled && !userId && !feedback && <section className="dashboard-card"><h2>Join the conversation</h2><p>Sign in to browse community channels.</p><Link href={"/login?returnTo="+encodeURIComponent(returnTo)} className="btn">Sign in</Link></section>}
    {ready && !enabled ? <section className="dashboard-card hc-hoopgroups-coming-soon" role="status"><p className="eyebrow">COMMUNITY STATUS</p><h2>HoopGroups are not open yet</h2><p className="muted">The independent community database and moderation system have not been activated on HoopCheck. You can explore the planned group categories below, but joining, creating and posting are not available yet.</p>
      <div className="hc-hoopgroups-preview">{planned.map(space=><article key={space.slug}><strong>{space.name}</strong><p>{space.description}</p><small>Coming soon · group discussion and moderated posts</small></article>)}</div></section> : null}
    {ready&&enabled&&!backendReady&&(userId||feedback)&&<section className="dashboard-card" role="status"><h2>Could not connect to HoopGroups</h2><p>{feedback||"Community access could not be verified."}</p><button type="button" className="btn" onClick={retryCatalog}>Retry communities</button><Link href="/hoopgroups">All HoopGroups</Link></section>}
    {ready && userId && backendReady && <>
      {showDirectory&&<><section className="hc-hoopgroups-discovery hc-remodel-group-discovery" aria-label="Community discovery">
        <div><strong>Explore the courts</strong><span>Find your people, join a discussion or start a community.</span></div>
        <label>Search groups<input value={discoverQuery} onChange={event=>setDiscoverQuery(event.target.value)} onKeyDown={event=>{if(directoryEnabled&&event.key==="Enter"&&!event.nativeEvent.isComposing){event.preventDefault();navigateDirectory("search");}}} type="search" maxLength={80} placeholder="Search groups or topics"/></label>
        {directoryEnabled&&<div><button type="button" disabled={busy||postLoading||!!draft.trim()} onClick={()=>navigateDirectory("search")}>Search all communities</button>{discoverQuery.trim()||directoryApplied?<button type="button" disabled={busy||postLoading||!!draft.trim()} onClick={()=>navigateDirectory("clear")}>Clear search</button>:null}<button type="button" disabled={busy||postLoading||!!draft.trim()||directoryPage<=1} onClick={()=>navigateDirectory("previous")}>Previous page</button><button type="button" disabled={busy||postLoading||!!draft.trim()||!directoryNext} onClick={()=>navigateDirectory("next")}>Next page</button><small role="status">Page {directoryPage}{directoryApplied?` · Search: ${directoryApplied}`:""}</small>{draft.trim()&&<small>Finish or clear the discussion draft before changing directory pages.</small>}</div>}
        <div className="hc-hoopgroups-discovery-tabs" role="group" aria-label="Show communities">
          {(["all","recommended","joined","mine"] as const).map(filter=><button key={filter} type="button" aria-pressed={discoverFilter===filter} disabled={directoryEnabled&&(busy||!!draft.trim())} onClick={()=>{if(discoverFilter===filter)return;if(directoryEnabled){navigateDirectory("search",filter);return;}setDraftSnapshot(null);setDiscoverFilter(filter);setSpaceId("");setChannelId("");}}>{filter==="all"?"Discover groups":filter==="recommended"?"For your role":filter==="joined"?"Joined groups":"My groups"}</button>)}
        </div>
      </section>
      {discoverFilter==="recommended" && <p className="muted">Suggestions are based only on your account role and groups available in this directory that you have not joined or created. They are not popularity rankings.</p>}
      </>}
      {selected&&<header className="hc-group-page-hero" style={{"--hc-group-accent":GROUP_COLORS[selected.accent_color]||GROUP_COLORS.orange} as CSSProperties}>
        <Link href="/hoopgroups" className="hc-group-back">← All HoopGroups</Link>
        <div className="hc-group-cover"><span aria-hidden="true">{GROUP_ICONS[selected.icon_key]||"🏀"}</span><div><small>HOOPGROUPS / {selected.category} community</small><h1>{selected.name}</h1>{joined&&postSnapshot?.scope===scope&&postSnapshot?.activity?<small>{groupActivityCountText(language,"visible",formatNumber(postSnapshot.activity.memberCount))}{postSnapshot.activity.recentMembers!==null&&postSnapshot.activity.coverage!=="unavailable"?` · ${groupActivityCountText(language,postSnapshot.activity.coverage,formatNumber(postSnapshot.activity.recentMembers))}`:""}</small>:null}</div></div>
        <div className="hc-group-identity"><div><p>{selected.description}</p><div className="hc-group-meta"><span className="hc-group-membership">{selected.owner_id===userId?"Your group":joined?"Joined":"Explore group"}</span><span>{availableChannels.length} {availableChannels.length===1?"topic":"topics"}</span></div></div><div className="hc-group-actions"><button type="button" className={joined?"hc-group-secondary":"btn"} disabled={busy} onClick={()=>void (joined?leave():join())}>{joined?"Leave group":"Join group"}</button><button type="button" onClick={()=>void shareInvite()}>Copy invite</button></div></div>
      </header>}
      {isGroupPage&&!selected&&<section className="dashboard-card" role="status"><h2>Group unavailable</h2><p>This community may not exist or may require an invitation.</p><Link href="/hoopgroups">Browse HoopGroups</Link></section>}
      {(showDirectory||selected)&&<HoopGroupsManage userId={userId} selected={selected} channels={availableChannels}
        onCreated={async created=>{if(!validGroupSlug(created.slug))throw Error("Group address unavailable");router.push(groupPath(created.slug));}}
        onUpdated={updated=>setSpaces(items=>items.map(item=>item.id===updated.id?updated:item))}
        onChannelCreated={created=>{setChannels(items=>[...items,created]);setChannelId(created.id);}}
        onChannelUpdated={(id,name)=>setChannels(items=>items.map(item=>item.id===id?{...item,name}:item))}/> }
      {privateAccessEnabled&&(showDirectory||selected||invitationHint)&&<HoopGroupsAccessPanel key={userId+":"+(selected?.id||"")} uid={userId} space={selected?.id||null} channel={channel?.id||null} invitationHint={invitationHint} alertsEnabled={groupAlertsEnabled} onChanged={retryCatalog}/>}
      <HoopGroupsOwnerModeration userId={userId} spaceId={selected?.id||""} isOwner={Boolean(selected?.owner_id===userId)}/>
      {showDirectory&&!visibleSpaces.length&&<p role="status" className="hc-hoopgroups-empty">{groupDirectorySearching(directoryEnabled,discoverQuery,directoryApplied)?"No matching groups. Clear or change your search.":discoverFilter==="recommended"?"No role-matched groups found in this directory. Try Discover groups to explore other communities.":discoverFilter==="joined"?"You haven’t joined any groups yet.":discoverFilter==="mine"?"You haven’t created a group yet.":"No communities are available yet."}</p>}
      {showDirectory&&visibleSpaces.length>0&&<section className="hc-group-directory-grid" aria-label="HoopGroups directory">{visibleSpaces.filter(space=>validGroupSlug(space.slug)).map(space=><Link key={space.id} href={groupPath(space.slug)} className="hc-group-directory-card" style={{"--hc-group-accent":GROUP_COLORS[space.accent_color]||GROUP_COLORS.orange} as CSSProperties}><div className="hc-group-directory-cover"><span aria-hidden="true">{GROUP_ICONS[space.icon_key]||"🏀"}</span><small>{space.category}</small></div><div className="hc-group-directory-copy"><strong>{space.name}</strong><p>{space.description}</p><small>{space.owner_id===userId?"Your group":memberships.includes(space.id)?"Joined":"Discover"}</small><span className="hc-group-open" aria-hidden="true">Open group →</span></div></Link>)}</section>}
      {showDirectory&&feedback&&<p role="status">{feedback}</p>}
      {selected&&<div className="hc-hoopgroups-shell hc-group-page-shell" style={{"--hc-group-accent":GROUP_COLORS[selected?.accent_color||"orange"]||GROUP_COLORS.orange} as CSSProperties}>
      <aside className="hc-hoopgroups-channels"><div className="hc-group-section-label"><h2>DISCUSSION TOPICS</h2><span>{availableChannels.length}</span></div>
        <nav aria-label="Group discussion topics">{availableChannels.map(item=><button key={item.id} type="button" aria-pressed={channel?.id===item.id} onClick={()=>setChannelId(item.id)}><span aria-hidden="true" className="hc-topic-hash">#</span><span>{item.name}</span>{unread&&unread[item.id]>0?<small aria-label={`${unread[item.id]} unread`}>{unread[item.id]}</small>:null}</button>)}</nav>
        {!joined&&<p>Join the group to participate.</p>}
        
      </aside>
      <section className={"hc-hoopgroups-chat "+(chatPrefs.density==="compact"?"is-compact ":"")+(chatPrefs.style==="plain"?"is-plain ":"")+(chatPrefs.scale==="large"?"is-large":"")} aria-label="Community channel"><header><div className="hc-hoopgroups-channel-title"><strong>{channel?`# ${channel.name}`:"Discussion"}</strong><small>{joined?"Member discussion · Posts reviewed":"Join to read and post"}</small></div><div className="hc-hoopgroups-chat-tools"><HoopGroupsChatSettings userId={userId} spaceId={selected?.id||""} onChange={setChatPrefs}/><button type="button" className="hc-hoopgroups-refresh" aria-label="Refresh messages" title="Refresh messages" onClick={()=>void refresh()} disabled={!joined || !channel || busy || postLoading}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.5 7a7 7 0 0 1 11.5 1l2 4M4 12l2 4a7 7 0 0 0 11.5 1"/></svg><span>{postLoading?"Loading":"Refresh"}</span></button>{readStateEnabled&&joined&&channel&&<button type="button" disabled={busy||postLoading||Boolean(postError)||!posts.length} onClick={()=>void markVisibleRead()}>Mark loaded messages read</button>}</div></header>
        <div className="hc-hoopgroups-messages" role="log" aria-label="Community discussion" aria-live="polite" aria-relevant="additions text">
          {joined?posts.length?posts.map(renderDiscussionPost):postError||postLoading?<p>{postError||"Loading discussion…"}</p>:
            <div className="hc-group-discussion-empty" role="status"><span aria-hidden="true">🏀</span><strong>Start the conversation</strong><small>Approved posts will appear here.</small></div>:
            <p>Join this group to see community posts.</p>}
        </div>
        {withdrawTarget&&scope===withdrawTarget.scope&&joined&&posts.some(p=>p.id===withdrawTarget.id&&p.author_id===userId)&&<DestructiveActionDialog title="Remove your discussion post?" body="The post will be hidden from the discussion. Other members’ replies are not deleted." actionLabel="Confirm removal" cancelLabel="Keep post" busyLabel="Removing…" busy={busy} onCancel={()=>setWithdrawTarget(null)} onConfirm={()=>void withdrawPost(withdrawTarget.id)}/>}
        {feedback && <p role="status">{feedback}</p>}
        {joined&&channel&&!roleCanPost&&<p role="status">Only matching account types can post or reply in this group.</p>}
        {joined && channel && roleCanPost && <form className="hc-hoopgroups-compose" onSubmit={event=>{event.preventDefault();void send();}}><label htmlFor="hc-group-post">{repliesEnabled&&replyId?"Reply to discussion":"Join the discussion"} <span className="hc-group-compose-topic"># {channel.name}</span></label>{repliesEnabled&&replyId&&<div className="hc-group-reply-preview"><small>{replyParent?"Replying to: "+replyParent.body.slice(0,120):"Original message unavailable"}</small><button type="button" disabled={busy} onClick={()=>setReplySnapshot(null)}>Clear reply</button></div>}<textarea id="hc-group-post" value={draft} maxLength={1200} rows={3} onChange={event=>setDraft(event.target.value)} placeholder="What’s on your mind?" /><HoopGroupTextOptions key={scope??channel.id} draft={draft} disabled={busy||!backendReady} onChange={setDraft}/><div className="hc-group-compose-footer"><small>Reviewed before publication · {draft.length}/1200</small><button type="submit" className="btn" disabled={busy || !draft.trim() || isLegacyGifOnlyReply(draft)}>Post for approval</button></div></form>}
      </section>
    </div>}</>}
  </div></main>;
}

function DiscussionIcon({name}:{name:"reply"|"smile"}) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {name==="reply"?<path d="M21 11a8 8 0 0 1-8 8H8l-5 3v-6a8 8 0 0 1 8-13h2a8 8 0 0 1 8 8Z"/>:
      <><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 3 4 3 4-3 4-3M9 9h.01M15 9h.01"/></>}
  </svg>;
}

function GroupReplyActions({owner,channel,parent,comment}:{owner:string;channel:string;parent:string;comment:string}){
 const [notice,setNotice]=useState("");
 const checks=useCommentChecks(supabase,"hoopgroups",owner,parent,[comment],true,true);
 const row=checks.rows[comment];
 async function share(){
  const url=groupCommentUrl(channel,parent,comment);if(!url)return;
  try{if(navigator.share)await navigator.share({title:"HoopCheck",url});else{await navigator.clipboard.writeText(url);setNotice("Comment link copied.");}}catch(error){if(!(error instanceof DOMException&&error.name==="AbortError"))setNotice("Could not share comment.");}
 }
 return <div className="hc-group-comment-actions">
  <button type="button" aria-label="Check comment" aria-pressed={row?.checked} disabled={checks.pending[comment]} onClick={()=>void checks.toggle(comment)}>✓ Check {row?.total?row.total:""}</button>
  <button type="button" aria-label="Share comment" onClick={()=>void share()}>Share</button>
  {(notice||checks.failure)&&<small role="status">{notice||"Check not confirmed."}</small>}
 </div>;
}

