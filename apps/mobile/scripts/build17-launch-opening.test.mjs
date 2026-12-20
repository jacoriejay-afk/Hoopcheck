import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import React from "react";
import { act, create } from "react-test-renderer";
import ts from "typescript";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const compile = path => ts.transpileModule(read(path), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
}).outputText;
const palettes = {};
new Function("exports", compile("../src/native/openingPalette.ts"))(palettes);
const exports = {};
let icon = "Classic", rejectRead = false, reduced = false;
class Keyframe { constructor(frames) { this.frames = frames; } duration(ms) { this.ms = ms; return this; } }
const listeners = new Set();
const stubs = {
  "react": React,
  "react-native": { Image: "Image", View: "View", StyleSheet: { create: value => value, absoluteFillObject: {} }, Platform: { OS: "ios" },
    AppState: { addEventListener: (_, fn) => { listeners.add(fn); return { remove: () => listeners.delete(fn) }; } } },
  "expo": { requireOptionalNativeModule: () => ({ current: async () => { if (rejectRead) throw Error("unavailable"); return icon; } }) },
  "expo-status-bar": { StatusBar: "StatusBar" },
  "react-native-reanimated": { default: { View: "AnimatedView" }, Keyframe, Easing: { out: fn => fn, cubic: x => x } },
  "../src/motion/Provider": { useMotionSetting: () => reduced },
  "../src/native/openingPalette": palettes,
  "../assets/hoopcheck-mark.png": "bundled-mark",
  "../assets/launch-wordmark.png": "bundled-wordmark",
};
new Function("exports", "require", "React", compile("../components/AppOpening.native.tsx"))(exports, name => {
  assert.ok(name in stubs, "Unexpected opening dependency: " + name);
  return stubs[name];
}, React);
const Opening = exports.AppOpening;

test("legacy opening respects icon accents and clears immediately when ready; native launch uses the separate static curtain", async () => {
  const splash = JSON.parse(read("../app.json")).expo.plugins.find(x => Array.isArray(x) && x[0] === "expo-splash-screen")[1];
  const pickerNames = [...read("../components/AlternateIcons.tsx").matchAll(/name: "([A-Za-z]+)", label:/g)].map(m => m[1]);
  assert.deepEqual(Object.keys(palettes.openingPalettes), pickerNames);
  // The compatibility component keeps the icon palette; native launch now uses StartupHomeSkeleton.
  assert.equal(palettes.openingPalettes.Classic.background, "#040404");
  const asphalt = read("../src/native/asphaltPalette.ts").match(/background: "(#[0-9A-F]{6})"/i)?.[1];
  assert.equal(splash.backgroundColor, asphalt);
  assert.doesNotMatch(read("../app/_layout.tsx"), /<AppOpening\b/);
  assert.doesNotMatch(read("../components/AppLock.tsx"), /<AppOpening\b/);
  let tree;
  await act(async () => { tree = create(React.createElement(Opening, { ready: false })); });
  for (const name of pickerNames) {
    icon = name;
    await act(async () => { for (const fn of listeners) fn("active"); });
    const palette = palettes.openingPalettes.Classic;
    const screen = tree.root.findByProps({ testID: "brand-app-opening" });
    const [mark, wordmark] = tree.root.findAllByType("Image");
    assert.equal(screen.props.style[1].backgroundColor, palette.background);
    const effect = tree.root.findByProps({ testID: "brand-opening-effect" });
    assert.equal(effect.props.style[1].borderColor, palettes.openingEffects[name].accent);
    assert.equal(effect.props.entering.ms, 420);
    assert.equal(effect.props.pointerEvents, "none");
    assert.equal(mark.props.source, "bundled-mark");
    assert.equal(mark.props.style[0].width, splash.imageWidth);
    assert.equal(mark.props.resizeMode, splash.resizeMode);
    assert.equal(mark.props.fadeDuration, 0);
    assert.equal(wordmark.props.source, "bundled-wordmark");
    assert.equal(wordmark.props.style[1].tintColor, palette.ink);
    assert.equal(tree.root.findByType("StatusBar").props.style, palette.light ? "dark" : "light");
  }
  for (const invalid of ["unknown", "__proto__"]) {
    icon = invalid;
    await act(async () => { for (const fn of listeners) fn("active"); });
    assert.equal(tree.root.findByProps({ testID: "brand-app-opening" }).props.style[1].backgroundColor, palettes.openingPalettes.Classic.background);
  }
  rejectRead = true;
  await act(async () => { for (const fn of listeners) fn("active"); });
  assert.equal(tree.root.findByProps({ testID: "brand-app-opening" }).props.style[1].backgroundColor, palettes.openingPalettes.Classic.background);
  reduced = true;
  await act(async () => tree.update(React.createElement(Opening, { ready: false })));
  assert.equal(tree.root.findAllByProps({ testID: "brand-opening-effect" }).length, 0);
  assert.ok(tree.root.findAllByType("AnimatedView").every(node => node.props.entering === undefined));
  await act(async () => tree.update(React.createElement(Opening, { ready: true })));
  assert.equal(tree.toJSON(), null);
  assert.equal(listeners.size, 0);
  await act(async () => tree.unmount());
});
