import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {activeTimelineVideo} from "../src/native/feedPlaybackPolicy.ts";

test("the active timeline selects at most one authorized visible video",()=>{
  const posts=[{id:"one",video_url:"first"},{id:"two"},{id:"three",video_url:"second"}];
  assert.equal(activeTimelineVideo(posts,new Set(["three","one"]),true),"one");
  assert.equal(activeTimelineVideo(posts,new Set(["two","three"]),true),"three");
  assert.equal(activeTimelineVideo(posts,new Set(["two"]),true),undefined);
  assert.equal(activeTimelineVideo(posts,new Set(["one"]),false),undefined);
  assert.equal(activeTimelineVideo(posts.slice(1),new Set(["one"]),true),undefined);
});

test("native autoplay follows focus and blocks, and does not persist signed video or remove fullscreen",()=>{
  const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
  const feed=read("../app/feed.tsx"),media=read("../components/FeedMedia.tsx"),video=read("../components/FeedVideo.tsx");
  assert.match(feed,/activeTimelineVideo\(displayPosts,visible\.ids,Platform\.OS!=="web"&&focused&&blocksVerified&&!reels&&commentPanel\?\.scope!==scope&&sharePanel\?\.scope!==scope&&visible\.scope===scope\)/);
  assert.match(feed,/enabled=\{inView&&\(Platform\.OS==="web"\|\|activeFeedVideoId===post\.id\)\}/);
  assert.match(feed,/inlineAutoplay=\{Platform\.OS!=="web"&&!reduced\}/);
  assert.match(media,/inlineAutoplay = false, inlineTimeline = false/);
  assert.match(media,/if\(!video\|\|inlineTimeline\)/);
  assert.match(media,/Math\.max\(1,video \? remaining : Math\.min\(50000,remaining\)\)/);
  assert.match(media,/enabled=\{enabled\} loop=\{loop\} autoplay=\{inlineAutoplay\}/);
  assert.match(video,/player\.replaceAsync\(\{uri,useCaching:false\}\)/);
  assert.match(video,/if\(!alive\|\|playback\.current\.uri!==uri\)return/);
  assert.match(video,/readyUri\.current===uri && AppState\.currentState === "active"/);
  assert.match(video,/player\.muted = shouldAutoPlay/);
  assert.match(video,/player\.audioMixingMode = "mixWithOthers"/);
  assert.match(video,/player\.showNowPlayingNotification = false/);
  assert.match(video,/nativeControls allowsFullscreen=\{!editingOverlay\} allowsPictureInPicture=\{false\}/);
});
