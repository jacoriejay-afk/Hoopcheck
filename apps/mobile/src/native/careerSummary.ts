export type CareerRecord = { id: string; team_name: string; country: string; seasons: string };
/** Summary of returned, authorized records only; not inferred game statistics or awards. */
export function summarizeCareer(rows: CareerRecord[]) {
  const distinct = [...new Map(rows.map(row => [row.id, row])).values()];
  const key = (value: string) => value.trim().toLocaleLowerCase();
  return { stops: distinct.length, teams: new Set(distinct.map(row => key(row.team_name)).filter(Boolean)).size, countries: new Set(distinct.map(row => key(row.country)).filter(Boolean)).size };
}

/** Display only countries from the already-authorized visible career rows. Never infer nationality, attendance or identity verification. */
export function careerCountryStamps(rows: readonly { country: unknown }[]): string[] {
  const seen = new Map<string, string>();
  for (const row of rows) {
    if (typeof row.country !== "string") continue;
    const name = row.country.trim().replace(/\s+/g, " ");
    if (!name || name.length > 100) continue;
    const key = name.toLocaleLowerCase();
    if (!seen.has(key)) seen.set(key, name);
  }
  return [...seen.values()];
}
