/** Source-only roster/career candidates are absent from the audited hosted catalog. Explicit fixture/approved-rollout opt-in is not an authorization grant. */
const careerFixture = process.env.EXPO_PUBLIC_ROSTER_RESEARCH_CANDIDATE === "1";
export const courtsideFeatures = {
  playerBoxScores: false,
  playerAchievements: false,
  playerHighlightCollection: false,
  groupMemberDirectory: false,
  teamRoster: false, // Current-club identity projection is still unavailable.
  teamRosterHistory: false, // Retired for Build 25.
  rosterOpportunities: false, // Retired for Build 25.
  careerStatistics: careerFixture,
  professionalVerification: true,
} as const;
