export const PHOTO_STORY_MS: number;
export function storySwipe(dx: number, dy: number): "next" | "previous" | "close" | null;
export function storyProgress(elapsed: number, duration: number): number;
