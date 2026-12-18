/** Private, caller-scoped result for the exact team requested. */
const reasons = ["eligible", "membership", "player-verification", "team-affiliation", "verified-season", "womens-player-required"] as const;
export type TeamReviewEligibility = typeof reasons[number];

export function readTeamReviewEligibility(value: unknown): TeamReviewEligibility | null {
  return typeof value === "string" && reasons.includes(value as TeamReviewEligibility) ? value as TeamReviewEligibility : null;
}

export function teamReviewEligibilityMessage(value: TeamReviewEligibility | null | undefined): string {
  switch (value) {
    case "eligible": return "You’re eligible to review this team.";
    case "membership": return "Writing a team review requires an active Player Pro or Premium membership.";
    case "player-verification": return "Verify your professional player status before writing a team review.";
    case "team-affiliation": return "HoopCheck hasn’t verified that you played for this team. If you did, submit your playing history for verification.";
    case "verified-season": return "HoopCheck hasn’t verified a playing season for you at this team. If you played here, submit that season for verification.";
    case "womens-player-required": return "Only verified women’s basketball players can review this team.";
    default: return "Review eligibility is unavailable. Try again.";
  }
}

/** A next step is shown only when the server confirmed that particular blocker. */
export function teamReviewEligibilityStep(value: TeamReviewEligibility | null | undefined) {
  if (value === "membership") return "membership";
  if (value === "player-verification" || value === "team-affiliation" || value === "verified-season") return "verification";
  return null;
}
