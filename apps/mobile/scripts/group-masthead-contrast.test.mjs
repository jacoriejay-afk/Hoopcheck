import assert from "node:assert/strict";
import { test } from "node:test";
import { groupMastheadPalette } from "../src/native/groupMastheadPalette.ts";

function luminance(color) {
  const bytes = color.slice(1).match(/../g).map(hex => parseInt(hex, 16) / 255);
  const linear = bytes.map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

test("group title and supporting copy stay readable on light and dark court surfaces", () => {
  for (const dark of [false, true]) {
    for (const fanCourt of [false, true]) {
      const palette = groupMastheadPalette(dark, fanCourt);
      for (const bg of [palette.surface, ...palette.gradient]) {
        for (const fg of [palette.title, palette.label, palette.detail]) {
          const values = [luminance(bg), luminance(fg)].sort((a, b) => b - a);
          assert.ok((values[0] + 0.05) / (values[1] + 0.05) >= 4.5, `${fg} on ${bg}`);
        }
      }
    }
  }
  assert.notEqual(groupMastheadPalette(false, false).surface, groupMastheadPalette(true, false).surface);
  assert.deepEqual(groupMastheadPalette(false, true), groupMastheadPalette(true, true));
});
