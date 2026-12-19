import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { feedPhotoStep, stepFeedPhoto } from "../src/native/feedPhotoCarousel.ts";

test("horizontal swipes move a single page, respect RTL, and do not wrap", () => {
  assert.equal(feedPhotoStep(-95, 4, false), 1);
  assert.equal(feedPhotoStep(95, -4, false), -1);
  assert.equal(feedPhotoStep(95, -4, true), 1);
  assert.equal(feedPhotoStep(-95, 4, true), -1);
  assert.equal(stepFeedPhoto(0, -1, 4), 0);
  assert.equal(stepFeedPhoto(3, 1, 4), 3);
  assert.equal(stepFeedPhoto(1, 1, 4), 2);
  assert.equal(stepFeedPhoto(1, 0, 4), 1);
});
test("taps, vertical feed scrolling, and invalid offsets do not change photos", () => {
  assert.equal(feedPhotoStep(12, 0, false), 0);
  assert.equal(feedPhotoStep(55, 80, false), 0);
  assert.equal(feedPhotoStep(50, 41, false), 0);
  assert.equal(feedPhotoStep(Infinity, 0, false), 0);
});
test("native Feed multi-photo rows authorize only the focused slide", () => {
  const feed = readFileSync(new URL("../app/feed.tsx", import.meta.url), "utf8");
  const carousel = readFileSync(new URL("../components/FeedPhotoCarousel.tsx", import.meta.url), "utf8");
  assert.match(feed, /Platform\.OS !== "web" && photos\.length > 1 \? <FeedPhotoCarousel key=\{JSON\.stringify\(\[scope, post\.id, photos\]\)\}/);
  assert.match(feed, /photos=\{photos\} enabled=\{photoVisible\}/);
  assert.equal([...carousel.matchAll(/<FeedMedia\b/g)].length, 1);
  assert.match(carousel, /key=\{reference\} userId=\{userId\} postId=\{postId\} reference=\{reference\} enabled=\{enabled\}/);
  assert.match(carousel, /\.failOffsetY\(\[-12, 12\]\)/);
  assert.doesNotMatch(carousel, /prefetch|AsyncStorage|preload/);
});
