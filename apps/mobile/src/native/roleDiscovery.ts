// Navigation ordering only. Does not grant access or recommend individual profiles.
const priorities = {
  player: ["/teams", "/womens", "/leagues"],
  fan: ["/fan-live", "/teams", "/hoopgroups"],
  coach: ["/players", "/teams", "/coaches"],
  agent: ["/players", "/leagues", "/teams"],
  scout: ["/players", "/leagues", "/teams"],
  manager: ["/players", "/leagues", "/teams"],
  club_admin: ["/players", "/leagues", "/teams"],
} as const;
export function discoveryPriority(role: string | undefined): readonly string[] {
  return role && Object.prototype.hasOwnProperty.call(priorities, role)
    ? priorities[role as keyof typeof priorities] : [];
}
export function orderDiscoveryLinks<T extends { href: string }>(links: readonly T[], role?: string): T[] {
  const priority = discoveryPriority(role);
  const rank = (href: string) => {
    const index = priority.indexOf(href);
    return index < 0 ? priority.length : index;
  };
  return links.map((link, index) => ({ link, index }))
    .sort((a,b) => rank(a.link.href) - rank(b.link.href) || a.index - b.index)
    .map(entry => entry.link);
}
