const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type ArenaReviewKind="venue_required"|"issuer_required";
export function arenaEnrollmentRoute(team:unknown,game:unknown,setup:unknown){
 if(typeof team!=="string"||typeof game!=="string"||!uuid.test(team)||!uuid.test(game)||(setup!=="venue_required"&&setup!=="issuer_required"))return null;
 return {arenaTeam:team.toLowerCase(),arenaGame:game.toLowerCase(),arenaSetup:setup as ArenaReviewKind};
}
export function arenaEnrollmentDraft(team:unknown,game:unknown,setup:unknown){
 const route=arenaEnrollmentRoute(team,game,setup);
 if(!route)return null;
 const venue=route.arenaSetup==="venue_required";
 return {
  subject:venue?"Request Arena venue review":"Request Arena attendance issuer review",
  category:"team_request" as const,priority:"normal" as const,
  description:[
   "Request independent Arena setup review. This ticket does not grant approval or attendance verification authority.",
   "Proposed home club UUID: "+route.arenaTeam,
   "Proposed fixture UUID: "+route.arenaGame,
   "Venue name:",
   "Public official league or club evidence URL:",
   venue?"Please recheck the fixture, club authority and venue provenance before enrollment.":"Please recheck the independently approved issuer and current club authority before enrollment.",
   "Do not include issuer secrets, signed tokens, credentials, or private attendee details.",
  ].join("\n"),
 };
}
