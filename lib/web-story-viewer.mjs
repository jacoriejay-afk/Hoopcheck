export const PHOTO_STORY_MS = 5000;
export function storySwipe(dx, dy) {
  if (![dx,dy].every(Number.isFinite)) return null;
  if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy)*1.25) return dx < 0 ? "next" : "previous";
  if (dy >= 64 && dy > Math.abs(dx)*1.25) return "close";
  return null;
}
export function storyProgress(elapsed, duration) {
  return Number.isFinite(elapsed) && Number.isFinite(duration) && duration > 0
    ? Math.max(0, Math.min(1, elapsed/duration)) : 0;
}
