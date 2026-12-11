/**
 * PASSPORT-M entry model (PM-02, PM-03, PM-05, P-7) for the Career
 * Passport. Pure derivation layer — no I/O. It classifies career
 * timeline entries the app already holds into the spec's three states
 * and computes the summary counts, so every surface (timeline, PDF
 * card, future public link) derives states the same way.
 *
 * States (shown with a text label, never color alone):
 * - "verified"      — backed by a directory/club-confirmed affiliation
 *                     or a Verification Center-approved claim.
 * - "listed"        — present in directory data without a confirmation
 *                     event.
 * - "self-reported" — entered by the player, unconfirmed.
 * Only Verified entries count toward any verified-career aggregate.
 *
 * Fail closed (P-7): malformed entries are dropped rather than guessed,
 * and viewer-facing exposure returns nothing unless the passport is
 * explicitly public.
 */
export type PassportEntryState = "verified" | "listed" | "self-reported";

export type PassportEntrySource = {
  team?: unknown;
  league?: unknown;
  country?: unknown;
  seasonLabel?: unknown;
  clubConfirmed?: unknown;
  directoryListed?: unknown;
  current?: unknown;
};

export type PassportEntry = {
  team: string;
  league: string | null;
  country: string | null;
  seasonLabel: string | null;
  state: PassportEntryState;
  stateLabel: string;
  current: boolean;
};

export const passportStateLabels: Readonly<Record<PassportEntryState, string>> = {
  verified: "Verified",
  listed: "Listed",
  "self-reported": "Self-reported",
};

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function passportEntryState(source: PassportEntrySource): PassportEntryState {
  if (source?.clubConfirmed === true) return "verified";
  if (source?.directoryListed === true) return "listed";
  return "self-reported";
}

export function buildPassportEntries(sources: readonly PassportEntrySource[] | null | undefined): PassportEntry[] {
  if (!Array.isArray(sources)) return [];
  const entries: PassportEntry[] = [];
  for (const source of sources) {
    if (!source || typeof source !== "object") continue;
    const team = cleanText(source.team, 160);
    if (!team) continue;
    const state = passportEntryState(source);
    entries.push({
      team,
      league: cleanText(source.league, 120) || null,
      country: cleanText(source.country, 80) || null,
      seasonLabel: cleanText(source.seasonLabel, 40) || null,
      state,
      stateLabel: passportStateLabels[state],
      current: source.current === true,
    });
  }
  return entries;
}

export type PassportSummary = {
  seasons: number;
  teams: number;
  leagues: number;
  countries: number;
  verifiedSeasons: number;
};

export function passportSummary(entries: readonly PassportEntry[]): PassportSummary {
  const distinct = (values: (string | null)[]) =>
    new Set(values.filter((v): v is string => typeof v === "string" && v.length > 0).map(v => v.toLowerCase())).size;
  return {
    seasons: entries.length,
    teams: distinct(entries.map(e => e.team)),
    leagues: distinct(entries.map(e => e.league)),
    countries: distinct(entries.map(e => e.country)),
    verifiedSeasons: entries.filter(e => e.state === "verified").length,
  };
}

/**
 * Viewer-facing exposure (PM-05): a passport that is not explicitly
 * public exposes no entries to viewers, whatever was loaded. Owner
 * surfaces do not use this gate.
 */
export function visiblePassportEntries(
  entries: readonly PassportEntry[],
  visibility: unknown,
): PassportEntry[] {
  return visibility === "public" ? [...entries] : [];
}
