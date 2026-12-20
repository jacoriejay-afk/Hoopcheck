import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("the native splash keeps Android’s platform icon and shows the stacked brand lockup on iOS", () => {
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
  assert.equal(splash.ios?.image, "./assets/hoopcheck-startup-lockup.png");
  assert.equal(splash.ios?.imageWidth, 192);
  for (const file of [splash.ios.image, "./assets/hoopcheck-startup-lockup-light.png"]) {
    const png = readFileSync(new URL("../" + file.slice(2), import.meta.url));
    assert.equal(png.readUInt32BE(16), 900);
    assert.equal(png.readUInt32BE(20), 840);
  }
});
