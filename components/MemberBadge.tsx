const roles: Record<string, { label: string; color: string; background: string }> = {
  player: { label: "Player", color: "#1769aa", background: "#e3f1ff" },
  fan: { label: "Fan", color: "#9c3d70", background: "#fce8f3" },
  coach: { label: "Coach", color: "#6e42a0", background: "#f1e8ff" },
  agent: { label: "Agent", color: "#875311", background: "#fff0d3" },
  scout: { label: "Scout", color: "#087369", background: "#d9f7f0" },
  manager: { label: "Manager", color: "#435797", background: "#e7edff" },
  team: { label: "Team", color: "#435797", background: "#e7edff" },
};
export function MemberBadge({ role, verified = false }: { role?: string | null; verified?: boolean }) {
  const key = role?.toLowerCase() ?? "";
  const item = Object.prototype.hasOwnProperty.call(roles, key) ? roles[key] : undefined;
  const pill = { display: "inline-flex", alignItems: "center", borderRadius: 20, padding: "3px 8px", fontSize: 11, fontWeight: 700, marginInline: 3 } as const;
  return <>{item && <span style={{ ...pill, color: item.color, background: item.background }}>{item.label}</span>}
    {verified && <span style={{ ...pill, color: "#1769aa", background: "#e3f1ff" }}>✓ Verified</span>}</>;
}
