import { groupCategoryForRole } from "./discovery.ts";

const generalRoles = new Set(["player", "fan", "coach", "agent", "scout", "manager", "club_admin", "admin"]);

/** Role-based discussion rights. Membership and server-side access are separate. */
export function canPostInGroupCategory(role: string, category: string): boolean {
  if (category === "global" || category === "womens") return generalRoles.has(role);
  return generalRoles.has(role) && groupCategoryForRole(role) === category;
}
