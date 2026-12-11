import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateShareToken, isShareTokenShape, hashShareToken, isTokenHashShape,
  resolveExpiry, tokenIsLive, buildPublicPassportView,
} from "../lib/passport-share-tokens.mjs";

test("tokens are opaque 256-bit base64url; only the hash is stored", () => {
  const a = generateShareToken(); const b = generateShareToken();
  assert.equal(a.length, 43);
  assert.ok(isShareTokenShape(a));
  assert.notEqual(a, b);
  const hash = hashShareToken(a);
  assert.ok(isTokenHashShape(hash));
  assert.notEqual(hash, hashShareToken(b));
  assert.throws(() => hashShareToken("short"));
  assert.equal(isShareTokenShape("a".repeat(42)), false);
  assert.equal(isShareTokenShape("a".repeat(43) + "!"), false);
});

test("expiry is bounded between 1 hour and 90 days", () => {
  const now = Date.parse("2026-12-10T00:00:00Z");
  assert.equal(resolveExpiry(now), "2027-01-09T00:00:00.000Z"); // default 30d
  assert.equal(resolveExpiry(now, 1), "2026-12-10T01:00:00.000Z");
  assert.equal(resolveExpiry(now, 2160), "2027-03-10T00:00:00.000Z");
  assert.throws(() => resolveExpiry(now, 0.5));
  assert.throws(() => resolveExpiry(now, 2161));
  assert.throws(() => resolveExpiry(now, Number.NaN));
});

test("live predicate: revoked and expired tokens are dead", () => {
  const now = Date.parse("2026-12-10T00:00:00Z");
  assert.equal(tokenIsLive({ revoked_at: null, expires_at: "2026-12-11T00:00:00Z" }, now), true);
  assert.equal(tokenIsLive({ revoked_at: "2026-12-10T00:00:00Z", expires_at: "2026-12-11T00:00:00Z" }, now), false);
  assert.equal(tokenIsLive({ revoked_at: null, expires_at: "2026-12-10T00:00:00Z" }, now), false);
  assert.equal(tokenIsLive(null, now), false);
});

test("public view includes verified entries only", () => {
  const teamA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const teamB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const profile = {
    account_type: "player", moderation_status: "normal", profile_visibility: "public",
    display_name: "Fixture Player", position: "PG", player_verified: true,
  };
  const stops = [
    { is_public: true, team_id: teamA, team_name: "Verified Club", league_name: "L1", country: "DE", seasons: "2024-25" },
    { is_public: true, team_id: teamB, team_name: "Listed Club", league_name: null, country: "FR", seasons: "2023-24" },
    { is_public: false, team_id: teamA, team_name: "Private Verified", league_name: null, country: "DE", seasons: "2022-23" },
    { is_public: true, team_id: null, team_name: "Self Reported", league_name: null, country: "ES", seasons: "2021-22" },
  ];
  const view = buildPublicPassportView({ profile, stops, verifiedTeamIds: [teamA], expiresAt: "2027-01-09T00:00:00Z" });
  assert.equal(view.entries.length, 1);
  assert.equal(view.entries[0].team, "Verified Club");
  assert.equal(view.entries[0].state, "verified");
  assert.equal(view.player.verified, true);
  // Ineligible profiles resolve to nothing.
  assert.equal(buildPublicPassportView({ profile: { ...profile, moderation_status: "suspended" }, stops, verifiedTeamIds: [teamA], expiresAt: "x" }), null);
  assert.equal(buildPublicPassportView({ profile: { ...profile, profile_visibility: "private" }, stops, verifiedTeamIds: [teamA], expiresAt: "x" }), null);
  assert.equal(buildPublicPassportView({ profile: { ...profile, account_type: "fan" }, stops, verifiedTeamIds: [teamA], expiresAt: "x" }), null);
  assert.equal(buildPublicPassportView({ profile: null, stops, verifiedTeamIds: [teamA], expiresAt: "x" }), null);
});
