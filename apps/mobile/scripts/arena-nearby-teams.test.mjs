import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ARENA_TEAM_LIMIT, arenaDirectoryTeamHref, parseArenaTeamArea, readArenaDirectoryTeams } from "../../../lib/directory/arena-nearby-teams.ts";

const first = { id: "11111111-1111-4111-8111-111111111111", name: "Court One", city: "Baku", country: "Azerbaijan" };
const second = { id: "22222222-2222-4222-8222-222222222222", name: "Court Two", city: "Baku", country: "Azerbaijan" };
function directory(dataByTable) {
  const calls = [];
  return { calls, client: { from(table) {
    calls.push(["from", table]);
    const chain = Object.fromEntries(["select", "eq", "ilike", "order", "limit"].map(name => [name, (...args) => {
      calls.push([name, ...args]); return chain;
    }]));
    chain.abortSignal = async signal => {
      assert.ok(signal instanceof AbortSignal);
      return dataByTable[table];
    };
    return chain;
  } } };
}

test("validates explicit country and city and rejects wildcard or coordinate expressions", () => {
  assert.deepEqual(parseArenaTeamArea("  Côte d’Ivoire ", " San  Pédro "), { country: "Côte d’Ivoire", area: "San Pédro" });
  for (const args of [["", "Baku"], ["Azerbaijan", "%"], ["Azerbaijan", "city:.*"], ["Azerbaijan", "40.34, -74.7"], ["123", ""]]) {
    assert.equal(parseArenaTeamArea(...args), null);
  }
});

test("reads bounded published team directory matches, not fixture or venue tables", async () => {
  const {calls, client} = directory({ teams: { data: [second] }, womens_teams: { data: [first, { ...second, id: "https://evil.example" }] } });
  const result = await readArenaDirectoryTeams(client, "Azerbaijan", "Baku", new AbortController().signal);
  assert.deepEqual(result.map(row => [row.name, arenaDirectoryTeamHref(row)]), [
    ["Court One", `/womens/${first.id}`], ["Court Two", `/teams/${second.id}`],
  ]);
  assert.deepEqual(calls.filter(x => x[0] === "from"), [["from", "teams"], ["from", "womens_teams"]]);
  assert.equal(calls.filter(x => x[0] === "eq" && x[1] === "active" && x[2] === true).length, 2);
  assert.equal(calls.filter(x => x[0] === "ilike" && x[1] === "country" && x[2] === "Azerbaijan").length, 2);
  assert.equal(calls.filter(x => x[0] === "ilike" && x[1] === "city" && x[2] === "%Baku%").length, 2);
  assert.equal(calls.filter(x => x[0] === "limit" && x[1] === ARENA_TEAM_LIMIT).length, 2);
});

test("country-only lookup never expands to other countries and missing data fails closed", async () => {
  const {calls,client} = directory({ teams: { data: [] }, womens_teams: { data: [], error: { message: "Unavailable" } } });
  await assert.rejects(readArenaDirectoryTeams(client, "Azerbaijan", "", new AbortController().signal), /Team search unavailable/);
  assert.ok(!calls.some(x => x[1] === "city"));
  assert.equal(calls.filter(x => x[1] === "country").length, 2);
});

test("native and web Arena mount the directory finder without adding location or bypassing check-in",()=>{
  const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
  const native = read("../app/account/attendance.tsx"), web = read("../../../app/arena-checkin/page.tsx");
  assert.match(native, /<ArenaNearbyTeams key=\{account.user.id\}/);
  assert.match(native, /gameSchedulePublished&&NATIVE2_ENABLED.arenaCheckIn&&eligible/);
  assert.match(web, /signedIn&&<ArenaNearbyTeams/);
  assert.match(web, /arenaCheckinPayload\(gameId, venue.venueId, consent\)/);
  for (const text of [read("../components/ArenaNearbyTeams.tsx"), read("../../../components/ArenaNearbyTeams.tsx")]) {
    assert.match(text, /not games or check-in venues/);
    for (const token of ["requestForegroundPermissionsAsync", "getCurrentPositionAsync", "navigator.geolocation", "/fan-live", "/api"]) assert.ok(!text.includes(token));
  }
});
