import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { profileStatCells } from "../src/native/socialProfileStats.ts";
import { playerInfoCells } from "../src/native/playerInfoStrip.ts";
import { projectOwnReviewsPage } from "../src/native/ownProfileReviews.ts";

const read = p => readFileSync(new URL(p, import.meta.url), "utf8");
const screen = read("../app/players/[id].tsx");
const stats = read("../components/NativePlayerSocialStats.tsx");

const baseProfile = { id: "11111111-1111-4111-8111-111111111111", display_name: "Pro Hooper", avatar_url: null, country: null, bio: null, position: "PG", years_pro: null, current_country: null, current_team: null, player_verified: false, free_agent: null, current_team_id: null, current_team_womens: false };

test("acceptance 1: exactly one share action, in the header; no stacked share surfaces remain", () => {
  assert.match(screen, /headerRight:\(\)=>\(<Pressable accessibilityRole="button" accessibilityLabel="Share profile" onPress=\{shareProfile\}/);
  assert.doesNotMatch(screen, /ShareSheet|NativeShareCard/);
  assert.equal((screen.match(/Share\.share/g) || []).length, 1);
});

test("acceptance 1b: the action row is a single row, not stacked full-width buttons", () => {
  assert.match(screen, /flexDirection:"row",gap:theme\.spacing\.sm,alignItems:"flex-start"/);
  assert.match(screen, /<Button onPress=\{\(\) => router\.push\("\/account\/edit"\)\}>Edit Profile<\/Button>/);
  assert.doesNotMatch(screen, />Edit my profile</);
  assert.doesNotMatch(screen, />Verification Center</);
});

test("acceptance 2: stats row shows Posts, Followers and Following from guarded sources", () => {
  assert.match(stats, /get_public_following_count/);
  assert.match(stats, /get_follow_count/);
  assert.deepEqual(profileStatCells({ posts: 3, followers: 5, following: 7 }, false).map(c => c.key), ["posts", "followers", "following"]);
  assert.deepEqual(profileStatCells({ posts: 0, followers: 0, following: 0 }, true).map(c => c.key), ["posts", "followers", "following"]);
});

test("acceptance 2b: a non-owner zero from a privacy-suppressing RPC is never rendered as a fact", () => {
  assert.deepEqual(profileStatCells({ posts: 2, followers: 0, following: 0 }, false).map(c => c.key), ["posts"]);
  assert.deepEqual(profileStatCells({ posts: null, followers: null, following: null }, false), []);
});

test("acceptance 3: current team appears in the identity block and links to the team page when a verified team id exists", () => {
  assert.match(screen, /accessibilityLabel=\{`Current team: \$\{player\.current_team\.trim\(\)\}`\}/);
  assert.match(screen, /pathname:"\/teams\/\[id\]"/);
  assert.match(screen, /pathname:"\/womens\/\[id\]"/);
});

test("acceptance 4: Career is the default tab and the tab set is Career, Posts, Reels, Reviews", () => {
  assert.match(screen, /const profileTabs=\["Career","Posts","Reels","Reviews"\] as const;/);
  assert.match(screen, /initialMediaTab\?\?"Career"/);
  assert.doesNotMatch(screen, /"Overview"/);
  // The Career tab always leads with the recorded current team when one exists.
  assert.match(screen, /player\.current_team\?\.trim\(\) \? <View style=\{\{flexDirection:"row",gap:theme\.spacing\.md,alignItems:"center",paddingVertical:8\}\}/);
});

test("acceptance 5: empty values never render as facts on the profile", () => {
  assert.doesNotMatch(screen, /Not listed/);
  assert.doesNotMatch(screen, /DetailFacts/);
  const empty = playerInfoCells(baseProfile);
  assert.deepEqual(empty.map(c => c.value), [null, null, null]);
  const signed = playerInfoCells({ ...baseProfile, years_pro: 4, current_team: "Sumqayit BK", free_agent: false });
  assert.deepEqual(signed.map(c => c.value), ["4 years", "Sumqayit BK", "Signed"]);
  const freeAgent = playerInfoCells({ ...baseProfile, years_pro: 1, free_agent: true });
  assert.deepEqual(freeAgent.map(c => c.value), ["1 year", null, "Free agent"]);
  const zeroYears = playerInfoCells({ ...baseProfile, years_pro: 0 });
  assert.equal(zeroYears[0].value, null);
});

test("acceptance 6: the hero no longer mounts the bottom-sheet share surfaces implicated in the clipped artifact", () => {
  // Two of the screen's three gorhom sheets (ShareSheet, NativeShareCard)
  // were removed with the stacked buttons; the remaining report sheet is
  // shared with other screens. No absolutely-positioned decorative element
  // exists in the restructured hero.
  const hero = screen.slice(screen.indexOf('testID="player-registry-hero"'), screen.indexOf('accessibilityRole="tablist"'));
  assert.doesNotMatch(hero, /position:"absolute"/);
  assert.doesNotMatch(hero, /<Sheet/);
});

test("own reviews page projection fails closed on malformed or foreign pages", () => {
  const owner = "11111111-1111-4111-8111-111111111111";
  const row = { id: "22222222-2222-4222-8222-222222222222", status: "approved", title: "Title", body: "Body", overall_rating: 5, created_at: "2026-12-01T00:00:00Z", coach_id: null, team_id: "33333333-3333-4333-8333-333333333333", league_id: null };
  assert.equal(projectOwnReviewsPage({ owner_id: owner, rows: [row] }, owner, null)?.length, 1);
  assert.equal(projectOwnReviewsPage({ owner_id: "44444444-4444-4444-8444-444444444444", rows: [row] }, owner, null), null);
  assert.equal(projectOwnReviewsPage({ owner_id: owner, rows: [{ ...row, overall_rating: "5" }] }, owner, null), null);
  assert.equal(projectOwnReviewsPage({ owner_id: owner, rows: [{ ...row, team_id: "not-a-uuid" }] }, owner, null), null);
  assert.equal(projectOwnReviewsPage(null, owner, null), null);
});

test("reviews tab is owner-only, matching the owner-scoped RPC and review anonymity rules", () => {
  assert.match(screen, /tab==="Reviews"\?ownPlayerProfile:true/);
  assert.match(screen, /profileTab==="Reviews"&&ownPlayerProfile/);
});
