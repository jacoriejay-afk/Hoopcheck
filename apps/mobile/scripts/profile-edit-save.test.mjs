import { test } from "node:test";
import assert from "node:assert/strict";
import { createDraftStore } from "../src/native/draftStore.ts";
import { saveProfileEditParts } from "../src/native/profileEditSave.ts";

test("unified save reports a partial receipt without retrying the successful section", async () => {
  const calls = [];
  const result = await saveProfileEditParts([
    { part: "details", write: async () => { calls.push("details"); } },
    { part: "appearance", write: async () => { calls.push("appearance"); throw Error("Style not confirmed"); } },
  ], () => true);
  assert.deepEqual(calls, ["details", "appearance"]);
  assert.deepEqual(result, { saved:["details"], failed:[{part:"appearance",message:"Style not confirmed"}] });
});

test("account change during a write stops confirmation and prevents the next write", async () => {
  let active = true;
  const result = await saveProfileEditParts([
    { part: "details", write: async () => { active = false; } },
    { part: "appearance", write: async () => assert.fail("must not write after account change") },
  ], () => active);
  assert.deepEqual(result,{saved:[],failed:[]});
});

test("a details failure does not falsely clear the appearance receipt", async () => {
  const result = await saveProfileEditParts([
    { part: "details", write: async () => { throw Error("Profile not confirmed"); } },
    { part: "appearance", write: async () => {} },
  ], () => true);
  assert.deepEqual(result,{saved:["appearance"],failed:[{part:"details",message:"Profile not confirmed"}]});
});

test("member appearance draft is held only for the signed-in owner", () => {
  const store = createDraftStore();
  const a = "11111111-1111-4111-8111-111111111111";
  const b = "22222222-2222-4222-8222-222222222222";
  store.switchUser(a);
  assert.equal(store.write(a,`profile:appearance:${b}`,"denied"),false);
  assert.equal(store.write(a,`profile:appearance:${a}`,"draft"),true);
  assert.equal(store.read(a,`profile:appearance:${a}`),"draft");
  store.switchUser(b);
  assert.equal(store.read(b,`profile:appearance:${a}`),"");
  store.switchUser(a);
  assert.equal(store.read(a,`profile:appearance:${a}`),"");
});
