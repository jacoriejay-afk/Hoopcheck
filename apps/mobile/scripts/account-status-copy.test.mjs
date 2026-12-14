import assert from "node:assert/strict";
import test from "node:test";
import {accountStatusText,securityFailureStatus} from "../../../lib/mobile-copy/account-status-copy.ts";
import {normalizeMfaEntry} from "../../../lib/auth/normalize-mfa-entry.ts";

test("MFA accepts Arabic keyboards and still submits only six ASCII digits", () => {
  assert.equal(normalizeMfaEntry("١٢٣٤٥٦"), "123456");
  assert.equal(normalizeMfaEntry("۱۲۳۴۵۶"), "123456");
  assert.equal(normalizeMfaEntry("1٢۳-4٥۶7"), "123456");
  assert.equal(normalizeMfaEntry("xx"), "");
});

test("known user-actionable errors remain distinct without exposing provider diagnostics", () => {
  assert.equal(securityFailureStatus(new Error("The code was not accepted. Use a fresh code and try again.")), "freshCode");
  assert.equal(securityFailureStatus(new Error("Your account changed. Sign in again.")), "signInAgain");
  const privateMessage = "fixture-private-diagnostic";
  for (const untrusted of [new Error(privateMessage), {message: privateMessage}]) {
    const safe = securityFailureStatus(untrusted);
    assert.equal(safe, "securityUnconfirmed");
    assert.doesNotMatch(accountStatusText("en", safe), /fixture-private/);
  }
});

test("all 19 locales have non-fallback account status messages", () => {
  const locales = ["es","fr","de","tr","pt","it","el","ar","ru","az","pl","zh","ja","sr","fi","he","lt","uk"];
  const keys = ["googleWorking","googleFailed","googleDenied","signInUnavailable","membershipUnconfirmed","billingUnconfirmed","restoreUnconfirmed","offersUnavailable","securityUnconfirmed","freshCode","signInAgain"];
  for (const language of locales) for (const key of keys) {
    const text = accountStatusText(language, key);
    assert.ok(text.trim());
    assert.notEqual(text, accountStatusText("en", key));
  }
  assert.equal(accountStatusText("__proto__", "freshCode"), accountStatusText("en", "freshCode"));
});
