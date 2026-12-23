import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("HoopFeed uses measured recycling; curated Reels own independent playback",()=>{
 const feed=read("../app/feed.tsx"),viewer=read("../components/CuratedReels.tsx");
 assert.match(feed,/<FlashList<FeedPost> ref=\{feedList\} key=\{scope\}/);
 assert.doesNotMatch(feed,/getItemLayout=|estimatedItemSize|pagingEnabled=|nextReelId/);
 assert.match(feed,/itemVisiblePercentThreshold:30/);
 assert.match(feed,/<CuratedReels key=\{uid\}/);
 assert.match(viewer,/contentType: "hls", useCaching: false/);
});
test("Only visible authorized Feed cells and explicitly opened photos may start signed media",()=>{
 const feed=read("../app/feed.tsx"),media=read("../components/FeedMedia.tsx"),video=read("../components/FeedVideo.tsx");
 assert.match(feed,/blockedCreators\.owner === uid && blockedCreators\.ready && !blockedCreators\.failed/);
 assert.match(feed,/const cell=target==="Cell",inView=cell&&focused&&blocksVerified&&visible\.scope===scope&&visible\.ids\.has\(post\.id\)/);
 assert.match(feed,/const photoVisible=inView\|\|\(cell&&focused&&canRead&&blocksVerified&&focusedPost&&post.id===linkedId\)/);
 assert.match(feed,/<FeedMedia[^>]+enabled=\{photoVisible\}/);
 assert.match(feed,/<FeedMedia[^>]+video enabled=\{inView&&\(Platform\.OS==="web"\|\|activeFeedVideoId===post\.id\)\}/);
 assert.match(feed,/activeTimelineVideo\(displayPosts,visible\.ids,Platform\.OS!=="web"&&focused&&blocksVerified&&!reels/);
 assert.match(media,/data\.session\.user\.id !== userId/);
 assert.match(media,/authorizedFeedMediaGrant\(origin,project,token,postId,reference,controller\.signal,firstPartyJsonFetch\)/);
 assert.match(media,/<FeedVideo height=\{frameHeight\} uri=\{uri\} enabled=\{enabled\}/);
 assert.match(media,/const frameHeight=video&&inlineTimeline\?feedInlineVideoHeight\(measuredWidth,aspect,height,viewportHeight\):height/);
 assert.match(video,/if \(enabled && shouldAutoPlay && uri && readyUri\.current===uri && AppState\.currentState === "active"\) player\.play\(\)/);
 assert.match(video,/else player\.pause\(\)/);
});

test("HoopFeed removes the unnecessary bot strip but preserves posting and Reels safety controls", () => {
  const feed = read("../app/feed.tsx");
  assert.doesNotMatch(feed, /Meet HoopBot/);
  assert.match(feed, /accessibilityLabel=\{feedLabel\("createPost"\)\}/);
  assert.match(feed, /\{feedCopy\("prompt"\)\}/);
  assert.match(read("../../../lib/mobile-copy/feed-interaction-copy.ts"), /What’s happening on your court/);
  assert.doesNotMatch(feed, /hoopfeed-quick-camera|setMediaSource\("camera"\)/);
  assert.match(feed, /<MediaPostComposer key=\{uid\} libraryOnly/);
  const composer = read("../components/MediaPostComposer.tsx");
  assert.match(composer, /!libraryOnly && cameraOpen/);
  assert.match(composer, /libraryOnly && camera/);
  assert.match(composer, /choose\("photo"\)/);
  assert.match(composer, /choose\("video"\)/);
  assert.match(feed, /<MediaPostComposer key=\{uid\}/);
  assert.match(feed, /<FeedPoll/);
  assert.match(feed, /accessibilityLabel=\{feedLabel\("reportReel"\)\}/);
  assert.match(feed, /accessibilityLabel=\{feedLabel\("blockAccount"\)\}/);
  assert.match(feed, /features\.canReadHoopFeed/);
  assert.match(feed, /features\.canWriteHoopFeed/);
});
