import assert from "node:assert/strict";
import { test } from "node:test";
import { observeReducedTransparency } from "../src/native/reducedTransparency.ts";

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture(read) {
  const values = [];
  let callback, removed = 0;
  const stop = observeReducedTransparency(read, listener => {
    callback = listener;
    return { remove: () => { removed++; } };
  }, value => values.push(value));
  return { values, emit: value => callback(value), stop, removed: () => removed };
}
test("initial successful preference permits glass when transparency is allowed", async () => {
  const f = fixture(async () => false);
  await tick();
  assert.deepEqual(f.values, [false]);
  f.stop();
});
test("late initial read cannot re-enable glass after Reduce Transparency is enabled", async () => {
  const d = deferred(), f = fixture(() => d.promise);
  f.emit(true); d.resolve(false); await tick();
  assert.deepEqual(f.values, [true]);
  f.stop();
});
test("late initial read cannot override a newer permission to use glass", async () => {
  const d = deferred(), f = fixture(() => d.promise);
  f.emit(false); d.resolve(true); await tick();
  f.emit(true);
  assert.deepEqual(f.values, [false, true]);
  f.stop();
});
test("failed initial preference read preserves the opaque starting state", async () => {
  const f = fixture(async () => { throw Error("unavailable"); });
  await tick(); assert.deepEqual(f.values, []);
  f.stop();
});
test("unmounted navigation ignores late reads and events and removes subscription", async () => {
  const d = deferred(), f = fixture(() => d.promise);
  f.stop(); f.emit(false); d.resolve(false); await tick();
  assert.deepEqual(f.values, []);
  assert.equal(f.removed(), 1);
});
