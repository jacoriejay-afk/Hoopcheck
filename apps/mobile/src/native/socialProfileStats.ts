import { countLabel } from "./countFormat.ts";

// Genuine counts only; never coerce null, booleans, errors or fractions to zero.
export function verifiedSocialCount(value: unknown): number | null {
  const count = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : null;
}
export type SocialCounts = { posts: number | null; followers: number | null; following: number | null };
export type ProfileStatCell = { key: "posts" | "followers" | "following"; label: string; value: number };
/** The full stats-row cells for the player profile screen. Following comes
 * from the privacy-guarded get_public_following_count RPC, whose zero for a
 * non-owner is suppressed exactly like the follower zero below: a restricted
 * profile's suppressed count is indistinguishable from a genuine zero. */
export function profileStatCells(counts: SocialCounts, own: boolean): ProfileStatCell[] {
  const posts = verifiedSocialCount(counts.posts);
  const followers = own || counts.followers !== 0 ? verifiedSocialCount(counts.followers) : null;
  const following = own || counts.following !== 0 ? verifiedSocialCount(counts.following) : null;
  return [
    ...(posts !== null ? [{ key: "posts" as const, label: countLabel(posts, "Post"), value: posts }] : []),
    ...(followers !== null ? [{ key: "followers" as const, label: countLabel(followers, "Follower"), value: followers }] : []),
    ...(following !== null ? [{ key: "following" as const, label: "Following", value: following }] : []),
  ];
}
export function profileCountRows(counts: SocialCounts, own: boolean) {
  // The follower RPC returns zero for restricted targets too. A non-owner
  // zero cannot distinguish a genuine zero from a privacy-suppressed count.
  // Following stays owner-only in this legacy row shape; the profile screen
  // uses profileStatCells, which discloses the RPC-guarded following count.
  return profileStatCells(counts, own)
    .filter(cell => own || cell.key !== "following")
    .map(({ label, value }) => ({ label, value }));
}

const highlightId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type ProfileHighlight = {id: string; body: string | null};
// Do not render partial/malformed or wrong-profile query receipts.
export function verifiedProfileHighlights(input: unknown, profileId: string): ProfileHighlight[] {
  if (!highlightId.test(profileId) || !Array.isArray(input) || input.length > 6) return [];
  const seen = new Set<string>();
  const rows: ProfileHighlight[] = [];
  for (const row of input) {
    if (!row || typeof row.id !== "string" || !highlightId.test(row.id) ||
        row.author_id !== profileId || row.status !== "approved" || row.is_pinned !== true || row.expires_at !== null ||
        typeof row.post_kind !== "string" || !row.post_kind || row.post_kind === "story" ||
        (row.body !== null && typeof row.body !== "string") || seen.has(row.id.toLowerCase())) return [];
    seen.add(row.id.toLowerCase());
    rows.push({id:row.id, body:row.body});
  }
  return rows;
}
export function visibleProfileHighlights(pins: readonly ProfileHighlight[], archiveReceipt: unknown, viewerId: string): ProfileHighlight[] {
  if (!highlightId.test(viewerId) || !Array.isArray(archiveReceipt) || archiveReceipt.length > pins.length) return [];
  const requested = new Set(pins.map(row => row.id));
  const hidden = new Set<string>();
  for (const row of archiveReceipt) {
    if (!row || row.user_id !== viewerId || !requested.has(row.post_id) || hidden.has(row.post_id)) return [];
    hidden.add(row.post_id);
  }
  return pins.filter(row => !hidden.has(row.id));
}
