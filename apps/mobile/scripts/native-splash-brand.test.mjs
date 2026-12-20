import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("the OS splash pairs the existing bright brand mark with the standard Asphalt background", () => {
  const app = JSON.parse(readFileSync(new URL("../app.json", import.meta.url), "utf8"));
  const splash = app.expo.plugins.find(plugin => Array.isArray(plugin) && plugin[0] === "expo-splash-screen")?.[1];
  const asphalt = readFileSync(new URL("../src/native/asphaltPalette.ts", import.meta.url), "utf8").match(/background: "(#[0-9A-F]{6})"/i)?.[1];
  assert.ok(asphalt);
  assert.equal(splash?.backgroundColor, asphalt);
  assert.equal(splash?.imageWidth, 120);
  assert.equal(splash?.resizeMode, "contain");
  assert.equal(splash?.image, "./assets/hoopcheck-mark.png");
  assert.ok(existsSync(new URL("../" + splash.image.slice(2), import.meta.url)));
  assert.equal(splash.dark?.image ?? splash.image, "./assets/hoopcheck-mark.png");
});
