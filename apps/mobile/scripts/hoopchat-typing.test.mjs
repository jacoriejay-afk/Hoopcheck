import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createTypingController, parseTypingPayload, buildTypingPayload,
  createPeerTypingIndicator, privateChatTypingTopic,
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

test("the two clients derive a canonical, bounded private typing topic", () => {
  const thread="AAAAAAAA-BBBB-CCCC-DDDD-0123456789AB";
  assert.equal(privateChatTypingTopic(thread),"hoopchat:typing:"+thread.toLowerCase());
  for(const value of ["", "another:topic", thread+"?other-thread", " native-hoopchat:"+thread]){
    assert.equal(privateChatTypingTopic(value),null);
  }
});

test("a scoped indicator ignores self/foreign signals, extends its timer, and clears on teardown", () => {
  const state=[], scheduled=new Map(), cancelled=new Set();
  let id=0;
  const c=createPeerTypingIndicator(peer, flag=>state.push(flag), {
    schedule(callback, delay){ assert.equal(delay,TYPING_EXPIRY_MS); scheduled.set(++id,callback); return id; },
    cancel(timer){ cancelled.add(timer); },
  });
  c.receive({userId:me});
  c.receive({userId:"33333333-3333-4333-8333-333333333333"});
  c.receive({userId:peer,bad:true});
  assert.deepEqual(state,[]);
  c.receive({userId:peer});
  c.receive({userId:peer});
  assert.deepEqual(state,[true,true]);
  assert.ok(cancelled.has(1));
  scheduled.get(1)();
  assert.deepEqual(state,[true,true]);
  scheduled.get(2)();
  assert.deepEqual(state,[true,true,false]);
  c.receive({userId:peer});
  c.clear();
  assert.ok(cancelled.has(3));
  scheduled.get(3)();
  assert.deepEqual(state,[true,true,false,true,false]);
});
