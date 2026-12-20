// Only public directory labels from the followed-team rail, never gated Home data.
export type SavedHomeTeam = { target_id: string; display_name: string | null };
export type HomeSnapshotIdentity = { owner: string; session: string };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const textLimit = 90;
const maxTeams = 4;
const maxJson = 1800;

export function sameHomeSnapshotIdentity(a: HomeSnapshotIdentity | null, b: HomeSnapshotIdentity | null) {
  return Boolean(a && b && a.owner === b.owner && a.session === b.session);
}

function normalizeTeams(teams: unknown, cap: boolean): SavedHomeTeam[] | null {
  if (!Array.isArray(teams) || (!cap && teams.length > maxTeams)) return null;
  const seen = new Set<string>();
  const clean: SavedHomeTeam[] = [];
  for (const team of teams.slice(0, maxTeams)) {
    if (!team || typeof team !== "object" || typeof team.target_id !== "string" || !uuid.test(team.target_id)
      || seen.has(team.target_id) || (team.display_name !== null && typeof team.display_name !== "string")) return null;
    if (!cap && typeof team.display_name === "string" && team.display_name.length > textLimit) return null;
    seen.add(team.target_id);
    clean.push({target_id:team.target_id,display_name:typeof team.display_name==="string"?team.display_name.slice(0,textLimit):null});
  }
  return clean;
}

export function encodeHomeTeamSnapshot(identity: HomeSnapshotIdentity, teams: unknown) {
  if (!uuid.test(identity.owner) || !uuid.test(identity.session)) return null;
  const clean = normalizeTeams(teams, true);
  if (!clean) return null;
  const value = JSON.stringify({v:1,owner:identity.owner,session:identity.session,teams:clean});
  return Array.from(value, char => { const n = char.codePointAt(0)!; return n <= 0x7f ? 1 : n <= 0x7ff ? 2 : n <= 0xffff ? 3 : 4; }).reduce((a,b)=>a+b,0) <= maxJson ? value : null;
}

export function decodeHomeTeamSnapshot(value: string | null, identity: HomeSnapshotIdentity) {
  if (!value || value.length > maxJson || !uuid.test(identity.owner) || !uuid.test(identity.session)) return null;
  try {
    const stored = JSON.parse(value);
    if (!stored || stored.v !== 1 || !sameHomeSnapshotIdentity(stored, identity)) return null;
    return normalizeTeams(stored.teams, false);
  } catch { return null; } // Unreadable persisted data is a cache miss, never shown.
}

export function canRenderSavedHomeTeams(mfaPhase: string, offline: boolean, hasAccount: boolean, accountError: string) {
  if (mfaPhase === "challenge") return false;
  if (offline) return mfaPhase === "ready" || mfaPhase === "loading" || mfaPhase === "error";
  return mfaPhase !== "error" && (hasAccount || !accountError);
}
