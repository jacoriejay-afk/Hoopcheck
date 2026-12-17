import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { replySwipeDisplacement, REPLY_SWIPE_THRESHOLD } from "../src/native/hoopChatReplySwipe.ts";

test("reply drag is bounded, mirrored, and silent in the wrong direction", () => {
  assert.equal(replySwipeDisplacement(20, "ltr"), 11);
  assert.equal(replySwipeDisplacement(-20, "rtl"), -11);
  assert.equal(replySwipeDisplacement(999, "ltr"), 30);
  assert.equal(replySwipeDisplacement(-999, "rtl"), -30);
  assert.equal(replySwipeDisplacement(-80, "ltr"), 0);
  assert.equal(replySwipeDisplacement(80, "rtl"), 0);
  assert.equal(REPLY_SWIPE_THRESHOLD, 48);
});

test("reply keeps its normal confirmation path and restricts motion or failed gestures", () => {
  const route = readFileSync(new URL("../app/messages.tsx", import.meta.url), "utf8");
  assert.match(route, /failOffsetY\(\[-10,10\]\)\.maxPointers\(1\)/);
  assert.match(route, /\.onEnd\(\(\{translationX\},success\)=>\{if\(success&&translationX\*/);
  assert.match(route, /\.onFinalize\(\(\)=>\{displacement\.set\(reduced\?0:withTiming/);
  assert.match(route, /translateX:enabled&&!reduced\?displacement\.get\(\):0/);
  assert.match(route, /reduced=\{reduced\} onReply=\{\(\)=>replyTo\(item\)\}/);
});
