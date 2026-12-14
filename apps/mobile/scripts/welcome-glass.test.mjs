import assert from "node:assert/strict";
import { test } from "node:test";
import { welcomeGlass } from "../src/native/welcomeGlass.ts";

test("the guest glass reveals the background without losing headline contrast", () => {
  const luminance = rgb => rgb.reduce((sum, channel, i) => {
    const value = channel / 255;
    return sum + [.2126, .7152, .0722][i] *
      (value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  }, 0);
  assert.equal(welcomeGlass.ink, "#FFFFFF");
  for (const color of welcomeGlass.scrim) {
    const [r, g, b, alpha] = color.slice(5, -1).split(",").map(Number);
    assert.ok(alpha < .75, "The background must remain visible behind the pane");
    const brightestBackground = [r, g, b].map(v => v * alpha + 255 * (1 - alpha));
    assert.ok(1.05 / (luminance(brightestBackground) + .05) >= 4.5,
      "White text must be readable even over an all-white backdrop");
  }
});
