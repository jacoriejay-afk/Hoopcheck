import { formatNativeRelativeTime } from "../src/native/languageFormat";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { firstPartyTextFormFetch } from "../src/native/firstPartyJsonFetch";
import BookmarkCollections from "../components/BookmarkCollections";
import { courtsideFeatures } from "../src/native/courtsideFeatures";
import { publicationReceiptsEnabled,recoverNativePublication,sendWithPublicationReceipt } from "../src/native/publicationReceipt";
import { recoveryMessage } from "../src/native/publicationReceiptCore";
import { GlassSurface } from "../components/GlassSurface";
import { BrandMark, CommunityWordmark } from "../components/BrandLockup";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, FlatList, Keyboard, KeyboardAvoidingView, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View, Platform, type ViewToken } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Button } from "../src/primitives";
import { Skeleton } from "../components/Motion";
import { HoopCheckLoading } from "../components/HoopCheckLoading";
import { ProfileAvatar } from "../components/ProfileAvatar";
import { FeedMedia } from "../components/FeedMedia";
import { CuratedReels } from "../components/CuratedReels";
import { nativeCuratedReelsEnabled } from "../src/native/nativeReelCatalog";
import { nativeReelSubmissionsEnabled } from "../src/native/reelSubmissions";
import {canLinkReelSource} from "../src/native/reelSubmissionReceipts";
import { FeedSharePanel } from "../components/FeedSharePanel";
import { MediaPostComposer } from "../components/MediaPostComposer";
import {FeedComposerTools,FeedDisclosureLabel,FeedTrustNotice} from "../components/FeedComposerTools";
import {FeedDirectoryTagPicker,FeedDirectoryTagLabel} from "../components/FeedDirectoryTagPicker";
import type {FeedDirectoryTag} from "../src/native/feedDirectoryTag";
import {FeedDraftTagPicker,type DraftPlayerTag} from "../components/FeedDraftTagPicker";
import { FeedPoll } from "../components/FeedPoll";
import { FeedCheckAction } from "../components/FeedCheckAction";
import { FeedSaveAction } from "../components/FeedSaveAction";
import { FeedReport } from "../components/FeedReport";
import { PhotoStories } from "../components/PhotoStories";
import { photoStoriesEnabled } from "../src/native/photoStories";
import { cleanExploreSearch, exploreFilters, matchesFeedExplore, splitFeedTopics, splitFeedSocialText, loadedFeedTopics, type ExploreFilter, type ExploreTarget } from "../src/native/feedExplore";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import { canBrowsePlayers } from "../src/native/playerProfiles";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useNativeDraft } from "../src/native/drafts";
import { useNetwork, requireOnline } from "../src/native/network";
import { readWithDeadline } from "../src/native/readDeadline";
import { awaitAbortable } from "../src/native/awaitAbortable";
import { MentionSuggestions } from "../components/MentionSuggestions";
import { IdentityTagPanel } from "../components/IdentityTagPanel";
import { identityTagsEnabled } from "../src/native/identityTags";
import { insertMention, mentionLookupEnabled } from "../src/native/mentionSuggestions";
import { deleteOwnedFeedPost, feedAction, isFeedId, moderateFeedText, publishFeedPoll, readFeedChecks, readFeedComments, readFeedPage, readExploreFeedPage, readSavedFeedPage, readFeedSaved, readSharedFeedPost, toggleFeedCheck, validatedPollOptions, type FeedComment, type FeedCursor, type FeedPost } from "../src/native/feedClient";
const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
type CommentPage = { rows: FeedComment[]; more: boolean; offset: number; loading: boolean; error: string };
export function FeedScreen({ initialReels = false }: { initialReels?: boolean }) {
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const theme = useEntryTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ post?: string; comments?: string; share?:string; collection?: string; tags?: string; tagPost?: string }>();
  const linkedId = typeof params.post === "string" && isFeedId(params.post) ? params.post : undefined;
  const { account, loading: accountLoading, error: accountError, retry, refreshOnFocus } = useNativeAccount();
  const { offline } = useNetwork();
  const uid = account?.user.id;
  const canRead = Boolean(uid && account?.features.canReadHoopFeed && !offline);
  const canWrite = Boolean(uid && account?.features.canWriteHoopFeed && !offline);
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [postMenu, setPostMenu] = useState<{scope:string;id:string}|null>(null);
  const [collections,setCollections]=useState<{scope:string;postId?:string}|null>(null);
  const [sharePanel,setSharePanel]=useState<{scope:string;id:string}|null>(null);
  const [tagPanel,setTagPanel]=useState<{scope:string;postId?:string;initialTab?:"requests"|"tagged";selected?:DraftPlayerTag[]}|null>(null);
  const tagEntryConsumed=useRef(false);
  const tagPostConsumed=useRef("");
  const shareEntryConsumed=useRef("");
  const [tagAfter,setTagAfter]=useState<{owner:string;enabled:boolean}>({owner:"",enabled:false});
  const [directoryDraft,setDirectoryDraft]=useState<{owner:string;tag?:FeedDirectoryTag}>({owner:""});
  const directoryTag=directoryDraft.owner===uid?directoryDraft.tag:undefined;
  const [selectedTags,setSelectedTags]=useState<{owner:string;items:DraftPlayerTag[]}>({owner:"",items:[]});
  const [mediaBusy,setMediaBusy]=useState(false);
  const [mediaSelected,setMediaSelected]=useState(false);
  const [mediaMode, setMediaMode] = useState(false);
  const [reels, setReels] = useState(initialReels);
  const [savedMode, setSavedMode] = useState<{ owner: string; enabled: boolean }>({ owner: "", enabled: false });
  const savedOnly = !reels && savedMode.owner === uid && savedMode.enabled;
  const [explore, setExplore] = useState<{ owner: string; active: boolean; search: string; applied: string; filter: ExploreFilter; target: ExploreTarget }>({ owner: "", active: false, search: "", applied: "", filter: "all", target: "posts" });
  const exploring = !reels && !savedOnly && explore.owner === uid && explore.active;
  useEffect(() => { setExplore({ owner: "", active: false, search: "", applied: "", filter: "all", target: "posts" }); }, [uid]);
  useEffect(() => { if (linkedId) { setSavedMode({ owner: "", enabled: false }); setExplore({ owner: "", active: false, search: "", applied: "", filter: "all", target: "posts" }); } }, [linkedId]);
  // A collection link selects only the current account's existing saved tab.
  // A shared-post link takes precedence; no private IDs are passed in navigation.
  const collectionEntry = useRef<{ owner: string; collection: string; consumed: boolean } | null>(null);
  useEffect(() => {
    if ((params.collection !== "saved" && params.collection !== "mine") || linkedId || initialReels) { collectionEntry.current = null; return; }
    if (!uid || !canRead) return;
    if (collectionEntry.current?.owner === uid && collectionEntry.current.collection === params.collection && collectionEntry.current.consumed) return;
    collectionEntry.current = { owner: uid, collection: params.collection, consumed: true };
    setReels(false);
    setSavedMode({ owner: uid, enabled: params.collection === "saved" });
    setExplore({ owner: uid, active: params.collection === "mine", search: "", applied: "", filter: "all", target: params.collection === "mine" ? "mine" : "posts" });
  }, [params.collection, linkedId, initialReels, uid, canRead]);
  const exploreSearch = exploring ? explore.applied : "";
  const exploreFilter = exploring ? explore.filter : "all";
  const exploreTarget = exploring ? explore.target : "posts";
  const scope = JSON.stringify([uid ?? "",reels,savedOnly,exploring,exploreSearch,exploreFilter,exploreTarget]);
  const viewer = useRef({ uid, canRead, scope });
  useLayoutEffect(() => { viewer.current = { uid, canRead, scope }; }, [uid, canRead, scope]);
  const focused = useActiveScreen();
  const [storyOwner, setStoryOwner] = useState<string | null>(null);
  useFocusEffect(refreshOnFocus);
  const [rows, setRows] = useState<{ scope: string; posts: FeedPost[] }>({ scope: "", posts: [] });
  const [next, setNext] = useState<FeedCursor | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refreshRequest = useRef<number | null>(null);
  const generation = useRef(0);
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const [checks, setChecks] = useState<Record<string, { count: number; mine: boolean }>>({});
  const [checkPulses, setCheckPulses] = useState<{ scope: string; values: Record<string, number> }>({ scope: "", values: {} });
  const [saved, setSaved] = useState<Record<string, boolean | undefined>>({});
  const requests = useRef(new Set<string>());
  const [pendingByCaller, setPending] = useState<Record<string, boolean>>({});
  const pending: Record<string, boolean> = Object.fromEntries(Object.entries(pendingByCaller).filter(([requestKey])=>requestKey.startsWith(`${uid}:`)).map(([requestKey,value])=>[requestKey.slice(String(uid).length+1),value]));
  const [draft, setDraft] = useNativeDraft(`feed:post:${uid ?? ""}`, uid);
  const [locationDraft,setLocationDraft]=useState({owner:"",text:"",open:false});
  const location=locationDraft.owner===uid?locationDraft.text:"";
  const draftSnapshot = useRef({ draft, location });
  useLayoutEffect(() => { draftSnapshot.current = { draft, location }; }, [draft, location]);
  const composerBusy=Boolean(pending.post||mediaBusy||pending["publication-recovery"]);
  function closeComposer(){if(composerBusy)return;if(mediaSelected){Alert.alert("Discard selected media?","Your written caption is kept, but selected media will need to be added again.",[{text:"Keep editing",style:"cancel"},{text:"Close",style:"destructive",onPress:()=>{Keyboard.dismiss();setComposerExpanded(false);setMediaMode(false);setMediaSelected(false);}}]);return;}Keyboard.dismiss();setComposerExpanded(false);}
  function closePublishedComposer(text:string, postedLocation:string) {
    if (viewer.current.scope !== scope || !viewer.current.canRead || draftSnapshot.current.draft !== text || draftSnapshot.current.location !== postedLocation) return;
    Keyboard.dismiss(); setComposerExpanded(false); setMediaMode(false);
  }
  const [poll, setPoll] = useState({ owner: "", enabled: false, options: ["", ""] });
  const pollEnabled = poll.owner === uid && poll.enabled;
  const pollOptions = poll.owner === uid ? poll.options : ["", ""];
  let pollValid = !pollEnabled;
  if (pollEnabled) { try { validatedPollOptions(pollOptions); pollValid = true; } catch { /* Keep the draft editable until valid. */ } }
  const [drafts, setDrafts] = useState<{ owner: string; values: Record<string, string> }>({ owner: "", values: {} });
  const [comments, setComments] = useState<{ owner: string; values: Record<string, CommentPage> }>({ owner: "", values: {} });
  const [reply, setReply] = useState<{ owner: string; postId: string; id: string; name: string } | null>(null);
  const [autoOpened, setAutoOpened] = useState<string | undefined>(undefined);
  const [openComments, setOpenComments] = useState<Record<string, boolean>>({});
  const commentEpoch = useRef(0);
  const commentRequests = useRef(new Map<string, symbol>());
  useLayoutEffect(() => {
    commentEpoch.current++; commentRequests.current.clear();
    setComments({owner:"",values:{}}); setOpenComments({}); setAutoOpened(undefined);
    return () => { commentEpoch.current++; commentRequests.current.clear(); };
  }, [uid, canRead, scope, focused]);
  const [visible, setVisible] = useState(new Set<string>());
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
  const [blocksVersion, setBlocksVersion] = useState(0);
  const [blockedCreators, setBlockedCreators] = useState<{ owner: string; ids: string[]; ready: boolean; failed: boolean }>({ owner: "", ids: [], ready: false, failed: false });
  useEffect(() => {
    if (!uid || !canRead || !focused) { setBlockedCreators({ owner: "", ids: [], ready: false, failed: false }); return; }
    let alive = true;
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 12000);
    setBlockedCreators({ owner: uid, ids: [], ready: false, failed: false });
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
        if (alive && !controller.signal.aborted && viewer.current.uid === uid && viewer.current.canRead) setBlockedCreators({ owner: uid!, ids: data.map(row => row.blocked_id), ready: true, failed: false });
        else if (alive && viewer.current.uid === uid) setBlockedCreators({ owner: uid!, ids: [], ready: true, failed: true });
      } catch { if (alive && viewer.current.uid === uid) setBlockedCreators({ owner: uid!, ids: [], ready: true, failed: true }); }
      finally { clearTimeout(deadline); }
    }
    void loadBlocks();
    return () => { alive = false; clearTimeout(deadline); controller.abort(); };
  }, [uid, canRead, focused, blocksVersion]);
  const viewability = useMemo(() => ({ itemVisiblePercentThreshold: reels ? 75 : 30 }), [reels]);
  const viewChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken<FeedPost>[] }) => {
    const candidates = viewableItems.filter(item => item.isViewable).map(item => item.item.id);
    setVisible(previous => {
      const nextIds = reels ? candidates.slice(0, 1) : candidates;
      if (previous.size === nextIds.length && nextIds.every(id => previous.has(id))) return previous;
      return new Set(nextIds);
    });
  }, [reels]);

  const [height, setHeight] = useState(600);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!focused) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [focused]);
  const load = useCallback(async (cursor?: FeedCursor) => {
    // The legacy storage-video list is not an approved HoopReels streaming source.
    // Keep this mode fail-closed until the provider-backed viewer is integrated.
    if (!uid || !canRead || reels) return;
    const current = ++generation.current;
    setLoading(true); setLoadError("");
    try {
      const [page, shared] = await Promise.all([savedOnly ? readSavedFeedPage(supabase, uid, cursor) : exploring ? readExploreFeedPage(supabase,uid,exploreFilter,exploreSearch,exploreTarget,cursor) : readFeedPage(supabase, uid, cursor, reels), !savedOnly && !exploring && !cursor && linkedId ? readSharedFeedPost(supabase, uid, linkedId) : null]);
      const posts = shared && (!reels || shared.video_url) && !page.posts.some(post => post.id === shared.id) ? [shared, ...page.posts] : page.posts;
      if (current !== generation.current || viewer.current.scope !== scope || !viewer.current.canRead) return;
      // Normal feed/explore posts are independently authorized. Do not wait
      // for optional engagement metadata to display them. Saved collections
      // still wait for verified saved state, and block filtering remains intact.
      if (!savedOnly) {
        const incoming = new Set(posts.map(post => post.id));
        setChecks(previous => cursor ? Object.fromEntries(Object.entries(previous).filter(([id]) => !incoming.has(id))) : {});
        setSaved(previous => cursor ? Object.fromEntries(Object.entries(previous).filter(([id]) => !incoming.has(id))) : {});
        setRows(previous => ({ scope, posts: cursor && previous.scope === scope ? [...new Map([...previous.posts, ...posts].map(post => [post.id, post])).values()] : posts }));
      }
      const [checkResult, savedResult] = await Promise.allSettled([readWithDeadline(() => readFeedChecks(supabase, posts.map(post => post.id), uid)), readWithDeadline(() => readFeedSaved(supabase, uid, posts.map(post => post.id)))]);
      const activity = checkResult.status === "fulfilled" ? checkResult.value : [];
      const activityFailed = checkResult.status === "rejected";
      if (current !== generation.current || viewer.current.scope !== scope || !viewer.current.canRead) return;
      if (savedOnly) setRows(previous => ({ scope, posts: cursor && previous.scope === scope ? [...new Map([...previous.posts, ...posts].map(post => [post.id, post])).values()] : posts }));
      setNext(page.next);
      setSaved(previous => {
        const result: Record<string, boolean | undefined> = cursor ? { ...previous } : {};
        for (const post of posts) result[post.id] = savedResult.status === "fulfilled" ? savedResult.value.includes(post.id) : undefined;
        return result;
      });
      setChecks(previous => {
        const result = cursor ? { ...previous } : {};
        const ids = new Set(posts.map(post => post.id));
        for (const item of activity) { const count = Number(item.checks_count); if (ids.has(item.post_id) && Number.isSafeInteger(count) && count >= 0) result[item.post_id] = { count, mine: item.checked_by_me === true }; }
        return result;
      });
      if (activityFailed) setMessage("Posts loaded. Check totals could not be verified.");
      else if (!savedOnly && !exploring && !cursor && linkedId && !shared) setMessage("The shared post is unavailable for this account.");
    } catch { if (current === generation.current) setLoadError("HoopFeed could not load. Try again."); }
    finally { if (current === generation.current) setLoading(false); }
  }, [uid, canRead, reels, linkedId, scope, savedOnly, exploring, exploreFilter, exploreSearch, exploreTarget]);
  useEffect(() => {
    refreshRequest.current = null;
    setRefreshing(false);
    setRows({ scope, posts: [] }); setNext(null); setChecks({}); setCheckPulses({ scope, values: {} }); setSaved({}); setOpenComments({}); setMessage("");
    if (canRead && !reels) void load(); else setLoading(false);
    // This is an async request generation counter, not a mounted node reference.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { generation.current++; };
  }, [canRead, load, scope, reels]);
  async function refreshFeed() {
    if (refreshRequest.current !== null) return;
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
    if (!canWrite || !draft.trim() || !pollValid) return;
    const text = draft;
    await action("post", async () => {
      if(!uid)throw Error("Sign in required.");
      const posted=await sendWithPublicationReceipt(uid,async publicationId=>{
        if (pollEnabled) return publishFeedPoll(origin, await token(), text, pollOptions, firstPartyTextFormFetch, location,publicationId,directoryTag);
        return moderateFeedText(origin, await token(), "post", text, undefined, firstPartyTextFormFetch, undefined, location,publicationId,directoryTag);
      });
      closePublishedComposer(text, location);
      setDraft(current => current === text ? "" : current);
      setPoll(current => current.owner === uid ? { owner: uid!, enabled: false, options: ["", ""] } : current);
      setLocationDraft(current=>current.owner===uid&&current.text===location?{owner:uid!,text:"",open:false}:current);
      if (viewer.current.scope === scope && viewer.current.canRead) { setMessage("Published after safety checks."); await load(); if(tagAfter.owner===uid&&tagAfter.enabled&&typeof posted==="string"&&isFeedId(posted)&&identityTagsEnabled&&mentionLookupEnabled){setTagPanel({scope,postId:posted,selected:selectedTags.owner===uid?selectedTags.items:[]});} setTagAfter({owner:uid,enabled:false});setSelectedTags({owner:uid,items:[]});setDirectoryDraft({owner:uid}); }
    });
  }
  async function recoverPublication(){
    if(!uid||!canWrite)return;
    await action("publication-recovery",async()=>{
      const state=await recoverNativePublication(origin,uid,await token());
      if(viewer.current.uid!==uid)return;
      setMessage(state?recoveryMessage(state):"No pending publication.");
      if(state==="published")await load();
    });
  }
  const loadComments = useCallback(async (postId: string, offset = 0) => {
    if (!uid || !canRead || !focused) return;
    const owner = uid;
    const epoch = commentEpoch.current;
    const requestId = Symbol(postId);
    commentRequests.current.set(postId, requestId);
    const isCurrent = () => commentEpoch.current === epoch && commentRequests.current.get(postId) === requestId && viewer.current.uid === owner && viewer.current.scope === scope && viewer.current.canRead;
    setComments(previous => ({ owner, values: { ...(previous.owner === owner ? previous.values : {}), [postId]: { rows: previous.owner === owner && offset ? previous.values[postId]?.rows ?? [] : [], more: false, offset, loading: true, error: "" } } }));
    try {
      const page = await readFeedComments(supabase, postId, offset, owner);
      if (!isCurrent()) return;
      setComments(previous => ({ owner, values: { ...(previous.owner === owner ? previous.values : {}), [postId]: { rows: offset && previous.owner === owner ? [...new Map([...(previous.values[postId]?.rows ?? []), ...page.comments].map(row => [row.id, row])).values()].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)) : page.comments, more: page.more, offset, loading: false, error: "" } } }));
    } catch { if (isCurrent()) setComments(previous => ({ owner, values: { ...(previous.owner === owner ? previous.values : {}), [postId]: { rows: previous.owner === owner ? previous.values[postId]?.rows ?? [] : [], more: false, offset, loading: false, error: "Comments could not load. Tap Comments to retry." } } })); }
    finally { if(commentRequests.current.get(postId) === requestId) commentRequests.current.delete(postId); }
  }, [uid, canRead, focused, scope]);
  useEffect(() => {
    if (params.comments !== "1" || !linkedId || reels || autoOpened === linkedId || rows.scope !== scope || !rows.posts.some(post => post.id === linkedId)) return;
    setAutoOpened(linkedId); setOpenComments(previous => ({ ...previous, [linkedId]: true })); void loadComments(linkedId);
  }, [params.comments, linkedId, reels, autoOpened, rows, scope, loadComments]);
  const blocksVerified = focused && blockedCreators.owner === uid && blockedCreators.ready && !blockedCreators.failed;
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
  const displayPosts = exploring ? posts.filter(post => (exploreTarget !== "mine" || post.author_id === uid) && matchesFeedExplore(post, exploreFilter, exploreSearch, exploreTarget)) : posts;
  const pulseTopics = !exploring && !savedOnly && !reels ? loadedFeedTopics(posts) : [];
  const sharePost = uid && focused && canRead && blocksVerified && !reels && sharePanel?.scope === scope ? displayPosts.find(post => post.id === sharePanel.id) : undefined;
  const collaborationEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_COLLABORATIVE_POSTS_ENABLED==="true";
  const tagPost=tagPanel?.postId?displayPosts.find(post=>post.id===tagPanel.postId&&(post.author_id===uid||collaborationEnabled)&&post.expires_at===null&&!post.shared_post_id):undefined;
  useEffect(()=>{if(params.share!=="1"||!linkedId||shareEntryConsumed.current===linkedId||reels||!uid||!focused||!canRead||!blocksVerified||!displayPosts.some(post=>post.id===linkedId))return;shareEntryConsumed.current=linkedId;setSharePanel({scope,id:linkedId});},[params.share,linkedId,reels,uid,focused,canRead,blocksVerified,displayPosts,scope]);
  const tagVisible=identityTagsEnabled && mentionLookupEnabled && Boolean(uid && focused && canRead && blocksVerified && !reels && tagPanel?.scope===scope && (!tagPanel.postId || tagPost));
  useEffect(()=>{
   if(params.tagPost!=="1"||!linkedId||tagPostConsumed.current===linkedId||!uid||!canWrite||!focused||!blocksVerified||!identityTagsEnabled||!mentionLookupEnabled)return;
   if(!displayPosts.some(post=>post.id===linkedId&&post.author_id===uid&&post.expires_at===null&&!post.shared_post_id))return;
   tagPostConsumed.current=linkedId;setTagPanel({scope,postId:linkedId});
  },[params.tagPost,linkedId,uid,canWrite,focused,blocksVerified,displayPosts,scope]);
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
  useEffect(() => { setSharePanel(null); setPostMenu(null); setCollections(null); }, [scope, focused]);
  useEffect(() => { if (sharePanel && !sharePost) setSharePanel(null); }, [sharePanel, sharePost]);
  const currentReelIndex = reels ? posts.findIndex(post => visible.has(post.id)) : -1;
  const nextReelId = currentReelIndex >= 0 ? posts[currentReelIndex + 1]?.id ?? null : null;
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
      setBlockedCreators(current => ({ owner: uid, ids: [...new Set([...(current.owner === uid ? current.ids : []), authorId])], ready: true, failed: false }));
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
  function confirmDelete(post: FeedPost) {
    if (!uid || post.author_id !== uid) return;
    Alert.alert("Delete your post?", "This removes the post from HoopFeed. This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete post", style: "destructive", onPress: () => void action(`delete:${post.id}`, async () => {
        await token();
        await deleteOwnedFeedPost(supabase, uid, post.id);
        if (viewer.current.uid !== uid || viewer.current.scope !== scope) return;
        setRows(previous => previous.scope === scope
          ? { scope, posts: previous.posts.filter(item => item.id !== post.id) }
          : previous);
      }) },
    ]);
  }
  function openTopic(topic: string) {
    if (!uid || !focused || !blocksVerified || !viewer.current.canRead || viewer.current.uid !== uid || viewer.current.scope !== scope) return;
    const search = cleanExploreSearch(topic);
    if (search !== topic || !splitFeedTopics(search).some(part=>part.topic && part.text === search)) return;
    Keyboard.dismiss();
    setReels(false);
    setSavedMode({owner:uid,enabled:false});
    setExplore({owner:uid,active:true,search,applied:search,filter:"all",target:"posts"});
  }
  function openMention(mention:string) {
    if (!uid || !focused || !blocksVerified || !viewer.current.canRead || viewer.current.uid !== uid || viewer.current.scope !== scope || !canBrowsePlayers(account?.user.accountType)) return;
    if (!/^@[A-Za-z0-9_]{3,20}$/.test(mention)) return;
    Keyboard.dismiss();
    router.push({pathname:"/search",params:{q:mention}});
  }
  function socialText(body:string) {
    return splitFeedSocialText(body).map((part,index)=>{
      if (part.kind === "topic") return <Text key={index} accessibilityRole="link" accessibilityLabel={`Explore ${part.text}`} onPress={()=>openTopic(part.text)} style={{color:theme.accent,fontWeight:"600"}}>{part.text}</Text>;
      if (part.kind === "mention" && canBrowsePlayers(account?.user.accountType)) return <Text key={index} accessibilityRole="link" accessibilityLabel={`Search public players for ${part.text}`} onPress={()=>openMention(part.text)} style={{color:theme.accent,fontWeight:"600"}}>{part.text}</Text>;
      return part.text;
    });
  }
  const textStyle = { color: theme.foreground };
  const linkStyle = { color: theme.accent };
  const touch = { minHeight: 44, paddingHorizontal: 6, borderWidth: 0, borderRadius: 9, backgroundColor: "transparent", justifyContent: "center" as const };
  if (accountLoading) return <View style={{ flex: 1, justifyContent: "center", backgroundColor: theme.background }}><HoopCheckLoading label="Checking HoopFeed access…" /></View>;
  if (!account || !canRead) return <View style={{ flex: 1, padding: 24, gap: 20, justifyContent: "center", backgroundColor: theme.background }}>
    <CommunityWordmark size={24} />
    <Text style={textStyle}>{offline ? "Reconnect to verify community access." : account ? "An active HoopCheck membership is required to use HoopFeed." : accountError}</Text>
    <Button secondary onPress={retry}>Verify access again</Button><Button secondary onPress={() => router.push("/account")}>Your account</Button>
  </View>;
  return <SafeAreaView edges={["top", "left", "right", "bottom"]} style={{ flex: 1, backgroundColor: theme.background }}>
    <View style={{paddingHorizontal:16,paddingTop:8,paddingBottom:9,gap:6}}><View style={{flexDirection:"row",alignItems:"center",gap:7}}><BrandMark size={28}/><CommunityWordmark size={24}/><View style={{flex:1}}/><Text style={{color:theme.accent,fontSize:10,fontWeight:"800",letterSpacing:1}}>THE NETWORK</Text></View><View style={{height:2,backgroundColor:theme.foreground}}/></View>
    <GlassSurface navigation style={{
      marginHorizontal: 14, marginBottom: 6, padding: 2,
      borderRadius: 10, borderWidth: 0, flexDirection: "row", alignItems: "center", gap: 6,
    }}>
      <View accessibilityRole="tablist" style={{ flex: 1, flexDirection: "row", gap: 6 }}>
        {[false, true].map(value => <Pressable key={String(value)}
          accessibilityRole="tab" accessibilityLabel={value ? "Reels" : "HoopFeed"}
          accessibilityState={{ selected: reels === value }}
          aria-selected={reels === value} onPress={() => setReels(value)}
          style={({ pressed }) => ({
            flex: 1, minHeight: 44, justifyContent: "center", alignItems: "center",
            borderRadius: 8, opacity: pressed ? .7 : 1,
            backgroundColor: reels === value ? theme.foreground : "transparent",
          })}>
          <Text style={{ color: reels === value ? theme.background : theme.foreground,
            fontSize: 15, fontFamily: "HoopCheckDisplay", fontWeight: "700" }}>
            {value ? "REELS" : "POSTS"}
          </Text>
        </Pressable>)}
      </View>
    </GlassSurface>
    {reels&&nativeReelSubmissionsEnabled&&account.user.accountType==="player"?<View style={{paddingHorizontal:14,paddingVertical:4}}><Button secondary onPress={()=>router.push("/account/reel-submissions")}>My Reel submissions</Button></View>:null}
    {!reels && <View accessibilityRole="tablist" style={{flexDirection:"row",gap:6,paddingHorizontal:14,paddingBottom:4}}>{(["all","saved","explore"] as const).map(value => { const selected = value === "explore" ? exploring : value === "saved" ? savedOnly : !savedOnly && !exploring; return <Pressable key={value} testID={`feed-tab-${value}`} accessibilityRole="tab" accessibilityState={{selected}} onPress={()=>{setSavedMode({owner:uid!,enabled:value==="saved"});setExplore(current=>({owner:uid!,active:value==="explore",search:current.owner===uid?current.search:"",applied:current.owner===uid?current.applied:"",filter:current.owner===uid?current.filter:"all",target:current.owner===uid?current.target:"posts"}));}} style={{flex:1,minHeight:44,paddingHorizontal:6,alignItems:"center",justifyContent:"center",borderRadius:theme.radius.control,borderWidth:1,borderColor:selected?theme.accent:theme.border,backgroundColor:selected?theme.accentSurface:theme.surface}}><Text style={{color:selected?theme.accentText:theme.foreground,fontWeight:"700",textAlign:"center"}}>{ft(value==="saved"?"Saved posts":value==="explore"?"Explore":"All posts")}</Text></Pressable>;})}</View>}
    {identityTagsEnabled && mentionLookupEnabled && uid && focused && blocksVerified && !reels?<View style={{paddingHorizontal:14,paddingVertical:4}}><Button secondary onPress={()=>setTagPanel({scope})}>Tag requests &amp; tagged posts</Button></View>:null}
    {process.env.EXPO_PUBLIC_HOOPCHECK_BOOKMARK_COLLECTIONS_ENABLED === "true" && savedOnly && blocksVerified &&
      <Button secondary onPress={() => setCollections({scope})}>Manage saved collections</Button>}
    {photoStoriesEnabled && !reels && !savedOnly && !exploring && uid && focused && blocksVerified ? <View style={{paddingHorizontal:14,paddingVertical:4}}><Button secondary onPress={()=>setStoryOwner(uid)}>Photo Stories</Button></View> : null}
    {photoStoriesEnabled && uid && storyOwner===uid && focused && canRead && blocksVerified && !reels ? <PhotoStories key={uid} uid={uid} canWrite={canWrite} blockedIds={blockedCreators.ids} onClose={()=>setStoryOwner(null)} onBlock={async id=>{await blockAccount(id);}} /> : null}
    {exploring ? <View style={{paddingHorizontal:14,paddingVertical:6,gap:6}} testID="hoopfeed-explore">
      <TextInput accessibilityLabel="Search authorized HoopFeed posts or creators" placeholder={exploreTarget==="creators"?"Search creator name":exploreTarget==="mine"?"Search my posts":"Search posts or #topics"} placeholderTextColor={theme.muted} maxLength={100} value={explore.search} onChangeText={search=>setExplore(current=>current.owner===uid?{...current,search}:current)} returnKeyType="search" onSubmitEditing={()=>setExplore(current=>({...current,applied:cleanExploreSearch(current.search)}))} style={{color:theme.foreground,backgroundColor:theme.input,minHeight:52,borderWidth:1,borderColor:theme.border,borderRadius:theme.radius.control,paddingHorizontal:12,fontSize:16}} />
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{(["posts","creators","mine"] as const).map(target=><Button key={target} secondary={exploreTarget!==target} onPress={()=>setExplore(current=>({...current,target,applied:cleanExploreSearch(current.search)}))}>{target==="posts"?"Post text":target==="mine"?"My posts":"Creator name"}</Button>)}<Button secondary onPress={()=>setExplore(current=>({...current,applied:cleanExploreSearch(current.search)}))}>{ft("Search")}</Button></View>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:5}}>{exploreFilters.map(filter=><Pressable key={filter} accessibilityRole="button" accessibilityState={{selected:explore.filter===filter}} onPress={()=>setExplore(current=>current.owner===uid?{...current,filter}:current)} style={{minHeight:44,justifyContent:"center",paddingHorizontal:10,borderRadius:theme.radius.pill,borderWidth:1,borderColor:explore.filter===filter?theme.accent:theme.border}}><Text style={{color:explore.filter===filter?theme.accentText:theme.foreground}}>{ft(filter==="all"?"All":filter==="discussion"?"Discussion":filter==="media"?"Media":"Polls")}</Text></Pressable>)}</View>
      <Text style={{color:theme.muted,fontSize:12}}>Search approved posts and #topics available to your account. Creator search matches display names on visible posts.</Text>
    </View>:null}
    {message || loadError ? <Text accessibilityLiveRegion="polite"
      style={{ color: theme.muted, paddingHorizontal: 18, marginTop: 4 }}>{loadError || message}</Text> : null}
    {reels ? (nativeCuratedReelsEnabled && uid && focused && blocksVerified && hiddenReels.owner === uid && mutedCreators.owner === uid ? <CuratedReels key={uid} owner={uid} origin={origin} canWrite={canWrite} canBrowseProfiles={canBrowsePlayers(account.user.accountType)} onComments={id=>router.push({pathname:"/feed",params:{post:id,comments:"1"}})} onShare={id=>router.push({pathname:"/feed",params:{post:id,share:"1"}})} onProfile={id=>router.push({pathname:"/players/[id]",params:{id}})} hiddenIds={hiddenReels.ids} excludedAuthors={[...blockedCreators.ids, ...mutedCreators.ids]} onHide={id=>void hideReel(id)} onHideCreator={id=>void hideCreator(id)} onBlock={id=>void blockAccount(id)} onReport={id=>router.push({pathname:"/account/support",params:{reportReel:id}})} onBack={()=>setReels(false)} /> : <View testID="hoopreels-provider-hold" style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24, paddingBottom: 100, backgroundColor:theme.surface }}>
      <Ionicons name="play-circle-outline" size={64} color={theme.accent} />
      <CommunityWordmark reels size={22} />
      <Text accessibilityLiveRegion="polite" style={{ color: theme.muted, textAlign: "center" }}>{!nativeCuratedReelsEnabled ? "HoopReels is not available yet." : blockedCreators.owner === uid && blockedCreators.failed ? "Reels safety preferences could not be verified. Refresh to retry." : "Checking Reels access and preferences…"}</Text>
      {nativeCuratedReelsEnabled && blockedCreators.owner === uid && blockedCreators.failed ? <Button secondary onPress={() => setBlocksVersion(version => version + 1)}>Retry Reels access</Button> : null}
      <Button secondary onPress={() => setReels(false)}>Back to HoopFeed</Button>
    </View>) : <FlatList key={reels ? "reels" : savedOnly ? "saved-posts" : exploring ? "explore-posts" : "posts"} keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} style={{ flex: 1 }} onLayout={event => setHeight(event.nativeEvent.layout.height)} data={displayPosts} keyExtractor={post => post.id} contentContainerStyle={{ padding: 0, paddingTop: 4, paddingBottom: 20, gap: reels ? 0 : 8 }} keyboardShouldPersistTaps="handled" initialNumToRender={reels ? 2 : 4} maxToRenderPerBatch={reels ? 2 : 4} windowSize={reels ? 3 : 5} pagingEnabled={reels} getItemLayout={reels && height > 0 ? (_items, index) => ({ length: height, offset: height * index, index }) : undefined} viewabilityConfig={viewability} onViewableItemsChanged={viewChanged}
      ListHeaderComponent={!reels && !savedOnly && !exploring ? <View style={{ marginBottom: 2, gap: 7 }}>
        {pulseTopics.length?<View style={{paddingHorizontal:14,gap:6}}><Text accessibilityRole="header" style={{color:theme.foreground,fontSize:16,fontWeight:"800"}}>HoopPulse</Text><Text style={{color:theme.muted,fontSize:12}}>Topics repeated in your loaded feed</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>{pulseTopics.map(({topic,count})=><Pressable key={topic} accessibilityRole="button" accessibilityLabel={`${topic}, ${count} loaded posts`} onPress={()=>openTopic(topic)} style={{minHeight:44,justifyContent:"center",paddingHorizontal:12,borderRadius:22,backgroundColor:theme.elevatedSurface}}><Text style={{color:theme.accent,fontWeight:"700"}}>{topic} · {count}</Text></Pressable>)}</ScrollView></View>:null}
        {!composerExpanded ? <View style={{flexDirection:"row",alignItems:"center",gap:4,borderWidth:1,borderColor:theme.border,paddingHorizontal:8,paddingVertical:5,marginHorizontal:12,borderRadius:theme.radius.card,backgroundColor:theme.surface}}>
          <Pressable accessibilityRole="button" accessibilityLabel="Create HoopFeed post" disabled={!canWrite} onPress={()=>{setMessage("");setComposerExpanded(true);setMediaMode(false);}} style={{flex:1,minHeight:44,flexDirection:"row",alignItems:"center",gap:7}}><View style={{width:32,height:32,borderRadius:10,backgroundColor:canWrite?theme.button:theme.elevatedSurface,justifyContent:"center",alignItems:"center"}}><Ionicons name="create-outline" size={19} color={canWrite?theme.onButton:theme.muted}/></View><Text numberOfLines={1} style={{color:theme.foreground,fontSize:13,fontWeight:"700",flex:1}}>What’s happening on your court?</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Add photo or video to HoopFeed" disabled={!canWrite} onPress={()=>{setMessage("");setComposerExpanded(true);setMediaMode(true);setPoll(current=>({...current,owner:uid!,enabled:false}));}} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="images-outline" size={22} color={theme.accent}/></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Create HoopFeed poll" disabled={!canWrite} onPress={()=>{setMessage("");setComposerExpanded(true);setMediaMode(false);setPoll(current=>({owner:uid!,enabled:true,options:current.owner===uid?current.options:["",""]}));}} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="stats-chart-outline" size={20} color={theme.accent}/></Pressable>
        </View> : null}

        {!canWrite ? <Text style={{ color: theme.muted, marginTop: 8 }}>Your membership does not include posting.</Text> : null}
      </View> : null}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshFeed} tintColor={theme.accent} colors={[theme.accent]} progressBackgroundColor={theme.surface} />}
      ListEmptyComponent={loading || (canRead && (!focused || blockedCreators.owner !== uid || !blockedCreators.ready)) ? <View style={{ paddingHorizontal: theme.spacing.lg }}><Skeleton compact rows={3} label="Loading HoopFeed" /></View> : <View style={{ padding: 24, gap: 12 }}><Text style={textStyle}>{loadError || (blockedCreators.failed ? "Blocked accounts could not be verified. Refresh to retry." : savedOnly ? (next ? "No accessible saved posts in this page. Load more to check the next page." : "No accessible saved posts found.") : exploring ? (next ? "No accessible matches on this page. Load more to continue searching." : "No matching accessible posts.") : reels ? "No video posts are available in this page." : "No posts are available in this page.")}</Text><Button secondary onPress={refreshFeed}>{ft("Refresh")}</Button></View>}
      renderItem={({ item: post }) => {
        const rawPage = comments.owner === uid ? comments.values[post.id] : undefined;
        const page = rawPage ? {...rawPage, rows:rawPage.rows.filter(comment=>!blockedCreators.ids.includes(comment.author_id))} : undefined;
        const replyTarget = reply && reply.owner === uid && reply.postId === post.id && page?.rows.some(comment=>comment.id===reply.id) ? reply : null;
        const commentDraft = drafts.owner === uid ? drafts.values[post.id] ?? "" : "";
        const photos = (Array.isArray(post.image_urls) && post.image_urls.length ? post.image_urls : post.image_url ? [post.image_url] : []).filter((value): value is string => typeof value === "string").slice(0, 4);
        const options = Array.isArray(post.poll_options) ? post.poll_options.filter((value): value is string => typeof value === "string").slice(0, 6).map(value => value.slice(0, 120)) : [];
        return <View style={reels ? { height, padding: 9 } : { paddingHorizontal: 12 }}><View testID={`feed-post-${post.id}`} style={{
          padding: reels ? theme.spacing.md : 14, gap: reels ? theme.spacing.sm : 10,
          backgroundColor: theme.surface, borderWidth: reels ? 0 : 1, borderBottomWidth: reels ? 2 : 1, borderColor: theme.border,
          borderRadius: reels ? theme.courtside.card.radius : 12,
          borderCurve: "continuous", ...(reels ? { flex: 1 } : {}),
        }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <ProfileAvatar url={post.profiles?.avatar_moderation_status === "approved" ? post.profiles.avatar_url : null} name={post.profiles?.display_name || "HoopCheck member"} size={44} />
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}><Text style={{ ...textStyle, fontFamily: theme.type.ui.fontFamily, fontWeight: "700", fontSize: 16 }}>{post.profiles?.display_name || "HoopCheck member"}</Text><Text style={{ color: theme.muted, ...theme.type.caption }}>{formatNativeRelativeTime(language,post.created_at,now)}</Text></View>
            {uid ? <Pressable accessibilityRole="button" accessibilityLabel="Post options" accessibilityState={{expanded:postMenu?.scope===scope&&postMenu.id===post.id}} onPress={()=>{setSharePanel(null);setPostMenu(current=>current?.scope===scope&&current.id===post.id?null:{scope,id:post.id});}} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Ionicons name="ellipsis-horizontal" size={23} color={theme.muted}/></Pressable>:null}
          </View>
          {courtsideFeatures.playerHighlightCollection && canWrite && account.user.accountType === "player" && post.author_id === uid && post.expires_at === null && typeof post.is_pinned === "boolean" && postMenu?.scope === scope && postMenu.id === post.id ?
            <Button secondary disabled={Boolean(pending[`pin:${post.id}`])} onPress={() => void action(`pin:${post.id}`, async () => {
              await feedAction(origin, await token(), "pin", post.id, !post.is_pinned, firstPartyTextFormFetch);
              if (viewer.current.scope === scope && viewer.current.canRead) {
                setPostMenu(null);
                await load();
              }
            })}>{post.is_pinned ? "Remove profile highlight" : "Highlight on profile"}</Button> : null}
          {post.author_id===uid&&postMenu?.scope===scope&&postMenu.id===post.id?<Pressable accessibilityRole="button" accessibilityLabel="Delete your HoopFeed post" disabled={Boolean(pending[`delete:${post.id}`])} onPress={()=>{setPostMenu(null);confirmDelete(post);}} style={{...touch,alignSelf:"flex-end",flexDirection:"row",alignItems:"center",gap:6}}><Ionicons name="trash-outline" size={17} color={theme.accent}/><Text style={linkStyle}>{ft("Delete")}</Text></Pressable>:null}
          {identityTagsEnabled && mentionLookupEnabled && canWrite && !reels && post.author_id===uid && !post.expires_at && postMenu?.scope===scope && postMenu.id===post.id?<Button secondary onPress={()=>{setPostMenu(null);setTagPanel({scope,postId:post.id});}}>Tag accounts</Button>:null}
          {!reels&&postMenu?.scope===scope&&postMenu.id===post.id&&canLinkReelSource(nativeReelSubmissionsEnabled,canWrite,account.user.accountType,uid,post)?<Button secondary onPress={()=>{setPostMenu(null);router.push({pathname:"/account/reel-submissions",params:{post:post.id}});}}>Submit video for Reel review</Button>:null}
          {uid&&post.author_id!==uid&&postMenu?.scope===scope&&postMenu.id===post.id?<FeedReport key={`${scope}:${post.id}`} uid={uid} postId={post.id} authorId={post.author_id} active={()=>viewer.current.scope===scope&&viewer.current.canRead}/>:null}
          {post.shared_post_id && isFeedId(post.shared_post_id) ? <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: "/feed", params: { post: post.shared_post_id! } })} style={touch}>
            <Text style={linkStyle}>Reposted · View original post</Text>
          </Pressable> : null}
          {typeof post.post_location==="string"&&post.post_location.trim()?<View style={{flexDirection:"row",alignItems:"center",gap:4}}><Ionicons name="location-outline" size={14} color={theme.muted}/><Text numberOfLines={1} style={{color:theme.muted,fontSize:11,flex:1}}>{post.post_location.slice(0,100)}</Text></View>:null}
          {post.video_url ? <FeedMedia userId={uid!} postId={post.id} reference={post.video_url} video enabled={focused && visible.has(post.id)} preload={reels && focused && post.id === nextReelId} loop={reels} height={reels ? Math.max(120, height - 280) : 220} /> : photos.map(reference => <FeedMedia userId={uid!} key={reference} postId={post.id} reference={reference} enabled={focused && visible.has(post.id)} />)}
          {collaborationEnabled && identityTagsEnabled && mentionLookupEnabled && !post.shared_post_id && post.expires_at===null && <Pressable accessibilityRole="button" style={touch}
            onPress={() => setTagPanel({scope,postId:post.id})}><Text style={linkStyle}>Co-authors</Text></Pressable>}
          <FeedDirectoryTagLabel post={post}/>
          {post.body?<><FeedDisclosureLabel body={post.body}/><FeedTrustNotice body={post.body}/></>:null}
          {post.body ? <Text numberOfLines={reels ? 3 : undefined} style={{ ...textStyle, fontSize: 16, lineHeight: 24 }}>{socialText(post.body)}</Text> : null}
          {post.post_kind === "poll" && options.length ? <FeedPoll userId={uid!} postId={post.id} options={options} enabled={canWrite && focused} /> : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, paddingTop: 6, borderTopWidth: 1, borderColor: theme.border }}>
            <FeedCheckAction checked={checks[post.id]?.mine} count={checks[post.id]?.count}
              pulseKey={checkPulses.scope === scope ? checkPulses.values[post.id] ?? 0 : 0}
              disabled={!canWrite || !checks[post.id]} busy={Boolean(pending[`check:${post.id}`])}
              onPress={() => void action(`check:${post.id}`, async () => {
              await token();
              const wasChecked = checks[post.id]?.mine;
              let activity;
              try { activity = await toggleFeedCheck(supabase, uid!, post.id, wasChecked === true); }
              catch {
                if (viewer.current.uid === uid) setChecks(previous => { const result = { ...previous }; delete result[post.id]; return result; });
                throw new Error("Check status could not be confirmed. Refresh the feed before trying again.");
              }
              if (viewer.current.uid !== uid || viewer.current.scope !== scope || !viewer.current.canRead) return;
              const total = activity.find(row => row.post_id === post.id);
              if (total && Number.isSafeInteger(Number(total.checks_count)) && Number(total.checks_count) >= 0) {
                setChecks(previous => ({ ...previous, [post.id]: { count: Number(total.checks_count), mine: total.checked_by_me === true } }));
                if (wasChecked === false && total.checked_by_me === true) {
                  setCheckPulses(previous => ({
                    scope,
                    values: {
                      ...(previous.scope === scope ? previous.values : {}),
                      [post.id]: ((previous.scope === scope ? previous.values[post.id] : 0) ?? 0) + 1,
                    },
                  }));
                }
              }
            })} />
            <Pressable accessibilityRole="button" accessibilityLabel="Comments" accessibilityState={{expanded:!reels&&Boolean(openComments[post.id])}} onPress={() => { if (reels) { router.push({ pathname: "/feed", params: { post: post.id, comments: "1" } }); return; } setOpenComments(previous => ({ ...previous, [post.id]: !previous[post.id] })); if (!page || page.error) void loadComments(post.id); }} style={touch}><View style={{flexDirection:"row",alignItems:"center",gap:4}}><Ionicons name="chatbubble-outline" size={16} color={theme.accent}/><Text style={{ ...linkStyle, fontSize: 12 }}>Comments{page&&!page.loading&&!page.error&&!page.more?` · ${page.rows.length}`:""}</Text></View></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Share" accessibilityState={{expanded:sharePanel?.scope===scope&&sharePanel.id===post.id}} onPress={()=>{Keyboard.dismiss();setPostMenu(null);setSharePanel({scope,id:post.id});}} style={touch}><View style={{flexDirection:"row",alignItems:"center",gap:4}}><Ionicons name="share-outline" size={16} color={theme.accent}/><Text style={{ ...linkStyle, fontSize: 12 }}>{ft("Share")}</Text></View></Pressable>
            {reels && <Pressable accessibilityRole="button" accessibilityLabel="Report this Reel" onPress={() => router.push({pathname:"/account/support",params:{reportReel:post.id}})} style={touch}><Text style={{ ...linkStyle, fontSize: 12 }}>{ft("Report")}</Text></Pressable>}
            {reels && <Pressable accessibilityRole="button" accessibilityLabel="Hide this Reel from your device" onPress={() => void hideReel(post.id)} style={touch}><Text style={{ ...linkStyle, fontSize: 12 }}>Hide</Text></Pressable>}
            {reels && post.author_id !== uid && <Pressable accessibilityRole="button" accessibilityLabel="Hide this creator's Reels on this device" onPress={() => void hideCreator(post.author_id)} style={touch}><Text style={{ ...linkStyle, fontSize: 12 }}>Hide creator</Text></Pressable>}
            {post.author_id !== uid && <Pressable accessibilityRole="button" accessibilityLabel="Block this HoopCheck account" disabled={Boolean(pending[`block:${post.author_id}`])} onPress={() => void blockAccount(post.author_id)} style={touch}><Text style={{ ...linkStyle, fontSize: 12 }}>Block account</Text></Pressable>}
            <FeedSaveAction accessibilityRole="button" accessibilityLabel={saved[post.id] === undefined ? "Saved status unavailable" : saved[post.id] ? "Remove saved post" : "Save post"} accessibilityState={{selected:saved[post.id]===true}} disabled={!canWrite || saved[post.id] === undefined || Boolean(pending[`save:${post.id}`])} onPress={() => void action(`save:${post.id}`, async () => { const value = !saved[post.id]; await feedAction(origin, await token(), "bookmark", post.id, value, firstPartyTextFormFetch); if (viewer.current.scope === scope && viewer.current.canRead) setSaved(previous => ({ ...previous, [post.id]: value })); })} style={touch}><View style={{flexDirection:"row",alignItems:"center",gap:4}}><Ionicons name={saved[post.id] ? "bookmark" : "bookmark-outline"} size={16} color={theme.accent}/><Text style={{ ...linkStyle, fontSize: 12 }}>{saved[post.id] === undefined ? "Saved status unavailable" : saved[post.id] ? "Saved" : "Save"}</Text></View></FeedSaveAction>
            {process.env.EXPO_PUBLIC_HOOPCHECK_BOOKMARK_COLLECTIONS_ENABLED === "true" && saved[post.id] === true && !reels &&
              <Pressable accessibilityRole="button" style={touch} onPress={() => setCollections({scope,postId:post.id})}>
                <Text style={linkStyle}>Add to collection</Text>
              </Pressable>}
          </View>
          {openComments[post.id] && !reels ? <View style={{ gap: 12 }}>
            {page?.loading ? <Text style={textStyle}>Loading comments…</Text> : page?.error ? <Text accessibilityRole="alert" style={textStyle}>{page.error}</Text> : !page?.rows.length ? <Text style={{ color: theme.muted }}>No comments yet.</Text> : page.rows.map(comment => <View key={comment.id} style={{ paddingLeft: comment.parent_id ? 12 : 0, borderLeftWidth: comment.parent_id ? 2 : 0, borderColor: theme.border }}><View style={{flexDirection:"row",gap:8,alignItems:"flex-start"}}><ProfileAvatar size={28} name={comment.profiles?.display_name||"HoopCheck member"} url={comment.profiles?.avatar_moderation_status==="approved"?comment.profiles.avatar_url:null}/><View style={{flex:1,gap:3}}><Text style={{ ...textStyle, fontWeight: "700" }}>{comment.profiles?.display_name || "HoopCheck member"}</Text><Text style={textStyle}>{socialText(comment.body)}</Text></View></View><Pressable accessibilityRole="button" accessibilityLabel={`Reply to ${comment.profiles?.display_name || "HoopCheck member"}`} onPress={() => setReply({ owner: uid!, postId: post.id, id: comment.id, name: comment.profiles?.display_name || "HoopCheck member" })} style={touch}><Text style={linkStyle}>{ft("Reply")}</Text></Pressable>{uid&&comment.author_id!==uid?<View style={{gap:4}}><FeedReport key={`${scope}:${comment.id}`} uid={uid} postId={post.id} authorId={comment.author_id} commentId={comment.id} active={()=>viewer.current.scope===scope&&viewer.current.canRead}/><Pressable accessibilityRole="button" accessibilityLabel="Block comment author" disabled={Boolean(pending[`block:${comment.author_id}`])} onPress={()=>void blockAccount(comment.author_id)} style={touch}><Text style={linkStyle}>Block account</Text></Pressable></View>:null}</View>)}
            {page?.more ? <Button secondary disabled={page.loading} onPress={() => void loadComments(post.id, page.offset + 50)}>Load more comments</Button> : null}
            {replyTarget ? <Pressable accessibilityRole="button" onPress={() => setReply(null)} style={touch}><Text style={linkStyle}>Replying to {replyTarget.name} · Cancel reply</Text></Pressable> : null}
            <View accessibilityLabel="Quick emoji replies" style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
              {([["🔥","Fire"],["🏀","Basketball"],["👏","Applause"],["💯","One hundred"]] as const).map(([emoji,label])=><Pressable key={label} accessibilityRole="button" accessibilityLabel={`Add ${label} emoji to comment`} disabled={!canWrite||Boolean(pending[`comment:${post.id}`])} onPress={()=>setDrafts(previous=>{const values=previous.owner===uid?previous.values:{};const current=values[post.id]??"";const next=current+(current&&!current.endsWith(" ")?" ":"")+emoji;if(next.length>1000)return previous;return {owner:uid!,values:{...values,[post.id]:next}};})} style={{minHeight:44,minWidth:44,alignItems:"center",justifyContent:"center",borderRadius:22,backgroundColor:theme.elevatedSurface,opacity:canWrite?1:.45}}><Text style={{fontSize:19}}>{emoji}</Text></Pressable>)}
            </View>
            <TextInput accessibilityLabel="Write a comment" placeholder="Add a comment" placeholderTextColor={theme.muted} value={commentDraft} maxLength={1000} onChangeText={value => setDrafts(previous => ({ owner: uid!, values: { ...(previous.owner === uid ? previous.values : {}), [post.id]: value } }))} style={{ ...textStyle, minHeight: 48, padding: 12, backgroundColor: theme.input, borderWidth: 1, borderColor: theme.border, borderRadius: theme.radius.control }} />
            <Button secondary disabled={!canWrite || !commentDraft.trim() || Boolean(pending[`comment:${post.id}`])} onPress={() => void action(`comment:${post.id}`, async () => { const epoch = commentEpoch.current; const published = await moderateFeedText(origin, await token(), "comment", commentDraft, post.id, firstPartyTextFormFetch, replyTarget?.id); if (commentEpoch.current !== epoch || viewer.current.scope !== scope || !viewer.current.canRead) return; setDrafts(previous => previous.owner === uid ? { owner: uid!, values: { ...previous.values, [post.id]: previous.values[post.id] === commentDraft ? "" : previous.values[post.id] } } : previous); if (viewer.current.uid === uid) {
              await loadComments(post.id);
              if (published && published.author_id === uid && commentEpoch.current === epoch && viewer.current.scope === scope && viewer.current.uid === uid && viewer.current.canRead) setComments(previous => {
                const current = previous.owner === uid ? previous.values[post.id] : undefined;
                const rows = [...new Map([...(current?.rows ?? []), { ...published, profiles: { display_name: account.user.displayName } }].map(row => [row.id, row])).values()].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
                return { owner: uid!, values: { ...(previous.owner === uid ? previous.values : {}), [post.id]: { rows, more: current?.more ?? false, offset: current?.offset ?? 0, loading: false, error: "" } } };
              });
              setReply(current => current && current.owner === uid && current.id === replyTarget?.id ? null : current);
            } })}>{pending[`comment:${post.id}`] ? "Checking safety…" : "Comment"}</Button>
          </View> : null}
        </View></View>;
      }}
      ListFooterComponent={next ? <View style={{ padding: 16 }}><Button secondary disabled={loading} onPress={() => void load(next)}>{loading ? "Loading…" : "Load more"}</Button></View> : null}
    />}
    {uid&&composerExpanded&&canWrite&&focused&&!reels&&!savedOnly&&!exploring?<Modal key={"composer:"+uid} visible animationType="slide" onRequestClose={closeComposer}><SafeAreaView style={{flex:1,backgroundColor:theme.background}}><KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":undefined} style={{flex:1}}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:18,paddingBottom:48,gap:14}}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><Text style={{ ...textStyle, fontFamily: "HoopCheckDisplay", fontSize: 18 }}>{ft("Create a post")}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close composer" disabled={composerBusy} onPress={closeComposer} style={touch}><Ionicons name="close-outline" size={22} color={theme.foreground}/></Pressable></View>
          <View style={{flexDirection:"row",alignItems:"center",gap:8}}>
            {([["chatbubble-outline","Discussion",false],["stats-chart-outline","Poll",true]] as const).map(([icon,label,enabled])=><Pressable key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected:!mediaMode&&pollEnabled===enabled}} disabled={composerBusy||mediaSelected} onPress={()=>{if(mediaSelected)return;setMediaMode(false);setPoll(current=>({owner:uid!,enabled,options:current.owner===uid?current.options:["",""]}));}} style={{flex:1,minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5,borderRadius:theme.radius.control,backgroundColor:!mediaMode&&pollEnabled===enabled?theme.accentSurface:theme.surface}}><Ionicons name={icon} size={19} color={!mediaMode&&pollEnabled===enabled?theme.accent:theme.muted}/><Text style={{color:theme.foreground,fontSize:12,fontWeight:"700"}}>{label}</Text></Pressable>)}
            <Pressable accessibilityRole="button" accessibilityLabel="Photo or video" accessibilityState={{selected:mediaMode}} disabled={composerBusy} onPress={()=>{setMediaMode(true);setPoll(current=>({...current,owner:uid!,enabled:false}));}} style={{flex:1,minHeight:44,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5,borderRadius:theme.radius.control,backgroundColor:mediaMode?theme.accentSurface:theme.surface}}><Ionicons name="images-outline" size={19} color={mediaMode?theme.accent:theme.muted}/><Text style={{color:theme.foreground,fontSize:12,fontWeight:"700"}}>Media</Text></Pressable>
          </View>
          <TextInput accessibilityLabel="Write a HoopFeed post" multiline maxLength={2000} editable={!composerBusy} placeholder={pollEnabled ? "Ask your poll question…" : "Start a post... (ask, share, discuss, update)"} placeholderTextColor={theme.muted} value={draft} onChangeText={setDraft} style={{ ...textStyle, fontSize: 15, lineHeight: 23, minHeight: 66, maxHeight: 180, padding: 12, borderWidth: 1, borderColor: theme.border, borderRadius: theme.radius.control, backgroundColor: theme.input }} />
          <FeedDirectoryTagPicker key={uid} value={directoryTag} disabled={composerBusy} onChange={tag=>setDirectoryDraft({owner:uid??"",tag})}/>
          <FeedComposerTools draft={draft} onChange={setDraft} disabled={!canWrite||composerBusy} canMention={mentionLookupEnabled&&blocksVerified&&!pollEnabled} tagAfter={tagAfter.owner===uid&&tagAfter.enabled} canTag={identityTagsEnabled&&mentionLookupEnabled&&publicationReceiptsEnabled&&blocksVerified} onTagAfter={enabled=>{setTagAfter({owner:uid??"",enabled});if(!enabled)setSelectedTags({owner:uid??"",items:[]});}}/>
          {uid&&tagAfter.owner===uid&&tagAfter.enabled&&identityTagsEnabled&&mentionLookupEnabled&&publicationReceiptsEnabled&&blocksVerified?<FeedDraftTagPicker key={uid} owner={uid} origin={origin} blockedIds={blockedCreators.ids} disabled={composerBusy} items={selectedTags.owner===uid?selectedTags.items:[]} onChange={items=>setSelectedTags({owner:uid,items})}/>:null}
          <Pressable accessibilityRole="button" accessibilityLabel="Add or edit post location" accessibilityState={{expanded:locationDraft.owner===uid&&locationDraft.open}} disabled={composerBusy} onPress={()=>setLocationDraft(current=>({owner:uid!,text:current.owner===uid?current.text:"",open:current.owner!==uid||!current.open}))} style={{...touch,flexDirection:"row",alignItems:"center",justifyContent:"flex-start",gap:6}}><Ionicons name="location-outline" size={20} color={theme.accent}/><Text style={linkStyle}>{location?location:"Add location (optional)"}</Text></Pressable>
          {mentionLookupEnabled && uid && canWrite && focused && blocksVerified && !composerBusy && !pollEnabled ? <MentionSuggestions key={scope} owner={uid} origin={origin} draft={draft} blockedIds={blockedCreators.ids} onSelect={(prefix,username)=>{if(viewer.current.uid===uid&&viewer.current.scope===scope&&viewer.current.canRead)setDraft(current=>current===draft?insertMention(current,prefix,username):current);}}/> : null}
          {locationDraft.owner===uid&&locationDraft.open?<View style={{gap:4}}><TextInput accessibilityLabel="Post location" placeholder="City, arena or region" placeholderTextColor={theme.muted} value={location} editable={!composerBusy} maxLength={100} onChangeText={text=>setLocationDraft({owner:uid!,text,open:true})} style={{...textStyle,minHeight:48,borderWidth:1,borderColor:theme.border,borderRadius:theme.radius.control,paddingHorizontal:10}}/><Text style={{color:theme.muted,fontSize:11}}>Optional. Visible with your post; never uses GPS. Avoid sharing private addresses.</Text></View>:null}
          {pollEnabled && !mediaMode ? <View style={{ gap: 8 }}><Text style={{ color: theme.muted }}>Add 2–4 different answers, up to 60 characters each. Polls are text only.</Text>{pollOptions.map((option, index) => <View key={index} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}><TextInput accessibilityLabel={`Poll answer ${index + 1}`} value={option} maxLength={60} editable={!composerBusy} onChangeText={value => setPoll(current => current.owner === uid ? { ...current, options: current.options.map((item, i) => i === index ? value : item) } : current)} style={{ ...textStyle, flex: 1, minHeight: 48, padding: 12, borderWidth: 1, borderColor: theme.border, borderRadius: theme.radius.control, backgroundColor: theme.input }} />{pollOptions.length > 2 ? <Pressable accessibilityRole="button" accessibilityLabel={`Remove poll answer ${index + 1}`} disabled={composerBusy} onPress={() => setPoll(current => current.owner === uid ? { ...current, options: current.options.filter((_, i) => i !== index) } : current)} style={touch}><Text style={linkStyle}>Remove</Text></Pressable> : null}</View>)}{pollOptions.length < 4 ? <Button secondary disabled={composerBusy} onPress={() => setPoll(current => current.owner === uid ? { ...current, options: [...current.options, ""] } : current)}>Add poll answer</Button> : null}</View> : null}
          {publicationReceiptsEnabled?<Button secondary disabled={!canWrite||pending["publication-recovery"]} onPress={()=>void recoverPublication()}>Check previous publication / cancel if unfinished</Button>:null}
          {mediaMode && uid ? <MediaPostComposer key={uid} libraryOnly directoryTag={directoryTag} onBusyChange={setMediaBusy} onSelectionChange={setMediaSelected} userId={uid} enabled={canWrite} caption={draft} location={location} token={token} onRefresh={() => load()} onPublished={async postId => { closePublishedComposer(draft, location); setDraft(current => current === draft ? "" : current); setLocationDraft(current=>current.owner===uid&&current.text===location?{owner:uid,text:"",open:false}:current); if (viewer.current.scope === scope && viewer.current.canRead) { setMessage("Published after safety checks."); await load(); if(tagAfter.owner===uid&&tagAfter.enabled&&postId&&isFeedId(postId)&&identityTagsEnabled&&mentionLookupEnabled){setTagPanel({scope,postId,selected:selectedTags.owner===uid?selectedTags.items:[]});} setTagAfter({owner:uid,enabled:false});setSelectedTags({owner:uid,items:[]});setDirectoryDraft({owner:uid}); } }} /> : <Button style={{ minHeight: 44, borderRadius: 999, alignSelf: "flex-end", paddingHorizontal: 24 }} disabled={!canWrite || pending.post || !draft.trim() || !pollValid} onPress={() => void publish()}>{pending.post ? "Checking safety…" : "Post"}</Button>}
      </ScrollView></KeyboardAvoidingView></SafeAreaView></Modal>:null}
    {uid && tagVisible && tagPanel?<Modal key={scope+(tagPanel.postId??"inbox")} visible animationType="slide" onRequestClose={()=>setTagPanel(null)}><SafeAreaView style={{flex:1,backgroundColor:theme.background}}><IdentityTagPanel owner={uid} origin={origin} postId={tagPanel.postId} initialTab={tagPanel.initialTab} initialTargets={tagPanel.selected} canCreate={Boolean(tagPost?.author_id===uid&&canWrite)} blockedIds={blockedCreators.ids} attachments={[{kind:"post",media_index:0,label:"Post"},...(collaborationEnabled?[{kind:"collaboration" as const,media_index:0,label:"Co-author"}]:[]),...(tagPost?.video_url?[{kind:"video" as const,media_index:0,label:"Video"}]:[]),...(tagPost?(Array.isArray(tagPost.image_urls)&&tagPost.image_urls.length?tagPost.image_urls:tagPost.image_url?[tagPost.image_url]:[]).slice(0,4).flatMap((item,index)=>typeof item==="string"&&item?[{kind:"photo" as const,media_index:index+1,label:"Photo "+(index+1)}]:[]):[])]} active={()=>tagAccess.current&&viewer.current.scope===scope&&viewer.current.uid===uid&&viewer.current.canRead} onClose={()=>setTagPanel(null)} onPost={id=>{setTagPanel(null);router.push({pathname:"/feed",params:{post:id}});}} onProfile={id=>{setTagPanel(null);router.push({pathname:"/players/[id]",params:{id}});}}/></SafeAreaView></Modal>:null}
    {process.env.EXPO_PUBLIC_HOOPCHECK_BOOKMARK_COLLECTIONS_ENABLED === "true" && uid && focused && blocksVerified && collections?.scope === scope &&
      <Modal key={scope + (collections.postId ?? "")} visible onRequestClose={() => setCollections(null)}>
        <SafeAreaView accessibilityViewIsModal style={{flex:1,backgroundColor:theme.background}}>
          <BookmarkCollections owner={uid} postId={collections.postId} onClose={() => setCollections(null)}
            onPost={id => { setCollections(null); router.push({pathname:"/feed",params:{post:id}}); }} />
        </SafeAreaView>
      </Modal>}
    {uid && sharePost ? <Modal key={scope+sharePost.id} visible transparent animationType="fade" onRequestClose={()=>setSharePanel(null)}>
      <KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":undefined} style={{flex:1,justifyContent:"flex-end",backgroundColor:"rgba(0,0,0,.48)"}}>
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss sharing" onPress={()=>setSharePanel(null)} style={{flex:1}}/>
        <SafeAreaView edges={["bottom","left","right"]} accessibilityViewIsModal style={{maxHeight:"80%",backgroundColor:theme.surface,borderTopLeftRadius:24,borderTopRightRadius:24}}>
          <ScrollView keyboardShouldPersistTaps="handled" style={{flexGrow:0}} contentContainerStyle={{padding:12}}>
            <FeedSharePanel canRepost={canWrite && sharePost.post_kind !== "poll" && sharePost.expires_at === null}
              onReposted={id => { setSharePanel(null); router.push({ pathname: "/feed", params: { post: id } }); }}
              key={scope+sharePost.id} userId={uid} role={account.user.accountType} postId={sharePost.id} author={sharePost.profiles?.display_name||"HoopCheck member"} preview={sharePost.body||""} origin={origin} token={token} active={()=>shareAccess.current?.scope===scope&&shareAccess.current.id===sharePost.id&&viewer.current.scope===scope&&viewer.current.canRead} onClose={()=>setSharePanel(null)}/>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>:null}
  </SafeAreaView>;
}
export default function FeedRoute() { return <FeedScreen />; }
