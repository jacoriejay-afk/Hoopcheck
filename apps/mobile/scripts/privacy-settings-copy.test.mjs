import assert from "node:assert/strict";
import test from "node:test";
import { devicePrivacyText } from "../../../lib/mobile-copy/device-privacy-copy.ts";
import { privacySettingsText } from "../../../lib/mobile-copy/privacy-settings-copy.ts";

const locales = "en es fr de tr pt it el ar ru az pl zh ja sr fi he lt uk".split(" ");
const deviceKeys = [
  "signOutError", "cacheCleared", "clearCacheError", "enrollAppLockFirst", "appLockCancelled", "appLockSaveError",
  "appearanceSaveError", "hapticsSaveError", "retryAccount", "lockDescription", "directoryCacheDescription",
];
const requestKeys = [
  "eyebrow", "makeRequest", "requestType", "details", "placeholder", "yourRequests", "refresh", "loading",
  "empty", "offline", "title", "submit", "sensitive",
];

test("settings actions and safety warnings have real copy in each supported language", () => {
  for (const [translate, keys] of [[devicePrivacyText, deviceKeys], [privacySettingsText, requestKeys]]) {
    for (const locale of locales) for (const key of keys) {
      const value = translate(locale, key);
      assert.ok(value.trim(), `${locale}:${key}`);
      if (locale !== "en") assert.notEqual(value, translate("en", key), `${locale}:${key} fell back to English`);
    }
  }
});
