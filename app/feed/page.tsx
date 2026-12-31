"use client";
import { encodeFeedPhoto, FEED_PHOTO_MAX_COUNT } from "../../lib/hoopfeed/web-photo-budget";
import { useCommentAttachments } from "../../lib/social/use-comment-attachments";
import { COMMENT_ATTACHMENT_PATH } from "../../lib/social/comment-attachment";
import { HoopFeedCommentAttachmentComposer } from "../../components/HoopFeedCommentAttachmentComposer";
import { socialAuthorDestination } from "../../lib/social/social-profile-route";
import {findReplyGif,ReplyGif} from "../../components/ReplyGif";
import {orderCommentThreads} from "../../apps/mobile/src/native/commentThreads";
import {isLegacyGifOnlyReply} from "../../apps/mobile/src/native/replyGifs";
import { DestructiveActionDialog } from "../../components/DestructiveActionDialog";
import { useLanguage } from "../../components/LanguageProvider";
import { socialFeedbackText } from "../../lib/mobile-copy/social-feedback-copy";
import { contentDeletionText } from "../../lib/mobile-copy/content-deletion-copy";

import { deleteOwnedFeedComment, deleteOwnedFeedPost, repostFeedPost } from "../../apps/mobile/src/native/feedClient";
import { cleanExploreSearch, splitFeedSocialText, splitFeedTopics } from "../../apps/mobile/src/native/feedExplore";
import { canBrowsePlayers } from "../../apps/mobile/src/native/playerProfiles";
import HoopFeedIdentityPanel from "../../components/HoopFeedIdentityPanel";
import BookmarkCollections from "../../components/BookmarkCollections";
import HoopFeedDirectShare from "../../components/HoopFeedDirectShare";
import { getEffectiveMembership } from "../../lib/billing/client-membership";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {isOfficialHoopCheckAuthor,officialHoopCheckIdentity} from "../../lib/hoopfeed/official-identity";
import { supabase } from "../../lib/supabase";
import { PageShell } from "../../components/LayoutSystem";
import { FeedPostCard, FeedAuthorRow, FeedMediaArea, FeedActionRow, FeedEmptyState, FeedLoadingSkeleton } from "../../components/HoopFeedShared";
import { getHoopCheckEntitlements } from "../../lib/membership-tier";
import HoopLoading from "../../components/HoopLoading";
import {MemberBadge} from "../../components/MemberBadge";
import {PublicPremiumBadge} from "../../components/PremiumBadgeCase";
import {HoopFeedTimelineVideo} from "../../components/HoopFeedTimelineVideo";
import HoopFeedPrivateMedia from "../../components/HoopFeedPrivateMedia";
import { HoopIcon } from "../../components/HoopCheckUI";
import FollowButton from "../../components/FollowButton";
import HoopFeedCommentsDialog from "../../components/HoopFeedCommentsDialog";
import HoopFeedEntityTag from "../../components/HoopFeedEntityTag";
import HoopFeedToday from "../../components/HoopFeedToday";
import HoopFeedReportAction from "../../components/HoopFeedReportAction";
import HoopFeedPhotoStories from "../../components/HoopFeedPhotoStories";
import { compareFeedPosts, entityHref, loadFeedWorld, SEGMENTS, type EntityTag, type FeedSort, type FeedWorld, type Segment, type TaggedPost } from "../../lib/hoopfeed-organization";
import { publicationStorageKey,resolvePublication,requirePublicationAck,recoveryMessage } from "../../apps/mobile/src/native/publicationReceiptCore";
import { classifyFeedPublication } from "../../apps/mobile/src/native/publicationResult";
import {ARENA_SHARE_KEY,readArenaShareHandoff} from "../../apps/mobile/src/native/arenaShareDraft";
import {verified,assertCurrentScope} from "../../lib/verified-scope";
import {followAccountsEnabled} from "../../lib/follow-account-web-contract";
import {hoopFeedAge,readHoopFeedFollowing} from "../../lib/hoopfeed/following";
import "./feed-organization.css";
import "../hoopfeed-shared.css";
import {commentIdPattern,feedCommentUrl,readExactFeedComment,useCommentChecks} from "../../apps/mobile/src/native/commentActions";
import "./feed-camera-picker.css";
import "./feed-compact-hero.css";
import "./feed-pull-refresh.css";
import "./feed-light-mode-fix.css";
import "./feed-social-polish.css";

type MiniProfile = { display_name: string | null; avatar_url: string | null; account_type?: string | null; player_verified?: boolean; current_team?: string | null };
type Post = TaggedPost & { entity?: EntityTag; post_location?: string | null; id:string; shared_post_id?:string|null; shared_post?:{author_id:string;profiles?:{display_name:string|null}|null}|null; body:string; image_url:string|null; image_urls?:string[]|null; video_url?:string|null; post_kind?:string|null; poll_options?:string[]|null; topic_tag?:TopicTag|null; game_day_team?:string|null; game_day_opponent?:string|null; game_day_score_for?:number|null; game_day_score_against?:number|null; created_at:string; expires_at:string|null; author_id:string; profiles?:MiniProfile|null };
type VoteState = { counts:number[]; total:number; mine:number|null };
type TopicTag = "Practice" | "Game Day" | "Travel" | "Teammates" | "Culture" | "Win" | "Challenge";
type TypeFilter = "All Posts" | "Discussion" | "News" | "Media" | "Polls" | "Saved";
const TYPE_FILTERS: TypeFilter[] = ["All Posts","Discussion","News","Media","Polls","Saved"];
type Comment = { id:string; post_id:string; parent_id?:string|null; body:string; created_at:string; author_id:string; profiles?:MiniProfile|null };
type Profile = { account_type: string; display_name: string | null; avatar_url: string | null;
  selected_team_id: string | null; selected_womens_team_id: string | null; basketball_type: string | null };
type Subscription = { plan:string|null; status:string|null; access_status:string|null; current_period_end:string|null };

const publicationReceiptsEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_FEED_PUBLICATION_RECEIPTS_ENABLED==="true";
const SHARED_POST_HASH = /^#post-([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;



export default function Feed() {
  const [owner,setOwner]=useState<string|null|undefined>(undefined);
  useEffect(()=>{
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="INITIAL_SESSION"||event==="SIGNED_IN"||event==="SIGNED_OUT"||event==="USER_UPDATED")setOwner(session?.user.id??null);
    });
    return ()=>subscription.unsubscribe();
  },[]);
  if(owner===undefined)return <PageShell><main className="page-shell hc-feed-page"><HoopLoading label="Loading HoopFeed..." /></main></PageShell>;
  return <AccountFeed key={owner??"guest"} expectedOwner={owner}/>;
}

function subscribeCommentMediaVisibility(refresh: () => void) {
  document.addEventListener("visibilitychange",refresh);
  return()=>document.removeEventListener("visibilitychange",refresh);
}
function commentMediaVisible(){return document.visibilityState==="visible";}
function commentMediaNotVisible(){return false;}

function AccountFeed({expectedOwner}:{expectedOwner:string|null}) {
  const [posts,setPosts]=useState<Post[]>([]);
  const [linkedPostId, setLinkedPostId] = useState<string>();
  const [sharedLinkUnavailable, setSharedLinkUnavailable] = useState(false);
  const [comments,setComments]=useState<Record<string,Comment[]>>({});
  const [checks,setChecks]=useState<Record<string,number>>({}); const [checkBursts,setCheckBursts]=useState<Record<string,boolean>>({});
  const [mine,setMine]=useState<Record<string,boolean>>({});
  const [drafts,setDrafts]=useState<Record<string,string>>({});
  const [replyTargets,setReplyTargets]=useState<Record<string,{id:string;name:string}|null>>({});
  const [sendingComments,setSendingComments]=useState<Record<string,boolean>>({});
  const commentRequests = useRef(new Set<string>());
  const [canReply, setCanReply] = useState(false);


  const [openComments, setOpenComments] = useState<string | null>(null);
  const [commentErrors, setCommentErrors] = useState<Record<string, string>>({});
  const [segment, setSegment] = useState<Segment>("All");
  const [sort, setSort] = useState<FeedSort>("Latest");
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [followingStatus, setFollowingStatus] = useState<"loading" | "ready" | "error">("loading");
  const followingRequest = useRef<AbortController | null>(null);
  useEffect(() => () => {
    const pending = followingRequest.current;
    followingRequest.current = null;
    pending?.abort();
  }, []);
  const [world, setWorld] = useState<FeedWorld | null>(null);
  const [ready, setReady] = useState(false);
  const [pendingVotes, setPendingVotes] = useState<Record<string, boolean>>({});
  const [visibleLimit, setVisibleLimit] = useState(30);
  const [location, setLocation] = useState("");
  const [tag, setTag] = useState<EntityTag | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [body,setBody]=useState(""); const [typeFilter,setTypeFilter]=useState<TypeFilter>("All Posts"); const [photos,setPhotos]=useState<File[]>([]); const [previews,setPreviews]=useState<string[]>([]); const [composerMode,setComposerMode]=useState<"post"|"poll"|"news">("post"); const [composerExpanded,setComposerExpanded]=useState(false); const [pollDraft,setPollDraft]=useState<string[]>(["",""]); const [votes,setVotes]=useState<Record<string,VoteState>>({}); const [savedMap,setSavedMap]=useState<Record<string,boolean>>({}); const [carouselIdx,setCarouselIdx]=useState<Record<string,number>>({}); const [video,setVideo]=useState<File|null>(null); const [videoPreview,setVideoPreview]=useState("");
  const {language,t}=useLanguage();
  const [deleteIntent,setDeleteIntent]=useState<{owner:string;post:Post;comment?:Comment}|null>(null);
  const [quickPost,setQuickPost]=useState<{owner:string;id:string}|null>(null);
  const [deleting,setDeleting]=useState(false);
  const deleteLock=useRef(false);
  const [user,setUser]=useState<any>(null); const [profile,setProfile]=useState<Profile|null>(null); const [adminRole,setAdminRole]=useState<string|null>(null); const [subscription,setSubscription]=useState<Subscription|null>(null);
  const [msg,setMsg]=useState(""); const [refreshing,setRefreshing]=useState(false); const [mediaPickerOpen,setMediaPickerOpen]=useState(false); const [loading,setLoading]=useState(true); const [posting,setPosting]=useState(false); const [now,setNow]=useState(0); const pendingChecksRef = useRef<Set<string>>(new Set()); const textareaRef = useRef<HTMLTextAreaElement|null>(null); const touchStartY = useRef<number|null>(null);
  const publication = useRef<"idle" | "sending" | "unconfirmed">("idle");
  const [publicationUnconfirmed, setPublicationUnconfirmed] = useState(false);
  const [publicationStorageUnavailable, setPublicationStorageUnavailable] = useState(false);
  const [accessCheckFailed, setAccessCheckFailed] = useState(false);
  const [feedLoadFailed,setFeedLoadFailed]=useState(false);
  const [attendanceHandoff,setAttendanceHandoff]=useState(false);
  const attendanceImportOwner=useRef<string|null>(null);
  useEffect(()=>{
    if(process.env.NEXT_PUBLIC_HOOPCHECK_ARENA_SELF_CHECKIN_ENABLED!=="true")return;
    setAttendanceHandoff(window.location.hash==="#arena-share");
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{
      if(attendanceImportOwner.current&&session?.user.id!==attendanceImportOwner.current){
        attendanceImportOwner.current=null;setBody("");setComposerExpanded(false);
        try{sessionStorage.removeItem(ARENA_SHARE_KEY);}catch{}
      }
      if(event==="SIGNED_OUT"){setAttendanceHandoff(false);try{sessionStorage.removeItem(ARENA_SHARE_KEY);}catch{}}
    });
    return()=>data.subscription.unsubscribe();
  },[]);

  const following = useMemo(() => new Set(followingIds), [followingIds]);
  const segmentPosts = {
    All: posts,
    Following: followingStatus === "ready" ? posts.filter(post => following.has(post.author_id) || post.author_id === user?.id) : [],
    "My World": posts.filter(post =>
      Boolean(world?.club && post[world.club.column] === world.club.id) ||
      Boolean(world?.league && post[world.league.column] === world.league.id) ||
      Boolean(world?.groups.includes(post.club_id ?? post.womens_club_id ?? "")) ||
      Boolean(world?.members.includes(post.author_id))),
  };
  const [topic,setTopic]=useState("");
  const [feedQuery,setFeedQuery]=useState("");
  const [repostDraft,setRepostDraft]=useState<{postId:string;text:string}|null>(null);
  const [repostBusy,setRepostBusy]=useState(false);
  const [repostError,setRepostError]=useState("");
  const repostLock=useRef(false);
  const visiblePosts = segmentPosts[segment].filter(p=>{
    if(feedQuery){const terms=feedQuery.toLowerCase().split(/\s+/).filter(Boolean);const body=(p.body??"").toLowerCase();const topics=new Set(splitFeedTopics(p.body??"").filter(part=>part.topic).map(part=>part.text.toLowerCase()));if(!terms.every(term=>term.startsWith("#")?topics.has(term):body.includes(term)))return false;}
    if(topic&&!splitFeedTopics(p.body??"").some(part=>part.topic&&part.text.toLowerCase()===topic.toLowerCase()))return false;
    const hasMedia=Boolean(p.image_url||(p.image_urls&&p.image_urls.length)||p.video_url);
    if(typeFilter==="Discussion"&&(hasMedia||p.post_kind==="poll"||p.post_kind==="news"))return false;
    if(typeFilter==="Media"&&!hasMedia)return false;
    if(typeFilter==="News"&&p.post_kind!=="news")return false;
    if(typeFilter==="Polls"&&p.post_kind!=="poll")return false;

    if(typeFilter==="Saved"&&!savedMap[p.id])return false;
    return true;
  }).slice().sort((a,b)=>{
    if (a.id !== b.id && (a.id === linkedPostId || b.id === linkedPostId)) return a.id === linkedPostId ? -1 : 1;
    return compareFeedPosts(a, b, sort, checks, now);
  });

  const [directShare,setDirectShare]=useState<{postId?:string}|null>(null);
  useEffect(()=>{const open=()=>{setComposerMode("post");setComposerExpanded(true);setMediaPickerOpen(true);requestAnimationFrame(()=>document.getElementById("hc-feed-composer-fields")?.scrollIntoView({block:"nearest"}));};if(window.location.hash==="#hoopcam")open();else if(window.location.hash==="#compose")setComposerExpanded(true);window.addEventListener("hoopcheck:open-feed-camera",open);return()=>window.removeEventListener("hoopcheck:open-feed-camera",open);},[]);
  const [identityPanel,setIdentityPanel]=useState<{owner:string;postId?:string}|null>(null);
  const identityEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_IDENTITY_TAGS_ENABLED==="true";
  const collaborations=process.env.NEXT_PUBLIC_HOOPCHECK_COLLABORATIVE_POSTS_ENABLED==="true";
  const [collections,setCollections]=useState<{owner:string;postId?:string}|null>(null);
  const access=getHoopCheckEntitlements({accountType:profile?.account_type,subscription,isAdmin:adminRole==="admin"}).canReadHoopFeed;
  const attendanceCanWrite=getHoopCheckEntitlements({accountType:profile?.account_type,subscription,isAdmin:adminRole==="admin"}).canWriteHoopFeed;
  const attendanceDraftLatest=useRef({owner:"",blocked:true});
  useEffect(()=>{
    attendanceDraftLatest.current={owner:user?.id??"",blocked:!attendanceHandoff||!attendanceCanWrite||posting||Boolean(body.trim()||photos.length||video||tag||location.trim()||composerMode!=="post")};
  },[user?.id,attendanceHandoff,attendanceCanWrite,posting,body,photos.length,video,tag,location,composerMode]);
  const attendanceImportPending=useRef(false);

  async function importAttendanceDraft(){
    if(attendanceImportPending.current)return;
    if(!user?.id||attendanceDraftLatest.current.blocked||publication.current!=="idle"){
      setMsg("Finish or clear the existing draft before importing your attendance post.");return;
    }
    attendanceImportPending.current=true;
    try{
      const scope=await verified();
      if(!scope||scope.owner!==user.id)throw Error("Session changed");
      await assertCurrentScope(scope);
      if(attendanceDraftLatest.current.owner!==scope.owner||attendanceDraftLatest.current.blocked||publication.current!=="idle"){setMsg("Finish or clear your existing draft first.");return;}
      const raw=sessionStorage.getItem(ARENA_SHARE_KEY);
      const draft=readArenaShareHandoff(raw,scope.owner,Date.now());
      sessionStorage.removeItem(ARENA_SHARE_KEY);setAttendanceHandoff(false);
      if(!draft)throw Error("Draft expired");
      attendanceImportOwner.current=scope.owner;
      setBody(draft);setComposerExpanded(true);setMsg("Attendance draft loaded. Review and publish it as an unverified, self-reported post.");
      if(window.location.hash==="#arena-share")window.history.replaceState(null,"",window.location.pathname+window.location.search);
    }catch{setMsg("Attendance draft unavailable or expired. Return to your private attendance history.");}
    finally{attendanceImportPending.current=false;}
  }

  const commentAttachmentsEnabled=process.env.NEXT_PUBLIC_HOOPFEED_COMMENT_ATTACHMENTS_ENABLED==="true";
  const commentActionsEnabled=process.env.NEXT_PUBLIC_HOOPCHECK_COMMENT_ACTIONS==="true";
  const [sharedComment,setSharedComment]=useState<string>();
  const [sharedCommentNotice,setSharedCommentNotice]=useState("");
  const commentMediaForeground=useSyncExternalStore(subscribeCommentMediaVisibility,commentMediaVisible,commentMediaNotVisible);
  const commentMedia=useCommentAttachments(expectedOwner&&openComments?expectedOwner+":"+openComments:"",
    (openComments?comments[openComments]??[]:[]).map(row=>row.id),
    commentAttachmentsEnabled&&Boolean(access)&&commentMediaForeground,async(mode,ids,signal)=>{
      const session=await verified();
      if(!session||session.owner!==expectedOwner||!openComments||signal.aborted)throw new Error();
      const url=new URL(COMMENT_ATTACHMENT_PATH+"/"+mode,window.location.origin).toString();
      const response=await fetch(url,{method:"POST",credentials:"omit",redirect:"error",cache:"no-store",signal,
        headers:{Authorization:session.bearer,"Content-Type":"application/json"},
        body:JSON.stringify(mode==="presence"?{postId:openComments,commentIds:ids}:{postId:openComments,commentId:ids[0]})});
      await assertCurrentScope(session);
      if(signal.aborted||document.visibilityState!=="visible")throw new Error();
      return {response,url,stillCurrent:async()=>{
        await assertCurrentScope(session);
        return !signal.aborted&&document.visibilityState==="visible";
      }};
    });
  const commentChecks=useCommentChecks(supabase,"hoopfeed",expectedOwner??undefined,openComments??undefined,(openComments?comments[openComments]??[]:[]).map(row=>row.id),commentActionsEnabled&&Boolean(access));
  async function shareComment(post:string,id:string){
    const url=feedCommentUrl(post,id);
    if(!url)return;
    try{
      if(navigator.share)await navigator.share({title:"HoopCheck",url});
      else{await navigator.clipboard.writeText(url);setSharedCommentNotice("Comment link copied.");}
    }catch(error){if(!(error instanceof DOMException&&error.name==="AbortError"))setSharedCommentNotice("Could not share the comment link.");}
  }
  const isAdmin=adminRole==="admin";

  async function refreshFollowing(owner: string) {
    if (owner !== expectedOwner) return;
    followingRequest.current?.abort();
    const controller = new AbortController();
    followingRequest.current = controller;
    setFollowingStatus("loading");
    const timer = window.setTimeout(() => {
      controller.abort();
      if (followingRequest.current === controller) {
        followingRequest.current = null;
        setFollowingStatus("error");
      }
    }, 12_000);
    try {
      const scope = await verified();
      if (!scope || scope.owner !== owner || controller.signal.aborted) throw new Error("Account verification failed");
      const ids = await readHoopFeedFollowing(async (after, limit) => {
        const query = supabase.from("follow_relationships").select("target_type,target_id").eq("follower_id", scope.owner)
          .in("target_type", followAccountsEnabled?["account","player","fan"]:["player","fan"]).order("target_type").order("target_id").limit(limit)
          .setHeader("Authorization", scope.bearer).abortSignal(controller.signal);
        if (after) query.or(`target_type.gt.${after.target_type},and(target_type.eq.${after.target_type},target_id.gt.${after.target_id})`);
        const result = await query;
        if (result.error || !Array.isArray(result.data)) throw new Error("Following lookup failed");
        return result.data;
      }, controller.signal,followAccountsEnabled);
      await assertCurrentScope(scope);
      if (followingRequest.current !== controller || controller.signal.aborted) return;
      setFollowingIds(ids);
      setFollowingStatus("ready");
    } catch {
      if (followingRequest.current === controller && !controller.signal.aborted) {
        setFollowingIds([]);
        setFollowingStatus("error");
      }
    } finally {
      window.clearTimeout(timer);
      if (followingRequest.current === controller) followingRequest.current = null;
    }
  }

  async function load(currentUser:any, requestedId?:string){
    void refreshFollowing(currentUser.id);
    const linkedPostId = requestedId ?? window.location.hash.match(SHARED_POST_HASH)?.[1]?.toLowerCase();
    if (linkedPostId) setLinkedPostId(linkedPostId);
    const readablePosts = () => supabase.from("feed_posts").select(
      "id,shared_post_id,body,image_url,image_urls,video_url,post_kind,poll_options,topic_tag,game_day_team,game_day_opponent,game_day_score_for,game_day_score_against,created_at,expires_at,author_id,post_location,club_id,womens_club_id,league_id,womens_league_id,club:teams!feed_posts_club_id_fkey(id,name),womens_club:womens_teams!feed_posts_womens_club_id_fkey(id,name),league:leagues!feed_posts_league_id_fkey(id,name),womens_league:womens_leagues!feed_posts_womens_league_id_fkey(id,name),profiles:profiles!feed_posts_author_id_fkey(display_name,avatar_url,account_type,player_verified,current_team)")
      .eq("status", "approved").or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);
    const [linkedPostResult, archiveResult] = await Promise.all([
      linkedPostId ? readablePosts().eq("id", linkedPostId).maybeSingle() : null,
      supabase.from("feed_post_archives").select("post_id").eq("user_id", currentUser.id),
    ]);
    if (archiveResult.error) {
      setFeedLoadFailed(true);
      throw archiveResult.error;
    }
    const archiveIds = new Set((archiveResult.data ?? []).map(row => row.post_id));
    const feedRows: NonNullable<Awaited<ReturnType<typeof readablePosts>>["data"]> = [];
    let cursor: { created_at: string; id: string } | undefined;
    do {
      const query = readablePosts().order("created_at", { ascending: false }).order("id", { ascending: false }).limit(200);
      if (cursor) query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
      const { data, error } = await query;
      if (error) {
        console.error("HoopFeed posts query failed", error);
        setFeedLoadFailed(true);
        throw new Error("HoopFeed could not load posts.");
      }
      feedRows.push(...(data ?? []));
      cursor = data?.length === 200 ? data[199] : undefined;
    } while (cursor);
    const linkedPost = linkedPostResult?.data?.post_kind === "story" ? null : linkedPostResult?.data;
    const sourceRows = linkedPost && !feedRows.some(row => row.id === linkedPost.id)
      ? [linkedPost, ...feedRows]
      : feedRows;
    setSharedLinkUnavailable(Boolean(linkedPostId && (!linkedPost || archiveIds.has(linkedPostId))));
    const sharedIds=[...new Set(sourceRows.map(row=>row.shared_post_id).filter(Boolean))] as string[];
    let sharedPostsById:Record<string,any>={};
    if(sharedIds.length){
      const {data:sharedRows,error:sharedError}=await supabase.from("feed_posts").select("id,author_id,profiles:profiles!feed_posts_author_id_fkey(display_name)").in("id",sharedIds);
      if(sharedError){console.error("HoopFeed shared-post lookup failed",sharedError);}
      sharedPostsById=Object.fromEntries((sharedRows||[]).map((r:any)=>[r.id,{...r,profiles:Array.isArray(r.profiles)?(r.profiles[0]??null):(r.profiles??null)}]));
    }
    const rows=sourceRows.filter((r:any)=>r.post_kind !== "story" && !archiveIds.has(r.id)).map((r:any)=>{const post={...r,shared_post:r.shared_post_id?sharedPostsById[r.shared_post_id]||null:null,profiles:Array.isArray(r.profiles)?(r.profiles[0]??null):(r.profiles??null)} as Post;return post;});
    const sourceById = new Map(sourceRows.map(source => [source.id, source]));
    for (const row of rows) {
      const source = sourceById.get(row.id);
      if (!source) continue;
      const candidates = [
        ["club_id", source.club], ["womens_club_id", source.womens_club],
        ["league_id", source.league], ["womens_league_id", source.womens_league],
      ] as const;
      for (const [column, relation] of candidates) {
        const entity = Array.isArray(relation) ? relation[0] : relation;
        if (entity) { row.entity = { ...entity, column }; break; }
      }
    }
    if (linkedPostId && linkedPost && !archiveIds.has(linkedPostId)) {
      setTypeFilter("All Posts"); setSegment("All");
    }
    const ids = rows.map(post => post.id);
    const totals: Record<string, number> = {};
    const myChecks: Record<string, boolean> = {};
    const saved: Record<string, boolean> = {};
    const myVotes: Record<string, VoteState> = {};
    for (let offset = 0; offset < ids.length; offset += 100) {
      const batch = ids.slice(offset, offset + 100);
      const [checksResult, bookmarksResult] = await Promise.all([
        supabase.rpc("get_hoopfeed_check_totals", { post_ids: batch }),
        supabase.from("feed_post_bookmarks").select("post_id").eq("user_id", currentUser.id).in("post_id", batch),
      ]);
      if (checksResult.error || bookmarksResult.error) {
        setMsg("Some HoopFeed activity could not load. Pull down to retry.");
      }
      if (!checksResult.error) for (const id of batch) totals[id] = 0;
      for (const row of checksResult.data ?? []) {
        totals[row.post_id] = Number(row.checks_count);
        myChecks[row.post_id] = row.checked_by_me;
      }
      for (const row of bookmarksResult.data ?? []) saved[row.post_id] = true;
    }
    const pollIds = rows.filter(post => post.post_kind === "poll").map(post => post.id);
    for (let offset = 0; offset < pollIds.length; offset += 100) {
      const { data, error } = await supabase.rpc("get_hoopfeed_poll_totals", { post_ids: pollIds.slice(offset, offset + 100) });
      if (error) setMsg("Poll activity could not load. Pull down to retry.");
      for (const row of data ?? []) {
        const vote = myVotes[row.post_id] ??= { mine: null, counts: [], total: 0 };
        const count = Number(row.votes_count);
        vote.counts[row.option_index] = count;
        vote.total += count;
        if (row.voted_by_me) vote.mine = row.option_index;
      }
    }
    setChecks(totals); setMine(myChecks); setSavedMap(saved); setVotes(myVotes);
    setPosts(rows);setFeedLoadFailed(false);
    if (linkedPostId && linkedPost && !archiveIds.has(linkedPostId)) {
      requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`post-${linkedPostId}`)?.scrollIntoView({ block: "start" })));
      const intent=new URLSearchParams(window.location.search).get("comment");
      if(commentActionsEnabled&&intent&&commentIdPattern.test(intent)){setSharedComment(intent.toLowerCase());setOpenComments(linkedPostId);void loadComments(linkedPostId,intent.toLowerCase());}
    }
  }

  async function loadComments(postId: string, exact?: string) {
    setCommentErrors(current => ({ ...current, [postId]: "" }));
    const { data, error } = await supabase.from("feed_post_comments")
      .select("id,post_id,body,created_at,author_id,parent_id,profiles:profiles!feed_post_comments_author_id_fkey(display_name,avatar_url,account_type,player_verified)")
      .eq("post_id", postId).order("created_at",{ascending:false}).order("id",{ascending:false});
    if (error) {
      setCommentErrors(current => ({ ...current, [postId]: "Comments could not load." }));
      return;
    }
    const rows=(data??[]);
    if(exact&&!rows.some(row=>row.id===exact)){
      const linked=expectedOwner?await readExactFeedComment(supabase,expectedOwner,postId,exact):null;
      if(linked) {
        setComments(current=>({...current,[postId]:[{...linked,post_id:postId},...rows.map(row=>({...row,profiles:Array.isArray(row.profiles)?row.profiles[0]??null:row.profiles}))]}));
        setCanReply(true);return;
      }
      setSharedCommentNotice("This comment is unavailable for your account.");
    }
    setCanReply(true);
    setComments(current => ({ ...current, [postId]: rows.map(row => ({
      ...row, profiles: Array.isArray(row.profiles) ? row.profiles[0] ?? null : row.profiles,
    })) }));
  }

  function chooseSegment(next: Segment) {
    setSegment(next); setVisibleLimit(30); setLinkedPostId(undefined);
    if (next === "Following" && user && !followingRequest.current) void refreshFollowing(user.id);
    try { if (user) localStorage.setItem(`hoopfeed-segment:${user.id}`, next); } catch { /* This preference is optional. */ }
  }

  function chooseSort(next: FeedSort) {
    setSort(next); setVisibleLimit(30); setLinkedPostId(undefined);
    try { if (user) localStorage.setItem(`hoopfeed-sort:${user.id}`, next); } catch { /* This preference is optional. */ }
  }

  function showSystemPost(id: string) {
    setTypeFilter("All Posts");
    setSegment("All");
    setTopic("");
    setLinkedPostId(id);
    requestAnimationFrame(() => document.getElementById(`post-${id}`)?.scrollIntoView({ block: "start" }));
  }

  useEffect(() => {
    const tick = () => { if (!document.hidden) setNow(Date.now()); };
    tick();
    const timer = window.setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, []);

  useEffect(()=>{setLinkedPostId(window.location.hash.match(SHARED_POST_HASH)?.[1]?.toLowerCase());(async()=>{const {data:{session}}=await supabase.auth.getSession();const u=session?.user;if((u?.id??null)!==expectedOwner||!u){setLoading(false);return;}setUser(u);
    const [{data:p,error:profileError},{data:s,error:membershipError}]=await Promise.all([
      supabase.from("profiles").select("account_type,display_name,avatar_url,selected_team_id,selected_womens_team_id,basketball_type").eq("id",u.id).maybeSingle(),
      getEffectiveMembership(u.id)
    ]);
    if (profileError || membershipError) {
      setAccessCheckFailed(true);
      throw profileError ?? membershipError;
    }
    setProfile(p);setSubscription(s);
    const {data:roleData,error:roleError}=await supabase.rpc("get_current_user_admin_role");
    if (roleError) {
      setAccessCheckFailed(true);
      throw roleError;
    }
    const resolvedAdminRole=roleData==="admin"||roleData==="moderator"?roleData:null;
    setAdminRole(resolvedAdminRole);
    const memberActive= getHoopCheckEntitlements({ accountType:p?.account_type, subscription:s, isAdmin:resolvedAdminRole==="admin" }).canReadHoopFeed;
    if (p && memberActive) {
      if(publicationReceiptsEnabled){
        try {
          if(localStorage.getItem(publicationStorageKey(u.id))){
            publication.current="unconfirmed";setPublicationUnconfirmed(true);
          }
        } catch {
          // An unreadable receipt is not proof that it is safe to post again.
          // Keep the read-only feed available while publishing is locked.
          publication.current="unconfirmed";setPublicationUnconfirmed(true);setPublicationStorageUnavailable(true);
        }
      }
      try {
        const savedSegment = localStorage.getItem(`hoopfeed-segment:${u.id}`);
        if (SEGMENTS.includes(savedSegment as Segment)) setSegment(savedSegment as Segment);
        if (localStorage.getItem(`hoopfeed-sort:${u.id}`) === "Top") setSort("Top");
      } catch { /* Browse the feed with its defaults. */ }
      const requestedSearch=cleanExploreSearch(new URLSearchParams(window.location.search).get("q")??"");
      setFeedQuery(requestedSearch);if(requestedSearch){setSegment("All");setTypeFilter("All Posts");setVisibleLimit(30);}
      if(identityEnabled&&new URLSearchParams(window.location.search).get("tags")==="requests")setIdentityPanel({owner:u.id});
      setLoading(false);
      await Promise.all([load(u), loadFeedWorld(u.id, p).then(setWorld)]);
      setReady(true);
    } else setLoading(false);
  })().catch(error => {
    console.error("HoopFeed initialization failed", error);
    setLoading(false); setReady(true); setFeedLoadFailed(true); setMsg("HoopFeed could not load. Please refresh and try again.");
  });},[expectedOwner,identityEnabled]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const resize = () => setKeyboardOpen(window.innerHeight - viewport.height > 120);
    viewport.addEventListener("resize", resize);
    return () => viewport.removeEventListener("resize", resize);
  }, []);

  const photoSlotsRef=useRef(0);
  const photoGenerationRef=useRef(0);
  async function choosePhoto(f:File){
    if(photoSlotsRef.current>=FEED_PHOTO_MAX_COUNT){setMsg("Up to 4 photos per post.");return;}
    if(!["image/jpeg","image/png","image/webp","image/heic","image/heif"].includes(f.type)&&!( !f.type&&/\.(jpe?g|png|webp|heic|heif)$/i.test(f.name))){setMsg("Choose a JPG, PNG, WebP, or supported iPhone photo.");return;}
    if(f.size>30*1024*1024){setMsg("Choose a photo smaller than 30 MB. HoopCheck compresses photos before posting.");return;}
    photoSlotsRef.current+=1;
    const generation=photoGenerationRef.current;
    try{
      const compressed=await new Promise<File>((resolve,reject)=>{
        const img=new Image(); const url=URL.createObjectURL(f);
        img.onload=()=>{
          void (async()=>{
            let fit:number;
            let canvas:HTMLCanvasElement;
            let ctx:CanvasRenderingContext2D;
            try{
              URL.revokeObjectURL(url);
              fit=Math.min(1,1600/Math.max(img.width,img.height));
              canvas=document.createElement("canvas");
              const context=canvas.getContext("2d");
              if(!context)throw new Error("Canvas context unavailable.");
              ctx=context;
            }catch{
              console.warn("HoopFeed photo canvas setup failed.");
              throw new Error("This photo could not be processed. Choose another photo.");
            }
            let drawnScale=0;
            const blob=await encodeFeedPhoto((quality,scale)=>new Promise<Blob|null>(done=>{
              if(scale!==drawnScale){
                canvas.width=Math.max(1,Math.round(img.width*fit*scale));
                canvas.height=Math.max(1,Math.round(img.height*fit*scale));
                ctx.drawImage(img,0,0,canvas.width,canvas.height);
                drawnScale=scale;
              }
              canvas.toBlob(done,"image/jpeg",quality);
            }));
            return new File([blob],"hoopfeed.jpg",{type:"image/jpeg"});
          })().then(resolve,reject);
        };
        img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error("This photo could not be opened. Try taking a new photo or choosing a JPG from your library."));}; img.src=url;
      });
      if(generation!==photoGenerationRef.current)return;
      setVideo(null);if(videoPreview)URL.revokeObjectURL(videoPreview);setVideoPreview("");setPhotos(x=>[...x,compressed]);const previewUrl=URL.createObjectURL(compressed);setPreviews(x=>[...x,previewUrl]);setMsg("");
    }catch(e:any){if(generation===photoGenerationRef.current){photoSlotsRef.current=Math.max(0,photoSlotsRef.current-1);setMsg(e?.message||"Photo processing failed.");}}
  }
  function removePhoto(i:number){photoSlotsRef.current=Math.max(0,photoSlotsRef.current-1);if(previews[i])URL.revokeObjectURL(previews[i]);setPreviews(x=>x.filter((_,j)=>j!==i));setPhotos(x=>x.filter((_,j)=>j!==i));}
  function clearPhotos(){photoGenerationRef.current+=1;photoSlotsRef.current=0;previews.forEach(u=>URL.revokeObjectURL(u));setPhotos([]);setPreviews([]);}
  function chooseVideo(f:File){
    if(f.size>50*1024*1024||!(["video/mp4","video/webm","video/quicktime"].includes(f.type)||(!f.type&&/\.(mp4|webm|mov)$/i.test(f.name)))){setMsg("Use MP4, WebM, or MOV up to 50 MB.");return;}
    setVideo(f);if(videoPreview)URL.revokeObjectURL(videoPreview);setVideoPreview(URL.createObjectURL(f));clearPhotos();setMsg("Add a caption to your video before posting.");
  }

  async function apiAction(fields:Record<string,string>):Promise<{ok:boolean;message?:string}>{
    try{
      const {data:{session}}=await supabase.auth.getSession();
      if(!session?.access_token||session.user.id!==expectedOwner)return {ok:false,message:"Your session changed. Please sign in again."};
      const form=new FormData();
      Object.entries(fields).forEach(([k,v])=>form.append(k,v));
      const response=await fetch("/api/hoopfeed/moderate",{method:"POST",headers:{Authorization:"Bearer "+session.access_token},body:form});
      const result=await response.json().catch(()=>({}));
      if(!response.ok||result.allowed!==true)return {ok:false,message:result.message};
      return {ok:true};
    }catch(e){console.error("HoopFeed action failed",e);return {ok:false};}
  }

  async function vote(p: Post, optionIndex: number) {
    if (!user || !access || pendingVotes[p.id]) return;
    setPendingVotes(current => ({ ...current, [p.id]: true }));
    try {
      const result = await apiAction({ kind: "vote", post_id: p.id, option_index: String(optionIndex) });
      if (!result.ok) { setMsg(result.message || "That vote didn't go through. Please try again."); return; }
      const { data, error } = await supabase.rpc("get_hoopfeed_poll_totals", { post_ids: [p.id] });
      if (error) { setMsg("Your vote was saved. Refresh to see the updated poll."); return; }
      const updated: VoteState = { counts: [], total: 0, mine: optionIndex };
      for (const row of data ?? []) {
        updated.counts[row.option_index] = Number(row.votes_count);
        updated.total += Number(row.votes_count);
      }
      setVotes(current => ({ ...current, [p.id]: updated }));
    } finally {
      setPendingVotes(current => ({ ...current, [p.id]: false }));
    }
  }

  const bookmarkRequests=useRef(new Set<string>());
  const [pendingBookmarks,setPendingBookmarks]=useState<Record<string,boolean>>({});
  async function toggleSave(p:Post){
    if(!user||!access||bookmarkRequests.current.has(p.id))return;
    bookmarkRequests.current.add(p.id);
    setPendingBookmarks(previous=>({...previous,[p.id]:true}));
    const next=!savedMap[p.id];
    try {
      const result=await apiAction({kind:"bookmark",post_id:p.id,saved:next?"true":"false"});
      if(result.ok)setSavedMap(previous=>({...previous,[p.id]:next}));
      else setMsg(result.message||"Couldn't update your saved posts. Please try again.");
    } finally {
      bookmarkRequests.current.delete(p.id);
      setPendingBookmarks(previous=>({...previous,[p.id]:false}));
    }
  }

  function clearComposer() {
    setBody("");
    setVideo(null);
    if(videoPreview)URL.revokeObjectURL(videoPreview);
    setVideoPreview("");
    setLocation("");
    setTag(null);
    clearPhotos();
    setPollDraft(["",""]);
    setComposerMode("post");
  }

  async function recoverPublication(cancelMissing=false){
    if(!user||posting||publication.current==="sending")return;
    publication.current="sending";setPosting(true);
    try{
      const {data:{session}}=await supabase.auth.getSession();
      if(!session?.access_token||session.user.id!==user.id)throw Error("Sign in again.");
      const key=publicationStorageKey(user.id);
      let id:string|null;
      try { id=localStorage.getItem(key); setPublicationStorageUnavailable(false); }
      catch { setPublicationStorageUnavailable(true); throw Error("Publication storage is unavailable."); }
      if(!id){publication.current="idle";setMsg("No pending post.");setPublicationUnconfirmed(false);return;}
      const state=await resolvePublication(window.location.origin,session.access_token,id,cancelMissing);
      if((await supabase.auth.getSession()).data.session?.user.id!==user.id)throw Error("Your session changed.");
      if(state==="missing"){publication.current="unconfirmed";setPublicationUnconfirmed(true);setMsg("No completed post found yet. Check again or cancel the pending request safely.");return;}
      if(localStorage.getItem(key)===id)localStorage.removeItem(key);
      publication.current="idle";setPublicationUnconfirmed(false);setMsg(recoveryMessage(state));
      if(state==="published"){try{await load(user);}catch{setMsg("Your previous post was published. Refresh to see it.");}}
    }catch{publication.current="unconfirmed";setPublicationUnconfirmed(true);setMsg("We couldn't check your post. Your pending request is safe. Try again shortly.");}
    finally{if(publication.current==="sending")publication.current="idle";setPosting(false);}
  }
  async function post(){
    const pollOptionsClean=pollDraft.map(o=>o.trim()).filter(Boolean);
    if(!user||!access||publication.current!=="idle")return;
    if(photoSlotsRef.current>photos.length){setMsg("Your photos are still processing. Wait a moment before posting.");return;}
    if(composerMode==="poll"&&(!body.trim()||pollOptionsClean.length<2))return;
    if(composerMode!=="poll"&&!body.trim()&&!photos.length&&!video)return;
    if(video&&!body.trim()){setMsg("Add a caption to your video so HoopCheck can run safety checks.");return;}
    publication.current="sending";
    setPosting(true);setMsg("Checking your post for safety...");
    let videoPath:string|null=null;
    let uploadAccessToken="";
    let publicationId:string|undefined;
    let moderationStarted=false;
    let definitiveRejection=false;
    try{
      const {data:{session}}=await supabase.auth.getSession();
      if(!session?.access_token||session.user.id!==user.id){setMsg("Your session changed. Please sign in again.");return;}
      uploadAccessToken=session.access_token;
      const form=new FormData();
      if(publicationReceiptsEnabled){
        const key=publicationStorageKey(user.id);
        try {
          if(localStorage.getItem(key)){publication.current="unconfirmed";setPublicationUnconfirmed(true);setMsg("Check the previous publication before starting another post.");return;}
          const id=crypto.randomUUID();
          localStorage.setItem(key,id);
          if(localStorage.getItem(key)!==id)throw Error("Publication storage did not save the receipt.");
          publicationId=id;
        } catch {
          publication.current="unconfirmed";setPublicationUnconfirmed(true);setPublicationStorageUnavailable(true);
          setMsg("Posting is paused until your browser can check the publication receipt. Your draft is kept.");
          return;
        }
        form.append("publication_id",publicationId);
      }
      form.append("kind","post");
      form.append("audience","community");
      form.append("text",body.trim());
      if (location.trim()) form.append("post_location", location.trim());
      if (tag) form.append(tag.column, tag.id);
      form.append("post_kind",composerMode==="poll"?"poll":composerMode==="news"?"news":"discussion");
      if(composerMode==="poll")form.append("poll_options",JSON.stringify(pollOptionsClean));
      photos.forEach(f=>form.append("images",f));
      if(video){
        const ext=video.type==="video/webm"?"webm":video.type==="video/quicktime"?"mov":(!video.type&&/\.webm$/i.test(video.name))?"webm":(!video.type&&/\.mov$/i.test(video.name))?"mov":"mp4";
        const videoType=video.type||({webm:"video/webm",mov:"video/quicktime",mp4:"video/mp4"} as Record<string,string>)[ext];
        const authorization=await fetch("/api/hoopfeed/video-upload",{method:"POST",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({content_type:videoType,size:video.size})});
        if(!authorization.ok)throw new Error("Video upload authorization failed. Please try again.");
        const upload=await authorization.json();
        const part=typeof upload.path==="string"?upload.path.split("/"):[];
        if(upload.mode==="private"&&upload.bucket==="hoopfeed-private-videos"&&part.length===2&&part[0]===user.id&&
          /^[a-f0-9-]{36}\.(mp4|webm|mov)$/i.test(part[1])&&typeof upload.token==="string"&&upload.token){
          videoPath=upload.path;
          const {error:uploadError}=await supabase.storage.from("hoopfeed-private-videos").uploadToSignedUrl(upload.path,upload.token,video,{contentType:videoType});
          if(uploadError)throw new Error("Video upload failed. Please try again.");
          form.append("video_path","hoopfeed-private-videos/"+upload.path);
        }else throw new Error("Unsupported video upload mode.");
        form.append("video_type",videoType);
      }
      if((await supabase.auth.getSession()).data.session?.user.id!==user.id)throw new Error("Your session changed.");
      moderationStarted=true;
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),120000);
      const {outcome,result}=await (async()=>{
        const response=await fetch("/api/hoopfeed/moderate",{method:"POST",headers:{Authorization:"Bearer "+session.access_token},body:form,redirect:"error",signal:controller.signal});
        const result=await response.json().catch(()=>null);
        return {outcome:classifyFeedPublication(response.status,result?.allowed),result};
      })().finally(()=>clearTimeout(timer));
      if(outcome==="unconfirmed")throw new Error("Publication could not be confirmed.");
      if(outcome==="rejected"){
        definitiveRejection=true;
        if(publicationId){try{const state=await resolvePublication(window.location.origin,session.access_token,publicationId,true);if(state==="cancelled"||state==="removed"){const key=publicationStorageKey(user.id);if(localStorage.getItem(key)===publicationId)localStorage.removeItem(key);}else{publication.current="unconfirmed";setPublicationUnconfirmed(true);setMsg("Check your previous post before posting again.");return;}}catch{publication.current="unconfirmed";setPublicationUnconfirmed(true);setMsg("Post was not accepted. Check its status before retrying.");return;}}
        setMsg(typeof result?.message==="string"?result.message.slice(0,300):"This post could not be published. Your draft is kept.");
        return;
      }
      requirePublicationAck(publicationId,result);
      videoPath=null;
      if(publicationId && localStorage.getItem(publicationStorageKey(user.id))===publicationId)localStorage.removeItem(publicationStorageKey(user.id));
      clearComposer();
      setComposerExpanded(false);
      setMsg(composerMode==="poll"?"Poll posted to HoopFeed.":"Posted to HoopFeed.");
      try{await load(user);}catch{
        setMsg("Your post was published, but the feed could not refresh. Pull down to reload.");
      }
    }catch(error){
      if(moderationStarted&&!definitiveRejection){
        publication.current="unconfirmed";
        setPublicationUnconfirmed(true);
        setMsg("We couldn’t confirm your post. Your draft is kept. Check its status before posting again.");
      }else setMsg(error instanceof Error&&error.message==="Your session changed."?error.message:"Posting failed before safety review. Your draft is kept.");
    }finally{
      if(videoPath&&(!moderationStarted||(definitiveRejection&&publication.current!=="unconfirmed"))){
        const cleanup=new AbortController();
        const timer=setTimeout(()=>cleanup.abort(),10000);
        try{
          await fetch("/api/hoopfeed/video-cleanup",{method:"DELETE",headers:{Authorization:"Bearer "+uploadAccessToken,"Content-Type":"application/json"},body:JSON.stringify({path:videoPath}),redirect:"error",signal:cleanup.signal});
        }catch{/* The private upload remains eligible for server cleanup. */}
        finally{clearTimeout(timer);}
      }
      if(publicationId && !moderationStarted){
        try { const key=publicationStorageKey(user.id);if(localStorage.getItem(key)===publicationId)localStorage.removeItem(key); }
        catch {
          publication.current="unconfirmed";setPublicationUnconfirmed(true);setPublicationStorageUnavailable(true);
          setMsg("Posting is paused until your browser can check the publication receipt. Your draft is kept.");
        }
      }
      if(publication.current==="sending")publication.current="idle";
      setPosting(false);
    }
  }

  async function submitRepost() {
    if(!repostDraft||!expectedOwner||!attendanceCanWrite||repostLock.current)return;
    const source=repostDraft;
    repostLock.current=true;
    setRepostBusy(true);
    setRepostError("");
    try {
      const before=await supabase.auth.getSession();
      const session=before.data.session;
      if(before.error||session?.user.id!==expectedOwner)throw Error("Your session changed.");
      const id=await repostFeedPost(window.location.origin,session.access_token,source.postId,source.text);
      const after=await supabase.auth.getSession();
      if(after.error||after.data.session?.user.id!==expectedOwner||after.data.session.access_token!==session.access_token)throw Error("Your session changed. Refresh to confirm publication.");
      setRepostDraft(null);
      showSystemPost(id);
      window.history.replaceState(null,"","#post-"+id);
      await load(session.user,id);
    } catch(error) {
      setRepostError(error instanceof Error?error.message:"Repost could not be confirmed.");
    } finally {
      repostLock.current=false;
      setRepostBusy(false);
    }
  }

  function socialText(text:string) {
    return splitFeedSocialText(text).map((part,index)=>{
      if(part.kind==="topic")return <button type="button" className="hc-feed-action-pill" key={index} onClick={()=>{
        setTopic(part.text);setSegment("All");setTypeFilter("All Posts");setVisibleLimit(30);
      }} aria-label={"Explore "+part.text}>{part.text}</button>;
      if(part.kind==="mention"&&canBrowsePlayers(profile?.account_type))return <Link key={index} href={"/search?q="+encodeURIComponent(part.text)}>{part.text}</Link>;
      return part.text;
    });
  }

  async function sharePost(p:Post){
    // The fragment identifies the post. The recipient's viewer-scoped query decides access.
    const url = new URL(`/feed#post-${p.id}`, window.location.origin).href;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: "HoopFeed™", text: "Shared via HoopCheck™", url });
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setMsg("Post link copied.");
        return;
      }
      setMsg("Sharing isn't supported in this browser.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      console.error("HoopFeed share failed", error);
      setMsg("Couldn't share this post. Please try again.");
    }
  }

  async function toggleCheck(post: Post) {
    if (!user || !access || pendingChecksRef.current.has(post.id)) return;
    pendingChecksRef.current.add(post.id);
    const wasChecked = Boolean(mine[post.id]);
    try {
      const { error } = wasChecked
        ? await supabase.from("feed_post_checks").delete().eq("post_id", post.id).eq("user_id", user.id)
        : await supabase.from("feed_post_checks").insert({ post_id: post.id, user_id: user.id });
      const alreadyChecked = !wasChecked && error?.code === "23505";
      if (error && !alreadyChecked) {
        console.error("HoopFeed check update failed", error);
        setMsg(error.code === "42501"
          ? "You don't have permission to check this post. Please verify your membership and try again."
          : "That check didn't go through. Please try again.");
        return;
      }

      const { data, error: totalsError } = await supabase.rpc("get_hoopfeed_check_totals", { post_ids: [post.id] });
      if (totalsError) {
        setMine(current => ({ ...current, [post.id]: !wasChecked }));
        setChecks(current => {
          const next = { ...current };
          delete next[post.id];
          return next;
        });
        setMsg("The Check total could not refresh. Pull down to update HoopFeed.");
        return;
      }

      const total = data?.[0];
      setMine(current => ({ ...current, [post.id]: total?.checked_by_me ?? false }));
      setChecks(current => ({ ...current, [post.id]: Number(total?.checks_count ?? 0) }));
      setMsg("");
      if (!wasChecked && !alreadyChecked && total?.checked_by_me) {
        setCheckBursts(current => ({ ...current, [post.id]: true }));
        window.setTimeout(() => setCheckBursts(current => ({ ...current, [post.id]: false })), 750);
      }
    } catch (error) {
      console.error("HoopFeed check request failed", error);
      setMsg("The Check could not be confirmed. Refresh HoopFeed to see its current state.");
    } finally {
      pendingChecksRef.current.delete(post.id);
    }
  }

  async function comment(post_id:string){
    const text=(drafts[post_id]||"").trim();if(!user||!access||!text||isLegacyGifOnlyReply(text)||commentRequests.current.has(post_id))return;
    commentRequests.current.add(post_id);
    setSendingComments(x=>({...x,[post_id]:true}));
    const reportError = (message: string) => setCommentErrors(current => ({ ...current, [post_id]: message }));
    reportError("");
    try{
      const {data:{session}}=await supabase.auth.getSession();
      if(!session?.access_token){reportError("Your session expired. Please sign in again.");return;}
      const form=new FormData();form.append("kind","comment");form.append("post_id",post_id);form.append("text",text);if(replyTargets[post_id]?.id)form.append("parent_id",replyTargets[post_id]!.id);
      const moderation=await fetch("/api/hoopfeed/moderate",{method:"POST",headers:{Authorization:"Bearer "+session.access_token},body:form});
      const result=await moderation.json().catch(()=>({}));
      if(!moderation.ok||result.allowed!==true){reportError(result.message||"This comment did not pass HoopFeed safety checks.");return;}
      setDrafts(x=>({...x,[post_id]:""}));setReplyTargets(x=>({...x,[post_id]:null}));reportError("");
      if (result.comment) {
        const published: Comment = { ...result.comment, profiles: profile };
        setComments(current => ({ ...current, [post_id]: [...(current[post_id] ?? []).filter(item => item.id !== published.id), published] }));
      }
      await loadComments(post_id);
    }catch(e:any){console.error("HoopFeed comment failed",e);reportError("That comment couldn't be posted. Please try again.");}finally{commentRequests.current.delete(post_id);setSendingComments(x=>({...x,[post_id]:false}));}
  }

  async function confirmFeedDeletion(){
    const intent=deleteIntent;
    if(!intent||!user||intent.owner!==user.id||!access||deleteLock.current)return;
    const {post:p,comment}=intent;
    if(comment?comment.author_id!==intent.owner||comment.post_id!==p.id:p.author_id!==intent.owner)return;
    deleteLock.current=true;setDeleting(true);
    try{
      const session=await verified();
      if(!session||session.owner!==intent.owner)return;
      if(comment)await deleteOwnedFeedComment(supabase,intent.owner,p.id,comment.id);
      else await deleteOwnedFeedPost(supabase,intent.owner,p.id);
      await assertCurrentScope(session);
      if(comment){
        setComments(previous=>({...previous,[p.id]:(previous[p.id]??[]).filter(row=>row.id!==comment.id).map(row=>row.parent_id===comment.id?{...row,parent_id:null}:row)}));
        setReplyTargets(previous=>previous[p.id]?.id===comment.id?{...previous,[p.id]:null}:previous);
        setCommentErrors(previous=>({...previous,[p.id]:""}));
      }else{
        setPosts(previous=>previous.filter(row=>row.id!==p.id));
        // Only clean up media paths originally owned by this account, after a confirmed post deletion.
        const urls=[...(p.image_urls??[]),...(p.image_url?[p.image_url]:[]),...(p.video_url?[p.video_url]:[])];
        for(const bucket of ["feed-images","feed-videos"] as const){
          const marker="/storage/v1/object/public/"+bucket+"/";
          const paths=[...new Set(urls.flatMap(value=>{
            const index=value.indexOf(marker);
            const path=index<0?"":value.slice(index+marker.length);
            return path.startsWith(intent.owner+"/") ? [path] : [];
          }))];
          if(paths.length) {
            await assertCurrentScope(session);
            await supabase.storage.from(bucket).remove(paths);
          }
        }
      }
      await assertCurrentScope(session);
      setMsg(contentDeletionText(language,"deleted"));
    }catch{
      if(comment)setCommentErrors(previous=>({...previous,[p.id]:contentDeletionText(language,"unconfirmed")}));
      else setMsg(contentDeletionText(language,"unconfirmed"));
    } finally {deleteLock.current=false;setDeleting(false);setDeleteIntent(value=>value===intent?null:value);}
  }

  const title = <h1 className="visually-hidden">HoopFeed</h1>;

  if(loading)return <PageShell><main className="page-shell hc-feed-page"><div className="page-container"><HoopLoading label="Loading HoopFeed..." /><FeedLoadingSkeleton count={3} /></div></main></PageShell>;
  if(!user)return <PageShell><main className="page-shell hc-feed-page"><div className="page-container">{title}<section className="hero-card"><p className="eyebrow">HOOPFEED</p><h2>One community. Every role.</h2><p className="muted">Players, fans, teams, coaches and agents — HoopFeed is where the global basketball community talks. Join to post, comment and Check.</p><div className="actions"><Link href="/signup" className="btn">+ Join Community</Link><Link href={linkedPostId ? `/login?returnTo=${encodeURIComponent(`/feed#post-${linkedPostId}`)}` : "/login"} className="btn dark">Sign In</Link></div></section></div></main></PageShell>;
  if (accessCheckFailed) return <PageShell><main className="page-shell hc-feed-page"><div className="page-container">{title}
    <section className="hero-card" role="status"><h2>Couldn’t check your HoopFeed access</h2>
      <button type="button" className="btn" onClick={() => window.location.reload()}>Try again</button>
    </section>
  </div></main></PageShell>;
  if(!access)return <PageShell><main className="page-shell hc-feed-page"><div className="page-container">{title}<section className="hero-card hc25-feed-access"><p className="eyebrow">HOOPFEED</p><h2>The global basketball community</h2><p className="muted">An active Pro or Premium membership is required to enter HoopFeed — one feed for players, fans, teams, coaches and agents.</p><div className="actions"><Link href="/membership" className="btn">View membership</Link><Link href="/dashboard" className="btn dark">Back to Dashboard</Link></div></section></div></main></PageShell>;

  return <PageShell><main className="page-shell hc-feed-page" onTouchStart={(event)=>{touchStartY.current=window.scrollY===0?(event.touches[0]?.clientY??null):null;}} onTouchEnd={(event)=>{const start=touchStartY.current;touchStartY.current=null;const end=event.changedTouches[0]?.clientY??0;if(start!==null&&end-start>80&&user&&profile&&!refreshing){void(async()=>{setRefreshing(true);try{await load(user);setNow(Date.now());}catch(error){console.error("HoopFeed refresh failed",error);setMsg("Could not refresh HoopFeed. Please try again.");}finally{setRefreshing(false);}})();}}}><div className="page-container">
    {title}
    <div className="hc-remodel-feed-top"><div><p className="hc-social-feed-title">HoopFeed</p></div><nav aria-label="Community destinations"><Link href="/search" aria-label="Search"><HoopIcon name="search" size={20}/></Link><Link href="/hoopgroups"><HoopIcon name="users" size={20}/> Groups</Link><Link href="/messages"><HoopIcon name="message-square" size={20}/> Chat</Link></nav></div>
    <div className="hc-remodel-feed-controls">
    <div className="hc-feed-organization">
      <div className="hc-feed-segments" role="group" aria-label="HoopFeed segments">
        {SEGMENTS.map(item => <button key={item} type="button" aria-pressed={segment === item} onClick={() => chooseSegment(item)}>
          {item}{ready && <small>{segmentPosts[item].length.toLocaleString()}</small>}
        </button>)}
      </div>
      <div className="hc-feed-sorts" role="group" aria-label="Sort HoopFeed">
        {(["Top", "Latest"] as const).map(item => <button key={item} type="button" aria-pressed={sort === item} onClick={() => chooseSort(item)}>{item}</button>)}
      </div>
    </div>
    <div className="hf5-type-row hc-liquid-glass-filter" role="group" aria-label="Filter HoopFeed by post type">{TYPE_FILTERS.map(t=><button type="button" key={t} className={"hf5-type-chip"+(typeFilter===t?" is-active":"")} aria-pressed={typeFilter===t} onClick={()=>{setTypeFilter(t);setVisibleLimit(30);}}>{t}</button>)}{process.env.NEXT_PUBLIC_HOOPCHECK_REELS_ENABLED === "true" && <Link href="/reels" className="hf5-type-chip hc-feed-reels-tab" aria-label="Watch HoopFeed Reels">▶ Reels</Link>}{user?.id&&access&&<button type="button" className="hf5-type-chip" onClick={()=>setDirectShare({})}>Shared posts</button>}</div>
    {directShare&&!directShare.postId&&user?.id&&access&&<HoopFeedDirectShare key={user.id+":inbox"} owner={user.id} onClose={()=>setDirectShare(null)} onPost={id=>{setDirectShare(null);showSystemPost(id);window.history.replaceState(null,"","#post-"+id);if(!posts.some(post=>post.id===id))void load(user,id).catch(()=>setMsg("Shared post could not be opened."));}}/>}
    {identityEnabled&&user?.id&&access&&<button type="button" className="btn" onClick={()=>setIdentityPanel({owner:user.id})}>Tag and collaboration requests</button>}
    {identityEnabled&&user?.id&&access&&identityPanel&&identityPanel.owner===user.id&&(()=>{
      const post=posts.find(row=>row.id===identityPanel.postId);
      if(identityPanel.postId&&!post)return null;
      const photos=post?.image_urls?.length?post.image_urls:post?.image_url?[post.image_url]:[];
      return <HoopFeedIdentityPanel key={user.id+":"+(post?.id??"inbox")} owner={user.id} postId={post?.id}
        canCreate={Boolean(post?.author_id===user.id)} collaborations={collaborations}
        attachments={[{kind:"post",media_index:0,label:"Post"},...(collaborations?[{kind:"collaboration" as const,media_index:0,label:"Co-author"}]:[]),...(post?.video_url?[{kind:"video" as const,media_index:0,label:"Video"}]:[]),...photos.slice(0,4).map((_,index)=>({kind:"photo" as const,media_index:index+1,label:"Photo "+(index+1)}))]}
        onClose={()=>setIdentityPanel(null)} />;
    })()}
    {process.env.NEXT_PUBLIC_HOOPCHECK_BOOKMARK_COLLECTIONS_ENABLED === "true" && user?.id && access && typeFilter === "Saved" &&
      <button type="button" className="btn" onClick={() => setCollections({owner:user.id})}>Manage saved collections</button>}
    {process.env.NEXT_PUBLIC_HOOPCHECK_BOOKMARK_COLLECTIONS_ENABLED === "true" && user?.id && access && collections && collections.owner === user.id &&
      <BookmarkCollections key={user.id + ":" + (collections.postId ?? "")} owner={user.id} postId={collections.postId}
        onClose={() => setCollections(null)} onPost={id => {
          setCollections(null);
          showSystemPost(id);
          window.history.replaceState(null,"","#post-"+id);
          if(!posts.some(post=>post.id===id))void load(user,id).catch(()=>setMsg("Saved post could not be opened. Refresh and try again."));
        }} />}


    </div>
    <HoopFeedPhotoStories key={user.id} uid={user.id}/>
    {attendanceHandoff&&attendanceCanWrite&&<div className="card"><p>Prepare your self-reported attendance as a normal HoopFeed post. Nothing is published automatically.</p><button type="button" className="btn" disabled={posting} onClick={()=>void importAttendanceDraft()}>Load attendance draft</button></div>}

    {!composerExpanded && <button type="button" className="hc-feed-slim-composer" onClick={() => setComposerExpanded(true)} aria-controls="hc-feed-composer-fields">
      <span className="hc-feed-composer__avatar" aria-hidden="true">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : "HC"}</span>
      <span>Share something with HoopFeed…</span><span className="hc-remodel-compose-icon" aria-hidden="true"><HoopIcon name="image" size={22}/></span>
    </button>}
    {!composerExpanded&&profile?.account_type==="player"&&attendanceCanWrite?<button type="button" className="hc-connected-camera-action" onClick={()=>window.dispatchEvent(new Event("hoopcheck:open-feed-camera"))}><HoopIcon name="image" size={18}/> HoopCam</button>:null}
    {!composerExpanded && !keyboardOpen && !openComments && !directShare && <button type="button" className="hc-feed-compose-fab" aria-label="Write a HoopFeed post" onClick={() => {
      setComposerExpanded(true);
      requestAnimationFrame(() => document.getElementById("hc-feed-composer-fields")?.scrollIntoView({ block: "start" }));
    }}>+</button>}
    <section className="hc-feed-editor-surface" hidden={!composerExpanded}>
      <div className="hc-feed-editor-heading"><h2>New post</h2><button type="button" aria-label="Close post composer" onClick={() => setComposerExpanded(false)}><HoopIcon name="x" size={18} /></button></div>
      <div id="hc-feed-composer-fields" className="hc-feed-composer__fields">
      <div className="hf5-mode-row" role="group" aria-label="Choose what to create">{([["post","Post"],["poll","Poll"]] as const).map(([m,label])=><button type="button" key={m} className={"hf5-type-chip"+(composerMode===m?" is-active":"")} aria-pressed={composerMode===m} onClick={()=>setComposerMode(m)}>{label}</button>)}{isAdmin&&<button type="button" className={"hf5-type-chip"+(composerMode==="news"?" is-active":"")} aria-pressed={composerMode==="news"} onClick={()=>setComposerMode("news")}>News (official)</button>}</div>
      <div className="hc-feed-composer__editor"><div className="hc-feed-composer__avatar" aria-hidden="true">{user?.user_metadata?.avatar_url?<img src={user.user_metadata.avatar_url} alt="" />:"HC"}</div><textarea ref={textareaRef} value={body} onChange={e=>{setBody(e.target.value);e.currentTarget.style.height="auto";e.currentTarget.style.height=Math.min(e.currentTarget.scrollHeight,220)+"px";}} rows={2} maxLength={2000} placeholder={composerMode==="poll"?"Ask the community a question...":composerMode==="news"?"Write the official update...":"Start a post... (ask, share, discuss, update)"} /></div>
      {composerMode==="poll"&&<div className="hf5-poll-editor" aria-label="Poll options">{pollDraft.map((opt,i)=><div key={i} className="hf5-poll-editor__row"><input value={opt} onChange={e=>setPollDraft(x=>x.map((o,j)=>j===i?e.target.value:o))} maxLength={60} placeholder={"Option "+(i+1)} aria-label={"Poll option "+(i+1)} />{pollDraft.length>2&&<button type="button" className="hf5-poll-editor__remove" onClick={()=>setPollDraft(x=>x.filter((_,j)=>j!==i))} aria-label={"Remove option "+(i+1)}>✕</button>}</div>)}{pollDraft.length<4&&<button type="button" className="btn dark" onClick={()=>setPollDraft(x=>[...x,""])}>+ Add option</button>}<small className="muted">Polls are text only — 2 to 4 options. Members can change their vote.</small></div>}
      <div className="hc-feed-composer__footer">{composerMode!=="poll"&&<><button type="button" className="hc-feed-photo-button" aria-expanded={mediaPickerOpen} aria-controls="hc-feed-media-picker" onClick={()=>setMediaPickerOpen(v=>!v)}><HoopIcon name="image" size={16}/> Media</button>{mediaPickerOpen&&<div id="hc-feed-media-picker" className="hc-feed-media-picker"><label className="hc-feed-photo-button" htmlFor="hoopfeed-camera">Take photo</label><label className="hc-feed-photo-button" htmlFor="hoopfeed-video-camera">Record video</label><label className="hc-feed-photo-button" htmlFor="hoopfeed-photo">Photo library{photos.length?` (${photos.length}/4)`:""}</label><label className="hc-feed-photo-button" htmlFor="hoopfeed-video">Video library</label></div>}<input id="hoopfeed-video-camera" type="file" accept="video/mp4,video/webm,video/quicktime" capture="environment" className="visually-hidden" onChange={e=>{const f=e.target.files?.[0];if(!f)return;chooseVideo(f);e.target.value="";setMediaPickerOpen(false);}} /><input id="hoopfeed-camera" type="file" accept="image/*" capture="environment" className="visually-hidden" onChange={e=>{const f=e.target.files?.[0];if(f)choosePhoto(f);e.target.value="";setMediaPickerOpen(false);}} /><input id="hoopfeed-photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" onChange={e=>{const f=e.target.files?.[0];if(f)choosePhoto(f);e.target.value="";setMediaPickerOpen(false);}} className="visually-hidden" /><input id="hoopfeed-video" className="visually-hidden" type="file" accept="video/mp4,video/webm,video/quicktime" onChange={e=>{const f=e.target.files?.[0];if(!f)return;chooseVideo(f);e.target.value="";setMediaPickerOpen(false);}} /></>}<span className="hc-feed-counter" aria-live="polite">{body.length}/2000</span><button className="btn hc-feed-post-button" onClick={post} disabled={posting||publicationUnconfirmed||(composerMode==="poll"?(!body.trim()||pollDraft.map(o=>o.trim()).filter(Boolean).length<2):(!body.trim()&&!photos.length&&!video)||(Boolean(video)&&!body.trim()))}>{posting?"Posting…":composerMode==="poll"?"POST POLL":"POST"}</button></div>
      <details className="hc-feed-extra-options">
        <summary>Location & tags <span>(optional)</span></summary>
        <div className="hc-feed-optional-fields">
          <label>Location<input value={location} maxLength={100}
            placeholder="Add a public location" onChange={event => setLocation(event.target.value)} /></label>
          <HoopFeedEntityTag value={tag} onChange={setTag} />
        </div>
      </details>
      {video&&!body.trim()&&<p className="hc-feed-video-caption-hint" role="status">Add a caption to your video before posting so HoopCheck can complete its safety checks.</p>}
      {publicationUnconfirmed&&!publicationReceiptsEnabled&&<div className="actions">
        <button type="button" className="btn dark" onClick={()=>{
          void load(user).catch(()=>setMsg("HoopFeed could not refresh. Please try again."));
          document.getElementById("hoopfeed-posts")?.scrollIntoView({block:"start"});
        }}>Review feed</button>
        <button type="button" className="btn dark" onClick={()=>{
          publication.current="idle";
          setPublicationUnconfirmed(false);
          clearComposer();
          setMsg("");
        }}>Discard uncertain draft</button>
      </div>}
      {previews.length>0&&<div className="hf5-photo-grid" style={{marginTop:12}}>{previews.map((src,i)=><div key={i} className="hf5-photo-grid__item"><img src={src} alt={"Photo "+(i+1)+" preview"} /><button type="button" className="hf5-photo-grid__remove" onClick={()=>removePhoto(i)} aria-label={"Remove photo "+(i+1)}>✕</button></div>)}</div>}{videoPreview&&<div style={{marginTop:12}}><video src={videoPreview} controls playsInline style={{width:"100%",maxHeight:360,borderRadius:16}}/><button type="button" className="btn dark" style={{marginTop:8}} onClick={()=>{setVideo(null);if(videoPreview)URL.revokeObjectURL(videoPreview);setVideoPreview("");setMsg("");}}>Remove video</button><small>Video uploads require a caption for safety review.</small></div>}
      </div>
    </section>
    {publicationReceiptsEnabled&&publicationUnconfirmed&&<div className="hc-feed-recovery" role="group" aria-label="Pending post"><p>{publicationStorageUnavailable?"Publication status is unavailable in this browser. Check again before posting.":"A previous post is pending. Check its status before posting again."}</p><div className="actions"><button type="button" className="btn" disabled={posting} onClick={()=>void recoverPublication()}>Check status</button><button type="button" className="btn dark" disabled={posting||publicationStorageUnavailable} onClick={()=>void recoverPublication(true)}>Cancel pending</button></div></div>}
    {msg && <p className="hc-feed-message" role="status">{msg}</p>}
    {feedLoadFailed&&<div className="hc-feed-recovery" role="status"><p>HoopFeed could not load. Retry to refresh posts.</p><button type="button" className="btn dark" disabled={refreshing} onClick={()=>{setRefreshing(true);void load(user).catch(()=>setFeedLoadFailed(true)).finally(()=>setRefreshing(false));}}>Retry feed</button></div>}
    {refreshing && <p className="hc-feed-pull-loading" role="status">Updating HoopFeed…</p>}
    {segment === "All" && ready && <HoopFeedToday
      poll={posts.find(post => post.post_kind === "poll" && votes[post.id]?.mine == null)}
      world={world} now={now} onPost={showSystemPost} canUseChat={getHoopCheckEntitlements({accountType:profile?.account_type, subscription, isAdmin}).canUseLiveGameChat} />}
    {feedQuery&&<div role="group" aria-label="HoopFeed search"><span>{feedQuery}</span> <button type="button" className="btn" onClick={()=>{setFeedQuery("");const url=new URL(window.location.href);url.searchParams.delete("q");window.history.replaceState(null,"",url.pathname+url.search+url.hash);}}>Clear search</button></div>}
    {topic&&<div role="group" aria-label="Active topic filter">
      <span>{topic}</span> <button type="button" className="btn" onClick={()=>setTopic("")}>Clear topic</button>
    </div>}
    {sharedLinkUnavailable && <p role="status">This shared post is unavailable.</p>}
    <section id="hoopfeed-posts" className="hc-feed-stream" aria-label="Recent HoopFeed posts">{!ready || (segment === "Following" && followingStatus === "loading" && !feedLoadFailed) ? <FeedLoadingSkeleton count={3} /> : segment === "Following" && followingStatus === "error" && !feedLoadFailed ? <FeedEmptyState>
      <h2>Following couldn’t load</h2><p>Your Following feed is unavailable right now.</p>
      <button type="button" className="btn dark" onClick={()=>void refreshFollowing(user.id)}>Retry Following</button>
    </FeedEmptyState> : visiblePosts.length?visiblePosts.slice(0, visibleLimit).map(p=>{const cs=orderCommentThreads(comments[p.id]||[]);const roleKey=(p.profiles?.account_type||"").toLowerCase();const official=isOfficialHoopCheckAuthor(p.author_id);const destination=socialAuthorDestination(user.id,profile?.account_type,p.author_id,roleKey,official);const authorHref=destination==="own"?"/profile":destination==="player"?"/players/"+p.author_id+"#profile-posts":destination==="official"?"/about":null;const mediaImgs:string[]=(p.image_urls&&p.image_urls.length?p.image_urls:(p.image_url?[p.image_url]:[]));const carouselPos=Math.min(carouselIdx[p.id]||0,Math.max(0,mediaImgs.length-1));const reelSubmit=process.env.NEXT_PUBLIC_HOOPCHECK_REEL_SUBMISSIONS_ENABLED==="true"&&profile?.account_type==="player"&&p.author_id===user.id&&Boolean(p.video_url)&&p.expires_at===null&&p.post_kind!=="story"&&!p.shared_post_id;return <FeedPostCard key={p.id} onDoubleClick={()=>void toggleCheck(p)}>
      
      <header id={`post-${p.id}`} className="hc-feed-post-header"><FeedAuthorRow>{authorHref?<Link href={authorHref} aria-label={"View "+(p.profiles?.display_name||"HoopCheck member")+" profile"}>{p.profiles?.avatar_url?<img src={p.profiles.avatar_url} alt="" className="hc-feed-post-avatar hf5-avatar"/>:<span className="player-avatar-fallback hc-feed-post-avatar hf5-avatar">HC</span>}</Link>:p.profiles?.avatar_url?<img src={p.profiles.avatar_url} alt="" className="hc-feed-post-avatar hf5-avatar"/>:<span className="player-avatar-fallback hc-feed-post-avatar hf5-avatar">HC</span>}<div className="hc-feed-post-author__meta"><div className="hc-feed-post-author__line">{official?<Link href="/about" style={{fontWeight:800}}>{p.shared_post_id?"Shared by ":""}{officialHoopCheckIdentity.name}</Link>:authorHref?<Link className="hc-feed-author-profile-link" href={authorHref}>{p.shared_post_id?"Shared by ":""}{p.profiles?.display_name||"HoopCheck Member"}</Link>:<strong>{p.shared_post_id?"Shared by "+(p.profiles?.display_name||"HoopCheck Member"):(p.profiles?.display_name||"HoopCheck Member")}</strong>}{official?<span className="hf5-pill hf5-pill--news" aria-label="Official HoopCheck brand account">✓ Official</span>:null}{!official&&<MemberBadge role={roleKey} verified={p.profiles?.player_verified===true}/>}{!official&&<PublicPremiumBadge profileId={p.author_id}/>}{p.post_kind==="news"&&<span className="hf5-pill hf5-pill--news">News</span>}{p.post_kind==="poll"&&<span className="hf5-pill hf5-pill--poll">Poll</span>}{now > 0 && Number.isFinite(Date.parse(p.created_at)) && <small>· <time dateTime={p.created_at}>{hoopFeedAge(p.created_at,now,language)}</time></small>}</div>{p.profiles?.current_team&&<span className="hc-feed-jersey-tag">{p.profiles.current_team}</span>}{p.shared_post?.profiles?.display_name&&<small className="muted">Originally shared from {p.shared_post.profiles.display_name}</small>}{p.post_location && <div className="muted hc-feed-location"><HoopIcon name="map-pin" size={14} /> {p.post_location}</div>}
      {p.entity && <Link className="hc-feed-tag-chip" href={entityHref(p.entity)}>{p.entity.name}</Link>}
      </div>{p.author_id !== user.id && (roleKey === "player" || roleKey === "fan") && <FollowButton
        targetType={roleKey} targetId={p.author_id} showCount={false} showNotifications={false}
        controlledFollowing={following.has(p.author_id)} onFollowingChange={next => {
          setFollowingIds(current => next ? [...new Set([...current, p.author_id])] : current.filter(id => id !== p.author_id));
          void refreshFollowing(user.id);
        }} />}
      </FeedAuthorRow></header>
      {p.topic_tag==="Game Day"&&p.game_day_team&&p.game_day_opponent&&<div className="hc-feed-game-score"><span>{p.game_day_team}</span>{p.game_day_score_for!=null&&p.game_day_score_against!=null?<strong>{p.game_day_score_for} <i>—</i> {p.game_day_score_against}</strong>:<strong className="hc-feed-game-vs">VS</strong>}<span>{p.game_day_opponent}</span></div>}{p.body?.trim()&&<div className="hc-feed-post-body"><p>{socialText(p.body)}</p></div>}{p.post_kind==="poll"&&Array.isArray(p.poll_options)&&p.poll_options.length>0&&(()=>{const v=votes[p.id]||{counts:p.poll_options.map(()=>0),total:0,mine:null};const voted=v.mine!==null;return <div className="hf5-poll" role="group" aria-label="Poll">{p.poll_options.map((opt,oi)=>{const pct=v.total?Math.round((v.counts[oi]||0)/v.total*100):0;return voted?<div key={oi} className={"hf5-poll__result"+(v.mine===oi?" is-mine":"")}><button type="button" className="hf5-poll__bar-button" onClick={()=>void vote(p,oi)} aria-label={"Vote for "+opt}><span className="hf5-poll__fill" style={{width:pct+"%"}} /><span className="hf5-poll__label">{opt}{v.mine===oi?" ✓":""}</span><span className="hf5-poll__pct">{pct}%</span></button></div>:<button key={oi} type="button" className="hf5-poll__option" onClick={()=>void vote(p,oi)}>{opt}</button>;})}<small className="muted">{v.total} {v.total===1?"vote":"votes"}{voted?" · Tap another option to change your vote":""}</small></div>;})()}<FeedMediaArea>{p.image_url||mediaImgs.length?(mediaImgs.length===1?<HoopFeedPrivateMedia postId={p.id} reference={mediaImgs[0]} kind="image" alt="HoopFeed post" className={"hc-feed-post-image"+(checkBursts[p.id]?" hc-feed-photo-check-burst":"")} />:<div className="hf5-carousel"><HoopFeedPrivateMedia postId={p.id} reference={mediaImgs[carouselPos]} kind="image" alt={"HoopFeed post photo "+(carouselPos+1)+" of "+mediaImgs.length} className={"hc-feed-post-image"+(checkBursts[p.id]?" hc-feed-photo-check-burst":"")} /><span className="hf5-carousel__count">{carouselPos+1}/{mediaImgs.length}</span>{carouselPos>0&&<button type="button" className="hf5-carousel__nav hf5-carousel__nav--prev" aria-label="Previous photo" onClick={()=>setCarouselIdx(x=>({...x,[p.id]:carouselPos-1}))}>‹</button>}{carouselPos<mediaImgs.length-1&&<button type="button" className="hf5-carousel__nav hf5-carousel__nav--next" aria-label="Next photo" onClick={()=>setCarouselIdx(x=>({...x,[p.id]:carouselPos+1}))}>›</button>}<div className="hf5-carousel__dots">{mediaImgs.map((_,di)=><span key={di} className={"hf5-carousel__dot"+(di===carouselPos?" is-active":"")} />)}</div></div>):null}{p.video_url&&<HoopFeedTimelineVideo postId={p.id} reference={p.video_url}/>}</FeedMediaArea>
      <FeedActionRow><button type="button" className="hc-feed-action-pill" aria-label="Quick post actions" aria-expanded={quickPost!==null&&quickPost.owner===user.id&&quickPost.id===p.id} onContextMenu={event=>{event.preventDefault();event.stopPropagation();setQuickPost({owner:user.id,id:p.id});}} onClick={()=>setQuickPost(previous=>previous!==null&&previous.owner===user.id&&previous.id===p.id?null:{owner:user.id,id:p.id})}><span aria-hidden="true">•••</span></button><button type="button" className={"hc-feed-action-pill hf5-check"+(mine[p.id]?" is-active":"")+(checkBursts[p.id]?" hc-feed-check-burst":"")} aria-label="Check this post" aria-pressed={Boolean(mine[p.id])} title="Check" onClick={()=>void toggleCheck(p)}><span className="hf5-up" aria-hidden="true">↑</span> {checks[p.id]}{checkBursts[p.id]&&<span className="hc-feed-check-pop" aria-hidden="true">↑</span>}</button><button type="button" className="hc-feed-action-pill hc-feed-action-pill--comment" onClick={() => {
        setOpenComments(p.id); void loadComments(p.id);
      }} aria-label={comments[p.id] ? `View ${cs.length} comments` : "View comments"}><HoopIcon name="message-square" size={17} /><span>{cs.length || "Reply"}</span></button><button type="button" className="hc-feed-action-pill hc-feed-action-pill--share" disabled={posting} aria-label="Share post" onClick={()=>void sharePost(p)}><HoopIcon name="arrow-up-right" size={17} /><span>Share</span></button>{p.expires_at===null&&<button type="button" className="hc-feed-action-pill" aria-expanded={directShare?.postId===p.id} onClick={()=>setDirectShare(directShare?.postId===p.id?null:{postId:p.id})}><HoopIcon name="arrow-up-right" size={18}/><span>Send</span></button>}<button type="button" className={"hc-feed-action-pill hc-feed-action-pill--save"+(savedMap[p.id]?" is-active":"")} disabled={pendingBookmarks[p.id]} onClick={()=>void toggleSave(p)} aria-label={savedMap[p.id]?"Unsave post":"Save post"} aria-pressed={Boolean(savedMap[p.id])}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill={savedMap[p.id]?"currentColor":"none"} stroke="currentColor" strokeWidth="1.8"><path d="M6 3h12v18l-6-4-6 4z"/></svg><span>{savedMap[p.id]?"Saved":"Save"}</span></button>{attendanceCanWrite&&p.expires_at===null&&p.post_kind!=="poll"&&
        <button type="button" className="hc-feed-action-pill" disabled={repostBusy} aria-expanded={repostDraft?.postId===p.id}
          onClick={()=>{setRepostError("");setRepostDraft(repostDraft?.postId===p.id?null:{postId:p.id,text:""});}}><span aria-hidden="true">⇄</span><span>Repost</span></button>}
      {identityEnabled&&user?.id&&p.expires_at===null&&!p.shared_post_id&&(p.author_id===user.id||collaborations)&&
        <button type="button" className="hc-feed-action-pill" onClick={()=>setIdentityPanel({owner:user.id,postId:p.id})}>{collaborations?"Tags and co-authors":"Tag accounts"}</button>}
      {process.env.NEXT_PUBLIC_HOOPCHECK_BOOKMARK_COLLECTIONS_ENABLED === "true" && savedMap[p.id] && user?.id &&
        <button type="button" className="hc-feed-action-pill" onClick={() => setCollections({owner:user.id,postId:p.id})}>Add to collection</button>}
      {p.author_id===user?.id&&<details className="hc-feed-post-more">
        <summary aria-label="More post actions">•••</summary>
        <div className="hc-feed-post-more__menu">{reelSubmit&&<button type="button" onClick={()=>{window.location.assign("/reel-submissions?post="+encodeURIComponent(p.id));}}>Submit as Reel</button>}<button type="button" disabled={deleting} onClick={()=>setDeleteIntent({owner:user.id,post:p})}>{t("delete")}</button></div>
      </details>}{p.author_id!==user.id&&<HoopFeedReportAction key={user.id+":"+p.id} uid={user.id} postId={p.id} authorId={p.author_id} />}</FeedActionRow>
      {quickPost!==null&&quickPost.owner===user.id&&quickPost.id===p.id&&<div className="actions hc-feed-quick-actions" role="group" aria-label="Quick post actions"><button type="button" className="btn dark" onClick={()=>{setQuickPost(null);setOpenComments(p.id);void loadComments(p.id);}}>Reply</button><button type="button" className="btn dark" disabled={posting} onClick={()=>{setQuickPost(null);void sharePost(p);}}>Share</button><button type="button" className="btn dark" disabled={pendingBookmarks[p.id]} onClick={()=>{setQuickPost(null);void toggleSave(p);}}>{savedMap[p.id]?"Unsave":"Save"}</button>{reelSubmit&&<button type="button" className="btn dark" onClick={()=>{setQuickPost(null);window.location.assign("/reel-submissions?post="+encodeURIComponent(p.id));}}>Submit as Reel</button>}<button type="button" className="btn" onClick={()=>setQuickPost(null)}>Close</button></div>}
      {directShare?.postId===p.id&&user?.id&&access&&<HoopFeedDirectShare key={user.id+":"+p.id} owner={user.id} postId={p.id} onClose={()=>setDirectShare(null)} onPost={()=>{}}/>}
      {repostDraft?.postId===p.id&&<form className="card" onSubmit={event=>{event.preventDefault();void submitRepost();}}>
        <label>Add a quote <textarea maxLength={2000} value={repostDraft.text} disabled={repostBusy} onChange={event=>setRepostDraft({postId:p.id,text:event.target.value})}/></label>
        <button className="btn" type="submit" disabled={repostBusy}>{repostBusy?"Publishing…":repostDraft.text.trim()?"Publish quote":"Repost to HoopFeed"}</button>
        <button className="btn" type="button" disabled={repostBusy} onClick={()=>setRepostDraft(null)}>Cancel</button>
        {repostError&&<p role="alert">{repostError}</p>}
      </form>}

      {openComments === p.id && <HoopFeedCommentsDialog onClose={() => setOpenComments(null)}>
        {sharedCommentNotice&&<small role="status">{sharedCommentNotice}</small>}<div className="hc-feed-comment-list">
          {cs.map(c => <article key={c.id} id={`comment-${c.id}`} ref={node=>{if(node&&sharedComment===c.id)node.scrollIntoView({block:"nearest"});}} style={{ marginInlineStart: Math.min(c.depth * 12, 36), outline:sharedComment===c.id?"2px solid var(--accent)":undefined }}>
            {c.profiles?.avatar_url ? <img src={c.profiles.avatar_url} alt="" /> : <span className="player-avatar-fallback">HC</span>}
            <div><strong>{c.profiles?.display_name || "Member"}</strong> <MemberBadge role={c.profiles?.account_type} verified={c.profiles?.player_verified===true}/> {now > 0 && Number.isFinite(Date.parse(c.created_at)) && <small className="muted"><time dateTime={c.created_at}>{hoopFeedAge(c.created_at,now,language)}</time></small>}
              {findReplyGif(c.body)?<ReplyGif body={c.body}/>:<p>{socialText(c.body)}</p>}
              {commentMedia.visible.includes(c.id)&&<button type="button" onClick={()=>commentMedia.opened?.id===c.id?commentMedia.close():commentMedia.open(c.id)}>
                {commentMedia.opened?.id===c.id?"Close attachment":"View attachment"}</button>}
              {commentMedia.opened?.id===c.id&&(commentMedia.opened.uri?
                // This is bounded, authenticated image data; do not request it through an image proxy.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={commentMedia.opened.uri} alt="Comment attachment" style={{width:"100%",maxWidth:320,height:"auto",objectFit:"contain"}}/>:
                <small role="status">{commentMedia.opened.failed?"Attachment unavailable":"Opening attachment…"}</small>)}
              {commentActionsEnabled&&<div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                {commentChecks.rows[c.id]&&<button type="button" aria-label="Check comment" aria-pressed={commentChecks.rows[c.id].checked} disabled={commentChecks.pending[c.id]} onClick={()=>void commentChecks.toggle(c.id)}>✓ {commentChecks.rows[c.id].total||""}</button>}
                <button type="button" aria-label="Share comment" onClick={()=>void shareComment(p.id,c.id)}>Share</button>
                {commentChecks.failure===c.id&&<small role="status">Check not confirmed.</small>}
              </div>}
              {canReply && <button type="button" onClick={() => setReplyTargets(current => ({
                ...current, [p.id]: { id: c.id, name: c.profiles?.display_name || "Member" },
              }))}>Reply</button>}
              {c.author_id===user.id&&<button type="button" disabled={deleting} aria-label={contentDeletionText(language,c.parent_id?"deleteReply":"deleteComment")} onClick={()=>setDeleteIntent({owner:user.id,post:p,comment:c})}>{t("delete")}</button>}
              {c.author_id!==user.id&&<HoopFeedReportAction key={user.id+":"+c.id} uid={user.id} postId={p.id} authorId={c.author_id} commentId={c.id} />}
            </div>
          </article>)}
          {!cs.length && (comments[p.id] ? <p>No comments yet.</p> : !commentErrors[p.id] && <p role="status">Loading comments…</p>)}
        </div>
        <form className="hc-feed-comment-form" onSubmit={event => { event.preventDefault(); void comment(p.id); }}>
          {replyTargets[p.id] && <button type="button" onClick={() => setReplyTargets(current => ({ ...current, [p.id]: null }))}>
            Replying to {replyTargets[p.id]?.name} ×</button>}
          {commentErrors[p.id] && <p role="alert">{commentErrors[p.id]} {!comments[p.id] &&
            <button type="button" onClick={() => { void loadComments(p.id); }}>Retry</button>}</p>}
          <HoopFeedCommentAttachmentComposer key={user.id+":"+p.id} enabled={commentAttachmentsEnabled && p.post_kind==="discussion" && p.expires_at===null && expectedOwner===user.id && attendanceCanWrite}
            owner={user.id} postId={p.id} parentId={replyTargets[p.id]?.id}
            text={drafts[p.id]??""} disabled={!!sendingComments[p.id]}
            onText={value=>setDrafts(current=>({...current,[p.id]:value}))} onRecovered={()=>void loadComments(p.id)}
            onCommitted={(confirmed,parentId)=>{
              setDrafts(current=>(current[p.id]??"").trim()===confirmed?{...current,[p.id]:""}:current);
              setReplyTargets(current=>current[p.id]?.id===parentId?{...current,[p.id]:null}:current);
              void loadComments(p.id);
            }}>
          <div><input aria-label="Write a comment" value={drafts[p.id] || ""} maxLength={1000}
            onChange={event => setDrafts(current => ({ ...current, [p.id]: event.target.value }))}
            placeholder={replyTargets[p.id] ? "Write a reply…" : "Add a comment…"} />
            <button type="submit" disabled={!drafts[p.id]?.trim() || isLegacyGifOnlyReply(drafts[p.id] ?? "") || sendingComments[p.id]}>
              {sendingComments[p.id] ? "Sending…" : "Send"}
            </button></div>
          </HoopFeedCommentAttachmentComposer>
        </form>
      </HoopFeedCommentsDialog>}
    </FeedPostCard>}) : feedLoadFailed ? null : segment === "Following" ? <FeedEmptyState>
      <h2>Follow players to fill this view</h2>
      {world?.suggestions.filter(player => !following.has(player.id)).slice(0, 5).map(player =>
        <div className="hc-feed-suggested-player" key={player.id}><Link href={`/players/${player.id}`}>{player.display_name}</Link>
          <FollowButton targetType="player" targetId={player.id} showCount={false} showNotifications={false}
            controlledFollowing={following.has(player.id)} onFollowingChange={next => {
              setFollowingIds(current => next ? [...new Set([...current, player.id])] : current.filter(id => id !== player.id));
              void refreshFollowing(user.id);
            }} />
        </div>)}
    </FeedEmptyState> : segment === "My World" ? <FeedEmptyState>
      <h2>No posts in My World yet</h2><p>Posts from your club, league and fan groups will appear here.</p>
      <div className="actions">
        {world?.club && <Link href={entityHref(world.club)}>{world.club.name}</Link>}
        {world?.league && <Link href={entityHref(world.league)}>{world.league.name}</Link>}
        {Boolean(world?.groups.length) && <Link href="/team-hub/groups">My fan groups</Link>}
        {!world?.club && !world?.groups.length && <Link href="/search" className="btn">Search</Link>}
      </div>
    </FeedEmptyState> : posts.length === 0 ? <FeedEmptyState><h2>The feed is quiet</h2><p>Be the first to start the conversation.</p>
      <Link href="/players" className="btn">Find Players</Link>
    </FeedEmptyState> : <FeedEmptyState><h2>No posts match this filter</h2>
      <button type="button" className="btn" onClick={() => setTypeFilter("All Posts")}>Show All Posts</button>
    </FeedEmptyState>}
    {visiblePosts.length > visibleLimit && <button type="button" className="btn dark" onClick={() => setVisibleLimit(limit => limit + 30)}>Show more posts</button>}
  </section>
    {deleteIntent&&deleteIntent.owner===user.id&&<DestructiveActionDialog
      title={deleteIntent.comment?contentDeletionText(language,deleteIntent.comment.parent_id?"deleteReply":"deleteComment"):socialFeedbackText(language,"deleteTitle")}
      body={deleteIntent.comment?contentDeletionText(language,"commentBody"):socialFeedbackText(language,"deleteBody")}
      cancelLabel={t("cancel")} actionLabel={t("delete")} busyLabel={contentDeletionText(language,"working")} busy={deleting}
      onCancel={()=>setDeleteIntent(null)} onConfirm={()=>void confirmFeedDeletion()}/>}
  </div></main></PageShell>;
}
