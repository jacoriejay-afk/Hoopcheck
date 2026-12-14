/**
 * BI-3: Eurobasket adapter (mapping only, FLAG-OFF, no network code).
 *
 * Eurobasket.com (Sports I.T.) publishes player and team pages with a
 * stable public layout: a player page carries name, height, weight, born
 * date/place, nationality, position, current team and a season-by-season
 * career table; a team page carries a roster table. This adapter maps
 * records in that documented page shape into HoopCheck's directory model.
 * It contains NO fetching, scraping or sync code: Eurobasket data is
 * commercially licensed, and no licence is in place. The licensing/access
 * request is prepared but UNSENT (see
 * ~/workspace/hoopcheck-eurobasket-licensing-request-UNSENT-2026-12-10.md).
 *
 * Any future use must first pass evaluateProviderRights with
 * provider "eurobasket" (already registered in
 * lib/hoopdata-provider-rights.ts) and an approved grant; the adapter
 * additionally stays behind HOOPCHECK_EUROBASKET_ADAPTER_ENABLED,
 * default off. Tests use fixtures only.
 */
import { evaluateProviderRights, type RightsGrant } from "./hoopdata-provider-rights";
import type { NormalizedTeam } from "./directory-sync/types";

export const EUROBASKET_SOURCE = "eurobasket";

export function eurobasketAdapterEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.HOOPCHECK_EUROBASKET_ADAPTER_ENABLED === "true";
}

/** Shape of a Eurobasket player page as publicly documented/displayed.
 * All fields optional except name: pages omit fields they do not hold. */
export type EurobasketPlayerPage = {
  name: string;
  heightCm?: number | null;
  weightKg?: number | null;
  born?: string | null; // e.g. "Dec 30, 1984" or ISO date
  birthPlace?: string | null;
  nationality?: string | null;
  position?: string | null;
  currentTeam?: string | null;
  career?: EurobasketCareerRow[];
};

export type EurobasketCareerRow = {
  season: string; // e.g. "2023-2024"
  team: string;
  league?: string | null;
  country?: string | null;
};

export type EurobasketRosterRow = {
  name: string;
  position?: string | null;
  heightCm?: number | null;
  born?: string | null;
  nationality?: string | null;
};

export type EurobasketTeamPage = {
  name: string;
  country?: string | null;
  city?: string | null;
  league?: string | null;
  roster?: EurobasketRosterRow[];
};

export type DirectoryCareerStop = {
  teamName: string;
  leagueName: string | null;
  country: string;
  seasons: string;
  position: string | null;
};

const clean = (v: unknown): string | null =>
  typeof v === "string" && v.trim().length > 0 ? v.trim() : null;

const MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};

/** Eurobasket renders born dates like "Dec 30, 1984"; ISO passes through. */
export function parseEurobasketBorn(value: string | null | undefined): string | null {
  const text = clean(value);
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const match = text.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})$/);
  if (!match) return null;
  const month = MONTHS[match[1].toLowerCase()];
  if (!month) return null;
  return `${match[3]}-${month}-${match[2].padStart(2, "0")}`;
}

const seasonPattern = /^\d{4}-\d{4}$/;

export function mapEurobasketPlayer(page: EurobasketPlayerPage): {
  displayName: string;
  birthdate: string | null;
  nationality: string | null;
  height: string | null;
  position: string | null;
  currentTeam: string | null;
  careerStops: DirectoryCareerStop[];
  source: typeof EUROBASKET_SOURCE;
} {
  const name = clean(page.name);
  if (!name) throw Error("Eurobasket player page has no name");
  const position = clean(page.position);
  const careerStops: DirectoryCareerStop[] = [];
  for (const row of page.career ?? []) {
    const team = clean(row.team);
    const season = clean(row.season);
    if (!team || !season || !seasonPattern.test(season)) continue;
    careerStops.push({
      teamName: team,
      leagueName: clean(row.league),
      country: clean(row.country) ?? clean(page.nationality) ?? "",
      seasons: season,
      position,
    });
  }
  return {
    displayName: name,
    birthdate: parseEurobasketBorn(page.born),
    nationality: clean(page.nationality),
    height: typeof page.heightCm === "number" && page.heightCm > 100 && page.heightCm < 260 ? `${Math.round(page.heightCm)} cm` : null,
    position,
    currentTeam: clean(page.currentTeam),
    careerStops,
    source: EUROBASKET_SOURCE,
  };
}

export function mapEurobasketTeam(page: EurobasketTeamPage): { team: NormalizedTeam; rosterNames: string[] } {
  const name = clean(page.name);
  if (!name) throw Error("Eurobasket team page has no name");
  return {
    team: {
      externalId: null, // Eurobasket page ids are assigned only under licence; never invent one.
      name,
      country: clean(page.country),
      city: clean(page.city),
      leagueName: clean(page.league),
    },
    rosterNames: (page.roster ?? []).map((r) => clean(r.name)).filter((n): n is string => n !== null),
  };
}

/** Rights gate for any future Eurobasket use. Deny-by-default: requires the
 * adapter flag AND an approved, unexpired provider-rights grant for the
 * exact competition/kind/use. Returns the evaluateProviderRights verdict. */
export function assertEurobasketUseAllowed(input: {
  grants: readonly RightsGrant[];
  competitionId: string;
  kind: "directory" | "player-stats";
  use: "evaluate" | "cache" | "web-display" | "app-display";
  plan: string;
  now: Date;
  env?: Record<string, string | undefined>;
}) {
  if (!eurobasketAdapterEnabled(input.env)) return { allowed: false as const, reason: "adapter-disabled" };
  return evaluateProviderRights(
    { provider: "eurobasket", competitionId: input.competitionId, kind: input.kind, use: input.use, plan: input.plan },
    input.grants,
    input.now,
  );
}
