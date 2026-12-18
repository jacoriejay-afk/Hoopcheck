import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { creatorTagApproved } from "../src/native/creatorStudio.ts";

const owner = "11111111-1111-4111-8111-111111111111";
const state = { profileId: owner, moderationStatus: "normal", creator: { isPublished: true } };
test("Creator follows confirmed publication and never a draft or held account", () => {
  assert.equal(creatorTagApproved(state, owner), true);
  assert.equal(creatorTagApproved({ ...state, creator: { isPublished: false } }, owner), false);
  assert.equal(creatorTagApproved({ ...state, creator: null }, owner), false);
  assert.equal(creatorTagApproved({ ...state, moderationStatus: "pending" }, owner), false);
  assert.equal(creatorTagApproved(state, "different-account"), false);
});
test("the private Profile tag is mounted only when active and checks the same account session", () => {
  const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
  assert.match(read("../app/account.tsx"), /activeScreen&&!offline\?<CreatorProfileTag key=\{account\.user\.id\} owner=\{account\.user\.id\}/);
  assert.match(read("../components/CreatorProfileTag.tsx"), /sameAuthSessionToken\(token, after\.data\.session\.access_token\)/);
  assert.match(read("../components/CreatorProfileTag.tsx"), /SIGNED_OUT[\s\S]*?controller\.abort\(\);[\s\S]*?setVisible\(false\)/);
});
