import type { NativeJsonFetch } from "./firstPartyJsonTypes.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isReelId } from "../../../../lib/hoopreels/video-source.ts";
import { parseNativeReelCatalog, type NativeReelCatalog } from "../../../../lib/hoopreels/catalog-response.ts";
import { readWithDeadline } from "./readDeadline.ts";
import { awaitAbortable } from "./awaitAbortable.ts";

// Explicit candidate opt-in only. Server catalog acceptance, membership and
// signed provider verification remain independently authoritative.
export const nativeCuratedReelsEnabled = process.env.EXPO_PUBLIC_HOOPCHECK_CURATED_REELS_ENABLED === "true";
/** Watch shortcuts are for confirmed readers; creator submission settings are independent. */
export function canEnterNativeReels(canReadHoopFeed:boolean|undefined, enabled=nativeCuratedReelsEnabled):boolean{
 return enabled && canReadHoopFeed===true;
}
export { parseNativeReelCatalog, type CuratedNativeReel, type NativeReelCatalog } from "../../../../lib/hoopreels/catalog-response.ts";
const invalid = () => new Error("Reels catalog unavailable.");

/** First-party bearer GET only. No feed storage fallback, persistence, writes or retries. */
export async function readNativeReelCatalog(client: SupabaseClient, origin: string, owner: string, signal: AbortSignal, current: () => boolean, fetcher: NativeJsonFetch = fetch, enabled = nativeCuratedReelsEnabled, requested: string | null = null): Promise<NativeReelCatalog> {
  if (!enabled) return { configured: false, posts: [] };
  if (!isReelId(owner) || signal.aborted || !current()) throw invalid();
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.pathname !== "/" || url.search || url.hash) throw invalid();
  url.pathname = "/api/hoopreels/catalog";
  if (requested !== null) {
    if (!isReelId(requested)) throw invalid();
    url.searchParams.set("post", requested.toLowerCase());
  }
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
      const response = await awaitAbortable(() => fetcher(url.toString(), { method: "GET", headers: { Authorization: "Bearer " + token, Accept: "application/json", "X-HoopCheck-Reel-Delivery": "storage-v1" }, cache: "no-store", redirect: "error", signal: controller.signal }), controller.signal, "Reels catalog unavailable.");
      if (!response.ok || response.redirected || response.url !== url.toString() || !active()) throw invalid();
      const body: unknown = await awaitAbortable(() => response.json(), controller.signal, "Reels catalog unavailable.");
      if (!active() || await ownerToken() !== token || !active()) throw invalid();
      return parseNativeReelCatalog(body, Date.now(), requested);
    }, 15000);
  } finally {
    signal.removeEventListener("abort", abort);
    controller.abort();
  }
}
