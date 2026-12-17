import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  COURT_ACTIONS, courtChoices, defaultCourtActions, normalizeCourtActions, toggleCourtAction,
} from "../src/native/myCourtActions.ts";

const free = { feed: false, hoopgroups: false };
const eligible = { feed: true, hoopgroups: true };

test("My Court selects compact role-specific defaults from verified features", () => {
  assert.deepEqual(defaultCourtActions("player", eligible), ["teams", "chat", "feed", "clubgroups"]);
  assert.deepEqual(defaultCourtActions("player", free), ["teams", "chat", "clubgroups", "players"]);
  assert.deepEqual(defaultCourtActions("fan", free), ["clubgroups", "teams", "chat", "leagues"]);
  assert.deepEqual(defaultCourtActions("scout", free), ["players", "leagues", "chat", "teams"]);
  assert.equal(courtChoices("player", free).some(action => action.id === "feed"), false);
  assert.equal(courtChoices("player", free).some(action => action.id === "hoopgroups"), false);
  assert.equal(courtChoices("fan", eligible).some(action => action.id === "players"), false);
  assert.equal(courtChoices("coach", eligible).some(action => action.id === "players"), true);
});

test("My Court restores only allowlisted, currently enabled actions", () => {
  assert.deepEqual(normalizeCourtActions(["hoopgroups", "feed", "live", "live", "players", "/admin", "chat"], "fan", free), ["chat"]);
  assert.deepEqual(normalizeCourtActions(["hoopgroups", "feed", "live", "players", "chat"], "player", eligible), ["hoopgroups", "feed", "players", "chat"]);
  assert.deepEqual(normalizeCourtActions('["teams"]', "player", free), defaultCourtActions("player", free));
  assert.deepEqual(normalizeCourtActions(["/admin"], "player", free), defaultCourtActions("player", free));
  assert.equal(normalizeCourtActions(new Array(100).fill("teams"), "player", free).length, 1);
});

test("My Court edit keeps one to four destinations and preserves chosen order", () => {
  let selected = ["teams"];
  selected = toggleCourtAction(selected, "teams", "player", free);
  assert.deepEqual(selected, ["teams"]);
  selected = toggleCourtAction(selected, "live", "player", free);
  assert.deepEqual(selected, ["teams"]);
  selected = toggleCourtAction(selected, "leagues", "player", free);
  selected = toggleCourtAction(selected, "chat", "player", free);
  selected = toggleCourtAction(selected, "clubgroups", "player", free);
  assert.equal(selected.length, 4);
  assert.deepEqual(toggleCourtAction(selected, "players", "player", free), selected);
  assert.deepEqual(toggleCourtAction(selected, "feed", "player", free), selected);
  assert.deepEqual(toggleCourtAction(selected, "teams", "player", free), ["leagues", "chat", "clubgroups"]);
});

test("recovered basketball shortcuts retain verified role and feature boundaries", () => {
  for (const role of ["player", "coach", "fan", "agent", "scout", "manager", "club_admin", "unknown"]) {
    const ids = courtChoices(role, eligible).map(action => action.id);
    assert.equal(ids.includes("verification"), role === "player" || role === "coach");
    assert.equal(ids.includes("pre-sign"), role === "player");
    assert.equal(courtChoices(role, free).some(action => action.id === "hoopgroups"), false);
  }
  assert.deepEqual(normalizeCourtActions(["verification", "pre-sign", "teams"], "fan", eligible), ["teams"]);
  assert.deepEqual(normalizeCourtActions(["verification", "pre-sign", "teams"], "coach", eligible), ["verification", "teams"]);
  assert.deepEqual(normalizeCourtActions(["verification", "pre-sign", "teams"], "player", eligible), ["verification", "pre-sign", "teams"]);
});

test("every allowlisted My Court shortcut has a real custom Arena glyph",()=>{
 const component=readFileSync(new URL("../components/MyCourtActions.tsx",import.meta.url),"utf8");
 const iconSource=readFileSync(new URL("../components/ArenaIcon.tsx",import.meta.url),"utf8");
 const mapping=component.match(/const actionIcons:[^=]+= \{([^}]+)\}/)?.[1];assert.ok(mapping);
 const pairs=Object.fromEntries([...mapping.matchAll(/(?:"([^"]+)"|([\w-]+))\s*:\s*"([^"]+)"/g)].map(m=>[m[1]||m[2],m[3]]));
 const ids=new Set(COURT_ACTIONS.map(action=>action.id));
 assert.deepEqual(new Set(Object.keys(pairs)),ids);
 for(const glyph of Object.values(pairs))assert.ok(iconSource.includes('    '+glyph+':')||iconSource.includes('    "'+glyph+'":'),"Missing custom glyph "+glyph);
});
