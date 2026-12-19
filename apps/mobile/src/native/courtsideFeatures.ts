/** Source-only roster/career candidates are absent from the audited hosted catalog. Explicit fixture/approved-rollout opt-in is not an authorization grant. */
const careerFixture = process.env.EXPO_PUBLIC_ROSTER_RESEARCH_CANDIDATE === "1";
// Read-only passport rollout is independent of retired roster research and private claims.
const careerPassportEnabled = process.env.EXPO_PUBLIC_HOOPCHECK_CAREER_PASSPORT_ENABLED === "true";
export const courtsideFeatures = {
  playerAchievements: false,
  playerHighlightCollection: false,
  groupMemberDirectory: false,
  teamRoster: false, // Current-club identity projection is still unavailable.
  teamRosterHistory: false, // Retired for Build 25.
  rosterOpportunities: false, // Retired for Build 25.
  careerStatistics: careerFixture || careerPassportEnabled,
  professionalVerification: true,
} as const;
