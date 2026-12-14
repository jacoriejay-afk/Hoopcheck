import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const screen = readFileSync(new URL("../app/account/security.tsx", import.meta.url), "utf8");

test("backgrounding invalidates an in-flight enrollment and clears existing setup secrets", () => {
  assert.match(screen, /if \(state !== "active"\) \{ visibilityEpoch\.current\+\+; setCode\(""/);
  assert.match(screen, /setSetup\(current => current \? \{ \.\.\.current, qr: "", secret: "" \} : null\)/);
});

test("enrollment captures the visibility epoch before the request and redacts delayed results", () => {
  const capture = screen.indexOf("const enrollmentEpoch = visibilityEpoch.current");
  const request = screen.indexOf("await enrollTotp(supabase, owner, name)");
  const guard = screen.indexOf('visibilityEpoch.current === enrollmentEpoch && AppState.currentState === "active" ? result : { id: result.id, qr: "", secret: "" }');
  assert.ok(capture >= 0 && capture < request && request < guard);
  assert.match(screen, /await cancelTotpEnrollment\(supabase, owner, factorId \|\| setup\?\.id/);
  assert.match(screen, /The setup key was cleared for your security/);
});

const web = readFileSync(new URL("../../../app/account/security/page.tsx", import.meta.url), "utf8");
for (const [platform, source] of [["native", screen], ["web", web]]) {
  test(platform + " pending factor remains verifiable after secret redaction", () => {
    assert.match(source, /\}\{codeInput\}/);
    assert.match(source, /setSetup\(\{ id: factor\.id, qr: "", secret: "" \}\)/);
    assert.match(source, /!setup && !remove && !incomplete\.length/);
    assert.match(source, /verifyTotp\(supabase, owner, setup\.id, input\)/);
    assert.match(source, /setSetup\(current => current \? \{ \.\.\.current, qr: "", secret: "" \} : null\)/);
    assert.match(source, /visibilityEpoch\.current === enrollmentEpoch/);
  });
}
