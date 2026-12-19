import { resolveStoryPhoto } from "./storyPhotoReference.ts";

const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const handoffLifetime = 5 * 60_000;

export type OwnStoryPhoto = { owner: string; id: string; reference: string; expiresAt: number };
type StoryPhotoRow = { author_id: string; id: string; image_url: string; video_url?: string | null; expires_at: string };

export function ownStoryPhoto(owner: string, row: StoryPhotoRow, now = Date.now()): OwnStoryPhoto | null {
  const expiresAt = Date.parse(row.expires_at);
  if (row.author_id !== owner || !idPattern.test(owner) || !idPattern.test(row.id) || row.video_url
    || !Number.isFinite(expiresAt) || expiresAt <= now || !resolveStoryPhoto(owner, row.image_url, [row.image_url])) return null;
  return { owner, id: row.id, reference: row.image_url, expiresAt };
}

// Only the random handoff ID enters navigation. Keep the private Story
// reference in memory until the sender attaches it to an accepted thread.
export function createStoryPhotoHandoff() {
  let pending: { ticket: string; photo: OwnStoryPhoto; until: number } | null = null;
  return {
    stage(ticket: string, photo: OwnStoryPhoto, now = Date.now()) {
      pending = { ticket, photo, until: Math.min(photo.expiresAt, now + handoffLifetime) };
    },
    read(ticket: string, owner: string, now = Date.now()) {
      return pending?.ticket === ticket && pending.photo.owner === owner && pending.until > now ? pending.photo : null;
    },
    clear(ticket: string, owner: string) {
      if (pending?.ticket === ticket && pending.photo.owner === owner) pending = null;
    },
  };
}
export const storyPhotoHandoff = createStoryPhotoHandoff();
