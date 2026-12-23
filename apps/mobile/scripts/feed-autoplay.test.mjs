import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {activeTimelineVideo,feedTrackAspectRatio,feedInlineVideoHeight} from "../src/native/feedPlaybackPolicy.ts";
import {createHoopCamPreviewLifetime} from "../src/native/hoopCamPreviewLifetime.ts";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("the active timeline selects at most one authorized visible video",()=>{
  const posts=[{id:"one",video_url:"first"},{id:"two"},{id:"three",video_url:"second"}];
  assert.equal(activeTimelineVideo(posts,new Set(["three","one"]),true),"one");
  assert.equal(activeTimelineVideo(posts,new Set(["two","three"]),true),"three");
  assert.equal(activeTimelineVideo(posts,new Set(["two"]),true),undefined);
  assert.equal(activeTimelineVideo(posts,new Set(["one"]),false),undefined);
  assert.equal(activeTimelineVideo(posts.slice(1),new Set(["one"]),true),undefined);
});

test("native autoplay follows focus and blocks, and reauthorizes signed video on expiry",()=>{
  const feed=read("../app/feed.tsx"),media=read("../components/FeedMedia.tsx");
  assert.match(feed,/activeTimelineVideo\(displayPosts,visible\.ids,Platform\.OS!=="web"&&focused&&blocksVerified&&!reels&&commentPanel\?\.scope!==scope&&sharePanel\?\.scope!==scope&&visible\.scope===scope\)/);
  assert.match(feed,/enabled=\{inView&&\(Platform\.OS==="web"\|\|activeFeedVideoId===post\.id\)\}/);
  assert.match(feed,/inlineAutoplay=\{Platform\.OS!=="web"&&!reduced\}/);
  assert.match(media,/inlineAutoplay = false, inlineTimeline = false/);
  assert.match(media,/if\(!video\|\|inlineTimeline\)/);
  assert.match(media,/Math\.max\(1,video \? remaining : Math\.min\(50000,remaining\)\)/);
  assert.match(media,/enabled=\{enabled\} loop=\{loop\} autoplay=\{inlineAutoplay\}/);
});

test("timeline videos use one HoopCheck playback surface with app-owned fullscreen and replay", () => {
  const media = read("../components/FeedMedia.tsx");
  const video = read("../components/FeedVideo.tsx");
  const playback = read("../components/HoopFeedPlayback.tsx");

  assert.match(media, /hoopFeedPlayer=\{inlineTimeline\}/);
  assert.match(video, /props\.uri && props\.enabled \? <HoopFeedPlayback key=\{props\.uri\}/);
  assert.equal((playback.match(/<VideoView\b/g) ?? []).length, 1);
  assert.match(playback, /nativeControls=\{false\} allowsFullscreen=\{false\} allowsPictureInPicture=\{false\}/);
  assert.match(playback, /native\.replaceAsync\(\{ uri, useCaching: false \}\)/);
  assert.match(playback, /presentationStyle="fullScreen"/);
  assert.match(playback, /onDismiss=\{restoreInline\}/);
  assert.match(playback, /value === "opening" \? "fullscreen"/);
  assert.match(playback, /presentation === "inline" \? <>\{surface\}/);
  assert.match(playback, /fullscreen \? surface : null/);
  assert.match(playback, /native\.addListener\("playToEnd"/);
  assert.match(playback, /if \(snapshot\.ended\) \{\s*seek\(0\)/);
  assert.match(playback, /await detached;[\s\S]*native\.release\(\)/);
});

test("a new timeline source waits for the old replacement and view detachment", async () => {
  const lifetime = createHoopCamPreviewLifetime();
  const events = [];
  let resolveReplacement;
  const replacement = new Promise(resolve => { resolveReplacement = resolve; });
  const first = lifetime.run("first", async detached => {
    events.push("first replacing");
    await replacement;
    await detached;
    events.push("first released");
  });
  const second = lifetime.run("second", async detached => {
    events.push("second opened");
    await detached;
  });

  await Promise.resolve();
  assert.deepEqual(events, ["first replacing"]);
  first.detach();
  await Promise.resolve();
  assert.deepEqual(events, ["first replacing"]);
  second.detach();
  resolveReplacement();
  await Promise.all([first.result, second.result]);
  assert.deepEqual(events, ["first replacing", "first released", "second opened"]);
});

test("other native media previews retain their existing transport controls", () => {
  const video = read("../components/FeedVideo.tsx");
  assert.match(video,/player\.replaceAsync\(\{uri,useCaching:false\}\)/);
  assert.match(video,/if\(!alive\|\|playback\.current\.uri!==uri\)return/);
  assert.match(video,/readyUri\.current===uri && AppState\.currentState === "active"/);
  assert.match(video,/player\.muted = shouldAutoPlay/);
  assert.match(video,/player\.audioMixingMode = "mixWithOthers"/);
  assert.match(video,/player\.showNowPlayingNotification = false/);
  assert.match(video,/nativeControls allowsFullscreen=\{!editingOverlay\} allowsPictureInPicture=\{false\}/);
});

test("native timeline heights follow track metadata and preserve bounded portrait, landscape and square frames",()=>{
 const track=(width,height)=>({size:{width,height}});
 const portrait=feedTrackAspectRatio([track(1080,1920),track(540,960)]);
 assert.equal(portrait,9/16);assert.equal(feedInlineVideoHeight(390,portrait,293,844),693);
 assert.equal(feedInlineVideoHeight(390,feedTrackAspectRatio([track(1920,1080)]),293,844),219);
 assert.equal(feedInlineVideoHeight(390,feedTrackAspectRatio([track(1080,1080)]),293,844),390);
 assert.equal(feedInlineVideoHeight(390,.2,293,844),776);
 for(const tracks of [[],[track(0,1080)],[track(NaN,1080)],[track(1080,Infinity)],[track(1,10000)],[track(1080,1920),track(1920,1080)],[{size:null}]])assert.equal(feedTrackAspectRatio(tracks),undefined);
 assert.equal(feedInlineVideoHeight(390,undefined,293,844),293);
 assert.equal(feedInlineVideoHeight(0,portrait,293,844),293);
 // Track metadata may be encoded rather than display-oriented on iOS. Never
 // guess that landscape should be rotated, or change source containment.
 assert.equal(feedTrackAspectRatio([track(1920,1080)]),16/9);
});
test("layout only observes one active signed timeline player and keeps private media containment",()=>{
 const media=read("../components/FeedMedia.tsx"),video=read("../components/FeedVideo.tsx"),playback=read("../components/HoopFeedPlayback.tsx");
 assert.match(media,/videoAspect\?\.identity===mediaIdentity\?videoAspect\.ratio:undefined/);
 assert.match(media,/video&&inlineTimeline\?feedInlineVideoHeight/);
 assert.match(media,/onAspectRatio=\{inlineTimeline&&aspect===undefined\?reportVideoAspect:undefined\}/);
 assert.match(video,/onAspectRatio=\{props\.onAspectRatio\}/);
 assert.match(playback,/if\(!active\|\|failed\|\|aspectReported\|\|!aspectCallback\.current\)return/);
 assert.match(playback,/native\.addListener\("sourceLoad"/);assert.match(playback,/native\.addListener\("videoTrackChange"/);
 assert.match(playback,/contentFit=\{fullscreen && fill \? "cover" : "contain"\}/);
 assert.doesNotMatch(playback,/generateThumbnailsAsync/);
});
