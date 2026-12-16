import { getActiveMembershipTier } from "../membership-tier.ts";
import type { TalentRole } from "../mobile-copy/premium-talent.ts";
export * from "../mobile-copy/premium-talent.ts";
export function talentRoleForTier(role: unknown, membership: Parameters<typeof getActiveMembershipTier>[0], now?:number): TalentRole | null {
  return (role==="agent"||role==="scout") && getActiveMembershipTier(membership,now)==="premium" ? role : null;
}
