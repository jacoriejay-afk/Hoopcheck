import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { playerProfileReadiness } from "../src/native/playerProfileReadiness.ts";

const empty = { display_name: null, avatar_url: null, bio: null, position: null, years_pro: null };
test("profile checklist handles absent and whitespace fields", () => {
  assert.equal(playerProfileReadiness(empty).completed, 0);
  assert.equal(playerProfileReadiness({ ...empty, display_name: " ", bio: "\n", position: "\t" }).completed, 0);
});
test("zero years is a valid reported experience and invalid numbers are not", () => {
  assert.equal(playerProfileReadiness({ ...empty, years_pro: 0 }).completed, 1);
  for (const years_pro of [-1, 1.5, NaN, Infinity, "3"]) assert.equal(playerProfileReadiness({ ...empty, years_pro }).completed, 0);
});
test("checklist is independent of team, location, and verification", () => {
  const full = { display_name: "Player", avatar_url: "https://example.test/avatar", bio: "Guard", position: "PG", years_pro: 0 };
  assert.equal(playerProfileReadiness(full).completed, 5);
  assert.deepEqual(playerProfileReadiness({ ...full, current_team: null, current_country: null, player_verified: false }), playerProfileReadiness({ ...full, player_verified: true }));
});
test("private checklist uses existing verified owner boundary and destinations", () => {
  const screen = readFileSync(new URL("../app/players/[id].tsx", import.meta.url), "utf8");
  assert.match(screen, /activeScreen && player\.id === viewerId && accountType === "player" && account\?\.user\.id === viewerId && account\.user\.accountType === "player" \? <PlayerProfileReadiness/);
  const component = readFileSync(new URL("../components/PlayerProfileReadiness.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(component, /supabase|fetch\(|\.rpc\(/);
  assert.match(component, /not a verification or Trust Score/);
});
