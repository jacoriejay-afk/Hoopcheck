import type { NativeJsonFetch } from "./firstPartyJsonTypes.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isReelId, resolveVideoSource, type ReelVideoSource } from "../../../../lib/hoopreels/video-source.ts";
import { readWithDeadline } from "./readDeadline.ts";
import { awaitAbortable } from "./awaitAbortable.ts";

// Explicit candidate opt-in only. Server catalog acceptance, membership and
// signed provider verification remain independently authoritative.
export const nativeCuratedReelsEnabled = process.env.EXPO_PUBLIC_HOOPCHECK_CURATED_REELS_ENABLED === "true";
const maxRows = 10;
type Row = Record<string, unknown>;
export type CuratedNativeReel = { id: string; authorId: string; caption: string | null; createdAt: string; creator?:{name:string;username:string|null;player:boolean}; teamIds?:string[]; source: ReelVideoSource };
export type NativeReelCatalog = { configured: boolean; posts: CuratedNativeReel[] };
const object = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const invalid = () => new Error("Reels catalog unavailable.");

export function parseNativeReelCatalog(input: unknown, now = Date.now()): NativeReelCatalog {
  if (!Number.isFinite(now) || !object(input) || typeof input.configured !== "boolean" || !Array.isArray(input.posts) || input.posts.length > maxRows || (!input.configured && input.posts.length)) throw invalid();
  const seen = new Set<string>();
  const posts: CuratedNativeReel[] = [];
  for (const row of input.posts) {
    if (!object(row) || !isReelId(row.id) || !isReelId(row.author_id) || seen.has(row.id.toLowerCase()) ||
      row.status !== "approved" || row.expires_at !== null || row.shared_post_id !== null ||
      (row.post_kind !== null && (typeof row.post_kind !== "string" || row.post_kind === "story")) ||
      row.video_url !== null || row.image_url !== null || row.image_urls !== null ||
      typeof row.created_at !== "string" || !Number.isFinite(Date.parse(row.created_at)) ||
      (row.body !== null && (typeof row.body !== "string" || row.body.length > 10000))) throw invalid();
    const source = resolveVideoSource(row.reel_source, now);
    if (!source || source.postId !== row.id) throw invalid();
    seen.add(row.id.toLowerCase());
    const profile=object(row.profiles)?row.profiles:null;
    const creator=profile&&typeof profile.display_name==="string"&&profile.display_name.trim()&&profile.display_name.length<=120?{name:profile.display_name,username:typeof profile.username==="string"&&/^[a-z0-9_]{3,20}$/i.test(profile.username)?profile.username:null,player:profile.account_type==="player"}:undefined;
    const teamIds=[row.club_id,row.womens_club_id].filter(isReelId);
    posts.push({ ...(creator?{creator}:{}), ...(teamIds.length?{teamIds}:{}), id: row.id, authorId: row.author_id, caption: row.body as string | null, createdAt: row.created_at, source });
  }
  return { configured: input.configured, posts };
}

/** First-party bearer GET only. No feed storage fallback, persistence, writes or retries. */
export async function readNativeReelCatalog(client: SupabaseClient, origin: string, owner: string, signal: AbortSignal, current: () => boolean, fetcher: NativeJsonFetch = fetch, enabled = nativeCuratedReelsEnabled): Promise<NativeReelCatalog> {
  if (!enabled) return { configured: false, posts: [] };
  if (!isReelId(owner) || signal.aborted || !current()) throw invalid();
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.pathname !== "/" || url.search || url.hash) throw invalid();
  url.pathname = "/api/hoopreels/catalog";
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort);
  const active = () => !signal.aborted && !controller.signal.aborted && current();
  async function ownerToken() {
    const session = await awaitAbortable(() => client.auth.getSession(), controller.signal, "Reels catalog unavailable.");
    const token = session.data.session?.access_token;
    if (!active() || session.error || session.data.session?.user.id !== owner || !token || token.length > 16384 || /\s/.test(token)) throw invalid();
    return token;
  }
  try {
    return await readWithDeadline(async () => {
      const token = await ownerToken();
      if (!active()) throw invalid();
      const response = await awaitAbortable(() => fetcher(url.toString(), { method: "GET", headers: { Authorization: "Bearer " + token, Accept: "application/json" }, cache: "no-store", redirect: "error", signal: controller.signal }), controller.signal, "Reels catalog unavailable.");
      if (!response.ok || response.redirected || response.url !== url.toString() || !active()) throw invalid();
      const body: unknown = await awaitAbortable(() => response.json(), controller.signal, "Reels catalog unavailable.");
      if (!active() || await ownerToken() !== token || !active()) throw invalid();
      return parseNativeReelCatalog(body);
    }, 15000);
  } finally {
    signal.removeEventListener("abort", abort);
    controller.abort();
  }
}
