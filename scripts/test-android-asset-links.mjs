import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { androidAssetLinks } from "../lib/android-asset-links.mjs";

const fingerprint = Array.from({ length: 32 }, (_, i) => (i + 32).toString(16)).join(":");

test("Android App Links require opt-in and a single SHA-256 certificate fingerprint", () => {
  for (const disabled of [undefined, "TRUE", "false", "1"]) assert.equal(androidAssetLinks(disabled, fingerprint), null);
  for (const bad of [null, undefined, "", "AB:CD", fingerprint.replaceAll(":", ""), fingerprint + ":AA", fingerprint + "," + fingerprint]) {
    assert.equal(androidAssetLinks("true", bad), null);
  }
});

test("the association uses the Expo application ID and exact configured certificate", async () => {
  const { expo: { android } } = JSON.parse(await readFile(new URL("../apps/mobile/app.json", import.meta.url)));
  assert.deepEqual(androidAssetLinks("true", " " + fingerprint + " "), [{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: android.package,
      sha256_cert_fingerprints: [fingerprint.toUpperCase()],
    },
  }]);
});


test("the next Android archive advertises only exact, implemented paths", async () => {
  const { expo: { android } } = JSON.parse(await readFile(new URL("../apps/mobile/app.json", import.meta.url)));
  const [filter, ...extra] = android.intentFilters;
  assert.equal(extra.length, 0);
  assert.equal(filter.autoVerify, true);
  assert.deepEqual(filter.data, ["/feed","/reels","/search","/teams","/leagues","/players","/coaches","/womens"].map(path => ({ scheme: "https", host: "hoopcheck.online", path })));
});
