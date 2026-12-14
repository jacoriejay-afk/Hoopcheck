import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const feed = readFileSync(new URL("../app/feed.tsx", import.meta.url), "utf8");
const fixture = readFileSync(new URL("./verify-feed-browser.cjs", import.meta.url), "utf8");
const account = readFileSync(new URL("../src/native/accountClient.ts", import.meta.url), "utf8");

test("Posts/Reels tab remounts FlatList when viewability config changes", () => {
  // React Native VirtualizedList does not support replacing its viewability
  // config or onViewableItemsChanged callback on an already mounted instance.
  assert.match(feed, /<FlatList key=\{reels \? "reels" : savedOnly \? "saved-posts" : exploring \? "explore-posts" : "posts"\}/);
  assert.match(feed, /const scope = JSON\.stringify\(\[uid \?\? "",reels,savedOnly,exploring,exploreSearch,exploreFilter,exploreTarget\]\)/);
  assert.match(feed, /itemVisiblePercentThreshold: reels \? 75 : 30/);
  assert.match(feed, /const nextIds = reels \? candidates\.slice\(0, 1\) : candidates/);
  assert.match(feed, /enabled=\{focused && visible\.has\(post\.id\)\}/);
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
  assert.match(feed, /if \(!uid \|\| !canRead \|\| reels\) return;/);
  assert.match(feed, /if \(canRead && !reels\) void load\(\)/);
  const catalog = readFileSync(new URL("../src/native/nativeReelCatalog.ts", import.meta.url), "utf8");
  const viewer = readFileSync(new URL("../components/CuratedReels.tsx", import.meta.url), "utf8");
  assert.match(catalog, /export const nativeCuratedReelsEnabled = process\.env\.EXPO_PUBLIC_HOOPCHECK_CURATED_REELS_ENABLED === "true";/);
  assert.match(feed, /\{reels \? \(nativeCuratedReelsEnabled && uid && focused && blocksVerified && hiddenReels\.owner === uid && mutedCreators\.owner === uid \? <CuratedReels/);
  assert.match(feed, /: <View testID="hoopreels-provider-hold"/);
  assert.match(viewer, /if \(!nativeCuratedReelsEnabled\)/);
  assert.match(viewer, /uri: reel\.source\.hlsUrl, contentType: "hls", useCaching: false/);
  assert.doesNotMatch(viewer, /FeedMedia|video_url|readFeedPage/);
  assert.match(fixture, /Direct Reel route must fail closed/);
  assert.match(fixture, /No legacy Reel catalog requests/);
  const route=readFileSync(new URL("../app/reels.tsx", import.meta.url), "utf8");
  assert.match(route,/nativeCuratedReelsEnabled \? <FeedScreen initialReels \/> : <Redirect href="\/feed" \/>/);
  assert.match(feed,/filter\(value=>value!=="reels"\|\|nativeCuratedReelsEnabled\)/);
});
