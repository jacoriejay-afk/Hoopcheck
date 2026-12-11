import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createTypingController, parseTypingPayload, buildTypingPayload,
  TYPING_THROTTLE_MS, TYPING_EXPIRY_MS,
} from "../src/native/hoopChatTyping.ts";

const me = "11111111-1111-4111-8111-111111111111";
const peer = "22222222-2222-4222-8222-222222222222";

test("keystroke broadcasts are throttled and re-arm after stop", () => {
  const c = createTypingController(me);
  assert.equal(c.noteKeystroke(0), true);
  assert.equal(c.noteKeystroke(TYPING_THROTTLE_MS - 1), false);
  assert.equal(c.noteKeystroke(TYPING_THROTTLE_MS), true);
  c.noteStopped();
  assert.equal(c.noteKeystroke(TYPING_THROTTLE_MS + 1), true);
});

test("remote typing expires and own events are ignored", () => {
  const c = createTypingController(me);
  c.noteRemote({ userId: me }, 0);
  assert.deepEqual(c.typingPeers(0), []);
  c.noteRemote({ userId: peer }, 1000);
  assert.deepEqual(c.typingPeers(1000 + TYPING_EXPIRY_MS - 1), [peer]);
  assert.deepEqual(c.typingPeers(1000 + TYPING_EXPIRY_MS), []);
  c.noteRemote({ userId: peer }, 5000);
  c.forget(peer);
  assert.deepEqual(c.typingPeers(5000), []);
});

test("payload validation rejects malformed broadcasts", () => {
  assert.deepEqual(parseTypingPayload({ userId: peer }), { userId: peer });
  for (const bad of [null, "x", [], {}, { userId: "nope" }, { userId: peer, extra: 1 }, { userId: 42 }]) {
    assert.equal(parseTypingPayload(bad), null);
  }
  assert.deepEqual(buildTypingPayload(me), { userId: me });
  assert.throws(() => buildTypingPayload("nope"));
  assert.throws(() => createTypingController("nope"));
});

test("noteKeystrokeNow reads the wall clock and throttles", () => {
  const c = createTypingController(me);
  assert.equal(c.noteKeystrokeNow(), true);
  assert.equal(c.noteKeystrokeNow(), false);
  c.noteStopped();
  assert.equal(c.noteKeystrokeNow(), true);
});
