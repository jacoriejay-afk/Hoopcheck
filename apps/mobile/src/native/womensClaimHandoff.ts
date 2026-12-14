// The website must independently authenticate and validate evidence.
export function womensClaimHandoffUrl(input: { enabled: boolean; active: boolean; offline: boolean; accountType: string | null; teamId: string }): string | null {
  if (!input.enabled || !input.active || input.offline || !["coach", "manager"].includes(input.accountType ?? "")) return null;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input.teamId)) return null;
  return "https://hoopcheck.online/womens/" + input.teamId;
}
