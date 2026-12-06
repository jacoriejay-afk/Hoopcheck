// Genuine counts only; never coerce null, booleans, errors or fractions to zero.
export function verifiedSocialCount(value: unknown): number | null {
  const count = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : null;
}
export type SocialCounts = { posts: number | null; followers: number | null; following: number | null };
export function profileCountRows(counts: SocialCounts, own: boolean) {
  // The follower RPC returns zero for restricted targets too. A non-owner
  // zero cannot distinguish a genuine zero from a privacy-suppressed count.
  return [
    { label: "Posts", value: verifiedSocialCount(counts.posts) },
    { label: "Followers", value: own || counts.followers !== 0 ? verifiedSocialCount(counts.followers) : null },
    { label: "Following", value: own ? verifiedSocialCount(counts.following) : null },
  ].filter((row): row is {label: string; value: number} => row.value !== null);
}
