import { fetch as attachmentFetch } from "expo/fetch";
import { sameAuthSessionToken } from "../../../lib/auth/mfa-core";
import { commentAttachmentUrl } from "../../../lib/social/comment-attachment";
import { useCommentAttachments } from "../../../lib/social/use-comment-attachments";
import { FeedCommentAttachmentComposer } from "../components/FeedCommentAttachmentComposer";
import { socialAuthorDestination } from "../../../lib/social/social-profile-route";
import {prefetchPlayerProfile} from "../src/native/playerProfilePrefetch";
import { mainDockScrollClearance, usesFloatingMainDock } from "../src/native/mainDock";
import {Share} from "react-native";
import { CommentSheet } from "../components/CommentSheet";
import type { SheetThreadRow } from "../components/Sheet";
import { virtualCommentRows } from "../src/native/virtualCommentRows";
import { CommentInlineText, CommentComposerPill, CommentDraftInput } from "../components/CommentPresentation";
import { AppText as Text } from "../components/AppText";
import {feedCommentUrl,readExactFeedComment,useCommentChecks} from "../src/native/commentActions";
import {findReplyGif,ReplyGif} from "../components/ReplyGif";
import {allowReplyIntent,commentReplySections, nextCommentPageOnScroll,oneLevelReplyRoot,orderCommentThreads} from "../src/native/commentThreads";
import {isLegacyGifOnlyReply} from "../src/native/replyGifs";
import { DestructiveActionSheet } from "../components/DestructiveActionSheet";
import { contentDeletionText } from "../../../lib/mobile-copy/content-deletion-copy";
import { rememberConfirmedFeedDeletion, withoutConfirmedFeedDeletions, type ConfirmedFeedDeletions } from "../src/native/feedDeletionFence";
import Animated, { FadeInDown } from "react-native-reanimated";
import {isOfficialHoopCheckAuthor,officialHoopCheckIdentity} from "../../../lib/hoopfeed/official-identity";
import { useNativeChromeHidden } from "../src/native/nativeChromeVisibility";
import { motion } from "../src/motion/config";
import {socialSurfaceLayout} from "../src/native/socialSurfaceLayout";
import { BrandMoment } from "../components/BrandMoment";
import {useFeedArrival} from "../src/native/useFeedArrival";
import {activeTimelineVideo} from "../src/native/feedPlaybackPolicy";
import {acknowledgeFeedCameraReceipt,peekFeedCameraReceipt} from "../src/native/feedCameraReceipt";
import {feedArrivalLabel} from "../../../lib/mobile-copy/feed-arrival-copy";
import {FeedEntryMotion} from "../components/FeedEntryMotion";
import {createFeedEntryBudget} from "../src/motion/feedEntryBudget";
import {useMotionSetting} from "../src/motion/Provider";
import { BrandedRefreshFeedback, refreshMarkTint } from "../components/BrandedRefreshFeedback";
import { Image as ExpoImage } from "expo-image";
import { visibleAvatarPrefetchUrls } from "../src/native/avatarCachePolicy";
import {FlashList,type ViewToken} from "@shopify/flash-list";
import {consumeFeedLookahead,feedLookaheadCursor} from "../src/native/feedLookahead";
import {feedAccessibilityText,type FeedAccessibilityKey} from "../../../lib/mobile-copy/feed-accessibility-copy";
import {socialFeedbackText,type SocialFeedbackKey} from "../../../lib/mobile-copy/social-feedback-copy";
import {composerText} from "../../../lib/mobile-copy/feed-composer-copy";
import {reelViewerText} from "../../../lib/mobile-copy/reel-viewer-copy";
import {reelEditorText} from "../../../lib/mobile-copy/reel-editor-copy";
import {chatSafetyText} from "../../../lib/mobile-copy/chat-safety-copy";
import {feedInteractionText,type FeedInteractionKey} from "../../../lib/mobile-copy/feed-interaction-copy";
import {socialAccessText,type SocialAccessKey} from "../../../lib/mobile-copy/social-access-copy";
import {followingTabLabel,formatNativeDate,formatNativeNumber,formatNativeFeedPostAge} from "../src/native/languageFormat";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../src/native/featureCopy";
import {nativeDirection} from "../src/native/languageCopy";
import { useEditorialType } from "../src/editorialType";
import { BrandHeading } from "../components/BrandHeading";
import { CourtPress } from "../components/CourtPress";
import { useHaptics } from "../src/native/haptics";
import {createFeedTabRetap,feedDockRetap} from "../src/native/feedTabRetap";
import { OrangeIdentityHeader, orangeIdentity } from "../components/OrangeIdentityHeader";
import { FeedReadingHeader } from "../components/FeedReadingHeader";
import { firstPartyTextFormFetch } from "../src/native/firstPartyJsonFetch";
import BookmarkCollections from "../components/BookmarkCollections";
import { courtsideFeatures } from "../src/native/courtsideFeatures";
import { recoverNativePublicationDetails,sendWithPublicationReceipt,useNativePublicationJournal } from "../src/native/publicationReceipt";
import {createPublicationRecoveryGate, matchesRecoveredTextDraft, type ReservedTextDraft, type TextPublicationDraft} from "../src/native/publicationReceiptCore";
import {feedRecoveryStatus,feedRecoveryText} from "../../../lib/mobile-copy/feed-recovery-copy";
import { CommunityWordmark } from "../components/BrandLockup";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Keyboard, KeyboardAvoidingView, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View, Platform, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Button } from "../src/primitives";
import { ContentLoadingPlaceholder } from "../components/ContentLoadingPlaceholder";
import { HoopCheckLoading } from "../components/HoopCheckLoading";
import { ProfileAvatar } from "../components/ProfileAvatar";
import { FeedMedia } from "../components/FeedMedia";
import { FeedPhotoCarousel } from "../components/FeedPhotoCarousel";
import { CuratedReels, type CuratedCommentGrant } from "../components/CuratedReels";
import { nativeCuratedReelsEnabled } from "../src/native/nativeReelCatalog";
import { nativeReelSubmissionsEnabled } from "../src/native/reelSubmissions";
import { FeedSharePanel } from "../components/FeedSharePanel";
import { FeedReceivedShares } from "../components/FeedReceivedShares";
import { MediaPostComposer } from "../components/MediaPostComposer";
import { PostDestinationList } from "../components/PostDestinationList";
import { postDestinationState, type DestinationAccess, type PostDestination } from "../src/native/postDestination";
import { FeedPoll } from "../components/FeedPoll";
import { ScopedFeedCheck } from "../components/ScopedFeedCheck";
import { FeedDoubleTapCheck } from "../components/FeedDoubleTapCheck";
import { createFeedCheckStore } from "../src/native/feedCheckStore";
import { FeedSaveAction } from "../components/FeedSaveAction";
import { InstantPressable } from "../components/InstantPressable";
import { FeedReport } from "../components/FeedReport";
import { HoopStoriesRail } from "../components/HoopStoriesRail";
import { HoopStoriesHeld } from "../components/HoopStoriesHeld";
import { PhotoStories } from "../components/PhotoStories";
import { photoStoriesEnabled } from "../src/native/photoStories";
import { cleanExploreSearch, exploreFilters, matchesFeedExplore, splitFeedTopics, splitFeedSocialText, loadedFeedTopics, type ExploreFilter, type ExploreTarget } from "../src/native/feedExplore";
import { supabase } from "../src/lib/supabase";
import { privateCaptureAllowed } from "../src/native/privateVideoCapture";
import { nativeCameraEnabled } from "../src/native/cameraCapture";
import { highlightRendererAvailable } from "../src/native/highlightExport";
import { useEntryTheme } from "../src/theme";
import { canBrowsePlayers } from "../src/native/playerProfiles";
import { useActiveScreen } from "../src/native/useActiveScreen";
import {useFeedPolicyFocus} from "../src/native/useFeedPolicyFocus";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useNativeDraft } from "../src/native/drafts";
import { changeCommentDraft, clearConfirmedCommentDraft, COMMENT_DRAFT_LIMIT, COMMENT_DRAFT_WARNING_MS, commentDraftExpiryDelay, isExpiredCommentDraft, pruneCommentDrafts } from "../src/native/commentDraftMemory";
import {useCommentDrafts} from "../src/native/useCommentDrafts";
import { useNetwork, requireOnline } from "../src/native/network";
import { readWithDeadline } from "../src/native/readDeadline";
import { observeFeedEnd, mayShowFeedEnd } from "../src/native/feedEndNotice";
import { awaitAbortable } from "../src/native/awaitAbortable";
import { MentionSuggestions } from "../components/MentionSuggestions";
import { IdentityTagPanel } from "../components/IdentityTagPanel";
import { identityTagsEnabled } from "../src/native/identityTags";
import { insertMention, mentionLookupEnabled } from "../src/native/mentionSuggestions";
import { deleteOwnedFeedComment, deleteOwnedFeedPost, feedAction, isFeedId, moderateFeedText, publishFeedPoll, readFeedChecks, readFeedComments, readFeedPage, readFollowingFeedPage, readExploreFeedPage, readSavedFeedPage, readFeedSaved, readSharedFeedPost, toggleFeedCheck, validatedPollOptions, type FeedComment, type FeedCursor, type FeedPost } from "../src/native/feedClient";
const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
type FeedBlockState = {owner:string;ids:string[];ready:boolean;failed:boolean;version:number};
const unverifiedBlocks:FeedBlockState = {owner:"",ids:[],ready:false,failed:false,version:-1};
type CommentPage = { rows: FeedComment[]; more: boolean; offset: number; loading: boolean; error: string; retryOffset?:number; completeSnapshot?:boolean };
export function FeedScreen({ initialReels = false, requestedReel = null }: { initialReels?: boolean; requestedReel?: string | null }) {
  const theme = useEntryTheme();
  const haptic = useHaptics();
  const {width,height,fontScale}=useWindowDimensions();
  const socialLayout=socialSurfaceLayout(width,height,fontScale);
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const social=(key:SocialAccessKey)=>socialAccessText(language,key);
  const feedback=(key:SocialFeedbackKey)=>socialFeedbackText(language,key);
  const feedLabel=(key:FeedAccessibilityKey)=>feedAccessibilityText(language,key);
  const feedCopy=(key:FeedInteractionKey)=>feedInteractionText(language,key);
  const pollOrdinal=(key:"answer"|"removeAnswer",index:number)=>feedCopy(key).replace("{n}",formatNativeNumber(language,index+1));
  const type=useEditorialType();
  const router = useRouter();
  const params = useLocalSearchParams<{ post?: string; comment?: string; comments?: string; collection?: string; tags?: string; compose?: string; focus?: string; q?: string; stories?: string }>();
  const linkedId = (!initialReels || !requestedReel) && typeof params.post === "string" && isFeedId(params.post) ? params.post : undefined;
  const focusedPost = Boolean(!initialReels && linkedId && params.focus === "1");
  const [immersive,setImmersive]=useState(false);
  const feedVideoHeight=Math.min(520,Math.max(220,Math.round(Math.min(width,680)*.75)));
  const { account, loading: accountLoading, retry, refreshOnFocus } = useNativeAccount();
  const { offline } = useNetwork();
  const uid = account?.user.id;
  const canRead = Boolean(uid && account?.features.canReadHoopFeed && !offline);
  const canWrite = Boolean(uid && account?.features.canWriteHoopFeed && !offline);
  useEffect(()=>setImmersive(false),[uid]);
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [exploreToolsOpen,setExploreToolsOpen]=useState(false);
  const [postTarget,setPostTarget]=useState<{scope:string;media:boolean}|null>(null);
  const postTargetRef=useRef<typeof postTarget>(null);
  const [deleteIntent, setDeleteIntent] = useState<{scope:string;postId:string;commentId?:string;reply?:boolean}|null>(null);
  const [deleting, setDeleting] = useState(false);
  const deletionLock=useRef(false);
  const [postMenu, setPostMenu] = useState<{scope:string;id:string}|null>(null);
  const [collections,setCollections]=useState<{scope:string;postId?:string}|null>(null);
  const [sharePanel,setSharePanel]=useState<{scope:string;id:string}|null>(null);
  const [receivedScope,setReceivedScope]=useState<string|null>(null);
  const [tagPanel,setTagPanel]=useState<{scope:string;postId?:string;initialTab?:"requests"|"tagged"}|null>(null);
  const tagEntryConsumed=useRef(false);
  const [mediaMode, setMediaMode] = useState(false);
  const [reels, setReels] = useState(initialReels && nativeCuratedReelsEnabled);
  const [savedMode, setSavedMode] = useState<{ owner: string; enabled: boolean }>({ owner: "", enabled: false });
  const savedOnly = !reels && savedMode.owner === uid && savedMode.enabled;
  const [explore, setExplore] = useState<{ owner: string; active: boolean; search: string; applied: string; filter: ExploreFilter; target: ExploreTarget }>({ owner: "", active: false, search: "", applied: "", filter: "all", target: "posts" });
  const exploring = !reels && !savedOnly && explore.owner === uid && explore.active;
  const [followingOwner, setFollowingOwner] = useState<string | null>(null);
  const following = Boolean(uid && followingOwner === uid && !reels && !savedOnly && !exploring && !linkedId);
  const timelineFullScreen=Platform.OS!=="web"&&canRead&&!reels&&!linkedId;
  const edgeToEdge=timelineFullScreen||focusedPost||immersive;
  useNativeChromeHidden(timelineFullScreen || focusedPost || (immersive && canRead) || (Platform.OS==="ios" && reels));
  const followingLabel = followingTabLabel(language);

  useEffect(() => { setExploreToolsOpen(false);setExplore({ owner: "", active: false, search: "", applied: "", filter: "all", target: "posts" }); }, [uid]);
  useEffect(() => { if (linkedId) { setFollowingOwner(null); setSavedMode({ owner: "", enabled: false }); setExplore({ owner: "", active: false, search: "", applied: "", filter: "all", target: "posts" }); } }, [linkedId]);
  // A collection link selects only the current account's existing saved tab.
  // A shared-post link takes precedence; no private IDs are passed in navigation.
  const collectionEntry = useRef<{ owner: string; collection: string; consumed: boolean } | null>(null);
  useEffect(() => {
    if ((params.collection !== "saved" && params.collection !== "mine") || linkedId || initialReels) { collectionEntry.current = null; return; }
    if (!uid || !canRead) return;
    if (collectionEntry.current?.owner === uid && collectionEntry.current.collection === params.collection && collectionEntry.current.consumed) return;
    collectionEntry.current = { owner: uid, collection: params.collection, consumed: true };
    setFollowingOwner(null);
    setReels(false);
    setSavedMode({ owner: uid, enabled: params.collection === "saved" });
    setExplore({ owner: uid, active: params.collection === "mine", search: "", applied: "", filter: "all", target: params.collection === "mine" ? "mine" : "posts" });
  }, [params.collection, linkedId, initialReels, uid, canRead]);
  const searchEntry=useRef<{owner:string;query:string}|null>(null);
  useEffect(()=>{
    const search=typeof params.q==="string"?cleanExploreSearch(params.q):"";
    if(!search||linkedId||initialReels||params.collection||params.compose==="1"){searchEntry.current=null;return;}
    if(!uid||!canRead)return;
    if(searchEntry.current?.owner===uid&&searchEntry.current.query===search)return;
    searchEntry.current={owner:uid,query:search};
    setFollowingOwner(null);
    setReels(false);setSavedMode({owner:uid,enabled:false});setExploreToolsOpen(true);setExplore({owner:uid,active:true,search,applied:search,filter:"all",target:"posts"});
  },[params.q,params.collection,params.compose,linkedId,initialReels,uid,canRead]);
  const exploreSearch = exploring ? explore.applied : "";
  const exploreFilter = exploring ? explore.filter : "all";
  const exploreTarget = exploring ? explore.target : "posts";
  const scope = JSON.stringify([uid ?? "",reels,savedOnly,exploring,following,exploreSearch,exploreFilter,exploreTarget,focusedPost?linkedId:null]);
  const focused = useActiveScreen();
  const [blocksVersion, setBlocksVersion] = useState(0);
  const invalidateBlockProof=useCallback(()=>setBlocksVersion(version=>version+1),[]);
  const policyFocused=useFeedPolicyFocus(invalidateBlockProof);
  const journalState=useNativePublicationJournal(uid,canWrite&&focused&&!mediaMode);
  const publicationBlocked=journalState!=="ready";
  const [claimAutomaticRecovery]=useState(createPublicationRecoveryGate);
  const reduced=useMotionSetting();
  const [entryBudget]=useState(createFeedEntryBudget);
  const [initialEntry,setInitialEntry]=useState<{scope:string;ids:readonly string[]}|null>(null);
  const enteredRegularScope=useRef<string|null>(null);
  const regularEntryMode=!reels&&!savedOnly&&!exploring&&!linkedId&&params.compose!=="1"&&Platform.OS!=="web";
  const stopEntry=useCallback(()=>{entryBudget.close();setInitialEntry(null);},[entryBudget]);
  useLayoutEffect(()=>{
    if(reduced||!regularEntryMode||(enteredRegularScope.current!==null&&(!focused||!canRead||enteredRegularScope.current!==scope))){
      stopEntry();return;
    }
    if(focused&&canRead){
      enteredRegularScope.current=scope;
      entryBudget.arm(scope);
    }
  },[canRead,entryBudget,focused,reduced,regularEntryMode,scope,stopEntry]);
  const claimEntry=useCallback((current:string,id:string)=>entryBudget.claim(current,id,Date.now()),[entryBudget]);
  const viewer = useRef({ uid, canRead, scope, focused });
  useLayoutEffect(() => { viewer.current = { uid, canRead, scope, focused }; }, [uid, canRead, scope, focused]);
  const [storyOwner, setStoryOwner] = useState<string | null>(null);
  const [initialStoryId,setInitialStoryId]=useState<string|undefined>(undefined);
  const [storyRailRevision,setStoryRailRevision]=useState(0);
  const storyEntry=useRef<string|null>(null);
  useFocusEffect(refreshOnFocus);
  const [rawRows, setRows] = useState<{ scope: string; posts: FeedPost[] }>({ scope: "", posts: [] });
  const [confirmedDeletions,setConfirmedDeletions]=useState<ConfirmedFeedDeletions>(()=>new Map());
  // Every presentation path consumes the filtered snapshot, even if a
  // pre-deletion page, saved lookup or camera receipt finishes afterward.
  const rows=useMemo(()=>{
    const posts=withoutConfirmedFeedDeletions(rawRows.posts,confirmedDeletions,uid);
    return posts===rawRows.posts?rawRows:{scope:rawRows.scope,posts};
  },[rawRows,confirmedDeletions,uid]);
  const arrivalSelection=useRef<{scope:string;known:Set<string>}|null>(null);
  const arrivalMotion=useRef<ReturnType<typeof createFeedEntryBudget>|null>(null);
  const [arrivalMotionRows,setArrivalMotionRows]=useState<{scope:string;ids:readonly string[]}|null>(null);
  const claimArrival=useCallback((current:string,id:string)=>Boolean(arrivalMotion.current?.claim(current,id,Date.now())),[]);
  const [arrivalHead, setArrivalHead] = useState<{scope:string; linkedId:string|undefined; posts:FeedPost[]}|null>(null);
  const [next, setNext] = useState<FeedCursor | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refreshRequest = useRef<number | null>(null);
  const generation = useRef(0);
  const pagination=useRef<{scope:string;key:string;request:number}|null>(null);
  const armedLookahead=useRef<{scope:string;generation:number;attemptedCursor:string|null}|null>(null);
  const lastLookahead=useRef<{scope:string;key:string}|null>(null);
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState(false);
  const checkStore = useMemo(() => createFeedCheckStore(), [scope,canRead]);
  const [saved, setSaved] = useState<Record<string, boolean | undefined>>({});
  const requests = useRef(new Set<string>());
  const [pendingByCaller, setPending] = useState<Record<string, boolean>>({});
  const pending: Record<string, boolean> = Object.fromEntries(Object.entries(pendingByCaller).filter(([requestKey])=>requestKey.startsWith(`${uid}:`)).map(([requestKey,value])=>[requestKey.slice(String(uid).length+1),value]));
  const [draft, setDraft] = useNativeDraft(`feed:post:${uid ?? ""}`, uid);
  const [locationDraft,setLocationDraft]=useState({owner:"",text:"",open:false});
  const location=locationDraft.owner===uid?locationDraft.text:"";
  const draftSnapshot = useRef({ draft, location });
  useLayoutEffect(() => { draftSnapshot.current = { draft, location }; }, [draft, location]);
  function closePublishedComposer(text:string, postedLocation:string) {
    if (viewer.current.scope !== scope || !viewer.current.canRead || draftSnapshot.current.draft !== text || draftSnapshot.current.location !== postedLocation) return;
    Keyboard.dismiss(); setComposerExpanded(false); setMediaMode(false);
  }
  const [poll, setPoll] = useState({ owner: "", enabled: false, options: ["", ""] });
  const pollEnabled = poll.owner === uid && poll.enabled;
  const pollOptions = poll.owner === uid ? poll.options : ["", ""];
  const reservedText = useRef<ReservedTextDraft|null>(null);
  const textSnapshot = useRef<TextPublicationDraft>({owner:uid,text:draft,location,pollEnabled,pollOptions,mediaMode});
  useLayoutEffect(()=>{
    textSnapshot.current={owner:uid,text:draft,location,pollEnabled,pollOptions,mediaMode};
    if(reservedText.current?.owner!==uid)reservedText.current=null;
  },[uid,draft,location,pollEnabled,pollOptions,mediaMode]);
  let pollValid = !pollEnabled;
  if (pollEnabled) { try { validatedPollOptions(pollOptions); pollValid = true; } catch { /* Keep the draft editable until valid. */ } }
  useEffect(() => {
    if (params.compose !== "1" || !focused || accountLoading) return;
    router.setParams({compose: ""});
    if (!uid || !canRead || !canWrite) return;
    setFollowingOwner(null);
    setReels(false);
    setSavedMode({owner:uid,enabled:false});
    setExplore(current=>({...current,owner:uid,active:false}));
    setMediaMode(false);
    // Creator Studio opens a normal text post; keep saved text/options but do
    // not retain a previous incomplete poll as an invisible Publish blocker.
    setPoll(current=>({owner:uid,enabled:false,options:current.owner===uid?current.options:["",""]}));
    setComposerExpanded(true);
  }, [params.compose, focused, accountLoading, uid, canRead, canWrite, router]);
  const [outboundComments,setOutboundComments]=useState<Record<string,{id:symbol;scope:string;body:string}>>({});
  const commentDraftOwner=uid&&account?.features.canReadHoopFeed&&account.features.canWriteHoopFeed?uid:"";
  const {drafts,update:setDrafts,retry:retryDraftStorage,status:draftStorageStatus}=useCommentDrafts(commentDraftOwner);
  useEffect(()=>{
    if(!commentDraftOwner||drafts.owner!==commentDraftOwner||!drafts.entries.size)return;
    const expiry=Math.min(...Array.from(drafts.entries.values(),entry=>entry.expiresAt));
    let timer:ReturnType<typeof setTimeout>;
    const schedule=()=>{
      timer=setTimeout(()=>{
        const timestamp=Date.now();
        if(timestamp<expiry){schedule();return;}
        setDrafts(current=>current.owner===commentDraftOwner?pruneCommentDrafts(current,commentDraftOwner,timestamp):current);
      },commentDraftExpiryDelay(expiry,Date.now()));
    };
    schedule();
    return ()=>clearTimeout(timer);
  },[commentDraftOwner,drafts,setDrafts]);
  const [comments, setComments] = useState<{ owner: string; values: Record<string, CommentPage> }>({ owner: "", values: {} });
  const [reply, setReply] = useState<{ owner: string; postId: string; id: string; selectedId: string; name: string } | null>(null);
  const [autoOpened, setAutoOpened] = useState<string | undefined>(undefined);
  const [commentPanel, setCommentPanel] = useState<{scope:string;postId:string;post?:FeedPost;grant?:CuratedCommentGrant;expandedReplies?:ReadonlyMap<string,boolean>}|null>(null);
  const curatedGrantRef=useRef<CuratedCommentGrant|null>(null);

  const commentEpoch = useRef(0);
  const commentRequests = useRef(new Map<string, {offset:number}>());
  const autoCommentPages = useRef(new WeakSet<CommentPage>());
  useLayoutEffect(() => {
    commentEpoch.current++; commentRequests.current.clear();curatedGrantRef.current=null;
    setOutboundComments({});
    setComments({owner:"",values:{}}); setCommentPanel(null); setAutoOpened(undefined);
    return () => { commentEpoch.current++; commentRequests.current.clear(); };
  }, [uid, canRead, scope, policyFocused]);
  const [visible, setVisible] = useState<{scope:string;ids:Set<string>}>({scope:"",ids:new Set()});
  const [hiddenReels, setHiddenReels] = useState<{ owner: string; ids: string[] }>({ owner: "", ids: [] });
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    void AsyncStorage.getItem(`hoopcheck:reels:hidden:${uid}`).then(raw => {
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (alive) setHiddenReels({ owner: uid, ids: Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string" && isFeedId(id)).slice(-500) : [] });
    }).catch(() => { if (alive) setHiddenReels({ owner: uid, ids: [] }); });
    return () => { alive = false; };
  }, [uid]);
  const [mutedCreators, setMutedCreators] = useState<{ owner: string; ids: string[] }>({ owner: "", ids: [] });
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    void AsyncStorage.getItem(`hoopcheck:reels:muted-creators:${uid}`).then(raw => {
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (alive) setMutedCreators({ owner: uid, ids: Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string" && isFeedId(id)).slice(-500) : [] });
    }).catch(() => { if (alive) setMutedCreators({ owner: uid, ids: [] }); });
    return () => { alive = false; };
  }, [uid]);
  // Use the owner-scoped shared account block list; fail closed if unavailable.
  const [blockedCreators, setBlockedCreators] = useState<FeedBlockState>(unverifiedBlocks);
  useLayoutEffect(() => {
    if (!uid || !canRead) setBlockedCreators(unverifiedBlocks);
    else if (!policyFocused) setBlockedCreators(previous=>previous.owner===uid&&previous.ready ? {...previous,ready:false} : previous);
  }, [uid,canRead,policyFocused]);
  useEffect(() => {
    if (!uid || !canRead || !policyFocused) return;
    let alive = true;
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 12000);
    setBlockedCreators(previous=>previous.owner===uid ? {...previous,ready:false,failed:false} : {...unverifiedBlocks,owner:uid});
    async function loadBlocks() {
      try {
        const unavailable = "Block list unavailable";
        const { data: session, error: sessionError } = await awaitAbortable(() => supabase.auth.getSession(), controller.signal, unavailable);
        if (sessionError || !session.session || session.session.user.id !== uid || !uid || !alive || controller.signal.aborted) throw new Error("Verify your account");
        const accessToken = session.session.access_token;
        const { data, error } = await awaitAbortable(() => supabase.from("user_blocks").select("blocked_id").eq("blocker_id", uid).limit(501)
          .setHeader("Authorization", `Bearer ${accessToken}`).abortSignal(controller.signal), controller.signal, unavailable);
        if (error || !Array.isArray(data) || data.length > 500 || data.some(row => !isFeedId(row.blocked_id))) throw new Error(unavailable);
        const latest = await awaitAbortable(() => supabase.auth.getSession(), controller.signal, unavailable);
        if (latest.error || latest.data.session?.user.id !== uid || latest.data.session?.access_token !== accessToken) throw new Error("Session changed");
        if (alive && !controller.signal.aborted && viewer.current.uid === uid && viewer.current.canRead) setBlockedCreators({ owner: uid!, ids: data.map(row => row.blocked_id), ready: true, failed: false, version:blocksVersion });
        else if (alive && viewer.current.uid === uid) setBlockedCreators({ owner: uid!, ids: [], ready: true, failed: true, version:blocksVersion });
      } catch { if (alive && viewer.current.uid === uid) setBlockedCreators({ owner: uid!, ids: [], ready: true, failed: true, version:blocksVersion }); }
      finally { clearTimeout(deadline); }
    }
    void loadBlocks();
    return () => { alive = false; clearTimeout(deadline); controller.abort(); };
  }, [uid, canRead, policyFocused, blocksVersion]);
  const viewability = useMemo(() => ({ itemVisiblePercentThreshold:30 }), []);
  const viewChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken<FeedPost>[] }) => {
    if(viewer.current.scope!==scope||!viewer.current.canRead)return;
    const ids=viewableItems.filter(item=>item.isViewable).map(item=>item.item.id);
    if(viewer.current.focused){
      const first=entryBudget.offer(scope,ids,Date.now());
      if(first.length)setInitialEntry({scope,ids:first});
    }
    setVisible(previous=>previous.scope===scope&&previous.ids.size===ids.length&&ids.every(id=>previous.ids.has(id))?previous:{scope,ids:new Set(ids)});
  }, [scope,entryBudget]);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!focused||!canRead||reels) return;
    setNow(Date.now());
    const timer=setInterval(()=>setNow(Date.now()),15_000);
    return ()=>clearInterval(timer);
  },[focused,canRead,reels]);
  const load = useCallback(async (cursor?: FeedCursor) => {
    // The legacy storage-video list is not an approved HoopReels streaming source.
    // Keep this mode fail-closed until the provider-backed viewer is integrated.
    if (!uid || !canRead || reels || (focusedPost && cursor)) return;
    const cursorKey=cursor?feedLookaheadCursor(cursor):null;
    if(cursorKey&&pagination.current?.scope===scope&&pagination.current.key===cursorKey)return;
    if(!cursorKey){
      pagination.current=null;
      armedLookahead.current=null;
      lastLookahead.current=null;
    }
    const current = ++generation.current;
    if(cursorKey)pagination.current={scope,key:cursorKey,request:current};
    setLoading(true); setLoadError(false);
    try {
      const [page, shared] = await Promise.all([focusedPost ? Promise.resolve({posts:[] as FeedPost[],next:null}) : savedOnly ? readSavedFeedPage(supabase, uid, cursor) : exploring ? readExploreFeedPage(supabase,uid,exploreFilter,exploreSearch,exploreTarget,cursor) : following ? readFollowingFeedPage(supabase, uid, cursor) : readFeedPage(supabase, uid, cursor, reels), (focusedPost || !savedOnly && !exploring && !cursor) && linkedId ? readSharedFeedPost(supabase, uid, linkedId) : null]);
      const posts = shared && (!reels || shared.video_url) && !page.posts.some(post => post.id === shared.id) ? [shared, ...page.posts] : page.posts;
      if (current !== generation.current || viewer.current.scope !== scope || !viewer.current.canRead || (cursor && !viewer.current.focused)) return;
      if (!cursor && !savedOnly && !exploring && !following && !linkedId) {
        setArrivalHead({scope,linkedId,posts});
        const accepted=arrivalSelection.current;
        if(accepted?.scope===scope){
          arrivalSelection.current=null;
          if(viewer.current.focused){
            const budget=createFeedEntryBudget(); budget.arm(scope); arrivalMotion.current=budget;
            const ids=budget.offer(scope,posts.filter(post=>!accepted.known.has(post.id)).map(post=>post.id),Date.now());
            setArrivalMotionRows({scope,ids});
          }
        }
      }
      // Normal feed/explore posts are independently authorized. Do not wait
      // for optional engagement metadata to display them. Saved collections
      // still wait for verified saved state, and block filtering remains intact.
      if (!savedOnly) {
        const incoming = new Set(posts.map(post => post.id));
        setSaved(previous => cursor ? Object.fromEntries(Object.entries(previous).filter(([id]) => !incoming.has(id))) : {});
        setRows(previous => ({ scope, posts: cursor && previous.scope === scope ? [...new Map([...previous.posts, ...posts].map(post => [post.id, post])).values()] : posts }));
      }
      if (posts.length === 0) {
        // Empty pages have no engagement to fetch. Keep the real keyset cursor:
        // a page can be empty after moderation or archiving yet have more rows.
        if (!cursor) {
          if (savedOnly) setRows({scope,posts:[]});
          setSaved({});
        }
        if (!savedOnly && !exploring && !cursor && linkedId && !shared) setMessage("The shared post is unavailable for this account.");
        setNext(page.next);
        return;
      }
      const checksRevision=checkStore.revision();
      const [checkResult, savedResult] = await Promise.allSettled([readWithDeadline(() => readFeedChecks(supabase, posts.map(post => post.id), uid)), readWithDeadline(() => readFeedSaved(supabase, uid, posts.map(post => post.id)))]);
      const activity = checkResult.status === "fulfilled" ? checkResult.value : [];
      const activityFailed = checkResult.status === "rejected";
      if (current !== generation.current || viewer.current.scope !== scope || !viewer.current.canRead || (cursor && !viewer.current.focused)) return;
      if (savedOnly) setRows(previous => ({ scope, posts: cursor && previous.scope === scope ? [...new Map([...previous.posts, ...posts].map(post => [post.id, post])).values()] : posts }));
      setNext(page.next);
      setSaved(previous => {
        const result: Record<string, boolean | undefined> = cursor ? { ...previous } : {};
        for (const post of posts) result[post.id] = savedResult.status === "fulfilled" ? savedResult.value.includes(post.id) : undefined;
        return result;
      });
      const ids = new Set(posts.map(post => post.id));
      for (const item of activity) {
        const count = Number(item.checks_count);
        if (ids.has(item.post_id) && Number.isSafeInteger(count) && count >= 0)
          checkStore.seed(item.post_id, { count, mine: item.checked_by_me === true }, checksRevision);
      }
      if (activityFailed) setMessage("Posts loaded. Check totals could not be verified.");
      else if (!savedOnly && !exploring && !cursor && linkedId && !shared) setMessage("The shared post is unavailable for this account.");
    } catch {
      if (current === generation.current && viewer.current.scope === scope) {
        if (following) { setRows({scope,posts:[]}); setNext(null); }
        setLoadError(true);
      }
    }
    finally { if(pagination.current?.request===current)pagination.current=null; if (current === generation.current) setLoading(false); }
  }, [uid, canRead, reels, linkedId, scope, savedOnly, exploring, following, exploreFilter, exploreSearch, exploreTarget,checkStore,focusedPost]);
  useEffect(() => {
    refreshRequest.current = null;
    setRefreshing(false);
    setArrivalHead(null);
    arrivalSelection.current=null; arrivalMotion.current?.close(); setArrivalMotionRows(null);
    setRows({ scope, posts: [] }); setNext(null); setSaved({}); setCommentPanel(null); setMessage("");
    if (canRead && !reels) void load(); else setLoading(false);
    // This is an async request generation counter, not a mounted node reference.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { generation.current++; };
  }, [canRead, load, scope, reels]);
  // Re-read follows after navigating back or resuming the app; no polling and
  // no second request on initial tab selection. The old owner/scope is fenced.
  const cameraReturn = useRef(false);
  const followingFocus = useRef<{scope:string;focused:boolean}|null>(null);
  useEffect(() => {
    const previous = followingFocus.current;
    followingFocus.current = canRead ? {scope,focused:policyFocused} : null;
    if (!canRead || (previous && previous.scope!==scope)) cameraReturn.current=false;
    if (policyFocused && previous?.scope === scope && !previous.focused) {
      if (following && canRead && !cameraReturn.current) void load();
      cameraReturn.current = false;
    }
  }, [following,canRead,policyFocused,scope,load]);
  async function refreshFeed(fromPull = false) {
    if (refreshRequest.current !== null) return;
    if (fromPull) haptic("refresh");
    setBlocksVersion(version => version + 1);
    setRefreshing(true);
    const completion = load();
    const requestGeneration = generation.current;
    refreshRequest.current = requestGeneration;
    try { await completion; }
    finally {
      if (refreshRequest.current === requestGeneration) {
        refreshRequest.current = null;
        setRefreshing(false);
      }
    }
  }
  async function token() {
    await requireOnline();
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session || data.session.user.id !== uid || viewer.current.uid !== uid || !viewer.current.canRead) throw new Error("Sign in again before continuing.");
    return data.session.access_token;
  }
  const submitCheck = useCallback((postId:string, intent:"toggle"|"add" = "toggle") => {
    const current=()=>viewer.current.scope===scope && viewer.current.uid===uid && viewer.current.canRead;
    if(!uid||!canWrite||!current()||!viewer.current.focused)return;
    const attempt=checkStore.start(postId,intent);
    if(!attempt)return;
    void (async()=>{
      try {
        await requireOnline();
        if(!current())return;
        const rows=await toggleFeedCheck(supabase,uid,postId,attempt.previous.mine);
        const row=rows.find(value=>value.post_id===postId);
        if(!row||!Number.isSafeInteger(Number(row.checks_count))||Number(row.checks_count)<0)throw new Error("Missing Check confirmation");
        if(current())checkStore.settle(attempt,{count:Number(row.checks_count),mine:row.checked_by_me===true});
      } catch {
        if(!current())return;
        checkStore.settle(attempt,undefined,"Check couldn’t be confirmed. Refresh to verify.");
        // A lost acknowledgment can follow a committed write. Reconcile before
        // accepting any later retry; never issue a compensating write.
        const revision=checkStore.revision();
        try {
          const [actual]=await readWithDeadline(()=>readFeedChecks(supabase,[postId],uid));
          if(current()&&actual?.post_id===postId)checkStore.seed(postId,{count:Number(actual.checks_count),mine:actual.checked_by_me},revision);
        } catch { /* Preserve the rolled-back view and recovery notice. */ }
      }
    })();
  },[canWrite,checkStore,scope,uid]);
  async function action(key: string, task: () => Promise<void>) {
    if (!uid || viewer.current.scope !== scope || !viewer.current.canRead) return;
    const requestKey = `${uid}:${key}`;
    if (requests.current.has(requestKey)) return;
    requests.current.add(requestKey); setPending(value => ({ ...value, [requestKey]: true })); setMessage("");
    try { await task(); }
    catch (failure) { if (viewer.current.scope === scope && viewer.current.canRead) setMessage(failure instanceof Error ? failure.message : "The action could not be confirmed. Try again."); }
    finally { requests.current.delete(requestKey); setPending(value => { const next = {...value}; delete next[requestKey]; return next; }); }
  }
  async function publish() {
    if (!canWrite || publicationBlocked || pending["publication-recovery"] || !draft.trim() || !pollValid) return;
    const text = draft;
    await action("post", async () => {
      if(!uid)throw Error("Sign in required.");
      // Verify the current session before reserving a receipt. A failed local
      // session check has not sent a post and must not create a pending one.
      const authorization = await token();
      if (viewer.current.uid !== uid || viewer.current.scope !== scope || !viewer.current.canRead || !viewer.current.focused) return;
      const submitted:TextPublicationDraft={owner:uid,text,location,pollEnabled,pollOptions:[...pollOptions],mediaMode:false};
      await sendWithPublicationReceipt(uid,async publicationId=>{
        if (pollEnabled) await publishFeedPoll(origin, authorization, text, pollOptions, firstPartyTextFormFetch, location,publicationId);
        else await moderateFeedText(origin, authorization, "post", text, undefined, firstPartyTextFormFetch, undefined, location,publicationId);
      }, id=>{if(viewer.current.uid===uid)reservedText.current={...submitted,id};});
      if(reservedText.current?.owner===uid)reservedText.current=null;
      closePublishedComposer(text, location);
      setDraft(current => current === text ? "" : current);
      setPoll(current => current.owner === uid ? { owner: uid!, enabled: false, options: ["", ""] } : current);
      setLocationDraft(current=>current.owner===uid&&current.text===location?{owner:uid!,text:"",open:false}:current);
      if (viewer.current.scope === scope && viewer.current.canRead) { if (viewer.current.focused) haptic("publication"); setMessage(reelEditorText(language,"publishedSafety")); void load(); }
    });
  }
  async function recoverPublication(cancelMissing=false){
    if(!uid||!canWrite)return;
    await action("publication-recovery",async()=>{
      const receipt=await recoverNativePublicationDetails(origin,uid,await token(),cancelMissing);
      if(viewer.current.uid!==uid)return;
      const state=receipt?.state??null;
      const reserved=reservedText.current;
      if(receipt&&reserved&&reserved.owner===uid&&reserved.id===receipt.publicationId&&state!=="missing"){
        if(matchesRecoveredTextDraft(reserved,textSnapshot.current,receipt)&&viewer.current.scope===scope&&viewer.current.canRead){
          closePublishedComposer(reserved.text,reserved.location);
          setDraft(current=>current===reserved.text?"":current);
          setLocationDraft(current=>current.owner===uid&&current.text===reserved.location?{owner:uid,text:"",open:false}:current);
          setPoll(current=>current.owner===uid?{owner:uid,enabled:false,options:["",""]}:current);
        }
        reservedText.current=null;
      }
      setMessage(feedRecoveryStatus(language,state));
      if(state==="published")void load();
    });
  }
  // Reconcile a known pending receipt once when opening a text composer.
  // Never cancel it automatically and never bypass the journal on failure.
  useEffect(()=>{
    if(claimAutomaticRecovery(uid,focused&&canWrite&&composerExpanded&&!mediaMode,journalState,Boolean(pending.post||pending["publication-recovery"])))void recoverPublication(false);
  },[claimAutomaticRecovery,uid,focused,canWrite,composerExpanded,mediaMode,journalState,pending.post,pending["publication-recovery"]]);
  const commentAttachmentsEnabled=process.env.EXPO_PUBLIC_HOOPFEED_COMMENT_ATTACHMENTS_ENABLED==="true";
  const commentActionsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_COMMENT_ACTIONS==="true";
  const sharedComment=commentActionsEnabled&&typeof params.comment==="string"&&isFeedId(params.comment)?params.comment.toLowerCase():undefined;

  const [sharedCommentNotice,setSharedCommentNotice]=useState("");
  const blocksVerified = focused && blockedCreators.owner === uid && blockedCreators.ready && !blockedCreators.failed && blockedCreators.version===blocksVersion;
  const destinationAccess:DestinationAccess={
    active:focused&&canRead,canWriteFeed:canWrite,canWriteStory:blocksVerified,storyEnabled:photoStoriesEnabled,
    reelViewerEnabled:nativeCuratedReelsEnabled,reelSubmissionsEnabled:nativeReelSubmissionsEnabled,player:account?.user.accountType==="player",
  };
  const closePostTarget=useCallback(()=>{postTargetRef.current=null;setPostTarget(null);},[]);
  useEffect(()=>{if(!focused||!canRead||!canWrite||postTargetRef.current?.scope!==scope)closePostTarget();},[focused,canRead,canWrite,scope,closePostTarget]);
  function openFeedComposer(media:boolean){
    setMessage("");setComposerExpanded(true);setMediaMode(media);
    if(media)setPoll(current=>({...current,owner:uid!,enabled:false}));
  }
  function openPostTarget(media:boolean){
    if(!focused||!canRead||!canWrite||!uid)return;
    if(Platform.OS==="web"){openFeedComposer(media);return;}
    const request={scope,media};postTargetRef.current=request;setPostTarget(request);
  }
  function choosePostTarget(destination:PostDestination){
    const request=postTargetRef.current;
    if(!request||request.scope!==scope||!uid||viewer.current.scope!==scope||!viewer.current.canRead||
      !viewer.current.focused||postDestinationState(destination,destinationAccess)!=="ready")return;
    closePostTarget();
    if(destination==="feed"){openFeedComposer(request.media);return;}
    if(destination==="story"){
      if(Platform.OS==="web"){setInitialStoryId(undefined);setStoryOwner(uid);return;}
      cameraReturn.current=true;
      router.push({pathname:"/account/highlight-camera",params:{capture:"1",fromFeed:"1",story:"1"}});
      return;
    }
    router.push("/account/creator-studio");
  }

  async function shareComment(post:string,id:string){
    const url=feedCommentUrl(post,id);
    if(!url||viewer.current.scope!==scope||!viewer.current.canRead||!viewer.current.focused)return;
    try{await Share.share({message:url});}catch{setSharedCommentNotice("Could not share the comment link.");}
  }
  const loadComments = useCallback(async (postId: string, offset = 0) => {
    const grant=reels?curatedGrantRef.current:null;
    const selected=()=>!reels||Boolean(grant&&grant.owner===uid&&grant.postId===postId&&curatedGrantRef.current===grant&&grant.current());
    if (!uid || !canRead || !focused || !selected() || commentRequests.current.has(postId)) return;
    const owner = uid;

    const epoch = commentEpoch.current;
    const requestId = {offset};
    commentRequests.current.set(postId, requestId);
    const isCurrent = () => commentEpoch.current === epoch && commentRequests.current.get(postId) === requestId && viewer.current.uid === owner && viewer.current.scope === scope && viewer.current.canRead && viewer.current.focused && selected();
    setComments(previous => ({ owner, values: { ...(previous.owner === owner ? previous.values : {}), [postId]: { rows: previous.owner === owner ? previous.values[postId]?.rows ?? [] : [], more: previous.owner === owner ? previous.values[postId]?.more ?? false : false, offset: previous.owner === owner ? previous.values[postId]?.offset ?? 0 : 0, loading: true, error: "" } } }));
    try {
      const page = await readFeedComments(supabase, postId, offset, owner,grant?selected:undefined);
      let completeSnapshot=!offset&&!page.more;
      if(!offset&&postId===linkedId&&sharedComment){
        const found=page.comments.find(row=>row.id===sharedComment)??await readExactFeedComment(supabase,owner,postId,sharedComment);
        if(!isCurrent())return;
        if(found){
          if(!page.comments.some(row=>row.id===found.id))completeSnapshot=false;
          page.comments=[found,...page.comments.filter(row=>row.id!==found.id)];
        }
        else setSharedCommentNotice("This comment is unavailable for your account.");
      }
      if (!isCurrent()) return;
      setComments(previous => ({ owner, values: { ...(previous.owner === owner ? previous.values : {}), [postId]: { rows: offset && previous.owner === owner ? [...new Map([...(previous.values[postId]?.rows ?? []), ...page.comments].map(row => [row.id, row])).values()].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)) : page.comments, more: page.more, offset, loading: false, error: "", completeSnapshot } } }));
    } catch { if (isCurrent()) setComments(previous => ({ owner, values: { ...(previous.owner === owner ? previous.values : {}), [postId]: { rows: previous.owner === owner ? previous.values[postId]?.rows ?? [] : [], more: previous.owner === owner ? previous.values[postId]?.more ?? false : false, offset: previous.owner === owner ? previous.values[postId]?.offset ?? 0 : 0, retryOffset:offset, loading: false, error: "Comments could not load. Tap Comments to retry." } } })); }
    finally { if(commentRequests.current.get(postId) === requestId) commentRequests.current.delete(postId); }
  }, [uid, canRead, focused, scope, linkedId, sharedComment,reels]);
  useEffect(() => {
    if (params.comments !== "1" || !linkedId || reels || !blocksVerified || autoOpened === linkedId || rows.scope !== scope
      || !rows.posts.some(post => post.id === linkedId && !blockedCreators.ids.includes(post.author_id) && (!post.expires_at || Date.parse(post.expires_at)>now))) return;
    setAutoOpened(linkedId); setCommentPanel({scope,postId:linkedId}); setSharedCommentNotice(""); void loadComments(linkedId);
  }, [params.comments, linkedId, reels, blocksVerified, autoOpened, rows, scope, blockedCreators.ids, now, loadComments]);
  useEffect(()=>{
    const entry=typeof params.stories==="string"?params.stories:"";
    if(!entry){storyEntry.current=null;return;}
    if(!photoStoriesEnabled||!uid||!canRead||!blocksVerified||linkedId||initialReels)return;
    const key=uid+":"+entry;if(storyEntry.current===key)return;storyEntry.current=key;
    setFollowingOwner(null);
    setReels(false);setSavedMode({owner:uid,enabled:false});setExplore({owner:uid,active:false,search:"",applied:"",filter:"all",target:"posts"});
    setInitialStoryId(isFeedId(entry)?entry:undefined);setStoryOwner(uid);
    router.setParams({stories:undefined});
  },[params.stories,uid,canRead,blocksVerified,linkedId,initialReels,router]);
  // Preserve the mounted list layout behind an opaque privacy cover during block revalidation.
  // Never reuse the prior list across owners, membership changes, or a failed block check.
  const preserveCoveredTimeline = canRead && !reels && !savedOnly && !exploring && !linkedId && !blocksVerified && blockedCreators.owner===uid && blockedCreators.version>=0 && !blockedCreators.failed && rows.scope===scope && rows.posts.length>0;
  const posts = canRead && blocksVerified && rows.scope === scope ? rows.posts.filter(post =>
    post.post_kind !== "story" &&
    (!post.expires_at || Date.parse(post.expires_at) > now) &&
    !blockedCreators.ids.includes(post.author_id) &&
    (!savedOnly || saved[post.id] === true) &&
    (!reels || (
      (hiddenReels.owner !== uid || !hiddenReels.ids.includes(post.id)) &&
      (mutedCreators.owner !== uid || !mutedCreators.ids.includes(post.author_id))
    )),
  ) : [];
  const arrivalBaseline=useMemo(()=>arrivalHead?.scope===scope && arrivalHead.linkedId===linkedId
    ? withoutConfirmedFeedDeletions(arrivalHead.posts,confirmedDeletions,uid).filter(post=>post.post_kind!=="story"&&!blockedCreators.ids.includes(post.author_id)) : undefined,
  [arrivalHead,scope,linkedId,blockedCreators.ids,confirmedDeletions,uid]);
  const newPosts=useFeedArrival(uid,scope,canRead&&blocksVerified&&!reels&&!exploring&&!savedOnly&&!following&&!linkedId,arrivalBaseline,blockedCreators.ids);
  const feedList=useRef<import("@shopify/flash-list").FlashListRef<FeedPost>>(null);
  const [retap]=useState(createFeedTabRetap);
  const feedRetapAction=useRef<()=>boolean>(()=>false);
  const canRetap=Platform.OS!=="web"&&Boolean(uid&&focused&&canRead&&blocksVerified&&!reels&&!linkedId&&!composerExpanded&&!mediaMode&&storyOwner!==uid);
  useLayoutEffect(()=>{
    if(!canRetap)retap.clear();
    feedRetapAction.current=()=>{
      const list=feedList.current;
      if(!canRetap||!list||viewer.current.uid!==uid||viewer.current.scope!==scope||!viewer.current.canRead||!viewer.current.focused)return false;
      const intent=retap.press(scope,list.getAbsoluteLastScrollOffset());
      if(intent==="root"){
        if(router.canDismiss())router.dismissAll();
      }else list.scrollToOffset({offset:0,animated:!reduced});
      return true;
    };
  });
  useEffect(()=>{
    retap.clear();
    if(!uid||!focused||Platform.OS==="web")return;
    return feedDockRetap.register(uid,()=>feedRetapAction.current());
  },[focused,retap,scope,uid]);

  const displayPosts = focusedPost ? posts.filter(post=>post.id===linkedId) : exploring ? posts.filter(post => (exploreTarget !== "mine" || post.author_id === uid) && matchesFeedExplore(post, exploreFilter, exploreSearch, exploreTarget)) : posts;

  // Use the exact authorized tail instead of treating an empty list as read.
  const tailId=displayPosts[displayPosts.length-1]?.id;
  const canShowFeedNotices=focused&&canRead&&blocksVerified&&!reels&&!exploring&&!savedOnly&&!linkedId&&!composerExpanded&&postTarget?.scope!==scope&&params.compose!=="1";
  const feedEndEligible=canShowFeedNotices&&!newPosts&&!next&&!loading&&!refreshing&&!loadError&&rows.scope===scope;
  const [observedEnd,setObservedEnd]=useState<{scope:string;postId:string}|null>(null);
  useLayoutEffect(()=>{
    if(!focused||!canRead||!blocksVerified){
      setObservedEnd(previous=>previous===null?previous:null);
      return;
    }
    if(feedEndEligible)setObservedEnd(previous=>observeFeedEnd(previous,scope,tailId,visible));
  },[focused,canRead,blocksVerified,feedEndEligible,scope,tailId,visible]);
  const caughtUp=mayShowFeedEnd(observedEnd,scope,tailId,feedEndEligible);
  const menuPost=uid&&focused&&canRead&&blocksVerified&&!reels&&postMenu?.scope===scope?displayPosts.find(item=>item.id===postMenu.id):undefined;
  const noticeDockClearance=!edgeToEdge&&usesFloatingMainDock("/feed",Platform.OS)?mainDockScrollClearance+16:8;
  const visibleTimelineRows = preserveCoveredTimeline ? rows.posts.filter(post=>post.post_kind!=="story"&&(!post.expires_at||Date.parse(post.expires_at)>now)&&!blockedCreators.ids.includes(post.author_id)) : displayPosts;
  useEffect(()=>{
    if(!uid||!canRead||!blocksVerified||loading||rows.scope!==scope||reels||savedOnly||exploring||linkedId)return;
    const receipt=peekFeedCameraReceipt(uid);
    if(!receipt)return;
    let live=true;
    void readSharedFeedPost(supabase,uid,receipt.postId).then(post=>{
      if(!live||viewer.current.uid!==uid||viewer.current.scope!==scope||!viewer.current.focused||!viewer.current.canRead)return;
      if(!acknowledgeFeedCameraReceipt(receipt))return;
      if(post?.author_id===uid && post.post_kind!=="story" && !blockedCreators.ids.includes(post.author_id)){
        setRows(previous=>previous.scope!==scope||previous.posts.some(row=>row.id===post.id) ? previous : {scope,posts:[post,...previous.posts]});
        const revision=checkStore.revision();
        void readWithDeadline(()=>readFeedChecks(supabase,[post.id],uid)).then(([row])=>{
          if(!live||row?.post_id!==post.id||viewer.current.scope!==scope||!viewer.current.canRead)return;
          const count=Number(row.checks_count);
          if(Number.isSafeInteger(count)&&count>=0)checkStore.seed(post.id,{count,mine:row.checked_by_me===true},revision);
        }).catch(()=>{});
        void readWithDeadline(()=>readFeedSaved(supabase,uid,[post.id])).then(ids=>{
          if(live&&viewer.current.scope===scope&&viewer.current.canRead)setSaved(previous=>previous[post.id]===undefined?{...previous,[post.id]:ids.includes(post.id)}:previous);
        }).catch(()=>{});
      }
      setMessage(reelEditorText(language,"publishedSafety"));
    }).catch(()=>{/* Leave the exact receipt available for the next foreground attempt; never republish. */});
    return()=>{live=false;};
  },[uid,canRead,blocksVerified,loading,rows.scope,scope,reels,savedOnly,exploring,linkedId,blockedCreators.ids,language,checkStore]);
  // One native timeline decoder at a time. The existing post/blocks gate
  // supplies the authorized rows; never request an off-screen source.
  const activeFeedVideoId=activeTimelineVideo(displayPosts,visible.ids,Platform.OS!=="web"&&focused&&blocksVerified&&!reels&&commentPanel?.scope!==scope&&sharePanel?.scope!==scope&&visible.scope===scope);
  const grant=commentPanel?.grant;
  const readerCurrent=useCallback(()=>viewer.current.uid===uid&&viewer.current.scope===scope&&viewer.current.canRead&&viewer.current.focused&&
    (!reels||Boolean(grant&&grant.owner===uid&&curatedGrantRef.current===grant&&grant.current())),[uid,scope,reels,grant]);
  const commentPost=commentPanel?.scope===scope&&canRead&&blocksVerified&&readerCurrent()
    ?reels?(grant&&commentPanel.post?.id===grant.postId&&!blockedCreators.ids.includes(grant.authorId)?commentPanel.post:undefined)
      :displayPosts.find(post=>post.id===commentPanel.postId)
    :undefined;
  const checkPost=commentPost?.id;
  const checkRows=orderCommentThreads(checkPost&&comments.owner===uid?comments.values[checkPost]?.rows.filter(row=>!blockedCreators.ids.includes(row.author_id))??[]:[]);
  const commentMedia=useCommentAttachments(checkPost?scope+":"+checkPost:"",
    checkRows.map(row=>row.id),commentAttachmentsEnabled&&!reels&&focused&&Boolean(checkPost),async(mode,ids,signal)=>{
      if(!checkPost||signal.aborted)throw new Error();
      const bearer=await token();
      if(signal.aborted)throw new Error();
      const url=commentAttachmentUrl(origin,mode);
      const response=await attachmentFetch(url,{method:"POST",credentials:"omit",redirect:"error",signal,
        headers:{Authorization:"Bearer "+bearer,"Content-Type":"application/json","Cache-Control":"no-store"},
        body:JSON.stringify(mode==="presence"?{postId:checkPost,commentIds:ids}:{postId:checkPost,commentId:ids[0]})});
      if(signal.aborted||!sameAuthSessionToken(bearer,await token())||signal.aborted)throw new Error();
      return {response:response as unknown as Response,url,stillCurrent:async()=>!signal.aborted&&sameAuthSessionToken(bearer,await token())&&!signal.aborted};
    });
  const commentChecks=useCommentChecks(supabase,"hoopfeed",uid,checkPost,checkRows.map(row=>row.id),commentActionsEnabled&&Boolean(checkPost),false,undefined,readerCurrent);
  // A drag may warm exactly one regular feed page using the same authorized
  // query. No lookahead on mount, filters, saved, linked posts, or Reels.
  const lookaheadEligible=canRead&&blocksVerified&&!exploring&&!savedOnly&&!following&&!linkedId&&!reels;
  const warmedAvatarScope=useRef<string|null>(null);
  const avatarWarmList=lookaheadEligible && !loading
    ? JSON.stringify(visibleAvatarPrefetchUrls(displayPosts,process.env.EXPO_PUBLIC_SUPABASE_URL)) : "[]";
  useEffect(()=>{
    // Only after the ordinary Feed is authorized, visible, and filtered for blocks.
    // Never request signed post media or fetch a gated Feed from the Home route.
    if(avatarWarmList==="[]"||warmedAvatarScope.current===scope||viewer.current.scope!==scope||!viewer.current.focused||!viewer.current.canRead)return;
    warmedAvatarScope.current=scope;
    void ExpoImage.prefetch(JSON.parse(avatarWarmList) as string[],{cachePolicy:"memory-disk"}).catch(()=>{});
  },[avatarWarmList,scope]);
  const armLookahead=()=>{
    stopEntry();
    retap.clear();
    armedLookahead.current=lookaheadEligible?{scope,generation:generation.current,attemptedCursor:lastLookahead.current?.scope===scope?lastLookahead.current.key:null}:null;
  };
  const lookAhead=()=>{
    const eligible=lookaheadEligible&&viewer.current.scope===scope&&viewer.current.canRead;
    const key=consumeFeedLookahead(armedLookahead.current,{scope,generation:generation.current,eligible,cursor:next,rowCount:displayPosts.length,loading,error:loadError});
    if(!key||!next)return;
    armedLookahead.current=null;
    lastLookahead.current={scope,key};
    void load(next);
  };
  const pulseTopics = focused && canRead && blocksVerified && !exploring && !savedOnly && !reels ? loadedFeedTopics(displayPosts) : [];
  const listTopics = preserveCoveredTimeline ? loadedFeedTopics(visibleTimelineRows) : pulseTopics;
  const sharePost = uid && focused && canRead && blocksVerified && !reels && sharePanel?.scope === scope ? displayPosts.find(post => post.id === sharePanel.id) : undefined;
  const collaborationEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_COLLABORATIVE_POSTS_ENABLED==="true";
  const tagPost=tagPanel?.postId?displayPosts.find(post=>post.id===tagPanel.postId&&(post.author_id===uid||collaborationEnabled)&&post.expires_at===null&&!post.shared_post_id):undefined;
  const tagVisible=identityTagsEnabled && mentionLookupEnabled && Boolean(uid && focused && canRead && blocksVerified && !reels && tagPanel?.scope===scope && (!tagPanel.postId || tagPost));
  const tagAccess=useRef(false);
  useLayoutEffect(()=>{tagAccess.current=tagVisible;return()=>{tagAccess.current=false;};},[tagVisible]);
  useEffect(()=>setTagPanel(null),[scope,focused]);
  useEffect(()=>{
    if(params.tags!=="accepted"&&params.tags!=="requests"){tagEntryConsumed.current=false;return;}
    if(tagEntryConsumed.current||linkedId||initialReels||reels||!identityTagsEnabled||!mentionLookupEnabled||!uid||account?.user.accountType!=="player"||!focused||!canRead||!blocksVerified)return;
    tagEntryConsumed.current=true;
    setTagPanel({scope,initialTab:params.tags==="accepted"?"tagged":"requests"});
  },[params.tags,linkedId,initialReels,reels,uid,account?.user.accountType,focused,canRead,blocksVerified,scope]);
  const shareAccess = useRef<{scope:string;id:string}|null>(null);
  useLayoutEffect(() => { shareAccess.current = sharePost ? {scope,id:sharePost.id} : null; }, [scope, sharePost]);
  useEffect(() => { setSharePanel(null); setPostMenu(null); setCollections(null); setReceivedScope(null); }, [scope, focused]);
  useEffect(() => { if (sharePanel && !sharePost) setSharePanel(null); }, [sharePanel, sharePost]);
  async function hideCreator(authorId: string) {
    if (!uid || !reels || authorId === uid) return;
    const existing = mutedCreators.owner === uid ? mutedCreators.ids : [];
    const ids = [...new Set([...existing, authorId])].slice(-500);
    setMutedCreators({ owner: uid, ids });
    try { await AsyncStorage.setItem(`hoopcheck:reels:muted-creators:${uid}`, JSON.stringify(ids)); }
    catch { setMessage("This creator is hidden for this session. It could not be saved on this device."); }
  }
  async function blockAccount(authorId: string) {
    if (!uid || !canRead || !blocksVerified || !isFeedId(authorId) || authorId === uid) return;
    await action(`block:${authorId}`, async () => {
      const accessToken = await token();
      // user_blocks intentionally grants INSERT + owner SELECT, not UPDATE.
      // An upsert requires UPDATE and would fail under the production RLS boundary.
      const { error } = await supabase.from("user_blocks").insert({ blocker_id: uid, blocked_id: authorId }).setHeader("Authorization", `Bearer ${accessToken}`);
      if (error) {
        if (error.code !== "23505") throw new Error("Could not block this account. Try again.");
        // Repeated taps are idempotent only if an owner-scoped read proves the row exists.
        const { data: existing, error: verifyError } = await supabase.from("user_blocks")
          .select("blocked_id").eq("blocker_id", uid).eq("blocked_id", authorId).setHeader("Authorization", `Bearer ${accessToken}`).maybeSingle();
        if (verifyError || existing?.blocked_id !== authorId) throw new Error("Could not confirm this account is blocked. Try again.");
      }
      if (viewer.current.uid !== uid || !viewer.current.canRead) return;
      setBlockedCreators(current => ({ owner: uid, ids: [...new Set([...(current.owner === uid ? current.ids : []), authorId])], ready: true, failed: false, version:current.version }));
      setBlocksVersion(version => version + 1);
      setMessage("Creator added to your HoopCheck blocked accounts.");
    });
  }
  async function hideReel(postId: string) {
    if (!uid || !reels) return;
    const existing = hiddenReels.owner === uid ? hiddenReels.ids : [];
    const nextIds = [...new Set([...existing, postId])].slice(-500);
    setHiddenReels({ owner: uid, ids: nextIds });
    try { await AsyncStorage.setItem(`hoopcheck:reels:hidden:${uid}`, JSON.stringify(nextIds)); }
    catch { setMessage("Video hidden for this session. It could not be saved to your device."); }
  }
  async function verifiedCuratedDiscussion(owner:string,reelGrant:CuratedCommentGrant){
    if(!readerCurrent()||curatedGrantRef.current!==reelGrant)return false;
    const confirmed=await readSharedFeedPost(supabase,owner,reelGrant.postId,new Date(),reelGrant.signal);
    return readerCurrent()&&confirmed?.id===reelGrant.postId&&confirmed.author_id===reelGrant.authorId&&
      confirmed.expires_at===null&&confirmed.post_kind!=="story";
  }
  function confirmDelete(post: FeedPost) {
    if (!uid || post.author_id !== uid) return;
    if(deletionLock.current)return;
    setDeleteIntent({scope,postId:post.id});
  }
  async function commitDeletion() {
    const intent=deleteIntent;
    const current=()=>readerCurrent()&&(!reels||Boolean(intent?.commentId&&grant?.postId===intent.postId));
    if(!uid||!intent||intent.scope!==scope||!current()||deletionLock.current)return;
    const {postId,commentId}=intent;
    if(commentId && (comments.owner!==uid||!comments.values[postId]?.rows.some(row=>row.id===commentId&&row.author_id===uid)))return;
    deletionLock.current=true;setDeleting(true);
    try {
      await token();
      if(!current()||(reels&&grant&&!await verifiedCuratedDiscussion(uid,grant)))return;
      if(commentId) await deleteOwnedFeedComment(supabase,uid,postId,commentId,reels?current:undefined);
      else {
        await deleteOwnedFeedPost(supabase,uid,postId);
        // Record only an exact server-confirmed post deletion. A successful
        // response can arrive after changing tabs or losing focus; the fence
        // is scoped to the initiating owner, not that old screen scope.
        setConfirmedDeletions(previous=>rememberConfirmedFeedDeletion(previous,uid,postId));
      }
      if(!current())return;
      if(commentId){
        commentRequests.current.delete(postId);
        setComments(previous=>{
          const page=previous.values[postId];
          return previous.owner===uid&&page?{owner:uid,values:{...previous.values,[postId]:{...page,completeSnapshot:false,loading:false,rows:page.rows.filter(row=>row.id!==commentId).map(row=>row.parent_id===commentId?{...row,parent_id:null}:row)}}}:previous;
        });
        setReply(previous=>previous?.owner===uid&&previous.id===commentId?null:previous);
        void loadComments(postId,0);
      } else {
        setDrafts(previous=>changeCommentDraft(previous,uid,postId,Date.now(),()=>""));
        setRows(previous=>previous.scope===scope?{scope,posts:previous.posts.filter(item=>item.id!==postId)}:previous);
      }
      setMessage(contentDeletionText(language,"deleted"));
    } catch {
      if(current())setMessage(contentDeletionText(language,"unconfirmed"));
    } finally {deletionLock.current=false;setDeleting(false);setDeleteIntent(value=>value===intent?null:value);}
  }
  function openTopic(topic: string) {
    if (!uid || !focused || !blocksVerified || !viewer.current.canRead || viewer.current.uid !== uid || viewer.current.scope !== scope) return;
    const search = cleanExploreSearch(topic);
    if (search !== topic || !splitFeedTopics(search).some(part=>part.topic && part.text === search)) return;
    Keyboard.dismiss();
    setFollowingOwner(null);
    setReels(false);
    setSavedMode({owner:uid,enabled:false});
    setExploreToolsOpen(true);
    setExplore({owner:uid,active:true,search,applied:search,filter:"all",target:"posts"});
  }
  function openMention(mention:string) {
    if (!uid || !focused || !blocksVerified || !viewer.current.canRead || viewer.current.uid !== uid || viewer.current.scope !== scope || !canBrowsePlayers(account?.user.accountType)) return;
    if (!/^@[A-Za-z0-9_]{3,20}$/.test(mention)) return;
    Keyboard.dismiss();
    router.push({pathname:"/search",params:{q:mention}});
  }
  function socialText(body:string, parts=splitFeedSocialText(body)) {
    return parts.map((part,index)=>{
      if (part.kind === "topic") return <Text key={index} accessibilityRole="link" accessibilityLabel={`Explore ${part.text}`} onPress={()=>openTopic(part.text)} style={{color:theme.accentText,fontWeight:"600"}}>{part.text}</Text>;
      if (part.kind === "mention" && canBrowsePlayers(account?.user.accountType)) return <Text key={index} accessibilityRole="link" accessibilityLabel={`Search public players for ${part.text}`} onPress={()=>openMention(part.text)} style={{color:theme.accentText,fontWeight:"600"}}>{part.text}</Text>;
      return part.text;
    });
  }
  const showExplore=()=>{
    if(!uid)return;
    setFollowingOwner(null);
    setReels(false); setSavedMode({owner:uid,enabled:false});
    setExplore({owner:uid,active:true,search:"",applied:"",filter:"all",target:"posts"});
  };
  function exitReels(){
    curatedGrantRef.current=null;setCommentPanel(null);setDeleteIntent(null);
    if(requestedReel){router.replace({pathname:"/feed",params:{post:requestedReel}});return;}
    if(initialReels){
      if(router.canGoBack())router.back();
      else router.replace("/feed");
      return;
    }
    setReels(false);
  }
  const emptyState=blockedCreators.failed?"safety":rows.scope!==scope?"loading":loadError?"error":loading||!blocksVerified?"loading":linkedId&&focusedPost?"linked":next?"older":linkedId?"linked":savedOnly?"saved":exploring?"search":following?"following":"empty";
  const accessCopy=social(offline?"feedReconnect":!account?"feedUnverified":account.hasPaidMembership?"feedDisabled":"feedMembership");
  const textStyle = { color: theme.foreground };
  const linkStyle = { color: theme.accentText };
  const touch = { minHeight: 44, paddingHorizontal: 6, borderWidth: 0, borderRadius: 9, backgroundColor: "transparent", justifyContent: "center" as const };
  function openCommentThread(postId:string,cell:boolean) {
    if (!cell || !uid || !blocksVerified || viewer.current.scope!==scope || !viewer.current.canRead || !viewer.current.focused) return;
    if(Platform.OS!=="web")Keyboard.dismiss();
    haptic("tab");
    const now=Date.now();
    setDrafts(drafts=>drafts.owner===commentDraftOwner?pruneCommentDrafts(drafts,commentDraftOwner,now):drafts);
    setSharedCommentNotice("");
    setCommentPanel({scope,postId});
    void loadComments(postId);
  }
  const commentTitle=(page:CommentPage|undefined)=>{
    if(!blocksVerified||!page?.completeSnapshot||page.loading||page.error)return feedCopy("comments");
    const blocked=new Set(blockedCreators.ids);
    const count=page.rows.filter(row=>!blocked.has(row.author_id)).length;
    return `${formatNativeNumber(language,count)} ${language==="en"&&count===1?"comment":feedCopy("comments")}`;
  };
  function openCuratedComments(post:FeedPost,next:CuratedCommentGrant){
    if(!reels||!uid||!blocksVerified||!canRead||!focused||next.owner!==uid||next.postId!==post.id||next.authorId!==post.author_id||
      post.expires_at!==null||post.post_kind==="story"||blockedCreators.ids.includes(post.author_id)||
      viewer.current.uid!==uid||viewer.current.scope!==scope||!viewer.current.canRead||!viewer.current.focused||!next.current())return;
    curatedGrantRef.current=next;
    commentRequests.current.delete(post.id);
    // A new catalog grant must not reveal the previous thread snapshot.
    setComments(previous=>{
      if(previous.owner!==uid)return previous;
      const values={...previous.values};delete values[post.id];return {owner:uid,values};
    });
    setDeleteIntent(null);
    setSharedCommentNotice("");
    setCommentPanel({scope,postId:post.id,post,grant:next});
    void loadComments(post.id);
  }
  const post=commentPost;
  function closeCommentThread(){
    if(!post)return;
    if(grant&&curatedGrantRef.current===grant)curatedGrantRef.current=null;
    if(Platform.OS!=="web")Keyboard.dismiss();
    if(grant)setDeleteIntent(current=>current?.scope===scope&&current.postId===post.id?null:current);
    setCommentPanel(current=>current?.scope===scope&&current.postId===post.id&&current.grant===grant?null:current);
  }
  useEffect(()=>{
    if(!grant)return;
    const retire=()=>{
      if(curatedGrantRef.current!==grant)return;
      curatedGrantRef.current=null;
      setCommentPanel(current=>current?.grant===grant?null:current);
      setDeleteIntent(current=>current?.scope===scope&&current.postId===grant.postId?null:current);
    };
    if(grant.signal.aborted)retire();
    else grant.signal.addEventListener("abort",retire,{once:true});
    return ()=>grant.signal.removeEventListener("abort",retire);
  },[grant,scope]);
  const [sharedCommentHighlight,setSharedCommentHighlight]=useState<string|null>(null);
  const sharedCommentHighlightKey=uid&&comments.owner===uid&&linkedId&&sharedComment&&blocksVerified&&canRead&&post?.id===linkedId&&checkRows.some(row=>row.id===sharedComment)
    ?JSON.stringify([scope,linkedId,sharedComment]):null;
  useEffect(()=>{
    setSharedCommentHighlight(sharedCommentHighlightKey);
    if(!sharedCommentHighlightKey)return;
    const timer=setTimeout(()=>setSharedCommentHighlight(null),1800);
    return ()=>clearTimeout(timer);
  },[sharedCommentHighlightKey]);
  const replyContext=useRef({owner:uid,scope,postId:post?.id,canWrite,visible:checkRows});
  useLayoutEffect(()=>{
    replyContext.current={owner:uid,scope,postId:post?.id,canWrite,visible:checkRows};
  },[uid,scope,post?.id,canWrite,checkRows]);
  function selectCommentReply(comment:FeedComment){
    if(!uid||!post||!readerCurrent()||!allowReplyIntent(replyContext.current,viewer.current,{owner:uid,scope,postId:post.id,id:comment.id}))return;
    const root=oneLevelReplyRoot(replyContext.current.visible,comment.id);
    if(!root)return;
    setReply({owner:uid,postId:post.id,id:root.id,selectedId:comment.id,name:comment.profiles?.display_name||"HoopCheck member"});
  }
    const page=post&&comments.owner===uid?comments.values[post.id]:undefined;
    const activeReply=post&&reply&&reply.owner===uid&&reply.postId===post.id?reply:null;
    const replyTarget=activeReply&&oneLevelReplyRoot(checkRows,activeReply.selectedId)?.id===activeReply.id?activeReply:null;
    const draftEntry=post&&canWrite&&drafts.owner===uid?drafts.entries.get(post.id):undefined;
    const commentDraft=draftEntry?.text??"";
    const draftLimitReached=!draftEntry&&drafts.entries.size>=COMMENT_DRAFT_LIMIT;
    const commentDraftWritable=canWrite&&!draftLimitReached&&(draftStorageStatus==="ready"||draftStorageStatus==="write-error");
  const editDraft=useCallback((postId:string,time:number,change:(text:string)=>string)=>{
    if(!uid||!commentDraftWritable||!viewer.current.focused||!viewer.current.canRead||viewer.current.uid!==uid||viewer.current.scope!==scope)return;
    setDrafts(previous=>changeCommentDraft(previous,uid,postId,time,change));
  },[uid,commentDraftWritable,scope,setDrafts]);
  function sendTextComment() {
    // If an in-progress reply loses access, do not publish it as a top-level comment.
    if(!post||!uid||!canWrite||!readerCurrent()||(reply?.postId===post.id&&reply.owner===uid&&!replyTarget)||!draftEntry||isExpiredCommentDraft(draftEntry)||!commentDraft.trim()||isLegacyGifOnlyReply(commentDraft)||!viewer.current.focused||!viewer.current.canRead||viewer.current.scope!==scope||requests.current.has(`${uid}:comment:${post.id}`))return;
    const id=Symbol(post.id);
    // Sender-only preview: not a reply target, not part of verified
    // pagination or counts, and never published before moderation.
    setOutboundComments(previous=>({...previous,[post.id]:{id,scope,body:commentDraft.trim()}}));
    void action(`comment:${post.id}`, async () => {
      const epoch=commentEpoch.current;
      try {
        const authorization=await token();
        // Session lookup may yield while the thread closes, the owner changes,
        // or a reply target stops being visible. Do not start a write then.
        if(commentEpoch.current!==epoch||viewer.current.scope!==scope||viewer.current.uid!==uid||
          !readerCurrent()||replyContext.current.owner!==uid||
          replyContext.current.scope!==scope||replyContext.current.postId!==post.id||!replyContext.current.canWrite||
          (replyTarget&&(!allowReplyIntent(replyContext.current,viewer.current,{owner:uid,scope,postId:post.id,id:replyTarget.selectedId})||
          oneLevelReplyRoot(replyContext.current.visible,replyTarget.selectedId)?.id!==replyTarget.id)))return;
        if(reels&&grant&&!await verifiedCuratedDiscussion(uid,grant))return;
        const published=await moderateFeedText(origin,authorization,"comment",commentDraft,post.id,
          (url,init)=>readerCurrent()&&(!replyTarget||oneLevelReplyRoot(replyContext.current.visible,replyTarget.selectedId)?.id===replyTarget.id)?firstPartyTextFormFetch(url,init):Promise.reject(Error("Discussion unavailable")),replyTarget?.id);
        if(!published||published.author_id!==uid)throw new Error("Comment couldn’t be confirmed. Reopen Comments before retrying.");
        // The draft store's exact entry and owner check protects newer edits.
        // Retire a confirmed submission even if its old thread was closed.
        setDrafts(previous=>clearConfirmedCommentDraft(previous,uid,post.id,draftEntry));
        if(commentEpoch.current!==epoch||!readerCurrent())return;
        const interruptedRead=commentRequests.current.get(post.id);
        commentRequests.current.delete(post.id);
        setComments(previous=>{
          const current=previous.owner===uid?previous.values[post.id]:undefined;
          const rows=[...new Map([...(current?.rows??[]),{...published,profiles:{display_name:account?.user.displayName??""}}].map(row=>[row.id,row])).values()].sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));
          return {owner:uid,values:{...(previous.owner===uid?previous.values:{}),[post.id]:{rows,more:current?.more??false,offset:current?.offset??0,loading:false,error:""}}};
        });
        setReply(current=>current&&current.owner===uid&&current.postId===post.id&&current.id===replyTarget?.id?null:current);
        // A pending page is invalidated above, so replay that exact read
        // after confirmation rather than silently advancing/skipping it.
        if(viewer.current.focused)void loadComments(post.id,interruptedRead?.offset??0);
      } finally {
        if(commentEpoch.current===epoch)setOutboundComments(previous=>{
          if(previous[post.id]?.id!==id)return previous;
          const next={...previous};delete next[post.id];return next;
        });
      }
    });
  }
  const emptyCommentThread=Boolean(page&&!page.loading&&!page.error&&!page.more&&page.rows.length===0);
  const commentComposer=post?<View style={{direction:nativeDirection(language)}}>
            <FeedCommentAttachmentComposer key={scope+":"+post.id} enabled={(!activeReply||Boolean(replyTarget))&&!reels&&commentAttachmentsEnabled && post.post_kind==="discussion" && post.expires_at===null && !!uid && commentDraftWritable}
              origin={origin} owner={uid??""} postId={post.id} parentId={replyTarget?.id} text={commentDraft}
              token={token} active={()=>viewer.current.focused&&viewer.current.canRead&&viewer.current.scope===scope&&viewer.current.uid===uid&&(!activeReply||oneLevelReplyRoot(replyContext.current.visible,activeReply.selectedId)?.id===activeReply.id)}
              disabled={!commentDraftWritable||Boolean(pending[`comment:${post.id}`])} foreground={theme.foreground} muted={theme.muted} accent={theme.accent}
              onText={value=>editDraft(post.id,Date.now(),()=>value)} onRecovered={()=>void loadComments(post.id)} onCommitted={(_text,parentId)=>{
                if(!uid||!viewer.current.focused||!viewer.current.canRead||viewer.current.scope!==scope||viewer.current.uid!==uid)return;
                if(draftEntry)setDrafts(current=>clearConfirmedCommentDraft(current,uid,post.id,draftEntry));
                setReply(current=>current?.owner===uid&&current.postId===post.id&&current.id===parentId?null:current);
                void loadComments(post.id);
              }}>
              <CommentComposerPill
                avatar={<ProfileAvatar size={34} name={account?.user.displayName||"HoopCheck member"}/>}
                pillStyle={{backgroundColor:theme.input,borderWidth:1,borderColor:theme.border,borderRadius:24}}
                input={<CommentDraftInput key={scope+":"+post.id} editable={commentDraftWritable}
                  label={feedCopy("commentPrompt")} placeholder={emptyCommentThread ? feedCopy("commentsEmpty") : feedCopy("commentPrompt")}
                  muted={theme.muted} value={commentDraft} style={textStyle}
                  onChangeText={value=>editDraft(post.id,Date.now(),()=>value)}/>}
                action={commentDraft.trim()&&!isLegacyGifOnlyReply(commentDraft)?<InstantPressable
                  accessibilityRole="button" accessibilityLabel={ft("Comment")}
                  accessibilityState={{disabled:!commentDraftWritable||Boolean(pending[`comment:${post.id}`])}}
                  disabled={!commentDraftWritable||Boolean(pending[`comment:${post.id}`])}
                  onPress={sendTextComment}
                  style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}>
                  <Ionicons name="arrow-up" size={23} color={theme.accentText}/>
                </InstantPressable>:null}
              />
            </FeedCommentAttachmentComposer>
  </View>:null;
  const commentSections=commentReplySections(checkRows,sharedCommentHighlightKey?sharedComment:undefined);
  const renderCommentRow=(comment:(typeof checkRows)[number])=>post?(<View key={comment.id} style={{ marginStart: comment.depth * 8, paddingStart: comment.depth ? 8 : 0, borderStartWidth: comment.depth ? 2 : 0, borderColor: theme.border,backgroundColor:sharedCommentHighlightKey&&sharedCommentHighlight===sharedCommentHighlightKey&&sharedComment===comment.id?theme.chip:undefined }}><View style={{flexDirection:"row",gap:8,alignItems:"flex-start"}}><Pressable accessibilityRole="button" accessibilityLabel={`Reply to ${comment.profiles?.display_name||"HoopCheck member"}`} disabled={!canWrite} delayLongPress={420} onPress={()=>selectCommentReply(comment)} onLongPress={()=>selectCommentReply(comment)} style={{minHeight:44,minWidth:44,alignItems:"center",justifyContent:"center"}}><ProfileAvatar size={34} name={comment.profiles?.display_name||"HoopCheck member"} url={comment.profiles?.avatar_moderation_status==="approved"?comment.profiles.avatar_url:null}/></Pressable><View style={{flex:1,gap:3}}>{findReplyGif(comment.body)?<><Text style={{...textStyle,fontWeight:"700"}}>{comment.profiles?.display_name||"HoopCheck member"}</Text><ReplyGif body={comment.body}/></>:<CommentInlineText author={comment.profiles?.display_name||"HoopCheck member"} body={socialText(comment.body)} style={textStyle}/>}
              {comment.author_id===post.author_id?<View style={{alignSelf:"flex-start",paddingHorizontal:6,paddingVertical:2,borderRadius:9,backgroundColor:theme.elevatedSurface}}>
                <Text style={{color:theme.muted,fontSize:11,fontWeight:"700"}}>{ft("Author")}</Text>
              </View>:null}</View>
              {commentActionsEnabled&&commentChecks.rows[comment.id]?<InstantPressable accessibilityRole="button"
                accessibilityLabel="Check comment" accessibilityState={{selected:commentChecks.rows[comment.id].checked,disabled:commentChecks.pending[comment.id]}}
                disabled={commentChecks.pending[comment.id]} onPress={()=>void commentChecks.toggle(comment.id)}
                style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center",gap:2}}>
                <Ionicons name={commentChecks.rows[comment.id].checked?"arrow-up-circle":"arrow-up-circle-outline"} size={21}
                  color={commentChecks.rows[comment.id].checked?theme.accent:theme.muted}/>
                <Text style={{fontSize:11,color:theme.muted}}>{commentChecks.rows[comment.id].total}</Text>
              </InstantPressable>:null}
            </View>{commentMedia.visible.includes(comment.id)&&<Pressable accessibilityRole="button" style={touch} onPress={()=>commentMedia.opened?.id===comment.id?commentMedia.close():commentMedia.open(comment.id)}>
              <Text style={linkStyle}>{commentMedia.opened?.id===comment.id?"Close attachment":"View attachment"}</Text></Pressable>}
            {commentMedia.opened?.id===comment.id&&(commentMedia.opened.uri?
              <ExpoImage source={{uri:commentMedia.opened.uri}} cachePolicy="none" accessibilityLabel="Comment attachment" contentFit="contain" style={{width:"100%",maxWidth:320,height:180}}/>:
              <Text accessibilityLiveRegion="polite" style={textStyle}>{commentMedia.opened.failed?"Attachment unavailable":"Opening attachment…"}</Text>)}
            {commentActionsEnabled&&<View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>
              <InstantPressable accessibilityRole="button" accessibilityLabel="Share comment" onPress={()=>{if(readerCurrent())void shareComment(post.id,comment.id);}} style={touch}><Text style={linkStyle}>{ft("Share")}</Text></InstantPressable>
              {commentChecks.failure===comment.id&&<Text accessibilityLiveRegion="polite" style={textStyle}>Check not confirmed.</Text>}
            </View>}<Pressable accessibilityRole="button" accessibilityLabel={`Reply to ${comment.profiles?.display_name || "HoopCheck member"}`} disabled={!canWrite} onPress={()=>selectCommentReply(comment)} style={touch}><Text style={linkStyle}>{ft("Reply")}</Text></Pressable>{uid&&comment.author_id===uid?<Pressable accessibilityRole="button" accessibilityLabel={contentDeletionText(language,comment.parent_id?"deleteReply":"deleteComment")} style={touch} disabled={deleting} onPress={()=>setDeleteIntent({scope,postId:post.id,commentId:comment.id,reply:Boolean(comment.parent_id)})}><Text style={{color:theme.error,fontWeight:"700"}}>{ft("Delete")}</Text></Pressable>:null}{uid&&comment.author_id!==uid?<View style={{gap:4}}><FeedReport key={`${scope}:${comment.id}`} uid={uid} postId={post.id} authorId={comment.author_id} commentId={comment.id} active={readerCurrent}/><Pressable accessibilityRole="button" accessibilityLabel="Block comment author" disabled={Boolean(pending[`block:${comment.author_id}`])} onPress={()=>{if(readerCurrent())void blockAccount(comment.author_id);}} style={touch}><Text style={linkStyle}>{chatSafetyText(language,"block")}</Text></Pressable></View>:null}</View>):null;
  const commentListTop=post?<View testID="feed-comment-thread" style={{gap:12,direction:nativeDirection(language)}}>
            {(!page || page.loading) && !page?.rows.length ? <ContentLoadingPlaceholder variant="comments" label={feedCopy("commentsLoading")} /> : null}
            {sharedCommentNotice&&linkedId===post.id?<Text accessibilityLiveRegion="polite" style={textStyle}>{sharedCommentNotice}</Text>:null}
            {page?.error ? <View style={{gap:6}}><Text accessibilityRole="alert" style={textStyle}>{page.error}</Text><Button secondary onPress={()=>void loadComments(post.id,page.retryOffset??0)}>{ft("Try again")}</Button></View> : null}
  </View>:null;
  const commentListBottom=post?<View style={{gap:12,direction:nativeDirection(language)}}>
            {page?.loading && page.rows.length ? <Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{feedCopy("commentsLoading")}</Text>:null}
            {page?.more ? <Button secondary disabled={page.loading||Boolean(page.error)} onPress={() => void loadComments(post.id, page.offset + 50)}>Load more comments</Button> : null}
            {activeReply ? <Pressable accessibilityRole="button" onPress={() => setReply(null)} style={touch}><Text style={linkStyle}>{activeReply.name} · {feedCopy("cancelReply")}</Text></Pressable> : null}
            {canWrite&&(draftStorageStatus==="read-error"||draftStorageStatus==="write-error")?<View accessibilityLiveRegion="polite"><Text style={textStyle}>{ft("Draft could not be saved on this device. Try again.")}</Text><Button secondary onPress={retryDraftStorage}>{ft("Retry")}</Button></View>:null}
            {draftLimitReached&&canWrite?<Text accessibilityLiveRegion="polite" style={textStyle}>{ft("You have 12 comment drafts. Finish or discard one before starting another.")}</Text>:null}
            {draftEntry&&canWrite?<View><Button secondary onPress={()=>editDraft(post.id,Date.now(),()=>"")}>{ft("Discard draft")}</Button>{draftEntry.expiresAt-now<=COMMENT_DRAFT_WARNING_MS?<Text accessibilityLiveRegion="polite" style={textStyle}>{ft("This draft expires in 3 days or less.")}</Text>:null}</View>:null}
            {outboundComments[post.id]?.scope===scope?<View accessibilityLiveRegion="polite" style={{gap:3}}><Text style={textStyle}>{socialText(outboundComments[post.id].body)}</Text><Text style={{color:theme.muted}}>{ft("Checking safety…")}</Text></View>:null}

        {message ? <Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>{message}</Text> : null}
  </View>:null;
  const wrapCommentRender=(node:import("react").ReactNode)=><View style={{direction:nativeDirection(language)}}>{node}</View>;
  const commentListRows:SheetThreadRow[]=post?virtualCommentRows(commentSections,({root,focused:showLinked})=>{
    const rowKey=JSON.stringify([root.id,showLinked?sharedCommentHighlightKey:null]);
    return {key:rowKey,expanded:commentPanel?.expandedReplies?.get(rowKey)??showLinked};
  },comment=>wrapCommentRender(renderCommentRow(comment)),({replies,focused:showLinked},{key:rowKey,expanded})=>
    wrapCommentRender(<Pressable accessibilityRole="button" accessibilityState={{expanded}} style={touch}
      onPress={()=>{
        if(!readerCurrent())return;
        setCommentPanel(current=>{
          if(!current||current.scope!==scope||current.postId!==post.id||current.grant!==grant)return current;
          const next=new Map(current.expandedReplies);
          next.set(rowKey,!(next.get(rowKey)??showLinked));
          return {...current,expandedReplies:next};
        });
      }}><Text style={linkStyle}>{expanded?ft("Hide replies"):page?.completeSnapshot&&!page.loading&&!page.error&&language==="en"?`View ${formatNativeNumber(language,replies.length)} ${replies.length===1?"reply":"replies"}`:ft("View replies")}</Text></Pressable>)):[];
  // The source keeps the existing exact-link visibility/highlight path until
  // variable-height off-window scrolling can be proven on an actual device.
  const useVirtualCommentList=Boolean(post&&!(sharedComment&&linkedId===post.id));
  // Keep the modal host mounted while its portal finishes dismissing. Only
  // the authorized content is conditional, like the other Feed sheets.
  const commentThread=<CommentSheet thread onThreadScroll={post&&page?.more?({nativeEvent})=>{
      if(!readerCurrent()||autoCommentPages.current.has(page)||commentRequests.current.has(post.id))return;
      const next=nextCommentPageOnScroll(page,{y:nativeEvent.contentOffset.y,height:nativeEvent.contentSize.height,viewport:nativeEvent.layoutMeasurement.height});
      if(next!==null){autoCommentPages.current.add(page);void loadComments(post.id,next);}
    }:undefined} threadList={useVirtualCommentList&&post?{key:JSON.stringify([scope,post.id]),rows:commentListRows,top:commentListTop,bottom:commentListBottom}:undefined} footer={commentComposer} open={Boolean(post)} title={commentTitle(page)} closeLabel={ft("Close")} onClose={closeCommentThread}>
      {post&&!useVirtualCommentList?<View style={{gap:12,direction:nativeDirection(language)}}>
        {commentListTop}
        {commentListRows.map(item=><Fragment key={item.id}>{item.render()}</Fragment>)}
        {commentListBottom}
      </View>:null}
    </CommentSheet>;
  const deleteConfirmation=<DestructiveActionSheet open={!!deleteIntent&&deleteIntent.scope===scope&&focused&&canRead&&(!reels||Boolean(deleteIntent.commentId&&deleteIntent.postId===post?.id&&readerCurrent()))}
      title={deleteIntent?.commentId?contentDeletionText(language,deleteIntent.reply?"deleteReply":"deleteComment"):feedback("deleteTitle")}
      body={deleteIntent?.commentId?contentDeletionText(language,"commentBody"):feedback("deleteBody")}
      actionLabel={ft("Delete")} cancelLabel={ft("Cancel")} busyLabel={contentDeletionText(language,"working")}
      busy={deleting} onCancel={()=>setDeleteIntent(null)} onConfirm={()=>void commitDeletion()}/>;
  if (accountLoading) return <View style={{flex:1,backgroundColor:theme.background}}><OrangeIdentityHeader includeTopInset /><View style={{width:"100%",maxWidth:680,alignSelf:"center",paddingHorizontal:16,paddingTop:14}}><ContentLoadingPlaceholder variant="feed" label={social("feedChecking")} /></View></View>;
  if (!account || !canRead) return <SafeAreaView edges={["top","left","right","bottom"]} style={{flex:1,direction:nativeDirection(language),backgroundColor:theme.background}}>
    <OrangeIdentityHeader includeTopInset />
    <ScrollView contentContainerStyle={{paddingBottom:Platform.OS==="ios"?140:100}}><View testID="feed-access-court" style={{margin:16,padding:18,gap:14,backgroundColor:theme.surface,borderTopWidth:4,borderTopColor:theme.accent}}>
      <Ionicons accessible={false} name="chatbubbles-outline" color={theme.accentText} size={32}/>
      <BrandHeading accessibilityRole="header" size="hero">HoopFeed</BrandHeading>
      <Text style={textStyle}>{accessCopy}</Text>
      {account && !offline && !account.hasPaidMembership ? <Button onPress={() => router.push("/membership")}>View membership</Button> : <Button secondary onPress={retry}>Verify access again</Button>}
      <Button secondary onPress={() => router.push("/account")}>Your account</Button>
    </View></ScrollView>
  </SafeAreaView>;
  const composingOnFeed = focused && canRead && canWrite && (postTarget?.scope === scope ||
    (composerExpanded && !immersive && !focusedPost && !reels && !savedOnly && !exploring));
  const feedLoadingLabel = ft("Loading…");
  // Keep the existing timeline cover; change only the feedback, not which rows can be seen.
  const feedLoadingFeedback = composingOnFeed
    ? <View accessible accessibilityRole="progressbar" accessibilityState={{busy:true}} accessibilityLabel={feedLoadingLabel} accessibilityLiveRegion="polite" pointerEvents="none" style={{paddingVertical:theme.spacing.sm}}>
        <Text style={{...theme.type.metadata,color:theme.muted}}>{feedLoadingLabel}</Text>
      </View>
    : <ContentLoadingPlaceholder variant="feed" label={feedLoadingLabel} />;
  const cameraAction=privateCaptureAllowed("highlight",account.user.accountType,Platform.OS,nativeCameraEnabled,undefined,account.hasPaidMembership===true)&&highlightRendererAvailable()?<CourtPress testID="feed-hoopcam" accessibilityRole="button" accessibilityLabel="HoopCam" onPress={()=>{cameraReturn.current=true;router.push({pathname:"/account/highlight-camera",params:{capture:"1",fromFeed:"1"}});}} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center",borderRadius:22,backgroundColor:orangeIdentity.controlBackground}}><Ionicons name="videocam-outline" size={23} color={orangeIdentity.headerInk}/></CourtPress>:null;
  return <SafeAreaView edges={["top", "left", "right", "bottom"]} style={{ flex: 1, backgroundColor: theme.background }}><KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":undefined} style={{flex:1,direction:nativeDirection(language)}}>
    {reels && Platform.OS!=="web" ? null : focusedPost || immersive ? <View style={{minHeight:56,flexDirection:"row",paddingHorizontal:12,alignItems:"center",gap:12,borderBottomWidth:1,borderColor:theme.border}}>
      <Pressable accessibilityRole="button" accessibilityLabel={ft(focusedPost?"Back to HoopFeed":"Close")} onPress={()=>{if(!focusedPost){setImmersive(false);haptic("tab");return;}if(router.canGoBack())router.back();else router.replace("/feed");}} style={{minWidth:48,minHeight:48,alignItems:"center",justifyContent:"center"}}>
        <Ionicons accessible={false} name={nativeDirection(language)==="rtl"?"arrow-forward":"arrow-back"} size={24} color={theme.foreground}/>
      </Pressable>
      <BrandHeading accessibilityRole="header">HoopFeed</BrandHeading>
    </View> : <>{!timelineFullScreen?<OrangeIdentityHeader>{cameraAction}</OrangeIdentityHeader>:null}
    <View style={{paddingHorizontal:timelineFullScreen?8:13,paddingTop:timelineFullScreen?2:7,backgroundColor:theme.background,borderBottomWidth:1,borderBottomColor:theme.border}}>
      {timelineFullScreen?<FeedReadingHeader backLabel={ft("Back")} expandLabel={ft("Full screen")} cameraAction={cameraAction}
        onBack={()=>{if(router.canGoBack())router.back();else router.replace("/dashboard");}}
        onExpand={()=>{haptic("tab");setImmersive(true);}}/>:
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}>
        <View style={{flex:1,minWidth:0}}><BrandHeading accessibilityRole="header" size="navigation">HoopFeed</BrandHeading></View>
        <Pressable accessibilityRole="button" accessibilityLabel={ft("Full screen")} onPress={()=>{haptic("tab");setImmersive(true);}} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="expand-outline" color={theme.accentText} size={22}/></Pressable>
      </View>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{flexGrow:0}} contentContainerStyle={{flexGrow:1}}><View accessibilityRole="tablist" style={{flexGrow:1,flexDirection:"row",gap:3,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border}}>
      {(["all","following","explore","saved","reels"] as const).map(value=>{
        const selected=value==="reels"?reels:!reels&&(value==="explore"?exploring:value==="saved"?savedOnly:value==="following"?following:!savedOnly&&!exploring&&!following);
        return <InstantPressable key={value} testID={`feed-tab-${value}`} hapticKind="tab" scale={1} pressedOpacity={0.62} accessibilityRole="tab" accessibilityState={{selected}} aria-selected={selected} accessibilityLabel={value==="all"?"HoopFeed":value==="following"?followingLabel:value==="saved"?feedCopy("saved"):value==="explore"?ft("Explore"):"Reels"} onPress={()=>{
          if(selected&&value!=="reels"&&!linkedId&&Platform.OS!=="web"){feedRetapAction.current();return;}
          setReels(value==="reels");
          setFollowingOwner(value==="following" ? uid! : null);
          if (value==="following" && linkedId) router.setParams({post:undefined,comment:undefined,comments:undefined,focus:undefined});
          if(value!=="reels"){setSavedMode({owner:uid!,enabled:value==="saved"});setExplore(current=>({owner:uid!,active:value==="explore",search:current.owner===uid?current.search:"",applied:current.owner===uid?current.applied:"",filter:current.owner===uid?current.filter:"all",target:current.owner===uid?current.target:"posts"}));}
        }} style={{flexGrow:1,flexShrink:0,minWidth:58,minHeight:44,alignItems:"center",justifyContent:"center",borderBottomWidth:2,borderBottomColor:selected?theme.accent:"transparent",backgroundColor:selected?theme.accentSurface:"transparent",borderTopStartRadius:12,borderTopEndRadius:12,paddingHorizontal:6,paddingVertical:4}}><Text style={{color:selected?theme.accentText:theme.muted,fontFamily:theme.type.ui.fontFamily,fontWeight:selected?"700":"600",fontSize:14,textAlign:"center"}}>{value==="all"?feedCopy("posts"):value==="following"?followingLabel:value==="saved"?feedCopy("saved"):value==="explore"?ft("Explore"):"Reels"}</Text></InstantPressable>;
      })}
    </View></ScrollView></View></>}
    {reels&&nativeReelSubmissionsEnabled&&account.user.accountType==="player"?<View style={{paddingHorizontal:14,paddingVertical:4}}><Button secondary onPress={()=>router.push("/account/reel-submissions")}>My Reel submissions</Button></View>:null}
    {(savedOnly||exploring)&&!immersive && !focusedPost && uid && focused && canRead && blocksVerified && !reels?<View style={{paddingHorizontal:14,paddingVertical:4}}><Pressable accessibilityRole="button" onPress={()=>setReceivedScope(scope)} style={{alignSelf:"flex-start",minHeight:44,justifyContent:"center",paddingHorizontal:14,borderRadius:22,backgroundColor:theme.chip}}><Text style={{color:theme.accentText,fontWeight:"600"}}>{ft("Shared posts")}</Text></Pressable></View>:null}
    {(savedOnly||exploring)&&!immersive && !focusedPost && identityTagsEnabled && mentionLookupEnabled && uid && focused && blocksVerified && !reels?<View style={{paddingHorizontal:14,paddingVertical:4}}><Button secondary onPress={()=>setTagPanel({scope})}>Tag requests &amp; tagged posts</Button></View>:null}
    {process.env.EXPO_PUBLIC_HOOPCHECK_BOOKMARK_COLLECTIONS_ENABLED === "true" && savedOnly && blocksVerified &&
      <Button secondary onPress={() => setCollections({scope})}>Manage saved collections</Button>}
    {photoStoriesEnabled && uid && storyOwner===uid && focused && canRead && blocksVerified && !reels ? <PhotoStories key={uid} uid={uid} initialStoryId={initialStoryId} canWrite={canWrite} blockedIds={blockedCreators.ids} onClose={()=>{setStoryOwner(null);setInitialStoryId(undefined);setStoryRailRevision(value=>value+1);}} onBlock={async id=>{await blockAccount(id);}} /> : null}
    {exploring ? <View style={{paddingHorizontal:14,paddingVertical:4,gap:6}} testID="hoopfeed-explore">
      <Pressable accessibilityRole="button" accessibilityState={{expanded:exploreToolsOpen}} onPress={()=>setExploreToolsOpen(value=>!value)} style={{flexDirection:"row",alignItems:"center",gap:8,minHeight:44}}><Ionicons name="search-outline" size={20} color={theme.accentText}/><Text style={{color:theme.foreground,flex:1}}>{explore.applied||ft("Explore")}</Text><Ionicons name={exploreToolsOpen?"chevron-up":"options-outline"} size={20} color={theme.muted}/></Pressable>
      {exploreToolsOpen?<View style={{gap:6}}>
      <TextInput accessibilityLabel={feedLabel("search")} placeholder={feedLabel(exploreTarget==="creators"?"searchCreator":exploreTarget==="mine"?"searchMine":"searchTopics")} placeholderTextColor={theme.muted} maxLength={100} value={explore.search} onChangeText={search=>setExplore(current=>current.owner===uid?{...current,search}:current)} returnKeyType="search" onSubmitEditing={()=>setExplore(current=>({...current,applied:cleanExploreSearch(current.search)}))} style={{color:theme.foreground,backgroundColor:theme.input,minHeight:44,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border,paddingHorizontal:12}} />
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{(["posts","creators","mine"] as const).map(target=><Button key={target} secondary={exploreTarget!==target} onPress={()=>setExplore(current=>({...current,target,applied:cleanExploreSearch(current.search)}))}>{target==="posts"?"Post text":target==="mine"?"My posts":"Creator name"}</Button>)}<Button secondary onPress={()=>setExplore(current=>({...current,applied:cleanExploreSearch(current.search)}))}>{ft("Search")}</Button></View>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:5}}>{exploreFilters.map(filter=><Pressable key={filter} accessibilityRole="button" accessibilityState={{selected:explore.filter===filter}} onPress={()=>setExplore(current=>current.owner===uid?{...current,filter}:current)} style={{minHeight:44,justifyContent:"center",paddingHorizontal:10,borderRadius:16,borderWidth:1,borderColor:explore.filter===filter?theme.accent:theme.border}}><Text style={{color:explore.filter===filter?theme.accent:theme.foreground}}>{filter==="all"?ft("All"):filter==="discussion"?feedCopy("discussion"):filter==="media"?ft("Media"):feedCopy("poll")}</Text></Pressable>)}</View>
      <Text style={{color:theme.muted,fontSize:12}}>Search approved posts and #topics available to your account. Creator search matches display names on visible posts.</Text>
      </View>:null}
    </View>:null}
    {message || loadError ? <Text accessibilityLiveRegion="polite"
      style={{ color: theme.muted, paddingHorizontal: 18, marginTop: 4 }}>{loadError ? social("feedError") : message}</Text> : null}
    {reels ? (nativeCuratedReelsEnabled && uid && focused && blocksVerified && hiddenReels.owner === uid && mutedCreators.owner === uid ? <CuratedReels key={uid} owner={uid} canWrite={canWrite} origin={origin} requestedReel={requestedReel} hiddenIds={hiddenReels.ids} excludedAuthors={[...blockedCreators.ids, ...mutedCreators.ids]} onHide={id=>void hideReel(id)} onHideCreator={id=>void hideCreator(id)} onBlock={id=>void blockAccount(id)} onReport={id=>router.push({pathname:"/account/support",params:{reportReel:id}})} onBack={exitReels} onOpenComments={openCuratedComments}
      renderComments={id=>commentPanel?.grant?.postId===id?<>{commentThread}{deleteConfirmation}</>:null}
      onRequestCommentBack={id=>{
        if(deleteIntent?.scope===scope&&deleteIntent.postId===id&&deleteIntent.commentId){
          if(!deleting)setDeleteIntent(null);return true;
        }
        if(post?.id===id){closeCommentThread();return true;}
        return false;
      }} /> : <ScrollView testID="hoopreels-provider-hold" style={{flex:1,backgroundColor:theme.surface}} contentContainerStyle={{flexGrow:1,alignItems:"center",justifyContent:"center",gap:16,padding:24,paddingBottom:100}}>
      <Ionicons name="play-circle-outline" size={64} color={theme.accent} />
      <CommunityWordmark reels size={22} />
      <Text accessibilityLiveRegion="polite" style={{ color: theme.muted, textAlign: "center" }}>{!nativeCuratedReelsEnabled ? "HoopReels playback isn’t available in this build yet." : blockedCreators.owner === uid && blockedCreators.failed ? reelEditorText(language,"verifyPlayback") : reelViewerText(language,"loading")}</Text>
      {nativeCuratedReelsEnabled && blockedCreators.owner === uid && blockedCreators.failed ? <Button secondary onPress={() => setBlocksVersion(version => version + 1)}>{reelEditorText(language,"refreshReels")}</Button> : null}
      <Button secondary onPress={() => setReels(false)}>{reelViewerText(language,"openFeed")}</Button>
    </ScrollView>) : <View style={{flex:1}}><View style={{flex:1,opacity:preserveCoveredTimeline?0:1}} pointerEvents={preserveCoveredTimeline?"none":"auto"} accessibilityElementsHidden={preserveCoveredTimeline} importantForAccessibility={preserveCoveredTimeline?"no-hide-descendants":"auto"}><FlashList<FeedPost> ref={feedList} key={scope} keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} style={{ flex: 1 }} data={visibleTimelineRows} extraData={now} keyExtractor={post => post.id} getItemType={post=>post.video_url?"video":post.image_url||post.image_urls?.length?"photos":post.post_kind==="poll"?"poll":"text"} contentContainerStyle={{ paddingTop: 4, paddingBottom: edgeToEdge?24:32+(usesFloatingMainDock("/feed",Platform.OS)?mainDockScrollClearance:0) }} ItemSeparatorComponent={()=> <View style={{height:1,backgroundColor:theme.border}}/>} keyboardShouldPersistTaps="handled" drawDistance={260} maxItemsInRecyclePool={20} viewabilityConfig={viewability} onViewableItemsChanged={viewChanged} onScrollBeginDrag={armLookahead} onEndReached={lookAhead} onEndReachedThreshold={0.5}
      ListHeaderComponent={!immersive && !focusedPost && !reels && !savedOnly && !exploring ? <View style={{ marginBottom: 2, gap: 7 }}><BrandedRefreshFeedback refreshing={refreshing} label={ft("Loading…")}/>
        {!immersive && !focusedPost && photoStoriesEnabled && !reels && !savedOnly && !exploring && uid && focused && canRead && blocksVerified ? <View style={{paddingHorizontal:14,paddingVertical:4}}><HoopStoriesRail key={uid} uid={uid} ownerName={account.user.displayName} canWrite={canWrite} blockedIds={blockedCreators.ids} refreshVersion={storyRailRevision} onCreate={()=>{cameraReturn.current=true;router.push({pathname:"/account/highlight-camera",params:{capture:"1",fromFeed:"1",story:"1"}});}} onOpen={id=>{setInitialStoryId(id);setStoryOwner(uid);}}/></View> : null}
        {!immersive && !focusedPost && !photoStoriesEnabled && !reels && !savedOnly && !exploring && uid && focused && canRead && blocksVerified ? <View style={{paddingHorizontal:14,paddingVertical:4}}><HoopStoriesHeld/></View> : null}
        {!immersive && !focusedPost && uid && focused && canRead && blocksVerified && !reels?<View style={{paddingHorizontal:14,paddingVertical:4}}><Pressable accessibilityRole="button" onPress={()=>setReceivedScope(scope)} style={{alignSelf:"flex-start",minHeight:44,justifyContent:"center",paddingHorizontal:14,borderRadius:22,backgroundColor:theme.chip}}><Text style={{color:theme.accentText,fontWeight:"600"}}>{ft("Shared posts")}</Text></Pressable></View>:null}
        {!immersive && !focusedPost && identityTagsEnabled && mentionLookupEnabled && uid && focused && blocksVerified && !reels?<View style={{paddingHorizontal:14,paddingVertical:4}}><Button secondary onPress={()=>setTagPanel({scope})}>Tag requests &amp; tagged posts</Button></View>:null}
        {listTopics.length?<View style={{paddingHorizontal:14,gap:6}}><BrandHeading accessibilityRole="header">HoopPulse</BrandHeading><Text style={{color:theme.muted,fontSize:12}}>Topics repeated in your loaded feed</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>{listTopics.map(({topic,count})=><InstantPressable key={topic} accessibilityRole="button" accessibilityLabel={`${topic}, ${count} loaded posts`} onPress={()=>openTopic(topic)} style={{minHeight:44,justifyContent:"center",paddingHorizontal:12,borderRadius:22,backgroundColor:theme.elevatedSurface}}><Text style={{color:theme.accentText,fontWeight:"700"}}>{topic} · {count}</Text></InstantPressable>)}</ScrollView></View>:null}
        {!composerExpanded ? <View testID="feed-social-composer" style={{borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border,marginTop:5,marginBottom:8,flexDirection:"row",alignItems:"center",gap:4,paddingVertical:8,paddingHorizontal:14}}>
          <Pressable accessibilityRole="button" accessibilityLabel={feedLabel("createPost")} disabled={!canWrite} onPress={()=>openPostTarget(false)} style={{flex:1,minHeight:44,flexDirection:"row",alignItems:"center",gap:8}}><ProfileAvatar name={account.user.displayName || "HoopCheck member"} size={36}/><View style={{flex:1,paddingHorizontal:9,paddingVertical:7}}><Text style={{color:canWrite?theme.foreground:theme.muted,...type("action",feedCopy("prompt"))}}>{feedCopy("prompt")}</Text></View></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Add photo or video to HoopFeed" disabled={!canWrite} onPress={()=>openPostTarget(true)} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="images-outline" size={22} color={theme.accent}/></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Create HoopFeed poll" disabled={!canWrite} onPress={()=>{setMessage("");setComposerExpanded(true);setMediaMode(false);setPoll(current=>({owner:uid!,enabled:true,options:current.owner===uid?current.options:["",""]}));}} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="stats-chart-outline" size={20} color={theme.accent}/></Pressable>
        </View> : <View style={{ gap: 10, padding: 16, borderBottomWidth: 1, borderColor: theme.border, backgroundColor: theme.background }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><BrandHeading accessibilityRole="header">{ft("Create a post")}</BrandHeading><Pressable accessibilityRole="button" accessibilityLabel="Close composer" onPress={() => setComposerExpanded(false)} style={touch}><Ionicons name="close-outline" size={22} color={theme.foreground}/></Pressable></View>
          <View style={{flexDirection:socialLayout.stackActions?"column":"row",alignItems:"stretch",gap:8}}>
            {([["chatbubble-outline","discussion",false],["stats-chart-outline","poll",true]] as const).map(([icon,label,enabled])=><Pressable key={label} accessibilityRole="button" accessibilityLabel={feedCopy(label)} accessibilityState={{selected:!mediaMode&&pollEnabled===enabled}} disabled={pending.post} onPress={()=>{setMediaMode(false);setPoll(current=>({owner:uid!,enabled,options:current.owner===uid?current.options:["",""]}));}} style={{flex:socialLayout.stackActions?undefined:1,minWidth:0,minHeight:44,paddingHorizontal:6,paddingVertical:4,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5,borderRadius:12,backgroundColor:!mediaMode&&pollEnabled===enabled?theme.elevatedSurface:theme.surface}}><Ionicons name={icon} size={19} color={!mediaMode&&pollEnabled===enabled?theme.accent:theme.muted}/><Text style={{color:theme.foreground,fontSize:12,fontWeight:"700",flexShrink:1,textAlign:"center"}}>{feedCopy(label)}</Text></Pressable>)}
            <Pressable accessibilityRole="button" accessibilityLabel="Photo or video" accessibilityState={{selected:mediaMode}} disabled={pending.post} onPress={()=>{setMediaMode(true);setPoll(current=>({...current,owner:uid!,enabled:false}));}} style={{flex:socialLayout.stackActions?undefined:1,minWidth:0,minHeight:44,paddingHorizontal:6,paddingVertical:4,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5,borderRadius:12,backgroundColor:mediaMode?theme.elevatedSurface:theme.surface}}><Ionicons name="images-outline" size={19} color={mediaMode?theme.accent:theme.muted}/><Text style={{color:theme.foreground,fontSize:12,fontWeight:"700",flexShrink:1,textAlign:"center"}}>{ft("Media")}</Text></Pressable>
          </View>
          <TextInput accessibilityLabel={pollEnabled?feedCopy("pollQuestion"):feedLabel("writePost")} multiline maxLength={2000} editable={!pending.post} placeholder={feedCopy(pollEnabled?"pollQuestion":"prompt")} placeholderTextColor={theme.muted} value={draft} onChangeText={setDraft} style={{ ...textStyle, ...type("body",draft||feedCopy("prompt")), minHeight: 66, maxHeight: 180, padding: 12, borderWidth: 1, borderColor: theme.border, borderRadius: theme.radius.control, backgroundColor: theme.input }} />
          <Pressable accessibilityRole="button" accessibilityLabel={feedCopy("location")} accessibilityState={{expanded:locationDraft.owner===uid&&locationDraft.open}} disabled={pending.post} onPress={()=>setLocationDraft(current=>({owner:uid!,text:current.owner===uid?current.text:"",open:current.owner!==uid||!current.open}))} style={{...touch,flexDirection:"row",alignItems:"center",justifyContent:"flex-start",gap:6}}><Ionicons name="location-outline" size={20} color={theme.accent}/><Text style={linkStyle}>{location||feedCopy("location")}</Text></Pressable>
          {mentionLookupEnabled && uid && canWrite && focused && blocksVerified && !pending.post && !pollEnabled ? <MentionSuggestions key={scope} owner={uid} origin={origin} draft={draft} blockedIds={blockedCreators.ids} onSelect={(prefix,username)=>{if(viewer.current.uid===uid&&viewer.current.scope===scope&&viewer.current.canRead)setDraft(current=>current===draft?insertMention(current,prefix,username):current);}}/> : null}
          {locationDraft.owner===uid&&locationDraft.open?<View style={{gap:4}}><TextInput accessibilityLabel={feedCopy("location")} placeholder={feedCopy("locationExample")} placeholderTextColor={theme.muted} value={location} editable={!pending.post} maxLength={100} onChangeText={text=>setLocationDraft({owner:uid!,text,open:true})} style={{...textStyle,minHeight:44,borderWidth:1,borderColor:theme.border,borderRadius:10,paddingHorizontal:10}}/><Text style={{color:theme.muted,fontSize:11}}>{feedCopy("locationHint")}</Text></View>:null}
          {pollEnabled && !mediaMode ? <View style={{ gap: 8 }}><Text style={{ color: theme.muted }}>{feedCopy("pollRules")}</Text>{pollOptions.map((option, index) => <View key={index} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}><TextInput accessibilityLabel={pollOrdinal("answer",index)} value={option} maxLength={60} editable={!pending.post} onChangeText={value => setPoll(current => current.owner === uid ? { ...current, options: current.options.map((item, i) => i === index ? value : item) } : current)} style={{ ...textStyle, flex: 1, minHeight: 48, padding: 12, borderWidth: 1, borderColor: theme.border, borderRadius: theme.radius.control, backgroundColor: theme.input }} />{pollOptions.length > 2 ? <Pressable accessibilityRole="button" accessibilityLabel={pollOrdinal("removeAnswer",index)} disabled={pending.post} onPress={() => setPoll(current => current.owner === uid ? { ...current, options: current.options.filter((_, i) => i !== index) } : current)} style={touch}><Ionicons accessible={false} name="close-outline" size={22} color={theme.accent}/></Pressable> : null}</View>)}{pollOptions.length < 4 ? <Button secondary disabled={pending.post} onPress={() => setPoll(current => current.owner === uid ? { ...current, options: [...current.options, ""] } : current)}>{feedCopy("addAnswer")}</Button> : null}</View> : null}
          {!mediaMode&&publicationBlocked?<View style={{gap:4,padding:8,borderRadius:12,backgroundColor:theme.surface}}><Text accessibilityLiveRegion="polite" style={{color:theme.muted,fontSize:12}}>{journalState==="pending"?"Publication pending":"Checking publication"}</Text><View style={{flexDirection:"row",flexWrap:"wrap",gap:14}}><Pressable accessibilityRole="button" disabled={!canWrite||pending["publication-recovery"]||pending.post} onPress={()=>void recoverPublication()} style={touch}><Text style={linkStyle}>{feedRecoveryText(language,"verify")}</Text></Pressable>{journalState==="pending"?<Pressable accessibilityRole="button" disabled={!canWrite||pending["publication-recovery"]||pending.post} onPress={()=>void recoverPublication(true)} style={touch}><Text style={{color:theme.error,fontSize:13}}>{feedRecoveryText(language,"cancel")}</Text></Pressable>:null}</View></View>:null}
          {mediaMode && uid ? <MediaPostComposer key={uid} libraryOnly userId={uid} enabled={canWrite} caption={draft} location={location} token={token} onRefresh={() => load()} onPublished={async postId => { closePublishedComposer(draft, location); setDraft(current => current === draft ? "" : current); setLocationDraft(current=>current.owner===uid&&current.text===location?{owner:uid,text:"",open:false}:current); if (viewer.current.scope === scope && viewer.current.canRead) { if (viewer.current.focused) haptic("publication"); setMessage(reelEditorText(language,"publishedSafety")); void load(); } }} /> : <Button style={{ minHeight: 44, borderRadius: 999, alignSelf: "flex-end", paddingHorizontal: 24 }} disabled={!canWrite || publicationBlocked || pending.post || pending["publication-recovery"] || !draft.trim() || !pollValid} onPress={() => void publish()}>{feedCopy(pending.post?"checking":"publish")}</Button>}
        </View>}
        {!canWrite ? <Text style={{ color: theme.muted, marginTop: 8 }}>Your membership does not include posting.</Text> : null}
      </View> : null}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>void refreshFeed(true)} tintColor={savedOnly||exploring?theme.accent:refreshMarkTint} colors={[savedOnly||exploring?theme.accent:refreshMarkTint??theme.accent]} progressBackgroundColor={savedOnly||exploring?theme.surface:refreshMarkTint??theme.surface} />}
      ListEmptyComponent={emptyState==="loading" ? <View style={{paddingHorizontal:theme.spacing.lg}}>{feedLoadingFeedback}</View> : <View testID={`feed-state-${emptyState}`} style={{direction:nativeDirection(language),paddingHorizontal:24,paddingVertical:24,gap:10}}>
        {emptyState==="empty"?<BrandMoment kind="empty" size={42}/>: <View style={{width:42,height:42,borderRadius:21,backgroundColor:theme.elevatedSurface,alignItems:"center",justifyContent:"center"}}><Ionicons accessible={false} name={emptyState==="search"?"search-outline":emptyState==="saved"?"bookmark-outline":emptyState==="safety"?"shield-checkmark-outline":"chatbubbles-outline"} size={23} color={theme.accentText}/></View>}
        <BrandHeading accessibilityRole="header">{ft(emptyState==="error"?"HoopFeed couldn’t load":emptyState==="safety"?"Privacy check incomplete":emptyState==="older"?"More posts to check":emptyState==="linked"?"Post unavailable":emptyState==="saved"?"Nothing saved yet":emptyState==="search"?"No matching posts":emptyState==="following"?"No following posts yet":"No posts yet")}</BrandHeading>
        <Text style={{color:theme.muted}}>{emptyState==="error"?"Try again to load your feed.":emptyState==="safety"?"Your feed stays hidden until your blocked accounts can be verified.":emptyState==="older"?"There are no visible posts on this page. You can check older posts below.":emptyState==="linked"?"This post isn’t visible to your account.":emptyState==="saved"?"Saved posts that you can still access will appear here.":emptyState==="search"?"Try a different name, topic, or filter.":emptyState==="following"?"Posts from players and fans you follow, along with your own, will appear here.":"There are no eligible posts to show right now. Search for a player, topic, or discussion in Explore."}</Text>
        {emptyState==="error"||emptyState==="safety"?<Button secondary onPress={()=>void refreshFeed()}>{ft("Try again")}</Button>:emptyState==="empty"||emptyState==="saved"||emptyState==="linked"||emptyState==="following"?<Button secondary onPress={showExplore}>Explore posts</Button>:null}
      </View>}
      renderItem={({ item: post, target }) => {
        const cell=target==="Cell",inView=cell&&focused&&blocksVerified&&visible.scope===scope&&visible.ids.has(post.id);
        const photoVisible=inView||(cell&&focused&&canRead&&blocksVerified&&focusedPost&&post.id===linkedId);
        const rawPage = comments.owner === uid ? comments.values[post.id] : undefined;


        const photos = (Array.isArray(post.image_urls) && post.image_urls.length ? post.image_urls : post.image_url ? [post.image_url] : []).filter((value): value is string => typeof value === "string").slice(0, 4);
        const options = Array.isArray(post.poll_options) ? post.poll_options.filter((value): value is string => typeof value === "string").slice(0, 6).map(value => value.slice(0, 120)) : [];
        const arriving=arrivalMotionRows?.scope===scope&&arrivalMotionRows.ids.includes(post.id);
        const official=isOfficialHoopCheckAuthor(post.author_id);
        const age=formatNativeFeedPostAge(language,post.created_at,now);
        const exactAge=formatNativeDate(language,post.created_at,{dateStyle:"medium",timeStyle:"short"});
        const bodyParts=post.body?splitFeedSocialText(post.body):[];
        const staticBody=bodyParts.length>0&&bodyParts.every(part=>part.kind==="text");
        const openPostTools=()=>{if(!cell||!focused||!uid||viewer.current.scope!==scope||!viewer.current.canRead)return;haptic("tab");setSharePanel(null);setPostMenu({scope,id:post.id});};
        const authorDestination=socialAuthorDestination(uid,account.user.accountType,post.author_id,post.profiles?.account_type,official);
        const openAuthor=()=>{if(!cell||!focused||!uid||viewer.current.scope!==scope||!viewer.current.canRead)return;haptic("tab");if(authorDestination==="own")router.push("/account");else if(authorDestination==="player")router.push({pathname:"/players/[id]",params:{id:post.author_id,section:"posts"}});else if(authorDestination==="official")router.push("/about");};
        return <FeedEntryMotion scope={scope} rowId={post.id} ready={inView&&regularEntryMode&&!reduced&&(arriving||(initialEntry?.scope===scope&&initialEntry.ids.includes(post.id)))} claim={arriving?claimArrival:claimEntry}><View testID={`feed-post-${post.id}`} style={{
          paddingHorizontal:edgeToEdge?8:14,paddingVertical:14,gap:10,width:"100%",maxWidth:680,alignSelf:"center",
          borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:theme.border,backgroundColor:theme.background,
        }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pressable accessibilityRole={authorDestination?"link":"button"} accessibilityLabel={authorDestination?"View "+(post.profiles?.display_name||"HoopCheck member")+" profile":"Post options"} accessibilityHint={authorDestination?"Hold for post actions":"Tap or hold for actions"} disabled={!cell||!uid} delayLongPress={420} onPress={authorDestination?openAuthor:openPostTools} onLongPress={openPostTools} style={({pressed})=>({padding:2,borderRadius:24,minWidth:44,minHeight:44,opacity:pressed?.68:1})}><ProfileAvatar url={cell&&post.profiles?.avatar_moderation_status === "approved" ? post.profiles.avatar_url : null} name={post.profiles?.display_name || "HoopCheck member"} size={40} /></Pressable>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>{official?<Pressable accessibilityRole="link" accessibilityLabel="Official HoopCheck brand account" onPress={()=>router.push("/about")} style={{minHeight:44,justifyContent:"center"}}><Text style={{...textStyle,...type("name",officialHoopCheckIdentity.name),fontWeight:"800"}}>{officialHoopCheckIdentity.name}</Text><Text style={{color:theme.accentText,fontWeight:"700"}}>✓ Official · {officialHoopCheckIdentity.handle}</Text></Pressable>:authorDestination?<Pressable accessibilityRole="link" disabled={!cell} accessibilityLabel={"View "+(post.profiles?.display_name||"HoopCheck member")+" profile"} onPress={openAuthor} style={{minHeight:44,justifyContent:"center"}}><Text style={{...textStyle,...type("name",post.profiles?.display_name||"HoopCheck member")}}>{post.profiles?.display_name||"HoopCheck member"}</Text></Pressable>:<Text style={{ ...textStyle, ...type("name",post.profiles?.display_name || "HoopCheck member") }}>{post.profiles?.display_name || "HoopCheck member"}</Text>}<Text testID={`feed-post-age-${post.id}`} accessibilityLabel={[age,exactAge].filter(Boolean).join(", ")} style={{ color: theme.muted, ...type("label",age) }}>{age}</Text></View>
            {uid ? <Pressable accessibilityRole="button" accessibilityLabel="Post options" accessibilityState={{expanded:postMenu?.scope===scope&&postMenu.id===post.id}} disabled={!cell||!focused||!blocksVerified} onPress={openPostTools} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="ellipsis-horizontal" size={23} color={theme.muted}/></Pressable>:null}
          </View>
          {post.shared_post_id && isFeedId(post.shared_post_id) ? <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: "/feed", params: { post: post.shared_post_id! } })} style={touch}>
            <Text style={linkStyle}>Reposted · View original post</Text>
          </Pressable> : null}
          {typeof post.post_location==="string"&&post.post_location.trim()?<View style={{flexDirection:"row",alignItems:"center",gap:4}}><Ionicons name="location-outline" size={14} color={theme.muted}/><Text numberOfLines={1} style={{color:theme.muted,fontSize:11,flex:1}}>{post.post_location.slice(0,100)}</Text></View>:null}
          {post.body ? <FeedDoubleTapCheck enabled={inView&&canWrite&&staticBody&&!reels} postId={post.id} submit={submitCheck}>
            <View style={!edgeToEdge&&!reels&&!post.video_url&&!photos.length?{backgroundColor:theme.surface,borderRadius:theme.radius.card,borderCurve:"continuous",borderStartWidth:2,borderStartColor:theme.accent,paddingHorizontal:14,paddingVertical:13}:undefined}><Text numberOfLines={reels ? 3 : undefined} style={{ ...textStyle, ...type("reading",post.body) }}>{staticBody?post.body:socialText(post.body,bodyParts)}</Text></View>
          </FeedDoubleTapCheck> : null}
          {post.video_url || photos.length ? <View style={{marginHorizontal:edgeToEdge?-8:-14,gap:2}} testID="feed-full-bleed-media">
            {post.video_url ? <FeedMedia userId={uid!} postId={post.id} reference={post.video_url} video enabled={inView&&(Platform.OS==="web"||activeFeedVideoId===post.id)} inlineTimeline={Platform.OS!=="web"} inlineAutoplay={Platform.OS!=="web"&&!reduced} height={feedVideoHeight} immersive /> :
              Platform.OS !== "web" && photos.length > 1 ? <FeedPhotoCarousel key={JSON.stringify([scope, post.id, photos])} userId={uid!} postId={post.id} photos={photos} enabled={photoVisible} /> :
              photos.map(reference => <FeedMedia userId={uid!} key={reference} postId={post.id} reference={reference} enabled={photoVisible} immersive />)}
          </View> : null}

          {post.post_kind === "poll" && options.length ? <FeedPoll userId={uid!} postId={post.id} options={options} enabled={canWrite && inView} /> : null}
          <View testID="feed-social-actions" style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",columnGap:4,borderRadius:theme.radius.control,paddingHorizontal:6,backgroundColor:theme.surface,borderWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}>
            <ScopedFeedCheck key={post.id} store={checkStore} id={post.id} enabled={canWrite&&cell} submit={submitCheck} />
            <InstantPressable accessibilityRole="button" accessibilityLabel={commentTitle(rawPage)} accessibilityState={{expanded:checkPost===post.id}} onPress={() => { if (reels) { router.push({ pathname: "/feed", params: { post: post.id, comments: "1" } }); return; } openCommentThread(post.id,cell); }} style={touch}><View style={{flexDirection:"row",alignItems:"center",gap:4}}><Ionicons name="chatbubble-outline" size={18} color={theme.muted}/><Text style={{ ...linkStyle, fontSize: 12 }}>{commentTitle(rawPage)}</Text></View></InstantPressable>
            <InstantPressable accessibilityRole="button" accessibilityLabel={ft("Share")} accessibilityState={{expanded:sharePanel?.scope===scope&&sharePanel.id===post.id}} onPress={()=>{Keyboard.dismiss();setPostMenu(null);setSharePanel({scope,id:post.id});}} style={touch}><View style={{flexDirection:"row",alignItems:"center",gap:4}}><Ionicons name="paper-plane-outline" size={18} color={theme.muted}/><Text style={{ ...linkStyle, fontSize: 12 }}>{ft("Share")}</Text></View></InstantPressable>
            {reels && <Pressable accessibilityRole="button" accessibilityLabel={feedLabel("reportReel")} onPress={() => router.push({pathname:"/account/support",params:{reportReel:post.id}})} style={touch}><Text style={{ ...linkStyle, fontSize: 12 }}>{ft("Report")}</Text></Pressable>}
            {reels && <Pressable accessibilityRole="button" accessibilityLabel="Hide this Reel from your device" onPress={() => void hideReel(post.id)} style={touch}><Text style={{ ...linkStyle, fontSize: 12 }}>{reelViewerText(language,"hide")}</Text></Pressable>}
            {reels && post.author_id !== uid && <Pressable accessibilityRole="button" accessibilityLabel="Hide this creator's Reels on this device" onPress={() => void hideCreator(post.author_id)} style={touch}><Text style={{ ...linkStyle, fontSize: 12 }}>{reelViewerText(language,"hideCreator")}</Text></Pressable>}
            {post.author_id !== uid && reels && <Pressable accessibilityRole="button" accessibilityLabel={feedLabel("blockAccount")} disabled={Boolean(pending[`block:${post.author_id}`])} onPress={() => void blockAccount(post.author_id)} style={touch}><Text style={{ ...linkStyle, fontSize: 12 }}>{chatSafetyText(language,"block")}</Text></Pressable>}
            <FeedSaveAction accessibilityRole="button" accessibilityLabel={saved[post.id] === undefined ? "Saved status unavailable" : saved[post.id] ? "Remove saved post" : "Save post"} accessibilityState={{selected:saved[post.id]===true}} disabled={!canWrite || saved[post.id] === undefined || Boolean(pending[`save:${post.id}`])} onPress={() => void action(`save:${post.id}`, async () => { const value = !saved[post.id]; if (viewer.current.scope === scope && viewer.current.canRead) setSaved(previous => ({ ...previous, [post.id]: value })); try { await feedAction(origin, await token(), "bookmark", post.id, value, firstPartyTextFormFetch); } catch (failure) { if (viewer.current.scope === scope && viewer.current.canRead) setSaved(previous => ({ ...previous, [post.id]: !value })); throw failure; } })} style={touch}><View style={{flexDirection:"row",alignItems:"center",gap:4}}><Ionicons name={saved[post.id] ? "bookmark" : "bookmark-outline"} size={18} color={saved[post.id]?theme.accent:theme.muted}/><Text style={{ ...linkStyle, fontSize: 12 }}>{saved[post.id] === undefined ? "Saved status unavailable" : saved[post.id] ? "Saved" : "Save"}</Text></View></FeedSaveAction>

          </View>

        </View></FeedEntryMotion>;
      }}
      ListFooterComponent={!focusedPost && blocksVerified && next ? <View style={{padding:16,gap:8}}>
        {loadError && displayPosts.length ? <Text accessibilityRole="alert" style={{color:theme.muted}}>{social("olderError")}</Text>:null}
        <Button secondary disabled={loading} onPress={() => void load(next)}>{loading?ft("Loading…"):loadError?ft("Try again"):ft("Load more")}</Button>
      </View> : caughtUp ? <View testID="feed-caught-up" style={{alignSelf:"center",marginTop:12,marginBottom:8,borderRadius:24,paddingHorizontal:16,paddingVertical:9,backgroundColor:theme.surface}}>
        <Text accessibilityLiveRegion="polite" style={{color:theme.muted,textAlign:"center"}}>{ft("You’re caught up")}</Text>
      </View> : null}
    /></View>
      {preserveCoveredTimeline&&focused?<View style={StyleSheet.absoluteFill} pointerEvents="none">{feedLoadingFeedback}</View>:null}
      {newPosts&&canShowFeedNotices?<Animated.View entering={reduced?undefined:FadeInDown.duration(160)} pointerEvents="box-none" style={{flexShrink:0,alignItems:"center",paddingTop:8,paddingBottom:noticeDockClearance,backgroundColor:theme.background}}>
        <Pressable testID="feed-new-posts" accessibilityRole="button" accessibilityState={{disabled:refreshing,busy:refreshing}} disabled={refreshing}
          onPress={()=>{arrivalSelection.current={scope,known:new Set(displayPosts.map(post=>post.id))};feedList.current?.scrollToOffset({offset:0,animated:false});void refreshFeed();}}
          style={{minHeight:44,borderRadius:22,borderWidth:1,borderColor:theme.accent,paddingHorizontal:16,backgroundColor:theme.surface,justifyContent:"center",alignItems:"center"}}>
          <Text accessibilityLiveRegion="polite" style={{color:theme.accentText,fontWeight:"800",textAlign:"center"}}>{feedArrivalLabel(language)}</Text>
        </Pressable>
      </Animated.View> : null}
    </View>}
    {uid && tagVisible && tagPanel?<Modal key={scope+(tagPanel.postId??"inbox")} visible animationType="slide" onRequestClose={()=>setTagPanel(null)}><SafeAreaView style={{flex:1,backgroundColor:theme.background}}><IdentityTagPanel owner={uid} origin={origin} postId={tagPanel.postId} initialTab={tagPanel.initialTab} canCreate={Boolean(tagPost?.author_id===uid&&canWrite)} blockedIds={blockedCreators.ids} attachments={[{kind:"post",media_index:0,label:"Post"},...(collaborationEnabled?[{kind:"collaboration" as const,media_index:0,label:"Co-author"}]:[]),...(tagPost?.video_url?[{kind:"video" as const,media_index:0,label:"Video"}]:[]),...(tagPost?(Array.isArray(tagPost.image_urls)&&tagPost.image_urls.length?tagPost.image_urls:tagPost.image_url?[tagPost.image_url]:[]).slice(0,4).flatMap((item,index)=>typeof item==="string"&&item?[{kind:"photo" as const,media_index:index+1,label:"Photo "+(index+1)}]:[]):[])]} active={()=>tagAccess.current&&viewer.current.scope===scope&&viewer.current.uid===uid&&viewer.current.canRead} onClose={()=>setTagPanel(null)} onPost={id=>{setTagPanel(null);router.push({pathname:"/feed",params:{post:id}});}} onProfilePressIn={id=>{if(account&&viewer.current.scope===scope&&viewer.current.canRead)prefetchPlayerProfile({id:account.user.id,accountType:account.user.accountType},id,offline);}} onProfile={id=>{setTagPanel(null);router.push({pathname:"/players/[id]",params:{id}});}}/></SafeAreaView></Modal>:null}
    {process.env.EXPO_PUBLIC_HOOPCHECK_BOOKMARK_COLLECTIONS_ENABLED === "true" && uid && focused && blocksVerified && collections?.scope === scope &&
      <Modal key={scope + (collections.postId ?? "")} visible onRequestClose={() => setCollections(null)}>
        <SafeAreaView accessibilityViewIsModal style={{flex:1,backgroundColor:theme.background}}>
          <BookmarkCollections owner={uid} postId={collections.postId} onClose={() => setCollections(null)}
            onPost={id => { setCollections(null); router.push({pathname:"/feed",params:{post:id}}); }} />
        </SafeAreaView>
      </Modal>}
    {uid && receivedScope===scope && focused && canRead && blocksVerified && !reels && <Modal key={scope+":received"} visible onRequestClose={()=>setReceivedScope(null)}><SafeAreaView accessibilityViewIsModal style={{flex:1,backgroundColor:theme.background}}><FeedReceivedShares owner={uid} onClose={()=>setReceivedScope(null)} onPost={id=>{if(viewer.current.scope!==scope||viewer.current.uid!==uid||!viewer.current.canRead||!viewer.current.focused)return;setReceivedScope(null);router.push({pathname:"/feed",params:{post:id,focus:"1"}});}}/></SafeAreaView></Modal>}
    {uid && sharePost ? <Modal key={scope+sharePost.id} visible transparent animationType="fade" onRequestClose={()=>setSharePanel(null)}>
      <KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":undefined} style={{flex:1,justifyContent:"flex-end",backgroundColor:"rgba(0,0,0,.48)"}}>
        <Pressable accessibilityRole="button" accessibilityLabel={composerText(language,"closeShare")} onPress={()=>setSharePanel(null)} style={{flex:1}}/>
        <SafeAreaView edges={["bottom","left","right"]} accessibilityViewIsModal style={{maxHeight:"80%",flexShrink:1,backgroundColor:theme.surface,borderTopLeftRadius:24,borderTopRightRadius:24}}>
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS==="ios"?"interactive":"on-drag"} style={{flexGrow:0,flexShrink:1}} contentContainerStyle={{padding:12}}>
            <FeedSharePanel canRepost={canWrite && sharePost.post_kind !== "poll" && sharePost.expires_at === null}
              onReposted={id => { setSharePanel(null); router.push({ pathname: "/feed", params: { post: id } }); }}
              key={scope+sharePost.id} userId={uid} role={account.user.accountType} postId={sharePost.id} author={sharePost.profiles?.display_name||"HoopCheck member"} preview={sharePost.body||""} origin={origin} token={token} active={()=>shareAccess.current?.scope===scope&&shareAccess.current.id===sharePost.id&&viewer.current.scope===scope&&viewer.current.canRead} onClose={()=>setSharePanel(null)}/>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>:null}
    <CommentSheet open={Boolean(menuPost)} title={ft("Post options")} closeLabel={ft("Close")} onClose={()=>setPostMenu(null)}>
      {uid&&menuPost?<View style={{gap:8}}>
        <Button secondary onPress={()=>{Keyboard.dismiss();setPostMenu(null);setSharePanel({scope,id:menuPost.id});}}>{ft("Share")}</Button>
        <Button secondary onPress={()=>{setPostMenu(null);openCommentThread(menuPost.id,true);}}>{feedCopy("comments")}</Button>
        {!focusedPost?<Button secondary onPress={()=>{setPostMenu(null);router.push({pathname:"/feed",params:{post:menuPost.id,focus:"1"}});}}>{ft("Open post")}</Button>:null}
        {courtsideFeatures.playerHighlightCollection&&canWrite&&account.user.accountType==="player"&&menuPost.author_id===uid&&menuPost.expires_at===null&&typeof menuPost.is_pinned==="boolean"?<Button secondary disabled={Boolean(pending[`pin:${menuPost.id}`])} onPress={()=>void action(`pin:${menuPost.id}`,async()=>{
          await feedAction(origin,await token(),"pin",menuPost.id,!menuPost.is_pinned,firstPartyTextFormFetch);
          if(viewer.current.scope===scope&&viewer.current.canRead){setPostMenu(null);await load();}
        })}>{menuPost.is_pinned?"Remove profile highlight":"Highlight on profile"}</Button>:null}
        {identityTagsEnabled&&mentionLookupEnabled&&canWrite&&menuPost.author_id===uid&&!menuPost.expires_at?<Button secondary onPress={()=>{setPostMenu(null);setTagPanel({scope,postId:menuPost.id});}}>Tag accounts</Button>:null}
        {collaborationEnabled&&identityTagsEnabled&&mentionLookupEnabled&&!menuPost.shared_post_id&&menuPost.expires_at===null?<Button secondary onPress={()=>{setPostMenu(null);setTagPanel({scope,postId:menuPost.id});}}>Co-authors</Button>:null}
        {process.env.EXPO_PUBLIC_HOOPCHECK_BOOKMARK_COLLECTIONS_ENABLED==="true"&&saved[menuPost.id]===true?<Button secondary onPress={()=>{setPostMenu(null);setCollections({scope,postId:menuPost.id});}}>Add to collection</Button>:null}
        {menuPost.author_id===uid?<Button secondary accessibilityLabel={feedLabel("deletePost")} disabled={deleting} onPress={()=>{setPostMenu(null);confirmDelete(menuPost);}}>{ft("Delete")}</Button>:<>
          <FeedReport key={`${scope}:${menuPost.id}`} uid={uid} postId={menuPost.id} authorId={menuPost.author_id} active={()=>viewer.current.scope===scope&&viewer.current.canRead&&viewer.current.focused}/>
          <Button secondary accessibilityLabel={feedLabel("blockAccount")} disabled={Boolean(pending[`block:${menuPost.author_id}`])} onPress={()=>{setPostMenu(null);void blockAccount(menuPost.author_id);}}>{chatSafetyText(language,"block")}</Button>
        </>}
      </View>:null}
    </CommentSheet>
    {!reels?commentThread:null}
    <CommentSheet open={postTarget?.scope===scope&&focused&&canWrite&&canRead} title={ft("Create a post")} closeLabel={ft("Cancel")} onClose={closePostTarget}>
      <PostDestinationList access={destinationAccess} choose={choosePostTarget} text={ft} direction={nativeDirection(language)}/>
    </CommentSheet>
    {!reels?deleteConfirmation:null}
  </KeyboardAvoidingView></SafeAreaView>;
}
export default function FeedRoute() { return <FeedScreen />; }
