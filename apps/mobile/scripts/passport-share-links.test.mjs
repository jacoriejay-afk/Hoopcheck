import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";

// The flag is read at module load; exercise the enabled contract in a child
// process with the flag set, mirroring a flagged build (same pattern as the
// SP-4 voice test). The disabled path is checked in-process below.
import { createPassportShareLink, revokePassportShareLink, passportShareLinksEnabled } from "../src/native/passportSharing.ts";

test("flag off: link operations refuse before any request", async () => {
  assert.equal(passportShareLinksEnabled, false);
  let calls = 0;
  const io = { request: async () => { calls++; throw Error("unexpected"); } };
  await assert.rejects(createPassportShareLink(io), /unavailable/);
  await assert.rejects(revokePassportShareLink(io, "11111111-1111-4111-8111-111111111111"), /unavailable/);
  assert.equal(calls, 0);
});

test("flag on: issue response is strictly validated; revoke requires confirmation", () => {
  const script = `
    const { createPassportShareLink, revokePassportShareLink } = await import("./src/native/passportSharing.ts");
    const token = "A".repeat(43);
    const tokenId = "11111111-1111-4111-8111-111111111111";
    const good = { tokenId, token, shareUrl: "https://hoopcheck.online/api/passport-share/public/" + token,
      expiresAt: new Date(Date.now() + 720 * 3600000).toISOString() };
    const endpoint = "https://hoopcheck.online/api/passport-share";
    const io = { request: async (method, body, target) => {
      if (target !== endpoint) throw Error("incorrect target");
      if (method === "POST" && body.expiresInHours !== 720) throw Error("bad body");
      return { ok: true, url: endpoint, redirected: false, json: async () => method === "POST" ? good : { revoked: true } };
    } };
    const link = await createPassportShareLink(io);
    if (link.tokenId !== tokenId || link.shareUrl !== good.shareUrl) throw Error("bad link");
    await revokePassportShareLink(io, tokenId);
    const badIo = { request: async () => ({ ok: true, url: endpoint, redirected: false, json: async () => ({ ...good, token: "short" }) }) };
    await createPassportShareLink(badIo).then(() => { throw Error("bad token accepted"); }, () => {});
    const unconfirmed = { request: async () => ({ ok: true, url: endpoint, redirected: false, json: async () => ({ revoked: false }) }) };
    await revokePassportShareLink(unconfirmed, tokenId).then(() => { throw Error("unconfirmed revoke accepted"); }, () => {});
    console.log("passport-child-ok");
  `;
  const out = execFileSync(process.execPath,
    ["--experimental-strip-types", "--input-type=module", "-e", script],
    {
      cwd: new URL("..", import.meta.url).pathname,
      env: { ...process.env, EXPO_PUBLIC_HOOPCHECK_PASSPORT_SHARE_LINKS_ENABLED: "true", EXPO_PUBLIC_HOOPCHECK_API_URL: "https://hoopcheck.online" },
      encoding: "utf8",
    });
  assert.match(out, /passport-child-ok/);
});
