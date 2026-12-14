import { isReelId } from "./video-source.ts";

export function reelSharePath(postId: unknown): string | null {
  return isReelId(postId) ? "/reels?post=" + postId.toLowerCase() : null;
}

/** An ID is a navigation hint, never a playback grant. */
export function requestedReelId(values: readonly unknown[]): string | null {
  const value = values.length === 1 ? values[0] : null;
  return isReelId(value) ? value.toLowerCase() : null;
}

/** Only reorder already-authorized cards; invalid/missing targets never play a different clip. */
export function linkedReelOrder<T extends { id: string }>(posts: readonly T[], requested: string | null): readonly T[] {
  if (!requested) return posts;
  const first = posts.findIndex(post => post.id.toLowerCase() === requested);
  if (first < 0) return [];
  return first === 0 ? posts : [posts[first], ...posts.slice(0, first), ...posts.slice(first + 1)];
}
