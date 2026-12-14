import assert from "node:assert/strict";
import { test } from "node:test";
import { hoopChatShareUrl, parseHoopChatShare } from "../src/native/hoopChatShare.ts";

const base = "https://hoopcheck.online";
const uuid = "12345678-1234-4123-8123-123456789abc";

test("HoopChat links route only to real directory or permission-checked player screens", () => {
  for (const [kind, path] of [
    ["mens-team", "/teams/partizan"], ["womens-team", "/womens/partizan"],
    ["mens-league", "/leagues/aba"], ["womens-league", "/womens/leagues/euroleague"],
    ["player", "/players/" + uuid],
  ]) {
    assert.deepEqual(parseHoopChatShare(base + path), { kind, path, url: base + path });
    assert.equal(hoopChatShareUrl(path), base + path);
  }
});

test("rejects noncanonical URLs, spoofed hosts, and private or review surfaces", () => {
  for (const url of [
    "http://hoopcheck.online/teams/abc", "https://hoopcheck.online.example/teams/abc",
    "https://hoopcheck.online@other.example/teams/abc", "https://user@hoopcheck.online/teams/abc",
    "https://hoopcheck.online:443/teams/abc", base + "/teams/a?x=1", base + "/teams/a#x",
    base + "/teams/a/review", base + "/womens/leagues", base + "/teams/%2ea",
    base + "/teams/../b", base + "/teams/a\\b", base + "/players/username",
    base + "/messages?conversation=" + uuid, base + "/passport-share/" + uuid,
    base + "/hoopgroups?channel=" + uuid, base + "/player-market",
    base + "/feed?post=" + uuid,
    "check this " + base + "/teams/a", base + "/teams/" + "a".repeat(101), null,
  ]) assert.equal(parseHoopChatShare(url), null, String(url));
  assert.equal(hoopChatShareUrl("//teams/a"), null);
});
