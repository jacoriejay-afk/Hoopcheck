import type { NativeJsonFetch, NativeTextFormFetch } from "./firstPartyJsonTypes.ts";
import { sessionIdOf, sameAuthSessionToken } from "../../../../lib/auth/mfa-core.ts";
import { awaitAbortable } from "./awaitAbortable.ts";
import { requirePublicationAck } from "./publicationReceiptCore.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mixExplorePage, cleanExploreSearch, exploreFilters, matchesFeedExplore, type ExploreFilter, type ExploreTarget } from "./feedExplore.ts";
export const FEED_PAGE_SIZE = 20;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isFeedId = (value: string) => uuid.test(value);
function validFeedToken(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 16384 && !/\s/.test(value);
}
export type FeedCursor = { id: string; created_at: string };
export type FeedPost = FeedCursor & { shared_post_id?: string | null; is_pinned?: boolean; author_id: string; body: string | null; image_url: string | null; image_urls: string[] | null; video_url: string | null; post_kind: string; post_location?: string | null; poll_options: string[] | null; expires_at: string | null; profiles: { display_name: string | null; account_type: string | null; player_verified?: boolean; avatar_url?: string | null; avatar_moderation_status?: string | null } | null };
export type HomeFeedPreviewPost = FeedCursor & { body:string|null; hasVideo:boolean; profiles:{display_name:string|null}|null };
export type FeedComment = FeedCursor & { author_id: string; body: string; parent_id: string | null; profiles: { display_name: string | null; account_type?: string | null; player_verified?: boolean; avatar_url?: string | null; avatar_moderation_status?: string | null } | null };
function apiUrl(origin: string, path: string) {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") throw new Error("Invalid API origin");
  url.pathname = path;
  return url.toString();
}
function validCursor(cursor: FeedCursor) {
  return uuid.test(cursor.id) && /^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d\d:\d\d)$/.test(cursor.created_at) && Number.isFinite(Date.parse(cursor.created_at));
}
function readablePosts(client: SupabaseClient, now: Date, creatorSearch = false) {
  return client.from("feed_posts").select("id,shared_post_id,is_pinned,author_id,body,image_url,image_urls,video_url,post_kind,post_location,poll_options,created_at,expires_at,profiles:profiles!feed_posts_author_id_fkey" + (creatorSearch ? "!inner" : "") + "(display_name,account_type,player_verified,avatar_url,avatar_moderation_status)").eq("status", "approved").or(`expires_at.is.null,expires_at.gt.${now.toISOString()}`);
}
/** Fixed caller identity across multi-query reads; never return partial private state. */
async function withFeedReadSession<T>(client:SupabaseClient,userId:string,read:(header:string,signal:AbortSignal)=>Promise<T>,cancel?:AbortSignal):Promise<T>{
  const controller=new AbortController();
  const abort=()=>controller.abort();
  if(cancel?.aborted) abort();
  cancel?.addEventListener("abort",abort,{once:true});
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    return await Promise.race([
      (async()=>{
        const initial=await client.auth.getSession();
        const session=initial.data.session;
        if(controller.signal.aborted||initial.error||!session||session.user.id!==userId||!validFeedToken(session.access_token))throw Error("Sign in again to read HoopFeed");
        const token=session.access_token;
        const value=await read("Bearer "+token,controller.signal);
        const current=await client.auth.getSession();
        if(controller.signal.aborted||current.error||current.data.session?.user.id!==userId||!sameAuthSessionToken(token,current.data.session?.access_token??""))throw Error("Account changed. Refresh HoopFeed");
        return value;
      })(),
      new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error("HoopFeed did not finish loading"));},12000);}),
    ]);
  }finally{clearTimeout(timer);cancel?.removeEventListener("abort",abort);}
}
/** Reference-only recipient inbox. Opening a post must recheck existing feed visibility. */
export async function readReceivedFeedShares(client:SupabaseClient,userId:string,cancel?:AbortSignal):Promise<{postId:string;createdAt:string}[]>{
  if(!uuid.test(userId))throw Error("Invalid share recipient");
  return withFeedReadSession(client,userId,async(header,signal)=>{
    const result=await client.from("hoopfeed_post_shares").select("id,post_id,recipient_id,created_at").eq("recipient_id",userId)
      .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100).setHeader("Authorization",header).abortSignal(signal);
    if(result.error||!Array.isArray(result.data)||result.data.length>100)throw Error("Shared posts unavailable");
    const ids=new Set<string>(), posts=new Map<string,{postId:string;createdAt:string}>();
    for(const row of result.data){
      if(!row||typeof row.id!=="string"||!validCursor(row)||ids.has(row.id)||row.recipient_id!==userId||typeof row.post_id!=="string"||!uuid.test(row.post_id))throw Error("Shared posts unavailable");
      ids.add(row.id);
      if(!posts.has(row.post_id))posts.set(row.post_id,{postId:row.post_id,createdAt:row.created_at});
    }
    return [...posts.values()];
  },cancel);
}
export async function readSharedFeedPost(client: SupabaseClient, userId: string, postId: string, now = new Date(), cancel?: AbortSignal): Promise<FeedPost | null> {
  if (!uuid.test(userId) || !uuid.test(postId)) throw new Error("Invalid shared post");
  return withFeedReadSession(client,userId,async (header,signal) => {
  const result = await readablePosts(client, now).eq("id", postId).setHeader("Authorization",header).abortSignal(signal).maybeSingle();
  if (result.error) throw new Error("Shared post unavailable");
  const post = result.data as unknown as FeedPost | null;
  if (!post) return null;
  if (post.id !== postId || !validCursor(post) || !uuid.test(post.author_id) || (post.expires_at && (!Number.isFinite(Date.parse(post.expires_at)) || Date.parse(post.expires_at) <= now.getTime()))) return null;
  if(signal.aborted)throw new Error("Shared post unavailable");
  const archive = await client.from("feed_post_archives").select("post_id").eq("user_id", userId).eq("post_id", postId).setHeader("Authorization",header).abortSignal(signal).maybeSingle();
  if (archive.error) throw new Error("Saved feed preferences unavailable");
  return archive.data ? null : { ...post, profiles: Array.isArray(post.profiles) ? post.profiles[0] ?? null : post.profiles };
  },cancel);
}
export async function readFeedPage(client: SupabaseClient, userId: string, cursor?: FeedCursor, reels = false, now = new Date(), cancel?:AbortSignal) {
  if (!uuid.test(userId) || (cursor && !validCursor(cursor))) throw new Error("Invalid feed request");
  return withFeedReadSession(client,userId,async (header,signal) => {
  let query = readablePosts(client, now).setHeader("Authorization",header).abortSignal(signal).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(FEED_PAGE_SIZE + 1);
  if (reels) query = query.not("video_url", "is", null);
  if (cursor) query = query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
  const result = await query;
  if (result.error || !Array.isArray(result.data)) throw new Error("Feed unavailable");
  const rows = result.data as unknown as FeedPost[];
  if (rows.length > FEED_PAGE_SIZE + 1 || rows.some(row => !row || !validCursor(row) || !uuid.test(row.author_id)) || new Set(rows.map(row => row.id)).size !== rows.length) throw new Error("Invalid feed response");
  const page = rows.slice(0, FEED_PAGE_SIZE);
  if(signal.aborted)throw Error("Feed unavailable");
  const archiveResult = page.length ? await client.from("feed_post_archives").select("post_id").eq("user_id", userId).in("post_id", page.map(row => row.id)).setHeader("Authorization",header).abortSignal(signal) : { data: [], error: null };
  if (archiveResult.error || !Array.isArray(archiveResult.data) || archiveResult.data.some(row => !uuid.test(row.post_id))) throw new Error("Saved feed preferences unavailable");
  const archived = new Set((archiveResult.data ?? []).map(row => row.post_id));
  const posts = page.filter(row => !archived.has(row.id) && (!row.expires_at || (Number.isFinite(Date.parse(row.expires_at)) && Date.parse(row.expires_at) > now.getTime()))).map(row => ({ ...row, profiles: Array.isArray(row.profiles) ? row.profiles[0] ?? null : row.profiles }));
  return { posts, next: rows.length > FEED_PAGE_SIZE ? { id: page[page.length - 1].id, created_at: page[page.length - 1].created_at } : null };
  },cancel);
}

/** Home displays only two text snippets. Keep the same first-20 visible
 * candidates and viewer archive filtering as the full Feed, without fetching
 * its attachments, polls, author avatars or pagination lookahead. */
export async function readHomeFeedPreview(client:SupabaseClient,userId:string,now=new Date(),cancel?:AbortSignal):Promise<HomeFeedPreviewPost[]>{
  if(!uuid.test(userId))throw Error("Invalid feed request");
  return withFeedReadSession(client,userId,async(header,signal)=>{
    const result=await client.from("feed_posts")
      .select("id,author_id,body,video_url,created_at,expires_at,profiles:profiles!feed_posts_author_id_fkey(display_name)")
      .eq("status","approved").or(`expires_at.is.null,expires_at.gt.${now.toISOString()}`)
      .setHeader("Authorization",header).abortSignal(signal)
      .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(FEED_PAGE_SIZE);
    if(result.error||!Array.isArray(result.data))throw Error("Feed unavailable");
    type Row=FeedCursor & {author_id:string;body:string|null;video_url:string|null;expires_at:string|null;profiles:{display_name:string|null}|{display_name:string|null}[]|null};
    const rows=result.data as unknown as Row[];
    if(rows.length>FEED_PAGE_SIZE||rows.some(row=>!row||!validCursor(row)||!uuid.test(row.author_id))||new Set(rows.map(row=>row.id)).size!==rows.length)throw Error("Invalid feed response");
    if(signal.aborted)throw Error("Feed unavailable");
    const archive=rows.length?await client.from("feed_post_archives").select("post_id")
      .eq("user_id",userId).in("post_id",rows.map(row=>row.id)).setHeader("Authorization",header).abortSignal(signal)
      : {data:[],error:null};
    if(archive.error||!Array.isArray(archive.data)||archive.data.some(row=>!uuid.test(row.post_id)))throw Error("Saved feed preferences unavailable");
    if(signal.aborted)throw Error("Feed unavailable");
    const hidden=new Set(archive.data.map(row=>row.post_id));
    return rows.filter(row=>!hidden.has(row.id)&&(!row.expires_at||(Number.isFinite(Date.parse(row.expires_at))&&Date.parse(row.expires_at)>now.getTime()))).slice(0,2).map(row=>{
      const profile=Array.isArray(row.profiles)?row.profiles[0]??null:row.profiles;
      return {id:row.id,created_at:row.created_at,body:row.body,hasVideo:Boolean(row.video_url),profiles:profile?{display_name:profile.display_name}:null};
    });
  },cancel);
}

/** Permanent, approved posts for an already-visible profile. Never reuse feed
 * cache, expose Stories, or bypass the viewer's RLS and archive preferences. */
export async function readProfileFeedPage(client: SupabaseClient, viewerId: string, profileId: string, cursor?: FeedCursor, cancel?: AbortSignal) {
  if (!uuid.test(viewerId) || !uuid.test(profileId) || (cursor && !validCursor(cursor))) throw Error("Invalid profile posts request");
  const limit=6;
  return withFeedReadSession(client,viewerId,async(header,signal)=>{
    const verifyProfile=async()=>{
      if(viewerId===profileId)return;
      const [profile,block]=await Promise.all([
        client.rpc("get_public_player_profile",{p_user_id:profileId}).setHeader("Authorization",header).abortSignal(signal),
        client.from("user_blocks").select("blocked_id").eq("blocker_id",viewerId).eq("blocked_id",profileId).setHeader("Authorization",header).abortSignal(signal).maybeSingle(),
      ]);
      if(profile.error||!Array.isArray(profile.data)||!profile.data.some(row=>row.id===profileId)||block.error||block.data)throw Error("Profile unavailable");
    };
    await verifyProfile();
    let query=readablePosts(client,new Date()).eq("author_id",profileId).neq("post_kind","story").is("expires_at",null)
      .setHeader("Authorization",header).abortSignal(signal).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit+1);
    if(cursor)query=query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
    const result=await query;
    const rows=result.data as unknown as FeedPost[]|null;
    if(result.error||!Array.isArray(rows)||rows.length>limit+1||rows.some(row=>!row||!validCursor(row)||row.author_id!==profileId||row.post_kind==="story"||row.expires_at!==null)||new Set(rows.map(row=>row.id)).size!==rows.length)throw Error("Profile posts unavailable");
    const page=rows.slice(0,limit);
    const archive=page.length?await client.from("feed_post_archives").select("post_id,user_id").eq("user_id",viewerId).in("post_id",page.map(row=>row.id)).setHeader("Authorization",header).abortSignal(signal):{data:[],error:null};
    if(archive.error||!Array.isArray(archive.data)||archive.data.some(row=>row.user_id!==viewerId||!page.some(post=>post.id===row.post_id)))throw Error("Profile posts unavailable");
    const hidden=new Set(archive.data.map(row=>row.post_id));
    await verifyProfile();
    return {posts:page.filter(row=>!hidden.has(row.id)),next:rows.length>limit?{id:page[page.length-1].id,created_at:page[page.length-1].created_at}:null};
  },cancel);
}

const FOLLOWING_LIMIT = 500;
const AUTHORS_PER_QUERY = 80;
const legacyFollowingTypes = ["player", "fan"] as const;

// Postgres timestamps can have sub-millisecond precision. Preserve it when
// merging bounded query batches so the next page uses the exact server cursor.
function compareRecentFeedPosts(a: FeedPost, b: FeedPost) {
  const submillis = (value: string) => Number((value.match(/\.(\d+)(?:Z|[+-])/i)?.[1] ?? "").padEnd(6, "0").slice(3, 6));
  return Date.parse(b.created_at) - Date.parse(a.created_at)
    || submillis(b.created_at) - submillis(a.created_at)
    || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

/** Read the owner's person follows and their already-readable posts. No generic-feed fallback. */
export async function readFollowingFeedPage(client: SupabaseClient, userId: string, cursor?: FeedCursor, now = new Date(), cancel?:AbortSignal, allowAccounts=process.env.EXPO_PUBLIC_HOOPCHECK_FOLLOW_REQUESTS_ENABLED==="true") {
  if (!uuid.test(userId) || (cursor && !validCursor(cursor))) throw Error("Invalid following request");
  const followingTypes: readonly string[] = allowAccounts ? [...legacyFollowingTypes, "account"] : legacyFollowingTypes;
  return withFeedReadSession(client, userId, async (header, signal) => {
    const followResult = await client.from("follow_relationships").select("follower_id,target_type,target_id")
      .eq("follower_id", userId).in("target_type", [...followingTypes]).limit(FOLLOWING_LIMIT + 1)
      .setHeader("Authorization", header).abortSignal(signal);
    if (followResult.error || !Array.isArray(followResult.data) || followResult.data.length > FOLLOWING_LIMIT
      || followResult.data.some(row => !row || row.follower_id !== userId || !followingTypes.includes(row.target_type) || !uuid.test(row.target_id)))
      throw Error("Following unavailable");
    if (signal.aborted) throw Error("Following unavailable");
    // Match the site's existing self-post behavior; team follows remain in My Teams.
    const authors = [...new Set([userId, ...followResult.data.map(row => row.target_id as string)])];
    const batches = Array.from({length: Math.ceil(authors.length / AUTHORS_PER_QUERY)}, (_, index) =>
      authors.slice(index * AUTHORS_PER_QUERY, (index + 1) * AUTHORS_PER_QUERY));
    const grouped = await Promise.all(batches.map(async batch => {
      let query = readablePosts(client, now).in("author_id", batch).neq("post_kind", "story").order("created_at", {ascending:false})
        .order("id", {ascending:false}).limit(FEED_PAGE_SIZE + 1).setHeader("Authorization", header).abortSignal(signal);
      if (cursor) query = query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
      const result = await query;
      if (result.error || !Array.isArray(result.data)) throw Error("Following unavailable");
      const rows = result.data as unknown as FeedPost[];
      if (rows.length > FEED_PAGE_SIZE + 1 || rows.some(row =>
        !row || !validCursor(row) || !batch.includes(row.author_id) || row.post_kind === "story")) throw Error("Following unavailable");
      return rows;
    }));
    if (signal.aborted) throw Error("Following unavailable");
    const ranked = grouped.flat().sort(compareRecentFeedPosts);
    if (new Set(ranked.map(row => row.id)).size !== ranked.length) throw Error("Invalid following response");
    const page = ranked.slice(0, FEED_PAGE_SIZE);
    const archives = page.length ? await client.from("feed_post_archives").select("post_id").eq("user_id", userId)
      .in("post_id", page.map(row => row.id)).setHeader("Authorization", header).abortSignal(signal) : {data:[],error:null};
    if (archives.error || !Array.isArray(archives.data) || archives.data.some(row => !row || !uuid.test(row.post_id)))
      throw Error("Saved feed preferences unavailable");
    const archived = new Set(archives.data.map(row => row.post_id));
    const posts = page.filter(row => !archived.has(row.id) && (!row.expires_at || Date.parse(row.expires_at) > now.getTime()))
      .map(row => ({...row, profiles:Array.isArray(row.profiles) ? row.profiles[0] ?? null : row.profiles}));
    const last = page[page.length - 1];
    return {posts,next:ranked.length > FEED_PAGE_SIZE && last ? {id:last.id,created_at:last.created_at} : null};
  },cancel);
}

/** Foreground freshness hint. Only identity, ordering and expiry metadata leave the query. */
export async function readFeedArrival(client:SupabaseClient,userId:string,now=new Date(),cancel?:AbortSignal) {
  if (!uuid.test(userId)) throw Error("Invalid feed request");
  return withFeedReadSession(client,userId,async (header,signal)=>{
    const result=await client.from("feed_posts").select("id,author_id,created_at,expires_at").eq("status","approved")
      .neq("post_kind","story").or(`expires_at.is.null,expires_at.gt.${now.toISOString()}`)
      .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(FEED_PAGE_SIZE)
      .setHeader("Authorization",header).abortSignal(signal);
    if(result.error || !Array.isArray(result.data) || result.data.length>FEED_PAGE_SIZE) throw Error("Feed unavailable");
    const rows=result.data;
    if(rows.some(row=>!row || !validCursor(row) || !uuid.test(row.author_id) || (row.expires_at!==null&&typeof row.expires_at!=="string"))) throw Error("Invalid feed response");
    if(!rows.length) return [];
    const archives=await client.from("feed_post_archives").select("post_id").eq("user_id",userId).in("post_id",rows.map(row=>row.id))
      .setHeader("Authorization",header).abortSignal(signal);
    if(archives.error || !Array.isArray(archives.data) || archives.data.some(row=>!uuid.test(row.post_id))) throw Error("Saved feed preferences unavailable");
    const archived=new Set(archives.data.map(row=>row.post_id));
    return rows.filter(row=>!archived.has(row.id)&&(row.expires_at===null||Date.parse(row.expires_at)>now.getTime()));
  },cancel);
}

/** Search all RLS-visible posts with stable keyset paging and a fixed viewer token. */
export async function readExploreFeedPage(client: SupabaseClient, userId: string, filter: ExploreFilter, search: string, target: ExploreTarget, cursor?: FeedCursor, now = new Date(), cancel?:AbortSignal) {
  if (!uuid.test(userId) || (cursor && !validCursor(cursor)) || !exploreFilters.includes(filter) || !["posts","creators","mine"].includes(target)) throw new Error("Invalid Explore request");
  const clean = cleanExploreSearch(search);
  const terms = clean.split(" ").filter(Boolean);
  const controller = new AbortController();
  const cancelRead=()=>controller.abort();
  if(cancel?.aborted)cancelRead();
  else cancel?.addEventListener("abort",cancelRead,{once:true});
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        const initial = await client.auth.getSession();
        if (controller.signal.aborted || initial.error || initial.data.session?.user.id !== userId || !validFeedToken(initial.data.session.access_token)) throw new Error("Sign in again to explore");
        const token = initial.data.session.access_token, header = "Bearer " + token;
        let query = readablePosts(client, now, target === "creators" && terms.length > 0)
          .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(FEED_PAGE_SIZE + 1)
          .setHeader("Authorization",header).abortSignal(controller.signal);
        if (target === "mine") query = query.eq("author_id",userId).neq("post_kind","story");
        if (filter === "polls") query = query.eq("post_kind","poll");
        if (filter === "discussion") query = query.eq("post_kind","discussion");
        if (filter === "media") query = query.or("image_url.not.is.null,video_url.not.is.null,image_urls.not.is.null");
        for (const term of terms) query = query.ilike(target === "creators" ? "profiles.display_name" : "body", "%" + term.replaceAll("_", "\\_") + "%");
        if (cursor) query = query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
        const result = await query;
        if (result.error || !Array.isArray(result.data)) throw new Error("Explore unavailable");
        const rows = result.data as unknown as FeedPost[];
        if (rows.length > FEED_PAGE_SIZE + 1 || rows.some(row => !validCursor(row) || !uuid.test(row.author_id)) || new Set(rows.map(row=>row.id)).size !== rows.length) throw new Error("Invalid Explore response");
        const page = rows.slice(0,FEED_PAGE_SIZE);
        if(controller.signal.aborted)throw Error("Explore unavailable");
        const [archives,blocks] = await Promise.all([
          page.length ? client.from("feed_post_archives").select("post_id").eq("user_id",userId).in("post_id",page.map(row=>row.id)).setHeader("Authorization",header).abortSignal(controller.signal) : Promise.resolve({data:[],error:null}),
          client.from("user_blocks").select("blocked_id").eq("blocker_id",userId).limit(501).setHeader("Authorization",header).abortSignal(controller.signal),
        ]);
        if (archives.error || blocks.error || !Array.isArray(archives.data) || !Array.isArray(blocks.data) || blocks.data.length > 500 || blocks.data.some(row=>!row || typeof row.blocked_id !== "string" || !uuid.test(row.blocked_id)) || archives.data.some(row=>!row || typeof row.post_id !== "string" || !page.some(post=>post.id===row.post_id))) throw new Error("Explore access could not be verified");
        const hidden = new Set(archives.data.map(row=>row.post_id)), blocked = new Set(blocks.data.map(row=>row.blocked_id));
        const posts = page.filter(row=>!hidden.has(row.id)&&!blocked.has(row.author_id)&&(!row.expires_at||(Number.isFinite(Date.parse(row.expires_at))&&Date.parse(row.expires_at)>now.getTime())))
          .map(row=>({...row,profiles:Array.isArray(row.profiles)?row.profiles[0]??null:row.profiles}))
          .filter(row=>(target!=="mine" || (row.author_id===userId&&row.post_kind!=="story"))&&matchesFeedExplore(row,filter,clean,target));
        const current = await client.auth.getSession();
        if (controller.signal.aborted || current.error || current.data.session?.user.id !== userId || !sameAuthSessionToken(token, current.data.session.access_token)) throw new Error("Account changed. Refresh Explore");
        return {posts:filter==="all"&&!clean&&target==="posts"?mixExplorePage(posts):posts,next:rows.length>FEED_PAGE_SIZE?{id:page[page.length-1].id,created_at:page[page.length-1].created_at}:null};
      })(),
      new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error("Explore did not finish loading"));},12000);}),
    ]);
  } finally { clearTimeout(timer);cancel?.removeEventListener("abort",cancelRead); }
}

/** Saved library cursor is the bookmark's creation time and post ID, not the post's creation time. */
export async function readSavedFeedPage(client: SupabaseClient, userId: string, cursor?: FeedCursor, now = new Date(), cancel?:AbortSignal) {
  if (!uuid.test(userId) || (cursor && !validCursor(cursor))) throw new Error("Invalid saved feed request");
  const controller = new AbortController();
  const cancelRead=()=>controller.abort();
  if(cancel?.aborted)cancelRead();
  else cancel?.addEventListener("abort",cancelRead,{once:true});
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        const initial = await client.auth.getSession();
        if (controller.signal.aborted || initial.error || initial.data.session?.user.id !== userId || !validFeedToken(initial.data.session.access_token)) throw new Error("Sign in again to view saved posts");
        const token = initial.data.session.access_token;
        const header = "Bearer " + token;
        let query = client.from("feed_post_bookmarks").select("post_id,created_at").eq("user_id", userId)
          .order("created_at", { ascending: false }).order("post_id", { ascending: false }).limit(FEED_PAGE_SIZE + 1)
          .setHeader("Authorization", header).abortSignal(controller.signal);
        if (cursor) query = query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},post_id.lt.${cursor.id})`);
        const result = await query;
        if (result.error || !Array.isArray(result.data) || result.data.some(row=>!row || typeof row.post_id !== "string" || typeof row.created_at !== "string")) throw new Error("Saved posts unavailable");
        const bookmarks = result.data.map(row => ({ id: row.post_id as string, created_at: row.created_at as string }));
        if (bookmarks.length > FEED_PAGE_SIZE + 1 || bookmarks.some(row => !validCursor(row)) || new Set(bookmarks.map(row => row.id)).size !== bookmarks.length) throw new Error("Invalid saved post response");
        const page = bookmarks.slice(0, FEED_PAGE_SIZE);
        const ids = page.map(row => row.id);
        if(controller.signal.aborted)throw Error("Saved posts unavailable");
        let posts: FeedPost[] = [];
        if (ids.length) {
          const [visible, archives, blocks] = await Promise.all([
            readablePosts(client, now).in("id", ids).setHeader("Authorization", header).abortSignal(controller.signal),
            client.from("feed_post_archives").select("post_id").eq("user_id", userId).in("post_id", ids).setHeader("Authorization", header).abortSignal(controller.signal),
            client.from("user_blocks").select("blocked_id").eq("blocker_id", userId).limit(501).setHeader("Authorization", header).abortSignal(controller.signal),
          ]);
          if (visible.error || archives.error || blocks.error || !Array.isArray(visible.data) || !Array.isArray(archives.data) || !Array.isArray(blocks.data) || blocks.data.length > 500 || blocks.data.some(row=>!row || typeof row.blocked_id !== "string" || !uuid.test(row.blocked_id)) || archives.data.some(row=>!row || typeof row.post_id !== "string" || !ids.includes(row.post_id))) throw new Error("Saved post access could not be verified");
          const hidden = new Set((archives.data ?? []).map(row => row.post_id));
          const blocked = new Set((blocks.data ?? []).map(row => row.blocked_id));
          const rows = (visible.data ?? []) as unknown as FeedPost[];
          if (rows.length > ids.length || rows.some(row => !row || !validCursor(row) || !uuid.test(row.author_id) || !ids.includes(row.id)) || new Set(rows.map(row=>row.id)).size !== rows.length) throw new Error("Invalid saved post response");
          const byId = new Map(rows.filter(row => !hidden.has(row.id) && !blocked.has(row.author_id) && (!row.expires_at || (Number.isFinite(Date.parse(row.expires_at)) && Date.parse(row.expires_at) > now.getTime()))).map(row => [row.id, { ...row, profiles: Array.isArray(row.profiles) ? row.profiles[0] ?? null : row.profiles }]));
          posts = ids.flatMap(id => { const post = byId.get(id); return post ? [post] : []; });
        }
        const current = await client.auth.getSession();
        if (controller.signal.aborted || current.error || current.data.session?.user.id !== userId || !sameAuthSessionToken(token, current.data.session.access_token)) throw new Error("Account changed. Refresh saved posts");
        return { posts, next: bookmarks.length > FEED_PAGE_SIZE ? page[page.length - 1] : null };
      })(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error("Saved posts did not finish loading")); }, 12000); }),
    ]);
  } finally { clearTimeout(timer);cancel?.removeEventListener("abort",cancelRead); }
}

/** A comment page must belong to the initiating account and exact session. */
export async function readFeedComments(client: SupabaseClient, postId: string, offset: number, userId: string) {
  if (!uuid.test(userId) || !uuid.test(postId) || !Number.isSafeInteger(offset) || offset < 0 || offset > Number.MAX_SAFE_INTEGER - 50) throw Error("Invalid comment request");
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        const initial = await client.auth.getSession();
        const session = initial.data.session;
        if (controller.signal.aborted || initial.error || !session || session.user.id !== userId || !validFeedToken(session.access_token)) throw Error("Sign in again to read comments");
        const token = session.access_token;
        const result = await client.from("feed_post_comments").select("id,author_id,parent_id,body,created_at,profiles:profiles!feed_post_comments_author_id_fkey(display_name,account_type,player_verified,avatar_url,avatar_moderation_status)").eq("post_id", postId).order("created_at", {ascending:false}).order("id", {ascending:false}).range(offset, offset + 50).setHeader("Authorization", "Bearer " + token).abortSignal(controller.signal);
        if (result.error || !Array.isArray(result.data)) throw Error("Comments unavailable");
        const rows = result.data as unknown as FeedComment[];
        if (rows.length > 51 || rows.some(row => !row || !validCursor(row) || !uuid.test(row.author_id) || (row.parent_id !== null && !uuid.test(row.parent_id)) || typeof row.body !== "string") || new Set(rows.map(row=>row.id)).size !== rows.length) throw Error("Invalid comments");
        const current = await client.auth.getSession();
        if (controller.signal.aborted || current.error || current.data.session?.user.id !== userId || !sameAuthSessionToken(token, current.data.session.access_token)) throw Error("Account changed. Refresh comments");
        return { comments: rows.slice(0, 50).map(row => ({ ...row, profiles: Array.isArray(row.profiles) ? row.profiles[0] ?? null : row.profiles })), more: rows.length > 50 };
      })(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(Error("Comments did not finish loading")); }, 12000); }),
    ]);
  } finally { clearTimeout(timer); }
}
export function appendPostLocation(form: FormData, location: string) {
  const value=location.trim();
  if(value.length>100)throw new Error("Enter a location of up to 100 characters.");
  if(value)form.append("post_location",value);
}
/** Bound both the network request and response parsing. A lost acknowledgement
 * is uncertain, never proof of failure or permission to retry with a new ID. */
export async function withFeedMutationDeadline<T>(work: (signal: AbortSignal) => Promise<T>, timeoutMs = 15000): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("HoopFeed action could not be confirmed. Refresh before retrying; your draft is kept."));
        controller.abort();
      }, timeoutMs);
    });
    return await Promise.race([Promise.resolve().then(() => work(controller.signal)), deadline]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    controller.abort();
  }
}
async function moderatedFeedResponse(target: string, token: string, form: FormData, request: NativeTextFormFetch) {
  return withFeedMutationDeadline(async signal => {
    const response = await request(target, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form, cache: "no-store", redirect: "error", signal });
    if (response.redirected || (response.url && response.url !== target) || signal.aborted) throw new Error("Publication could not be confirmed. Refresh before retrying.");
    const result = await response.json().catch(() => null);
    return { response, result };
  });
}
export async function moderateFeedText(origin: string, token: string, kind: "post" | "comment", text: string, postId?: string, request: NativeTextFormFetch = fetch, parentId?: string, location = "", publicationId?:string) {
  const target = apiUrl(origin, "/api/hoopfeed/moderate");
  const clean = text.trim();
  if (!validFeedToken(token) || !clean || clean.length > (kind === "comment" ? 1000 : 2000) || (kind === "comment" && (!postId || !uuid.test(postId)))) throw new Error("Invalid post or comment");
  if (parentId && (kind !== "comment" || !uuid.test(parentId))) throw new Error("Invalid reply target");
  const form = new FormData(); form.append("kind", kind); form.append("text", clean); if(publicationId)form.append("publication_id",publicationId);
  if (parentId) form.append("parent_id", parentId);
  if (kind === "post") { form.append("audience", "community"); form.append("post_kind", "discussion"); appendPostLocation(form,location); }
  else if(location.trim())throw new Error("Location is only available on posts.");
  else form.append("post_id", postId!);
  const { response, result } = await moderatedFeedResponse(target, token, form, request);
  if (response.redirected || !response.ok || result?.allowed !== true) throw new Error(typeof result?.message === "string" ? result.message.slice(0, 300) : "This content could not be published. Your draft is unchanged.");
  requirePublicationAck(publicationId,result);
  const comment = result?.comment;
  if (kind === "comment" && comment && comment.post_id === postId && validCursor(comment) && uuid.test(comment.author_id) && typeof comment.body === "string") return {
    id: comment.id as string, author_id: comment.author_id as string, body: comment.body as string, created_at: comment.created_at as string,
    parent_id: typeof comment.parent_id === "string" && uuid.test(comment.parent_id) ? comment.parent_id : null, profiles: null,
  } as FeedComment;
}
export function validatedPollOptions(input: unknown): string[] {
  if (!Array.isArray(input) || input.length < 2 || input.length > 4 || input.some(value => typeof value !== "string" || !value.trim() || value.trim().length > 60)) throw new Error("Polls need 2 to 4 answers, each up to 60 characters.");
  const options = (input as string[]).map(value => value.trim());
  if (new Set(options.map(value => value.toLowerCase())).size !== options.length) throw new Error("Poll answers must be different.");
  return options;
}
export async function publishFeedPoll(origin: string, token: string, question: string, input: readonly string[], request: NativeTextFormFetch = fetch, location = "", publicationId?:string) {
  const target = apiUrl(origin, "/api/hoopfeed/moderate"); const text = question.trim();
  const options = validatedPollOptions(input);
  if (!validFeedToken(token) || !text || text.length > 2000) throw new Error("Add a poll question of up to 2,000 characters.");
  const form = new FormData(); form.append("kind", "post"); form.append("text", text); form.append("post_kind", "poll"); form.append("poll_options", JSON.stringify(options)); if(publicationId)form.append("publication_id",publicationId); form.append("audience", "community"); appendPostLocation(form,location);
  const { response, result } = await moderatedFeedResponse(target, token, form, request);
  if (!response.ok || result?.allowed !== true) throw new Error(typeof result?.message === "string" ? result.message.slice(0, 300) : "Publication could not be confirmed. Refresh before retrying; your draft is kept.");
  requirePublicationAck(publicationId,result);
}
export async function authorizedFeedMedia(origin: string, projectOrigin: string, token: string, postId: string, reference: string, signal?: AbortSignal, request: NativeJsonFetch = fetch) {
  return (await readAuthorizedFeedMedia(origin,projectOrigin,token,postId,reference,signal,request,false)).uri;
}
export async function authorizedFeedMediaGrant(origin:string,projectOrigin:string,token:string,postId:string,reference:string,signal?:AbortSignal,request:NativeJsonFetch=fetch){
  return readAuthorizedFeedMedia(origin,projectOrigin,token,postId,reference,signal,request,true);
}
async function readAuthorizedFeedMedia(origin:string,projectOrigin:string,token:string,postId:string,reference:string,signal:AbortSignal|undefined,request:NativeJsonFetch,strictExpiry:boolean){
  const target = apiUrl(origin, "/api/hoopfeed/media");
  const project = new URL(projectOrigin);
  if (project.protocol !== "https:" || project.username || project.password || project.search || project.hash || project.pathname !== "/") throw new Error("Invalid storage origin");
  if (!validFeedToken(token) || signal?.aborted || !uuid.test(postId) || !reference || reference.length > 2048) throw new Error("Invalid media request");
  const run = async (activeSignal: AbortSignal) => {
  const requestedAt=Date.now();
  const response = await awaitAbortable(()=>request(target, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ post_id: postId, media_url: reference }), cache: "no-store", redirect: "error", signal: activeSignal }), activeSignal, "Media access could not be verified");
  if (activeSignal.aborted || response.redirected || !response.ok) throw new Error("Media access could not be verified");
  const result = await awaitAbortable(()=>response.json(), activeSignal, "Media access could not be verified");
  if (activeSignal.aborted || typeof result?.url !== "string") throw new Error("Media access could not be verified");
  const url = new URL(result.url);
  if (url.protocol !== "https:" || url.origin !== project.origin || !url.pathname.startsWith("/storage/v1/object/sign/") || url.username || url.password) throw new Error("Invalid signed media URL");
  const seconds=result.expires_in;
  const expiresAt=typeof seconds==="number"&&Number.isSafeInteger(seconds)&&seconds>=1&&seconds<=60?requestedAt+seconds*1000:null;
  if(strictExpiry&&(!expiresAt||expiresAt<=Date.now()))throw Error("Media access could not be verified");
  return {uri:url.toString(),expiresAt};
  };
  return signal ? run(signal) : withFeedMutationDeadline(run);
}
export async function readFeedChecks(client: SupabaseClient, ids: string[], userId: string, cancel?: AbortSignal) {
  if (!uuid.test(userId) || ids.length > FEED_PAGE_SIZE + 1 || ids.some(id => !uuid.test(id))) throw new Error("Invalid check request");
  if (!ids.length) return [];
  return withFeedReadSession(client,userId,(header,signal)=>readPinnedFeedChecks(client,ids,header,signal),cancel);
}
async function readPinnedFeedChecks(client:SupabaseClient,ids:string[],header:string,signal:AbortSignal){
  const result = await client.rpc("get_hoopfeed_check_totals", { post_ids: ids }).setHeader("Authorization",header).abortSignal(signal);
  if (result.error || !Array.isArray(result.data)) throw new Error("Checks unavailable");
  // The installed SQL aggregates FROM feed_post_checks, so a post with zero
  // checks produces no GROUP BY row. Missing rows after a successful RPC mean
  // zero; RPC failures must never be converted to fake counts.
  const requested = new Set(ids);
  const totals = new Map<string, { post_id: string; checks_count: number; checked_by_me: boolean }>();
  for (const row of result.data) {
    const count = Number(row?.checks_count);
    if (!row || !requested.has(row.post_id) || totals.has(row.post_id)
      || !Number.isSafeInteger(count) || count < 0 || typeof row.checked_by_me !== "boolean") {
      throw new Error("Invalid Check totals response");
    }
    totals.set(row.post_id, { post_id: row.post_id, checks_count: count, checked_by_me: row.checked_by_me });
  }
  return ids.map(post_id => totals.get(post_id) ?? { post_id, checks_count: 0, checked_by_me: false });
}
export async function toggleFeedCheck(client: SupabaseClient, userId: string, postId: string, currentlyChecked: boolean, cancel?: AbortSignal) {
  if (!uuid.test(userId) || !uuid.test(postId)) throw new Error("Invalid check request");
  return withFeedReadSession(client,userId,async (header,signal)=>{
    const query = currentlyChecked ? client.from("feed_post_checks").delete().eq("post_id", postId).eq("user_id", userId) : client.from("feed_post_checks").insert({ post_id: postId, user_id: userId });
    const result = await query.setHeader("Authorization",header).abortSignal(signal);
    if (result.error) throw new Error("Check could not be confirmed");
    return readPinnedFeedChecks(client,[postId],header,signal);
  },cancel);
}
export async function repostFeedPost(origin: string, token: string, sourceId: string, quote: string, request: NativeTextFormFetch = fetch) {
  const text = quote.trim();
  if (!validFeedToken(token) || !uuid.test(sourceId) || text.length > 2000) throw Error("Invalid repost.");
  const form = new FormData();
  form.append("kind", text ? "quote" : "share");
  form.append("post_id", sourceId);
  if (text) form.append("text", text);
  const { response, result } = await moderatedFeedResponse(apiUrl(origin, "/api/hoopfeed/moderate"), token, form, request);
  if (!response.ok || response.redirected || result?.allowed !== true || !isFeedId(result.post_id) || result.post_id === sourceId || result.expires_at !== null) {
    throw Error(typeof result?.message === "string" ? result.message.slice(0, 300) : "Repost could not be confirmed. Refresh before retrying.");
  }
  return result.post_id as string;
}
export async function feedAction(origin: string, token: string, kind: "vote" | "bookmark" | "pin", postId: string, value: number | boolean, request: NativeTextFormFetch = fetch) {
  const target = apiUrl(origin, "/api/hoopfeed/moderate");
  if (!validFeedToken(token) || !uuid.test(postId) || (kind === "vote" ? !Number.isInteger(value) || Number(value) < 0 || Number(value) > 5 : typeof value !== "boolean")) throw new Error("Invalid feed action");
  const form = new FormData(); form.append("kind", kind); form.append("post_id", postId);
  form.append(kind === "vote" ? "option_index" : kind === "pin" ? "pinned" : "saved", String(value));
  const { response, result } = await moderatedFeedResponse(target, token, form, request);
  if (!response.ok || result?.allowed !== true) throw new Error(typeof result?.message === "string" ? result.message.slice(0, 300) : "This action could not be confirmed.");
}
export async function readPollTotals(client: SupabaseClient, postId: string, userId: string) {
  if (!uuid.test(postId)||!uuid.test(userId)) throw new Error("Invalid poll");
  return withFeedReadSession(client,userId,async(header,signal)=>{
    const result = await client.rpc("get_hoopfeed_poll_totals", { post_ids: [postId] }).setHeader("Authorization",header).abortSignal(signal);
    if (result.error || !Array.isArray(result.data)) throw new Error("Poll unavailable");
    const rows=result.data as { option_index: number; votes_count: number; voted_by_me: boolean }[];
    if(rows.some(row=>!row||!Number.isInteger(row.option_index)||row.option_index<0||row.option_index>5||!Number.isSafeInteger(Number(row.votes_count))||Number(row.votes_count)<0||typeof row.voted_by_me!=="boolean")||new Set(rows.map(row=>row.option_index)).size!==rows.length||rows.filter(row=>row.voted_by_me).length>1)throw Error("Invalid poll totals");
    return rows;
  });
}
export async function readFeedSaved(client: SupabaseClient, userId: string, ids: string[], cancel?:AbortSignal) {
  if (!uuid.test(userId) || ids.length > FEED_PAGE_SIZE + 1 || ids.some(id => !uuid.test(id))) throw new Error("Invalid saved-post request");
  if (!ids.length) return [];
  return withFeedReadSession(client,userId,async(header,signal)=>{
    const result = await client.from("feed_post_bookmarks").select("post_id").eq("user_id", userId).in("post_id", ids).setHeader("Authorization",header).abortSignal(signal);
    if (result.error||!Array.isArray(result.data)||result.data.some(row=>!row||!uuid.test(row.post_id))) throw new Error("Saved post state unavailable");
    return result.data.map(row => row.post_id as string).filter(id => ids.includes(id));
  },cancel);
}

/** Owner-scoped post deletion. A zero-row response is not a confirmed delete. */
export async function deleteOwnedFeedPost(client: SupabaseClient, userId: string, postId: string) {
  if (!uuid.test(userId) || !uuid.test(postId)) throw new Error("Invalid post deletion request");
  return withFeedReadSession(client,userId,async(header,signal)=>{
    const result = await client.from("feed_posts").delete().eq("id", postId)
      .eq("author_id", userId).select("id").setHeader("Authorization",header).abortSignal(signal);
    if (result.error || !Array.isArray(result.data) || result.data.length !== 1 || result.data[0]?.id !== postId)
      throw new Error("This post could not be deleted. Try refreshing the feed.");
  });
}

/** Delete only the signed-in author's exact comment. Replies are detached, not deleted, by the existing foreign key. */
export async function deleteOwnedFeedComment(client: SupabaseClient, userId: string, postId: string, commentId: string) {
  if (![userId, postId, commentId].every(value => uuid.test(value))) throw new Error("Invalid comment deletion request");
  return withFeedReadSession(client,userId,async(header,signal)=>{
    const result = await client.from("feed_post_comments").delete().eq("id",commentId).eq("post_id",postId)
      .eq("author_id",userId).select("id").setHeader("Authorization",header).abortSignal(signal);
    if (result.error || !Array.isArray(result.data) || result.data.length!==1 || result.data[0]?.id!==commentId)
      throw new Error("This comment could not be deleted. Refresh before trying again.");
  });
}

/** Deliver only a post identifier through the authenticated server's recipient authorization. */
export async function sendFeedShare(origin: string, token: string, postId: string, recipientId: string, signal?: AbortSignal, request: NativeJsonFetch = fetch) {
  if (!validFeedToken(token) || signal?.aborted || !uuid.test(postId) || !uuid.test(recipientId)) throw new Error("Invalid share request");
  const run = async (activeSignal: AbortSignal) => {
  const response = await awaitAbortable(()=>request(apiUrl(origin, "/api/hoopfeed/share"), { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ post_id: postId, recipient_id: recipientId }), cache: "no-store", redirect: "error", signal: activeSignal }), activeSignal, "Share could not be confirmed. Check the conversation before retrying.");
  const result = await awaitAbortable(()=>response.json().catch(() => null), activeSignal, "Share could not be confirmed. Check the conversation before retrying.");
  if (activeSignal.aborted || response.redirected || !response.ok || result?.ok !== true) throw new Error(typeof result?.message === "string" ? result.message.slice(0, 250) : "Share could not be confirmed.");
  };
  return signal ? run(signal) : withFeedMutationDeadline(run);
}

export function canRefreshPollAfterVote(owner: string, before: string, after: { user?: { id?: string }; access_token?: string } | null | undefined): boolean {
  if (!uuid.test(owner) || after?.user?.id !== owner || !validFeedToken(before) || !validFeedToken(after.access_token)) return false;
  if (before === after.access_token) return true;
  const id = sessionIdOf(before);
  return id !== null && uuid.test(id) && sessionIdOf(after.access_token) === id;
}
