import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const js = ts.transpileModule(read("lib/billing/signup-membership-offer.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const fn = {};
new Function("exports", js)(fn);
const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const now = Date.parse("2026-12-17T07:00:00Z");
const storage = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
};
test("the offer only begins after trusted signup and once for the same owner", () => {
  const local = storage();
  assert.equal(fn.startSignupMembership(local, owner, now), false);
  assert.equal(fn.rememberSignupMembership(local, owner, now), true);
  assert.equal(fn.startSignupMembership(local, other, now), false);
  assert.equal(fn.startSignupMembership(local, owner, now), true);
  assert.equal(fn.startSignupMembership(local, owner, now), false);
  assert.equal(fn.viewingSignupMembership(local, owner, now + 60_000), true);
  assert.equal(fn.viewingSignupMembership(local, other, now), false);
  fn.finishSignupMembership(local, owner, now);
  assert.equal(fn.viewingSignupMembership(local, owner, now), false);
  assert.equal(fn.rememberSignupMembership(local, owner, now), false);
});
test("missing storage, old signup, expired receipt and invalid owner do not block onboarding", () => {
  const local = storage();
  const broken = { getItem() { throw Error("denied"); } };
  assert.equal(fn.rememberSignupMembership(broken, owner, now), false);
  assert.equal(fn.startSignupMembership(broken, owner, now), false);
  assert.equal(fn.rememberSignupMembership(local, "../owner", now), false);
  assert.equal(fn.eligibleSignupReceipt(owner, "2026-11-15T01:00:00Z", now), false);
  assert.equal(fn.eligibleSignupReceipt(owner, "2026-12-17T07:00:01Z", now), false);
  assert.equal(fn.eligibleSignupReceipt(owner, "2026-12-17T06:59:00Z", now), true);
  assert.equal(fn.rememberSignupMembership(local, owner, now), true);
  assert.equal(fn.startSignupMembership(local, owner, now + 31 * 60_000), false);
});
test("confirmation, profile save and optional billing handoff preserve the existing checks", () => {
  const otp = read("app/auth/confirm/verify/route.ts");
  const signup = read("app/signup/SignupForm.tsx");
  const complete = read("app/signup/complete/page.tsx");
  const membership = read("app/membership/page.tsx");
  assert.ok(otp.indexOf("if (error || !data.session)") < otp.indexOf("response.cookies.set"));
  assert.match(otp, /httpOnly: true, sameSite: "lax"/);
  assert.ok(signup.indexOf("if (!data.session)") < signup.lastIndexOf("rememberSignupMembership("));
  assert.ok(complete.indexOf("if(!data)throw") < complete.indexOf("offer = startSignupMembership"));
  assert.match(complete, /emailSignupReceipt === user.id/);
  assert.match(complete, /offer \? "\/membership" : "\/onboarding\/teams"/);
  assert.match(membership, /viewingSignupMembership\(window.sessionStorage, user.id\)/);
  assert.match(membership, /href="\/onboarding\/teams"/);
  assert.match(membership, /if \(!canBuy \|\| premiumOnlyAccount && plan !== "premium"\) return/);
  assert.match(membership, /Manage Google Play subscription/);
  assert.match(membership, /Manage Apple subscription/);
  assert.match(membership, /"\/api\/stripe\/create-portal"/);
});
