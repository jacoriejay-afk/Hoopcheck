// Numeric wording only: unknown remains unknown, never a fabricated zero.
// Genuine counts only; never coerce null, booleans, errors or fractions to zero.
export function verifiedSocialCount(value: unknown): number | null {
  const count = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : null;
}
export function countLabel(value: unknown, singular: string, plural: string): string {
  return verifiedSocialCount(value) === 1 ? singular : plural;
}
