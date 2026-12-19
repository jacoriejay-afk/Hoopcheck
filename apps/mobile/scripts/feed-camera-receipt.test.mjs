import assert from "node:assert/strict";
import {test} from "node:test";
import {stageFeedCameraReceipt,peekFeedCameraReceipt,acknowledgeFeedCameraReceipt} from "../src/native/feedCameraReceipt.ts";
const owner="11111111-1111-4111-8111-111111111111", other="22222222-2222-4222-8222-222222222222", id="33333333-3333-4333-8333-333333333333";
test("camera handoff rejects malformed IDs and consumes the exact receipt only once",()=>{
  stageFeedCameraReceipt(owner,"bad");assert.equal(peekFeedCameraReceipt(owner),null);
  stageFeedCameraReceipt(owner,id);const first=peekFeedCameraReceipt(owner);assert.equal(first?.postId,id);
  stageFeedCameraReceipt(owner,id);assert.equal(acknowledgeFeedCameraReceipt(first),false);
  assert.equal(acknowledgeFeedCameraReceipt(peekFeedCameraReceipt(owner)),true);
  assert.equal(peekFeedCameraReceipt(owner),null);
});
test("camera handoff cannot survive an account switch or timeout",({mock})=>{
  stageFeedCameraReceipt(owner,id);assert.equal(peekFeedCameraReceipt(other),null);assert.equal(peekFeedCameraReceipt(owner),null);
  mock.timers.enable({apis:["Date"],now:1000});
  stageFeedCameraReceipt(owner,id);mock.timers.tick(120_000);assert.equal(peekFeedCameraReceipt(owner),null);
});
test("a delayed acknowledgment cannot remove a newer other-account handoff",()=>{
  stageFeedCameraReceipt(owner,id);const old=peekFeedCameraReceipt(owner);
  stageFeedCameraReceipt(other,id);assert.equal(acknowledgeFeedCameraReceipt(old),false);
  assert.equal(peekFeedCameraReceipt(other)?.postId,id);
  acknowledgeFeedCameraReceipt(peekFeedCameraReceipt(other));
});
