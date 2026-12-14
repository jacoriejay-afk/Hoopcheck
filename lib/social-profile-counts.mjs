// SOCIAL-1: pure helpers for social profile statistics.
// Counts are always real values loaded from the database; a stat whose
// source failed or is not visible to the viewer stays null and is hidden,
// never rendered as a fabricated number.
export function verifiedSocialCount(value) {
  const count = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : null;
}
export function formatSocialCount(value) {
  if (typeof value !== "number" || verifiedSocialCount(value) === null) return null;
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

const STAT_ORDER = [
  ["posts", "Posts"],
  ["followers", "Followers"],
  ["following", "Following"],
];

// results: { posts, followers, following } with number|null values.
// Returns only the stats that have a genuine loaded value, in display order.
export function visibleStats(results) {
  if (!results || typeof results !== "object") return [];
  const out = [];
  for (const [key, label] of STAT_ORDER) {
    const value = results[key];
    if (typeof value === "number" && verifiedSocialCount(value) !== null) {
      out.push({ key, label, value, formatted: formatSocialCount(value) });
    }
  }
  return out;
}

// Cursor for keyset pagination over posts ordered by created_at desc, id desc.
export function cursorForPost(post) {
  if (!post || typeof post.created_at !== "string" || typeof post.id !== "string") return null;
  return { createdAt: post.created_at, id: post.id };
}

// Supabase PostgREST filter implementing "rows strictly after the cursor"
// for the (created_at desc, id desc) ordering. Returns null without a cursor.
export function cursorFilter(cursor) {
  if (!cursor) return null;
  return `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`;
}

// Merge a freshly loaded page into the loaded posts, de-duplicated by id,
// preserving chronological order (newest first as delivered by the query).
export function mergePostPage(existing, page) {
  const seen = new Set();
  const merged = [];
  for (const post of [...(existing || []), ...(page || [])]) {
    if (!post || typeof post.id !== "string" || seen.has(post.id)) continue;
    seen.add(post.id);
    merged.push(post);
  }
  return merged;
}

export function profileStatsForViewer(results, own) {
  return {
    posts: verifiedSocialCount(results?.posts),
    followers: !own && verifiedSocialCount(results?.followers) === 0 ? null : verifiedSocialCount(results?.followers),
    following: own ? verifiedSocialCount(results?.following) : null,
  };
}
