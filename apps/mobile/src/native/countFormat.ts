// The one shared count formatter. A count of exactly 1 takes the singular
// label everywhere counts are displayed; every other count takes the plural.
// Labels are never hand-pluralized at render sites.
export function countLabel(count: number, singular: string, plural: string = `${singular}s`): string {
  return count === 1 ? singular : plural;
}
