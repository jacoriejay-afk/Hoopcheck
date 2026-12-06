import type { CuratedNativeReel } from "./nativeReelCatalog.ts";

const safetyBuffer = 90_000;
const maxLocalLifetime = 120_000;

/** In-memory authorization is deliberately shorter than the signed grant. */
export function reelCatalogDeadline(posts: readonly CuratedNativeReel[], receivedAt: number): number {
  return Math.min(receivedAt + maxLocalLifetime, ...posts.map(post => post.source.expiresAt - safetyBuffer));
}

/** No fallback to raw HoopFeed media. Filtering is independent of the player. */
export function eligibleCuratedReels(posts: readonly CuratedNativeReel[], hidden: readonly string[], excludedAuthors: readonly string[], now: number): CuratedNativeReel[] {
  const hiddenIds = new Set(hidden.map(id => id.toLowerCase()));
  const excluded = new Set(excludedAuthors.map(id => id.toLowerCase()));
  return posts.filter(post => !hiddenIds.has(post.id.toLowerCase()) && !excluded.has(post.authorId.toLowerCase()) && post.source.expiresAt > now + safetyBuffer);
}

/** Playback remains foreground-only and stops before a signed grant expires. */
export function shouldPlaySignedReel(requested: boolean, appState: string | null, expiresAt: number, now: number): boolean {
  return requested && appState === "active" && Number.isFinite(expiresAt) && Number.isFinite(now) && expiresAt > now + safetyBuffer;
}

/** Only a normal expiry or refreshed token can start a fresh foreground authorization. */
export function shouldRenewReelCatalog(reason: string, live: boolean, aborted: boolean, appState: string | null): boolean {
  return live && !aborted && appState === "active" && (reason === "deadline" || reason === "token-refresh");
}
