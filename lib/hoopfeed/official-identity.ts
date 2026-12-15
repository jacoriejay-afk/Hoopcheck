/** First-party presentation only. Never use this public identifier for authorization,
 * membership, staff access, player verification or post moderation decisions.
 * Production identity checked 2026-12-15: the public profile @hoopcheck was
 * bound to the confirmed public HoopCheck support email. Remove or replace this
 * binding through a reviewed release if the official account is retired.
 */
export const officialHoopCheckIdentity = {
  publicProfileId: "3992200e-fa00-49e1-a651-d9d58e79f46c",
  handle: "@hoopcheck",
  name: "HoopCheck™",
  label: "Official HoopCheck",
} as const;

export function isOfficialHoopCheckAuthor(authorId:unknown):boolean {
  return typeof authorId==="string" && authorId===officialHoopCheckIdentity.publicProfileId;
}
