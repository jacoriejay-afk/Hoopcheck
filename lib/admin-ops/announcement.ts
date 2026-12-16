export type Announcement = { enabled: boolean; title: string; body: string; revision: number };
export function validateAnnouncement(value: Announcement): string | null {
  if (!Number.isSafeInteger(value.revision) || value.revision < 0 || value.revision >= 2147483647) return 'Refresh the current revision.';
  if (Array.from(value.title).length > 100 || Array.from(value.body).length > 500) return 'Title: 100 characters maximum. Message: 500 characters maximum.';
  if (value.enabled && (!value.title.trim() || !value.body.trim())) return 'Enter a title and message before publishing.';
  return null;
}
export function announcementUpdate(value: Announcement) {
  const error = validateAnnouncement(value);
  if (error) throw new Error(error);
  return { enabled: value.enabled, title: value.title.trim(), body: value.body.trim(), revision: value.revision + 1 };
}

// Only an explicitly published, well-formed announcement may reach home screens.
export function publicAnnouncement(value: unknown): Announcement | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<Announcement>;
  if (v.enabled !== true || typeof v.title !== 'string' || typeof v.body !== 'string' || typeof v.revision !== 'number') return null;
  const row = { enabled: true, title: v.title, body: v.body, revision: v.revision };
  return validateAnnouncement(row) ? null : row;
}
export const ANNOUNCEMENT_REFRESH_MS = 30000;
