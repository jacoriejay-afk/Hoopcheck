import { test } from "node:test";
import assert from "node:assert/strict";
import { createNativePreSignProgress, nativePreSignProgressKey } from "../src/native/preSignProgress.ts";
const owner = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const club = { directory: "men", id: owner };
function memory() {
  const data = new Map();
  return { data, async getItem(key) { return data.get(key) ?? null; }, async setItem(key, value) { data.set(key, value); }, async removeItem(key) { data.delete(key); } };
}
test("native checklist persists across screen instances and separates accounts and directory identities", async () => {
  const storage = memory(), first = createNativePreSignProgress(storage);
  const key = nativePreSignProgressKey(owner, club);
  const women = nativePreSignProgressKey(owner, { ...club, directory: "women" });
  const secondOwner = nativePreSignProgressKey(other, club);
  const general = nativePreSignProgressKey(owner, null);
  assert.equal(new Set([key, women, secondOwner, general]).size, 4);
  assert.equal(nativePreSignProgressKey(null, club), null);
  assert.equal(nativePreSignProgressKey("invalid", club), null);
  assert.deepEqual(await first.toggle(key, "identity"), ["identity"]);
  const reopened = createNativePreSignProgress(storage);
  assert.deepEqual(await reopened.load(key), ["identity"]);
  for (const scope of [women, secondOwner, general]) assert.deepEqual(await reopened.load(scope), []);
  assert.deepEqual(await reopened.toggle(key, "pay"), ["identity", "pay"]);
  assert.deepEqual(await reopened.reset(key), []);
  assert.equal(storage.data.has(key), false);
});
test("serialized toggles and queued readback do not lose concurrent checklist changes", async () => {
  const store = createNativePreSignProgress(memory()), key = nativePreSignProgressKey(owner, club);
  const results = await Promise.all([store.toggle(key, "pay"), store.toggle(key, "identity"), store.load(key)]);
  assert.deepEqual(results, [["pay"], ["identity", "pay"], ["identity", "pay"]]);
});
test("storage failure, corrupt data and unconfirmed writes are not reported as saved; explicit reset recovers", async () => {
  const storage = memory(), key = nativePreSignProgressKey(owner, club);
  const store = createNativePreSignProgress(storage);
  storage.data.set(key, "broken-json");
  await assert.rejects(store.load(key));
  await assert.rejects(store.toggle(key, "pay"));
  assert.equal(storage.data.get(key), "broken-json");
  await store.reset(key);
  const write = storage.setItem;
  storage.setItem = async () => { throw new Error("storage unavailable"); };
  await assert.rejects(store.toggle(key, "pay"));
  storage.setItem = async () => {};
  await assert.rejects(store.toggle(key, "pay"), /not confirmed/);
  storage.setItem = write;
  assert.deepEqual(await store.toggle(key, "pay"), ["pay"]);
  const remove = storage.removeItem;
  storage.removeItem = async () => {};
  await assert.rejects(store.reset(key), /not confirmed/);
  storage.removeItem = remove;
  assert.deepEqual(await store.reset(key), []);
});
