import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { nativeDestination } from "../src/native/deepLinks.ts";
import { rememberDestination, takeDestination } from "../src/native/pendingDestination.ts";
import { legalDocuments } from "../src/native/legalDocuments.ts";
import { bindAuthIntents, createAuthIntents } from "../../../lib/auth/auth-intents.ts";
import { nativeRecoveryRedirect, requestRecoveryEmail } from "../../../lib/auth/password-recovery.ts";
import { rememberRecoveryEmail, takeRecoveryEmail, rememberSwitchEmail, takeSwitchEmail } from "../src/native/recoveryEmail.ts";

test("implemented account and legal destinations never bounce to the website", () => {
  for (const path of ["/account/network", "/account/career-history", "/account/owner-hq", "/account/ambassador-hq", "/messages", "/about", "/forgot-password", "/sign-in", "/sign-up"]) {
    assert.equal(nativeDestination("https://hoopcheck.online" + path), path);
  }
  assert.equal(nativeDestination("/owner-hq"), "/account/owner-hq");
  assert.equal(nativeDestination("/ambassador-hq"), "/account/ambassador-hq");
  for (const document of Object.keys(legalDocuments)) {
    assert.equal(nativeDestination("/" + document), document==="community-guidelines" ? "/legal?document=community-guidelines" : "/account/policies?kind="+document);
  }
});
test("recovery links preserve only recognized fields", () => {
  assert.equal(nativeDestination("hoopcheck://reset-password?token_hash=fixture&type=recovery&redirect=https://evil.example"), "/reset-password?token_hash=fixture&type=recovery");
  assert.equal(nativeDestination("hoopcheck://reset-password?token_hash=fixture&type=signup"), "/reset-password?error_code=invalid_link");
  assert.equal(nativeDestination("hoopcheck://auth/callback?token_hash=fixture&type=recovery"), "/auth/callback");
  assert.equal(nativeDestination("hoopcheck://reset-password#access_token=secret&error_code=otp_expired"), "/reset-password?error_code=invalid_link");
  assert.equal(nativeDestination("hoopcheck://reset-password?code=a&code=b"), "/reset-password?error_code=invalid_link");
  assert.equal(nativeDestination("hoopcheck://reset-password?code=legacy-fixture"), "/reset-password?code=legacy-fixture");
  assert.equal(nativeDestination("https://hoopcheck.online/recover-password?token_hash=fixture&type=recovery"), "/reset-password?token_hash=fixture&type=recovery");
  assert.equal(nativeDestination("https://hoopcheck.online/recover-password?code=fixture"), "/reset-password?code=fixture");
  for (const query of ["code=fixture&type=signup", "code=fixture&access_token=unexpected", "token_hash=%00&type=recovery", "token_hash=fixture&type=recovery&type=signup", "token_hash=fixture&type=recovery#code=other", "token_hash=fixture&type=recovery&error="]) {
    assert.equal(nativeDestination(`https://hoopcheck.online/recover-password?${query}`), "/reset-password?error_code=invalid_link");
  }
  assert.equal(nativeDestination("https://other.test/recover-password?token_hash=fixture&type=recovery"), "/");
});
test("native reset requests use an HTTPS landing path and throttle failures and pending requests", async t => {
  assert.equal(nativeRecoveryRedirect("https://hoopcheck.online"), "https://hoopcheck.online/recover-password");
  assert.equal(nativeRecoveryRedirect("http://localhost:3000"), "http://localhost:3000/recover-password");
  assert.throws(() => nativeRecoveryRedirect("http://example.test"));
  assert.throws(() => nativeRecoveryRedirect("https://user:secret@example.test"));
  let now = 100_000;
  t.mock.method(Date, "now", () => now);
  let finish;
  const first = requestRecoveryEmail(() => new Promise((_, reject) => { finish = reject; }));
  assert.equal(await requestRecoveryEmail(() => assert.fail("duplicate provider request")), false);
  finish(new Error("synthetic provider rejection"));
  assert.equal(await first, true);
  assert.equal(await requestRecoveryEmail(() => assert.fail("missing cooldown after error")), false);
  now += 60_000;
  assert.equal(await requestRecoveryEmail(async () => ({ error: { code: "user_not_found" } })), true);
});
test("native support and report links retain only validated report destinations", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  assert.equal(nativeDestination("/support"), "/account/support");
  assert.equal(nativeDestination("/support?scamAlert=1"), "/account/support?topic=scam");
  assert.equal(nativeDestination("/support?reportReel=" + id + "&token=private"), "/account/support?reportReel=" + id);
  assert.equal(nativeDestination("/support?reportReel=invalid"), "/account/support");
  assert.equal(nativeDestination("/company"), "/about");
  rememberDestination("/account/support?reportReel=" + id + "&token=private");
  assert.equal(takeDestination(), "/account/support?reportReel=" + id);
  rememberDestination("/messages"); assert.equal(takeDestination(), "/messages");
});
test("bundled legal wording matches the website", () => {
  for (const [key, policy] of Object.entries(legalDocuments)) {
    const source = readFileSync(new URL("../../../app/" + key + "/page.tsx", import.meta.url), "utf8");
    const card = source.split('<div className="legal-card">')[1].split('<div className="legal-footer">')[0];
    const content = [...card.matchAll(/<(h2|p|li)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g)].map(m => ({ kind: m[1], text: m[2].replace('<Link href="/child-safety">Child Safety Standards and reporting instructions</Link>', "Child Safety Standards and reporting instructions").replace(/\s+/g, " ").trim() }));
    assert.deepEqual(policy.content, content);
  }
});
test("recovery update is denied for a different user or session and signs out only on success", async () => {
  const session = (owner, id) => ({ user: { id: owner }, access_token: "fixture." + Buffer.from(JSON.stringify({ session_id: id })).toString("base64url") + ".fixture" });
  let current = session("A", "first"), updates = 0, signouts = 0;
  const auth = {
    signInWithPassword: async () => ({}), signUp: async () => ({}), setSession: async () => ({}), exchangeCodeForSession: async () => ({}),
    signOut: async options => { assert.deepEqual(options, { scope: "global" }); signouts++; return { error: null }; },
    getSession: async () => ({ data: { session: current }, error: null }),
    updateUser: async () => { updates++; return { error: null }; },
  };
  bindAuthIntents(auth, createAuthIntents());
  const update = auth[Symbol.for("hoopcheck.recovery-password")];
  assert.ok((await update("B", "first", "fixture-only")).error);
  assert.ok((await update("A", "second", "fixture-only")).error);
  current = session("A", "second");
  assert.ok((await update("A", "first", "fixture-only")).error);
  assert.equal(updates, 0);
  assert.equal(signouts, 0);
  assert.equal((await update("A", "second", "fixture-only")).error, null);
  assert.equal(updates, 1);
  assert.equal(signouts, 1);
});

test("native community policy includes child safety and a fixed canonical reporting destination",()=>{const page=readFileSync(new URL("../../../app/community-guidelines/page.tsx",import.meta.url),"utf8");assert.ok(page.includes('<Link href="/child-safety">Child Safety Standards and reporting instructions</Link>'));assert.ok(legalDocuments["community-guidelines"].content.some(x=>x.text==="20. Child Safety"));const screen=readFileSync(new URL("../app/legal.tsx",import.meta.url),"utf8");assert.ok(screen.includes('Linking.openURL("https://hoopcheck.online/child-safety")'));});

test("selected account email is one-use and independent of password recovery",()=>{
  rememberRecoveryEmail("recover@example.com");
  rememberSwitchEmail("  switch@example.com  ");
  assert.equal(takeSwitchEmail(),"switch@example.com");
  assert.equal(takeSwitchEmail(),"");
  assert.equal(takeRecoveryEmail(),"recover@example.com");
  assert.equal(takeRecoveryEmail(),"");
  const signIn=readFileSync(new URL("../app/sign-in.tsx",import.meta.url),"utf8");
  assert.match(signIn,/const selected=takeSwitchEmail\(\)/);
  assert.match(signIn,/if\(selected\)\{setEmail\(selected\);setRemember\(true\);\}/);
  const settings=readFileSync(new URL("../app/settings.tsx",import.meta.url),"utf8");
  assert.match(settings,/onPress=\{\(\)=>\{if\(switchOwner\)void signOut\(email,switchOwner\);\}\}/);
  assert.match(settings,/rememberSwitchEmail\(nextEmail\);\s*const result=await supabase.auth.signOut\(\{scope:"local"\}\)/);
  assert.doesNotMatch(settings,/setSession\(|refresh_token/);
});

test("the native authenticator submits only one current challenge at a time",()=>{
  const ui=readFileSync(new URL("../components/MfaChallenge.tsx",import.meta.url),"utf8");
  assert.match(ui,/if \(action.current \|\| !factorId \|\|[^\n]*test\(code\)\) return;/);
  assert.match(ui,/action.current = true;[\s\S]{0,180}await verifyTotp\(supabase, state.owner, factorId, input\)/);
  assert.match(ui,/finally \{ action.current = false;/);
});
