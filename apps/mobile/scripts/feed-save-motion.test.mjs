import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import { act, create } from "react-test-renderer";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url);
test("Save feedback is immediate, preference-aware and does not duplicate the parent mutation", async () => {
  let reduced = false, presses = 0, haptics = 0, timings = 0;
  const exports = {};
  const stub = {
    "react-native": { Pressable: "Pressable" },
    "react-native-reanimated": {
      __esModule: true, default: { View: "AnimatedView" },
      cancelAnimation() {},
      useSharedValue(value) { const cell = React.useRef(null); if (!cell.current) cell.current = { get: () => value, set: () => {} }; return cell.current; },
      useAnimatedStyle(fn) { return fn(); },
      withSpring(value) { return value; },
      withTiming(value) { timings++; return value; }
    },
    "../src/motion/Provider": { useMotionSetting: () => reduced },
    "../src/motion/config": { motion: { pressFeedback: 90, spring: {} } },
    "../src/native/haptics": { useHaptics: () => feedback => { assert.equal(feedback, "save"); haptics++; } }
  };
  const source = readFileSync(new URL("../components/FeedSaveAction.tsx", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: {module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX} }).outputText;
  vm.runInNewContext(code, {exports, require: id => stub[id] || require(id)});
  const view = disabled => React.createElement(exports.FeedSaveAction, {disabled,onPress: () => { presses++; },accessibilityRole:"button"}, React.createElement("Text",null,"Save"));
  let tree;
  await act(async () => { tree = create(view(false)); });
  const button = () => tree.root.findByType("Pressable");
  const tap = () => act(async () => { button().props.onPressIn(); button().props.onPressOut(); button().props.onPress({}); });
  try {
    await tap(); assert.equal(timings,1); assert.equal(presses,1); assert.equal(haptics,1);
    reduced = true; await act(async () => tree.update(view(false)));
    await tap(); assert.equal(timings,1); assert.equal(presses,2); assert.equal(haptics,2);
    reduced = false; await act(async () => tree.update(view(true)));
    await tap(); assert.equal(timings,1); assert.equal(presses,2); assert.equal(haptics,2);
  } finally { await act(async () => tree.unmount()); }
});
