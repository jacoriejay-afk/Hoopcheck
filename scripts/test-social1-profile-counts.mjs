import { test } from "node:test";
import assert from "node:assert/strict";
import { formatSocialCount, visibleStats, verifiedSocialCount, profileStatsForViewer, cursorForPost, cursorFilter, mergePostPage } from "../lib/social-profile-counts.mjs";

test("formatSocialCount formats real counts and rejects invalid values", () => {
  assert.equal(formatSocialCount(0), "0");
  assert.equal(formatSocialCount(999), "999");
  assert.equal(formatSocialCount(1500), "1.5K");
  assert.equal(formatSocialCount(null), null);
  assert.equal(formatSocialCount(undefined), null);
  assert.equal(formatSocialCount(-3), null);
  assert.equal(formatSocialCount(Number.NaN), null);
});

test("visibleStats only surfaces genuinely loaded stats, in order", () => {
  assert.deepEqual(visibleStats({ posts: 12, followers: null, following: 3 }).map(s => s.key), ["posts", "following"]);
  assert.deepEqual(visibleStats({ posts: null, followers: null, following: null }), []);
  assert.deepEqual(visibleStats(null), []);
  assert.equal(visibleStats({ followers: 1 })[0].label, "Followers");
});

test("cursor helpers build a stable keyset cursor", () => {
  const post = { id: "b2", created_at: "2026-12-01T10:00:00.000Z" };
  const cursor = cursorForPost(post);
  assert.deepEqual(cursor, { createdAt: "2026-12-01T10:00:00.000Z", id: "b2" });
  assert.equal(cursorFilter(cursor), "created_at.lt.2026-12-01T10:00:00.000Z,and(created_at.eq.2026-12-01T10:00:00.000Z,id.lt.b2)");
  assert.equal(cursorForPost(null), null);
  assert.equal(cursorFilter(null), null);
});

test("mergePostPage de-duplicates by id and preserves order", () => {
  const merged = mergePostPage([{ id: "a" }, { id: "b" }], [{ id: "b" }, { id: "c" }]);
  assert.deepEqual(merged.map(p => p.id), ["a", "b", "c"]);
  assert.deepEqual(mergePostPage(null, null), []);
});

test("web count normalization preserves actual integers and never coerces false or fractions to zero",()=>{
 for(const invalid of [true,false,""," ","1.2",1.2,Infinity,Number.MAX_SAFE_INTEGER+1,"9007199254740993",null,{}]){
  assert.equal(verifiedSocialCount(invalid),null);
  assert.equal(formatSocialCount(invalid),null);
  assert.deepEqual(visibleStats({posts:invalid}),[]);
 }
 assert.equal(verifiedSocialCount("15"),15);
 assert.deepEqual(profileStatsForViewer({posts:0,followers:"0",following:7},false),{posts:0,followers:null,following:null});
 assert.deepEqual(profileStatsForViewer({posts:0,followers:"0",following:"7"},true),{posts:0,followers:0,following:7});
});
