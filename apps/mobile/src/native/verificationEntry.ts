// Only the verified account role is used. This is navigation, not approval.
export const verificationWebsite = "https://hoopcheck.online/verification";
export function canOpenVerification(role: unknown): boolean {
  return role === "player" || role === "coach";
}
