import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";
const source = readFileSync(new URL("../lib/auth/membership-session.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const exports = {};
new Function("exports", outputText)(exports);
const { classifyMembershipAuth, membershipAuthDiagnostic } = exports;
const user = { id: "11111111-1111-4111-8111-111111111111" };
test("signed-out visitors receive a sign-in path rather than an outage", () => {
  assert.equal(classifyMembershipAuth(null, null), "signed-out");
  assert.equal(classifyMembershipAuth(null, { name: "AuthSessionMissingError" }), "signed-out");
});
test("expired or missing server sessions cannot grant membership access", () => {
  for (const code of ["session_not_found", "refresh_token_not_found", "session_expired"]) {
    assert.equal(classifyMembershipAuth(null, { code }), "expired");
    assert.equal(classifyMembershipAuth(user, { code }), "expired");
  }
});
test("a cached identity cannot override an authentication failure", () => {
  for (const code of ["bad_jwt", "user_banned", "refresh_token_already_used", "unexpected_failure"]) {
    assert.equal(classifyMembershipAuth(user, { code }), "unavailable");
  }
  assert.equal(classifyMembershipAuth(user, { name: "AuthRetryableFetchError" }), "unavailable");
  assert.equal(classifyMembershipAuth(user, null), "verified");
  assert.equal(classifyMembershipAuth({ id: "" }, null), "signed-out");
});
test("diagnostics never display arbitrary error codes or raw errors", () => {
  assert.equal(membershipAuthDiagnostic({ code: "bad_jwt" }), "bad_jwt");
  assert.equal(membershipAuthDiagnostic({ name: "AuthRetryableFetchError" }), "auth_network");
  assert.equal(membershipAuthDiagnostic({ code: "fixture-private-data", message: "fixture-private-data" }), "auth_unclassified");
});
test("membership page retains server verification and stale-request guards before reads", () => {
  const page = readFileSync(new URL("../app/membership/page.tsx", import.meta.url), "utf8");
  const start = page.indexOf("await supabase.auth.getUser()");
  const end = page.indexOf('supabase.from("profiles")', start);
  assert.ok(start >= 0 && end > start);
  const guard = page.slice(start, end);
  assert.match(guard, /current !== generation.current \|\| controller.signal.aborted/);
  assert.match(guard, /decision !== "verified" \|\| !user/);
  assert.match(page, /!loading && !userId && !error/);
  assert.match(page, /returnTo=%2Fmembership/);
});

test("checkout polling waits for verification before scheduling another read and stops on cleanup", () => {
  const page = readFileSync(new URL("../app/membership/page.tsx", import.meta.url), "utf8");
  const start = page.indexOf("const poll = async (attempt: number)");
  const end = page.indexOf("[loadSubscription, searchParams, authRevision]", start);
  assert.ok(start >= 0 && end > start);
  const poll = page.slice(start, end);
  assert.match(poll, /const verifiedStripeAccess=await loadSubscription\(\);\s*if \(stopped\) return;/);
  assert.match(poll, /if\(verifiedStripeAccess\)\{[\s\S]*?setMessage\("Your current Stripe membership access is verified below\."\);\s*return;/);
  assert.match(page, /effective\.data\?\.provider==="stripe" && getActiveMembershipTier\(effective\.data\)!=="free"/);
  assert.match(poll, /if \(attempt >= 6\)/);
  assert.match(poll, /timer = setTimeout/);
  assert.match(poll, /stopped = true; clearTimeout\(timer\)/);
  assert.doesNotMatch(poll, /setInterval/);
});
