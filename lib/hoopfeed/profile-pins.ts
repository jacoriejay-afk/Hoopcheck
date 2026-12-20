// Profile pins never change the visibility or lifetime of a post.
export function canPinPermanentProfilePost(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return row.status === "approved" && row.expires_at === null &&
    typeof row.post_kind === "string" && row.post_kind.length > 0 && row.post_kind !== "story";
}

// Presentation only: preserve the chronological cursor and stable order within a page.
export function withProfilePinsFirst<T extends { is_pinned?: boolean }>(posts: readonly T[]): T[] {
  return [...posts.filter(post => post.is_pinned === true), ...posts.filter(post => post.is_pinned !== true)];
}
