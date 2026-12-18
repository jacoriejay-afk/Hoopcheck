import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const read = (p) => readFileSync(new URL(".." + p, import.meta.url), "utf8");
const load = async (p) => import("data:text/javascript;base64," + Buffer.from(ts.transpileModule(read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString("base64"));
const arena = await load("/lib/arena-checkin.ts");
const page = read("/app/arena-checkin/page.tsx");
const route = read("/app/api/native2/arena-checkin/route.ts");
const GAME = "11111111-1111-4111-8111-111111111111";
const VENUE = "22222222-2222-4222-8222-222222222222";

test("uuid check accepts only uuid strings", () => {
  assert.equal(arena.isUuid(GAME), true);
  assert.equal(arena.isUuid("not-a-uuid"), false);
  assert.equal(arena.isUuid(""), false);
  assert.equal(arena.isUuid(null), false);
  assert.equal(arena.isUuid(123), false);
});

test("status parser keeps only pending, verified and rejected", () => {
  assert.equal(arena.parseArenaStatus("pending"), "pending");
  assert.equal(arena.parseArenaStatus("verified"), "verified");
  assert.equal(arena.parseArenaStatus("rejected"), "rejected");
  assert.equal(arena.parseArenaStatus("approved"), null);
  assert.equal(arena.parseArenaStatus(""), null);
  assert.equal(arena.parseArenaStatus(null), null);
});

test("venue lookup payload needs a valid game id", () => {
  assert.deepEqual(arena.arenaVenueLookupPayload(GAME), { action: "venue", gameId: GAME });
  assert.equal(arena.arenaVenueLookupPayload("  " + GAME + "  ")?.gameId, GAME);
  assert.equal(arena.arenaVenueLookupPayload("nope"), null);
  assert.equal(arena.arenaVenueLookupPayload(""), null);
});

test("check-in payload needs two valid ids and consent true", () => {
  assert.deepEqual(arena.arenaCheckinPayload(GAME, VENUE, true), { action: "checkin", gameId: GAME, venueId: VENUE, consent: true });
  assert.equal(arena.arenaCheckinPayload(GAME, VENUE, false), null);
  assert.equal(arena.arenaCheckinPayload(GAME, VENUE, "true"), null);
  assert.equal(arena.arenaCheckinPayload(GAME, "nope", true), null);
  assert.equal(arena.arenaCheckinPayload("nope", VENUE, true), null);
});

test("web journey looks the venue up, takes consent and shows the status", () => {
  assert.ok(page.includes("/api/native2/arena-checkin"));
  assert.ok(page.includes("Find venue"));
  assert.ok(page.includes("Venue confirmed for this game. Attendance is not verified yet."));
  assert.ok(page.includes("I confirm I am at this venue and consent to this check-in being recorded."));
  assert.ok(page.includes("Check in"));
  assert.ok(page.includes("Check-in status:"));
  assert.ok(page.includes("arenaCheckinPayload"));
  assert.ok(page.includes("arenaVenueLookupPayload"));
});

test("web journey collects no location and never overrides the venue", () => {
  assert.equal(page.includes("geolocation"), false);
  assert.equal(page.includes("latitude"), false);
  assert.equal(page.includes("longitude"), false);
  assert.equal(page.includes("watchPosition"), false);
  assert.ok(page.includes("Check-in does not use your device location."));
});

test("server keeps venue verification, consent and the 503 gate", () => {
  assert.ok(route.includes("NATIVE2_ARENA_CHECKIN_ENABLED"));
  assert.ok(route.includes("request_native2_arena_checkin"));
  assert.ok(route.includes("native2_arena_game_venues"));
  assert.ok(route.includes("consent"));
  assert.ok(route.includes("SUPABASE_SERVICE_ROLE_KEY"));
});

test("Arena consent and response are bound to the initiating game and session",()=>{assert.match(page,/VerifiedAccountBoundary/);assert.match(page,/await assertCurrentScope\(scope\)/);assert.match(page,/venue\.gameId !== gameId\.trim\(\)/);assert.match(page,/result\.data\?\.gameId === payload\.gameId/);assert.match(page,/setConsent\(false\)/);assert.match(page,/redirect:"error"/);});

test("Live Games passes the visible game and verified owner to gated Arena Check-in", () => {
  const live = read("/app/fan-live/page.tsx");
  assert.match(live, /NEXT_PUBLIC_HOOPCHECK_ARENA_SELF_CHECKIN_ENABLED === "true" && userId && chatEnabled && \["player", "fan"\]\.includes\(accountType\) && isUuid\(selected\.id\)/);
  assert.match(live, /<VerifiedAccountBoundary><ArenaSelfCheckinPanel .* gameId=\{selected\.id\} expectedOwner=\{userId\}/);
});
