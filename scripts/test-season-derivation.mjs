import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const load = (path, requires = {}) => { const exports = {}; new Function("exports", "require", ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exports, (key) => { if (Object.hasOwn(requires, key)) return requires[key]; throw Error("Unexpected import " + key); }); return exports; };
const server = load("../lib/season-derivation.ts");
const native = load("../apps/mobile/src/native/seasonWindows.ts");

// Fixtures mirror supabase/tests/season_window_derivation_isolated.sql exactly,
// so the TS mirrors and the SQL functions are held to the same cases.
const LEAGUE_A = "11111111-1111-4111-8111-111111111111", LEAGUE_B = "22222222-2222-4222-8222-222222222222";
const TEAM_A = "33333333-3333-4333-8333-333333333333", TEAM_B = "44444444-4444-4444-8444-444444444444";
const rows = [
  { id: "a0000000-0000-4000-8000-000000000001", teamId: TEAM_A, leagueId: LEAGUE_A, season: "2024-2025", startDate: "2024-09-01", endDate: "2025-05-31", active: true },
  { id: "a0000000-0000-4000-8000-000000000002", teamId: TEAM_A, leagueId: LEAGUE_A, season: "2025-2026", startDate: "2025-09-01", endDate: "2026-05-31", active: true },
  { id: "a0000000-0000-4000-8000-000000000003", teamId: TEAM_B, leagueId: LEAGUE_A, season: "2026-2027", startDate: "2026-09-01", endDate: "2027-05-31", active: true },
  { id: "b0000000-0000-4000-8000-000000000001", teamId: TEAM_A, leagueId: LEAGUE_B, season: null, startDate: "2025-10-01", endDate: null, active: true },
];
for (const impl of [server, native]) {
  test("current-season resolution picks the containing membership", () => {
    const r = impl.resolveSeasonWindow(rows, { leagueId: LEAGUE_A }, "2026-01-15");
    assert.equal(r.membershipId, rows[1].id); assert.equal(r.phase, "in-season"); assert.equal(r.seasonLabel, "2025-2026");
  });
  test("off-season prefers the upcoming window over the last completed one", () => {
    const r = impl.resolveSeasonWindow(rows, { leagueId: LEAGUE_A }, "2026-07-01");
    assert.equal(r.phase, "upcoming"); assert.equal(r.seasonLabel, "2026-2027");
  });
  test("pre-history resolves to the earliest upcoming season; post-history to the last", () => {
    assert.equal(impl.resolveSeasonWindow(rows, { leagueId: LEAGUE_A }, "2024-01-01").seasonLabel, "2024-2025");
    const last = impl.resolveSeasonWindow(rows, { leagueId: LEAGUE_A }, "2028-01-01");
    assert.equal(last.phase, "last"); assert.equal(last.seasonLabel, "2026-2027");
  });
  test("open-ended membership stays in-season and derives its label from start_date", () => {
    const r = impl.resolveSeasonWindow(rows, { leagueId: LEAGUE_B }, "2031-03-01");
    assert.equal(r.phase, "in-season"); assert.equal(r.openEnded, true); assert.equal(r.seasonLabel, "2025-2026");
  });
  test("team scope, unknown scope and invalid dates resolve safely", () => {
    const r = impl.resolveSeasonWindow(rows, { teamId: TEAM_B }, "2026-01-15");
    assert.equal(r.phase, "upcoming"); assert.equal(r.leagueId, LEAGUE_A);
    assert.equal(impl.resolveSeasonWindow(rows, { leagueId: "99999999-9999-4999-8999-999999999999" }, "2026-01-15"), null);
    assert.equal(impl.resolveSeasonWindow(rows, { leagueId: LEAGUE_A }, "15/01/2026"), null);
  });
  test("overlapping memberships: active wins, then latest end, deterministically", () => {
    const overlap = [
      { id: "c0000000-0000-4000-8000-000000000002", teamId: TEAM_A, leagueId: LEAGUE_A, season: "2025-2026", startDate: "2025-09-01", endDate: "2026-06-30", active: false },
      { id: "c0000000-0000-4000-8000-000000000001", teamId: TEAM_A, leagueId: LEAGUE_A, season: "2025-2026", startDate: "2025-09-01", endDate: "2026-05-31", active: true },
    ];
    const r1 = impl.resolveSeasonWindow(overlap, { leagueId: LEAGUE_A }, "2026-01-15");
    const r2 = impl.resolveSeasonWindow([...overlap].reverse(), { leagueId: LEAGUE_A }, "2026-01-15");
    assert.equal(r1.membershipId, overlap[1].id); assert.deepEqual(r1, r2);
  });
  test("season label derivation: Jul-Dec start rolls forward, Jan-Jun rolls back", () => {
    assert.equal(impl.deriveSeasonLabel(null, "2025-10-01"), "2025-2026");
    assert.equal(impl.deriveSeasonLabel(null, "2026-02-01"), "2025-2026");
    assert.equal(impl.deriveSeasonLabel("2023-2024", "2025-10-01"), "2023-2024");
    assert.equal(impl.deriveSeasonLabel(null, null), null);
  });
}
test("server flag gate is exact and default-off", () => {
  assert.equal(server.seasonDerivationEnabled({}), false);
  assert.equal(server.seasonDerivationEnabled({ HOOPCHECK_SEASON_DERIVATION_ENABLED: "true" }), true);
  assert.equal(server.seasonDerivationEnabled({ HOOPCHECK_SEASON_DERIVATION_ENABLED: "1" }), false);
});
test("server fetch helper returns null when the flag is off and resolves when on", async () => {
  const db = { from: () => ({ select: () => ({ eq: async (column, value) => { assert.equal(column, "team_id"); return { data: rows.filter(r => r.teamId === value).map((r) => ({ id: r.id, team_id: r.teamId, league_id: r.leagueId, season: r.season, start_date: r.startDate, end_date: r.endDate, active: r.active })), error: null }; } }) }) };
  assert.equal(await server.resolveTeamSeasonFromMemberships(db, TEAM_A, "2026-01-15", {}), null);
  const on = await server.resolveTeamSeasonFromMemberships(db, TEAM_B, "2026-01-15", { HOOPCHECK_SEASON_DERIVATION_ENABLED: "true" });
  assert.equal(on.phase, "upcoming"); assert.equal(on.leagueId, LEAGUE_A);
});
test("native season-window instant filter honours open ends", () => {
  const w = native.resolveSeasonWindow(rows, { leagueId: LEAGUE_B }, "2026-01-15");
  assert.equal(native.instantInSeasonWindow(w, "2031-03-01T12:00:00Z"), true);
  assert.equal(native.instantInSeasonWindow(w, "2025-09-30T12:00:00Z"), false);
  assert.equal(native.instantInSeasonWindow(w, "not-a-date"), false);
});

for(const impl of [server,native]){
 test("impossible dates, reversed windows and duplicate scoped identities fail closed",()=>{
  assert.equal(impl.resolveSeasonWindow(rows,{leagueId:LEAGUE_A},"2026-02-30"),null);
  assert.equal(impl.deriveSeasonLabel(null,"2026-02-30"),null);
  assert.equal(impl.resolveSeasonWindow([{...rows[0],startDate:"2025-06-01"}],{leagueId:LEAGUE_A},"2026-01-15"),null);
  assert.equal(impl.resolveSeasonWindow([rows[0],rows[0]],{leagueId:LEAGUE_A},"2026-01-15"),null);
  assert.equal(impl.resolveSeasonWindow([{...rows[0],startDate:"2024-02-30"}],{leagueId:LEAGUE_A},"2026-01-15"),null);
 });
}

test("server fetch rejects cross-team rows even when a provider ignores the filter", async () => {
  const db = { from: () => ({ select: () => ({ eq: async () => ({ data: [{id: rows[0].id, team_id: TEAM_A, league_id: LEAGUE_A, season: rows[0].season, start_date: rows[0].startDate, end_date: rows[0].endDate, active: true}], error: null }) }) }) };
  assert.equal(await server.resolveTeamSeasonFromMemberships(db, TEAM_B, "2026-01-15", { HOOPCHECK_SEASON_DERIVATION_ENABLED: "true" }), null);
});
