import assert from "node:assert/strict";
import { test } from "node:test";
import { supportsHoopCheckDisplay } from "../src/native/brandGlyphs.ts";

test("HoopCheck lettering accepts supported text without forcing unsupported letters into a display font", () => {
  for (const label of ["Browse categories", "Know who you’re signing with.", "HoopFeed", "Build 25", "Women’s basketball"]) {
    assert.equal(supportsHoopCheckDisplay(label), true, label);
  }
  for (const label of ["", "  ", "™", "Équipes", "Ação", "Türkçe", "Україна", "العربية", "日本語", "Play 🏀"]) {
    assert.equal(supportsHoopCheckDisplay(label), false, label);
  }
});
