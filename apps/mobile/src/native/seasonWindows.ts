/**
 * BD-4 native mirror of lib/season-derivation.ts and migration
 * 20261210121000_season_window_derivation.sql. Same rules, same tie-breaking;
 * keep in sync. Pure and derive-only: no storage, no network, no writes.
 * Behaviour is gated by the same flag name as the server module; callers
 * decide whether to consult the derivation at all.
 */
export const nativeSeasonDerivationEnabled =
  process.env.EXPO_PUBLIC_HOOPCHECK_SEASON_DERIVATION_ENABLED === "true";

export type MembershipWindowRow = {
  id: string; teamId: string; leagueId: string;
  season: string | null; startDate: string | null; endDate: string | null; active: boolean;
};
export type SeasonPhase = "in-season" | "upcoming" | "last";
export type DerivedSeasonWindow = {
  membershipId: string; teamId: string; leagueId: string;
  season: string | null; seasonLabel: string | null;
  startDate: string | null; endDate: string | null;
  active: boolean; openEnded: boolean; phase: SeasonPhase;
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

export function resolveSeasonWindow(
  rows: readonly MembershipWindowRow[],
  scope: { leagueId: string } | { teamId: string },
  on: string,
): DerivedSeasonWindow | null {
  if (!validDate(on)) return null;
  const key = "leagueId" in scope ? "leagueId" : "teamId";
  const wanted = "leagueId" in scope ? scope.leagueId : scope.teamId;
  const candidates=rows.filter(r=>r&&r[key]===wanted);
  if(candidates.some(r=>!validMembership(r))||new Set(candidates.map(r=>r.id)).size!==candidates.length)return null;
  const decorated = candidates
    .map((row) => ({
      row,
      phase: phaseFor(row, on),
      label: deriveSeasonLabel(row.season, row.startDate),
      effStart: row.startDate ?? DISTANT_PAST,
      effEnd: row.endDate ?? DISTANT_FUTURE,
    }));
  if (!decorated.length) return null;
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
    membershipId: top.row.id, teamId: top.row.teamId, leagueId: top.row.leagueId,
    season: top.row.season, seasonLabel: top.label,
    startDate: top.row.startDate, endDate: top.row.endDate,
    active: top.row.active,
    openEnded: top.row.startDate === null || top.row.endDate === null,
    phase: top.phase,
  };
}

/** True when an ISO timestamp falls inside the window's effective dates.
 * Used by the live/upcoming path to keep fixtures inside the derived
 * current season instead of relying on stored season text. */
export function instantInSeasonWindow(window: DerivedSeasonWindow, isoTimestamp: string): boolean {
  const date = typeof isoTimestamp === "string" ? isoTimestamp.slice(0, 10) : "";
  if (!validDate(date)||!Number.isFinite(Date.parse(isoTimestamp))) return false;
  const start = window.startDate ?? DISTANT_PAST;
  const end = window.endDate ?? DISTANT_FUTURE;
  return start <= date && date <= end;
}
