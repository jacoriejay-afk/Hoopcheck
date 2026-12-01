import type { PlayerProfile } from "./playerProfiles";

type ReadinessProfile = Pick<PlayerProfile, "display_name" | "avatar_url" | "bio" | "position" | "years_pro">;
const populated = (value: unknown): boolean => typeof value === "string" && value.trim().length > 0;

/** A private presentation checklist, never a trust score or eligibility decision. */
export function playerProfileReadiness(profile: ReadinessProfile) {
  const items = [
    { label: "Display name", complete: populated(profile.display_name) },
    { label: "Profile photo", complete: populated(profile.avatar_url) },
    { label: "About me", complete: populated(profile.bio) },
    { label: "Playing position", complete: populated(profile.position) },
    { label: "Pro experience", complete: typeof profile.years_pro === "number" && Number.isSafeInteger(profile.years_pro) && profile.years_pro >= 0 },
  ];
  const completed = items.filter(item => item.complete).length;
  return { items, completed, total: items.length };
}
