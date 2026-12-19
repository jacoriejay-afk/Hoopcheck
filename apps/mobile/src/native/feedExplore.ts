import type { FeedPost } from "./feedClient";
export const exploreFilters = ["all", "discussion", "media", "polls"] as const;
export type ExploreFilter = typeof exploreFilters[number];
export type ExploreTarget = "posts" | "creators" | "mine";
/** Permit international text but exclude PostgREST/LIKE control characters. */
export function cleanExploreSearch(value: string): string {
  return value.slice(0,100).replace(/[^\p{L}\p{M}\p{N} #\x27-]/gu," ").replace(/\s+/g," ").trim();
}
/** Topics are plain text, not user identities. Match complete bounded tokens that
 * can be passed unchanged through the existing authorized Explore search. */
export function splitFeedTopics(body: string): {text: string; topic: boolean}[] {
  const parts: {text: string; topic: boolean}[] = [];
  const pattern = /(^|[^\p{L}\p{M}\p{N}_#@])(#(?:[\p{L}\p{N}][\p{L}\p{M}\p{N}]{0,62}))(?![\p{L}\p{M}\p{N}_#])/gu;
  let offset = 0;
  for (const match of body.matchAll(pattern)) {
    if (match[2].length > 100) continue;
    const start = match.index! + match[1].length;
    if (start > offset) parts.push({text:body.slice(offset,start),topic:false});
    parts.push({text:match[2],topic:true});
    offset = start + match[2].length;
  }
  if (offset < body.length) parts.push({text:body.slice(offset),topic:false});
  return parts;
}
/** A textual mention is a search hint, never a verified identity or notification. */
export function splitFeedSocialText(body: string): {text:string; kind:"text"|"topic"|"mention"}[] {
  const parts: {text:string; kind:"text"|"topic"|"mention"}[] = [];
  // Usernames follow the existing 3–20 ASCII letters/numbers/underscore contract.
  const pattern = /(^|[^\p{L}\p{M}\p{N}_@#./+-])(@[A-Za-z0-9_]{3,20})(?![\p{L}\p{M}\p{N}_@])/gu;
  let offset = 0;
  const plain = (value:string) => {
    for (const part of splitFeedTopics(value)) parts.push({text:part.text,kind:part.topic?"topic":"text"});
  };
  for (const match of body.matchAll(pattern)) {
    const start = match.index! + match[1].length;
    if (start > offset) plain(body.slice(offset,start));
    parts.push({text:match[2],kind:"mention"});
    offset = start + match[2].length;
  }
  if (offset < body.length) plain(body.slice(offset));
  return parts;
}
export function matchesFeedExplore(post: FeedPost, filter: ExploreFilter, search: string, target?: ExploreTarget): boolean {
  // Called ONLY on the existing authorized, unexpired and unblocked feed.
  // Defense in depth for the exact server query scope.
  const hasMedia = Boolean(post.video_url || post.image_url || post.image_urls?.some(Boolean));
  if (filter === "media" && !hasMedia) return false;
  if (filter === "polls" && post.post_kind !== "poll") return false;
  if (filter === "discussion" && (post.post_kind !== "discussion" || hasMedia)) return false;
  const terms = search.trim().slice(0, 100).toLowerCase().split(/\s+/).filter(Boolean);
  const fields = (target === "posts" || target === "mine" ? [post.body] : target === "creators" ? [post.profiles?.display_name] : [post.body, post.profiles?.display_name]).filter((value): value is string => typeof value === "string").join(" ").toLowerCase();
  const topics = terms.some(term=>term.startsWith("#")) && target !== "creators"
    ? new Set(splitFeedTopics(post.body ?? "").filter(part=>part.topic).map(part=>part.text.toLowerCase()))
    : null;
  return terms.every(term => topics && term.startsWith("#") ? topics.has(term) : fields.includes(term));
}

/** HoopPulse describes only the already authorized, loaded page(s), not global activity.
 * Repeated tokens in one post count once; posts with only one occurrence are omitted. */
export function loadedFeedTopics(posts: readonly Pick<FeedPost,"id"|"body">[], limit=6): {topic:string;count:number}[] {
 const counts=new Map<string,{topic:string;count:number}>(), seenPosts=new Set<string>();
 for(const post of posts){
  if(seenPosts.has(post.id))continue;
  seenPosts.add(post.id);
  const seen=new Set<string>();
  for(const part of splitFeedTopics(post.body??"")){
   if(!part.topic)continue;
   const key=part.text.toLowerCase();
   if(seen.has(key))continue;
   seen.add(key);
   const current=counts.get(key);
   counts.set(key,{topic:current?.topic??part.text,count:(current?.count??0)+1});
  }
 }
 return [...counts.values()].filter(row=>row.count>1).sort((a,b)=>b.count-a.count||a.topic.localeCompare(b.topic)).slice(0,Math.max(0,Math.min(12,Math.floor(limit))));
}


// Discovery blends recent approved discussion, poll and media authors. It
// only reorders the already-authorized page; no hidden/private rows are fetched,
// no tracking is added, and pagination retains its original chronological cursor.
export function mixExplorePage<T extends Pick<FeedPost,"author_id"|"post_kind"|"image_url"|"image_urls"|"video_url">>(rows:readonly T[]):T[]{
 const pending=[...rows],result:T[]=[];
 const kind=(row:T)=>row.video_url||row.image_url||row.image_urls?.length?"media":row.post_kind;
 while(pending.length){
  const previous=result.at(-1);
  if(!previous){result.push(pending.shift()!);continue;}
  const window=pending.slice(0,5);
  const both=window.findIndex(row=>row.author_id!==previous.author_id&&kind(row)!==kind(previous));
  const author=window.findIndex(row=>row.author_id!==previous.author_id);
  result.push(pending.splice(both>=0?both:author>=0?author:0,1)[0]);
 }
 return result;
}
