// Navigation hints only. The destination still authorizes profile visibility.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const professionalRoles=new Set(["player","coach","agent","scout","manager","club_admin"]);
export function socialAuthorDestination(viewerId:string|null|undefined, viewerRole:string|null|undefined, authorId:string, authorRole:string|null|undefined, official=false) {
  if (official) return "official" as const;
  if (!viewerId || !uuid.test(viewerId) || !uuid.test(authorId)) return null;
  if (viewerId===authorId) return "own" as const;
  if (authorRole==="player" && professionalRoles.has(viewerRole??"")) return "player" as const;
  return null;
}
