import type { FeedPost } from "./feedClient";
export const exploreFilters = ["all", "discussion", "media", "polls"] as const;
export type ExploreFilter = typeof exploreFilters[number];
export type ExploreTarget = "posts" | "creators";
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
export function matchesFeedExplore(post: FeedPost, filter: ExploreFilter, search: string, target?: ExploreTarget): boolean {
  // Called ONLY on the existing authorized, unexpired and unblocked feed.
  // Defense in depth for the exact server query scope.
  const hasMedia = Boolean(post.video_url || post.image_url || post.image_urls?.some(Boolean));
  if (filter === "media" && !hasMedia) return false;
  if (filter === "polls" && post.post_kind !== "poll") return false;
  if (filter === "discussion" && (post.post_kind !== "discussion" || hasMedia)) return false;
  const terms = search.trim().slice(0, 100).toLowerCase().split(/\s+/).filter(Boolean);
  const fields = (target === "posts" ? [post.body] : target === "creators" ? [post.profiles?.display_name] : [post.body, post.profiles?.display_name]).filter((value): value is string => typeof value === "string").join(" ").toLowerCase();
  const topics = terms.some(term=>term.startsWith("#")) && target !== "creators"
    ? new Set(splitFeedTopics(post.body ?? "").filter(part=>part.topic).map(part=>part.text.toLowerCase()))
    : null;
  return terms.every(term => topics && term.startsWith("#") ? topics.has(term) : fields.includes(term));
}
