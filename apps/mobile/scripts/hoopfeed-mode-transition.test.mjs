import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const feed = readFileSync(new URL("../app/feed.tsx", import.meta.url), "utf8");
const fixture = readFileSync(new URL("./verify-feed-browser.cjs", import.meta.url), "utf8");
const account = readFileSync(new URL("../src/native/accountClient.ts", import.meta.url), "utf8");

test("Feed list measure and authorization are reconciled across account and mode changes", () => {
  assert.match(feed, /<FlashList<FeedPost> ref=\{feedList\} key=\{scope\}/);
  assert.match(feed, /const scope = JSON\.stringify\(\[uid \?\? "",reels,savedOnly,exploring,following,exploreSearch,exploreFilter,exploreTarget,focusedPost\?linkedId:null\]\)/);
  assert.match(feed, /visible\.scope===scope&&visible\.ids\.has\(post\.id\)/);
  assert.match(feed, /following \? readFollowingFeedPage\(supabase, uid, cursor,undefined,signal\)/);
  assert.match(feed, /const photoVisible=inView\|\|\(cell&&focused&&canRead&&blocksVerified&&focusedPost&&post\.id===linkedId\)/);
  assert.match(feed, /\{reels \? \(nativeCuratedReelsEnabled/);
});

test("Reels retain owner-scoped blocklist, moderation, and fail-closed bootstrap fixture", () => {
  assert.match(feed, /blockedCreators\.owner === uid && blockedCreators\.ready && !blockedCreators\.failed/);
  assert.match(feed, /supabase\.from\("user_blocks"\)\.select\("blocked_id"\)\.eq\("blocker_id", uid\)/);
  assert.match(feed, /!blockedCreators\.ids\.includes\(post\.author_id\)/);
  assert.match(fixture, /canUseLiveGameChat:allowed,canSwitchBasketballSide:allowed/);
  for (const field of ["canReadHoopFeed", "canWriteHoopFeed", "canUseLiveGameChat", "canSwitchBasketballSide"]) {
    assert.ok(account.includes('"' + field + '"'), "Real account parser must require " + field);
  }
});


test("Legacy Reels cannot read or mount raw storage video while the provider is unavailable", () => {
  assert.match(feed, /if \(!uid \|\| !canRead \|\| reels \|\| \(focusedPost && cursor\)\) return;/);
  assert.match(feed, /if \(canRead && !reels\) void load\(\)/);
  assert.match(feed, /focusedPost \? Promise\.resolve\(\{posts:\[\] as FeedPost\[\],next:null\}\)/);
  assert.match(feed, /current !== generation\.current \|\| viewer\.current\.scope !== scope \|\| !viewer\.current\.canRead/);
  const catalog = readFileSync(new URL("../src/native/nativeReelCatalog.ts", import.meta.url), "utf8");
  const viewer = readFileSync(new URL("../components/CuratedReels.tsx", import.meta.url), "utf8");
  assert.match(catalog, /export const nativeCuratedReelsEnabled = process\.env\.EXPO_PUBLIC_HOOPCHECK_CURATED_REELS_ENABLED === "true";/);
  assert.match(feed, /\{reels \? \(nativeCuratedReelsEnabled && uid && focused && blocksVerified && hiddenReels\.owner === uid && mutedCreators\.owner === uid \? <CuratedReels/);
  assert.match(feed, /: <ScrollView testID="hoopreels-provider-hold"/);
  assert.match(viewer, /if \(!nativeCuratedReelsEnabled\)/);
  assert.match(viewer, /uri: reel\.source\.hlsUrl, contentType: "hls", useCaching: false/);
  assert.doesNotMatch(viewer, /FeedMedia|video_url|readFeedPage/);
  assert.match(fixture, /Direct Reel route must fail closed/);
  assert.match(fixture, /No legacy Reel catalog requests/);
  const route=readFileSync(new URL("../app/reels.tsx", import.meta.url), "utf8");
  assert.match(route, /const selection=reelRouteSelection\(Array\.isArray\(post\)\?post:post===undefined\?\[\]:\[post\]\)/,
    "Only validated navigation hints can enter either branch");
  assert.match(route, /if\(selection\.kind==="invalid"\) return <Redirect href="\/feed" \/>;/,
    "Invalid explicit links must exit before the catalog branch");
  assert.match(route, /const requested=selection\.kind==="post"\?selection\.id:null;/);
  assert.match(route, /nativeCuratedReelsEnabled\s*\? <FeedScreen key=\{requested\?\?"catalog"\} initialReels requestedReel=\{requested\} \/>\s*:\s*<ReelsUnavailable \/>/,
    "Disabled rollout stays at an honest status-only destination without a media request");
  assert.match(viewer, /linkedReelOrder\(eligibleCuratedReels\(state\.posts, hiddenIds, excludedAuthors, now\), requestedTarget\)/,
    "The requested Reel cannot bypass the already verified and owner-filtered catalog");
  assert.match(feed,/\["all","following","explore","saved","reels"\] as const\)\.map/);
});
