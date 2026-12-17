export const nativeTeamFixtureIntakeEnabled=process.env.EXPO_PUBLIC_TEAM_HQ_DIRECTORY_ACCEPTED==="true"&&
 process.env.EXPO_PUBLIC_HOOPDATA_MANAGER_FIXTURE_LIFECYCLE_READY==="true";
export const teamFixtureIntakeRole=(role:unknown)=>role==="manager"||role==="club_admin";
