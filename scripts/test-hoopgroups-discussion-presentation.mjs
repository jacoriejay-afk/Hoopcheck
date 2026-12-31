import test from "node:test";
import assert from "node:assert/strict";
import { discussionMemberColor } from "../lib/hoopgroups/discussion-presentation.ts";

function luminance(hex) {
  const rgb = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

test("discussion colors are stable and readable with white icons", () => {
  const ids = ["member-a", "member-b", "member-c", "member-d", "member-e", "member-f"];
  const colors = ids.map(discussionMemberColor);
  assert.ok(new Set(colors).size > 1);
  for (const [index, color] of colors.entries()) {
    assert.equal(discussionMemberColor(ids[index]), color);
    assert.match(color, /^#[0-9a-f]{6}$/i);
    assert.ok(1.05 / (luminance(color) + 0.05) >= 4.5, color);
  }
});
