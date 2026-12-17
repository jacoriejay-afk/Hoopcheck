import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("the OS splash pairs the monochrome official mark with the orange identity", () => {
  const app = JSON.parse(readFileSync(new URL("../app.json", import.meta.url), "utf8"));
  const splash = app.expo.plugins.find(plugin => Array.isArray(plugin) && plugin[0] === "expo-splash-screen")?.[1];
  assert.equal(splash?.backgroundColor, "#F54B0B");
  assert.equal(splash?.image, "./assets/hoopcheck-mark-splash.png");
  assert.ok(existsSync(new URL("../" + splash.image.slice(2), import.meta.url)));
  assert.equal(splash.dark?.image ?? splash.image, "./assets/hoopcheck-mark-splash.png");
});
