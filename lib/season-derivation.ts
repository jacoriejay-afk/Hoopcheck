/**
 * BD-4: season-window derivation from team_league_memberships (derive-only).
 *
 * This module mirrors, rule for rule, the SQL objects created by migration
 * 20261210121000_season_window_derivation.sql (view
 * public.derived_membership_windows + STABLE functions
 * derived_league_season_window / derived_team_season_window /
 * derived_current_season_label). Keep all implementations in sync:
 * lib/season-derivation.ts, the SQL migration, and
 * apps/mobile/src/native/seasonWindows.ts. The shared fixture cases live in
 * supabase/tests/season_window_derivation_isolated.sql and
 * scripts/test-season-derivation.mjs.
 *
 * Rules:
 *  - Effective window: start_date NULL = distant past, end_date NULL =
 *    open-ended (distant future).
 *  - Phase for date D: "in-season" inside the window, "upcoming" when the
 *    window starts after D, "last" when it ended before D.
 *  - Resolution picks exactly one membership: in-season beats upcoming
 *    beats last; ties break by active DESC, then earliest start for
 *    upcoming / latest end otherwise, then latest start, then season
 *    label DESC, then membership id. Deterministic for identical inputs.
 *  - Season label: stored season text, else derived from start_date
 *    (Jul-Dec start => YYYY-(YYYY+1); Jan-Jun => (YYYY-1)-YYYY), else null.
 *
 * Nothing here writes data. Consumers stay behind
 * HOOPCHECK_SEASON_DERIVATION_ENABLED; when the flag is off (or no
 * memberships exist) callers keep their legacy behaviour.
 */

export type MembershipWindowRow = {
  id: string;
  teamId: string;
  leagueId: string;
  season: string | null;
  startDate: string | null; // ISO date, YYYY-MM-DD
  endDate: string | null;
  active: boolean;
};

export type SeasonPhase = "in-season" | "upcoming" | "last";

export type DerivedSeasonWindow = {
  membershipId: string;
  teamId: string;
  leagueId: string;
  season: string | null;
  seasonLabel: string | null;
  startDate: string | null;
  endDate: string | null;
  active: boolean;
  openEnded: boolean;
  phase: SeasonPhase;
};

const DISTANT_PAST = "0001-01-01";
const DISTANT_FUTURE = "9999-12-31";
const isoDate = /^\d{4}-\d{2}-\d{2}$/;
function validDate(value:unknown):value is string{
  if(typeof value!=="string"||!isoDate.test(value)||value.startsWith("0000"))return false;
  const parsed=new Date(value+"T00:00:00.000Z");
  return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
}
function validMembership(row:MembershipWindowRow):boolean{
  return typeof row.id==="string"&&!!row.id&&typeof row.teamId==="string"&&!!row.teamId&&typeof row.leagueId==="string"&&!!row.leagueId&&
    (row.season===null||typeof row.season==="string")&&typeof row.active==="boolean"&&
    (row.startDate===null||validDate(row.startDate))&&(row.endDate===null||validDate(row.endDate))&&
    (row.startDate===null||row.endDate===null||row.startDate<=row.endDate);
}

export function seasonDerivationEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.HOOPCHECK_SEASON_DERIVATION_ENABLED === "true";
}

export function deriveSeasonLabel(season: string | null, startDate: string | null): string | null {
  if (typeof season === "string" && season.length > 0) return season;
  if (!validDate(startDate)) return null;
  const year = Number(startDate.slice(0, 4));
  const month = Number(startDate.slice(5, 7));
  if (!Number.isSafeInteger(year) || !Number.isSafeInteger(month) || month < 1 || month > 12) return null;
  return month >= 7 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

function phaseFor(row: MembershipWindowRow, on: string): SeasonPhase {
  const start = row.startDate ?? DISTANT_PAST;
  const end = row.endDate ?? DISTANT_FUTURE;
  if (start <= on && on <= end) return "in-season";
  return start > on ? "upcoming" : "last";
}

const phaseRank: Record<SeasonPhase, number> = { "in-season": 0, upcoming: 1, last: 2 };

/** Resolve the single derived season window for a league or a team on a date.
 * Returns null when no membership matches the scope (never throws on data). */
export function resolveSeasonWindow(
  rows: readonly MembershipWindowRow[],
  scope: { leagueId: string } | { teamId: string },
  on: string,
): DerivedSeasonWindow | null {
  if (!validDate(on)) return null;
  const key = "leagueId" in scope ? "leagueId" : "teamId";
  const wanted = "leagueId" in scope ? scope.leagueId : scope.teamId;
  const candidates = rows.filter((r) => r && r[key] === wanted);
  if (!candidates.length||candidates.some(r=>!validMembership(r))||new Set(candidates.map(r=>r.id)).size!==candidates.length) return null;
  const decorated = candidates.map((row) => ({
    row,
    phase: phaseFor(row, on),
    label: deriveSeasonLabel(row.season, row.startDate),
    effStart: row.startDate ?? DISTANT_PAST,
    effEnd: row.endDate ?? DISTANT_FUTURE,
  }));
  decorated.sort((a, b) => {
    if (phaseRank[a.phase] !== phaseRank[b.phase]) return phaseRank[a.phase] - phaseRank[b.phase];
    if (a.row.active !== b.row.active) return a.row.active ? -1 : 1;
    if (a.phase === "upcoming" && a.effStart !== b.effStart) return a.effStart < b.effStart ? -1 : 1;
    if (a.phase !== "upcoming" && a.effEnd !== b.effEnd) return a.effEnd > b.effEnd ? -1 : 1;
    if (a.effStart !== b.effStart) return a.effStart > b.effStart ? -1 : 1;
    const la = a.label ?? "", lb = b.label ?? "";
    if (la !== lb) return la > lb ? -1 : 1;
    return a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0;
  });
  const top = decorated[0];
  return {
    membershipId: top.row.id,
    teamId: top.row.teamId,
    leagueId: top.row.leagueId,
    season: top.row.season,
    seasonLabel: top.label,
    startDate: top.row.startDate,
    endDate: top.row.endDate,
    active: top.row.active,
    openEnded: top.row.startDate === null || top.row.endDate === null,
    phase: top.phase,
  };
}

type MembershipQueryClient = {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): PromiseLike<{ data: unknown; error: unknown }>;
    };
  };
};

type RawMembership = {
  id: string; team_id: string; league_id: string;
  season: string | null; start_date: string | null; end_date: string | null; active: boolean;
};

const toRow = (r: RawMembership): MembershipWindowRow => ({
  id: r.id, teamId: r.team_id, leagueId: r.league_id, season: r.season ?? null,
  startDate: r.start_date ?? null, endDate: r.end_date ?? null, active: r.active === true,
});

/** Fetch memberships for one team and resolve its derived season window.
 * Fail-soft by design: any error or a disabled flag yields null and the
 * caller keeps its legacy path. Reads only; never writes. */
export async function resolveTeamSeasonFromMemberships(
  db: MembershipQueryClient,
  teamId: string,
  on: string = new Date().toISOString().slice(0, 10),
  env: Record<string, string | undefined> = process.env,
): Promise<DerivedSeasonWindow | null> {
  if (!seasonDerivationEnabled(env)) return null;
  try {
    const { data, error } = await db
      .from("team_league_memberships")
      .select("id,team_id,league_id,season,start_date,end_date,active")
      .eq("team_id", teamId);
    if (error || !Array.isArray(data)||data.some(r=>!r||r.team_id!==teamId||typeof r.active!=="boolean"||!(r.start_date===null||validDate(r.start_date))||!(r.end_date===null||validDate(r.end_date)))) return null;
    return resolveSeasonWindow((data as RawMembership[]).map(toRow), { teamId }, on);
  } catch {
    return null;
  }
}
