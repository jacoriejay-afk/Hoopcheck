import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canOpenVerification, verificationWebsite } from "../src/native/verificationEntry.ts";
test("verification entry accepts only existing eligible roles and fixed HTTPS destination", () => {
  assert.equal(canOpenVerification("player"), true);
  assert.equal(canOpenVerification("coach"), true);
  for (const role of [null, undefined, "fan", "agent", "manager", "admin", "PLAYER", {}]) assert.equal(canOpenVerification(role), false);
  assert.equal(verificationWebsite, "https://hoopcheck.online/verification");
  const url = new URL(verificationWebsite);
  assert.equal(url.search, ""); assert.equal(url.hash, "");
});
test("native verification opens existing browser workflow without forwarding secrets or approving badges", () => {
  const screen = readFileSync(new URL("../app/account/verification.tsx", import.meta.url), "utf8");
  assert.match(screen, /WebBrowser\.openBrowserAsync\(verificationWebsite\)/);
  assert.match(screen, /data\.session\?\.user\.id !== owner/);
  assert.match(screen, /canOpenVerification\(account\.user\.accountType\)/);
  assert.doesNotMatch(screen, /access_token|client_secret|\.from\(|\.rpc\(|fetch\(/);
  const profile = readFileSync(new URL("../app/players/[id].tsx", import.meta.url), "utf8");
  assert.match(profile, /player\.id === viewerId && accountType === "player" && account\?\.user\.id === viewerId/);
  const account = readFileSync(new URL("../app/account.tsx", import.meta.url), "utf8");
  assert.match(account, /title="Verification Center"/);
});
