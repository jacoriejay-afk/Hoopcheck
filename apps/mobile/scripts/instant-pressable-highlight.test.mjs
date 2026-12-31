import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import React from "react";
import { act, create } from "react-test-renderer";
import ts from "typescript";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../components/InstantPressable.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;

function fixture(reduced = false) {
  const animations = [], haptics = [], cancelled = [];
  const exports = {};
  const stubs = {
    "react-native": {
      StyleSheet: { absoluteFillObject: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } },
      Pressable: ({ children, ...props }) => React.createElement("Pressable", props,
        typeof children === "function" ? children({ pressed: false }) : children),
    },
    "react-native-reanimated": {
      __esModule: true, default: { View: "AnimatedView" },
      cancelAnimation: value => cancelled.push(value),
      useSharedValue: initial => {
        const ref = React.useRef(null);
        if (!ref.current) {
          let current = initial;
          ref.current = { get: () => current, set: value => { current = value; } };
        }
        return ref.current;
      },
      useAnimatedStyle: fn => fn(),
      withTiming: (target, spec) => { animations.push({ kind: "timing", target, spec }); return target; },
      withSpring: (target, spec) => { animations.push({ kind: "spring", target, spec }); return target; },
    },
    "../src/motion/Provider": { useMotionSetting: () => reduced },
    "../src/motion/config": { motion: { pressFeedback: 55, shortFade: 80, easeOut: "ease", spring: {} } },
    "../src/native/haptics": { useHaptics: () => kind => haptics.push(kind) },
  };
  new Function("require", "exports", code)(id => stubs[id] ?? require(id), exports);
  return { Press: exports.InstantPressable, animations, haptics, cancelled };
}

test("highlight is decorative and only a completed press triggers haptics", async () => {
  const { Press, animations, haptics, cancelled } = fixture();
  const events = [];
  let tree;
  await act(async () => { tree = create(React.createElement(Press, {
    feedbackColor: "#ff6600", feedbackRadius: 14, hapticKind: "tab",
    onPressIn: () => events.push("in"), onPressOut: () => events.push("out"),
    onPress: () => events.push("press"),
  }, "Open")); });
  const overlay = tree.root.findAllByType("AnimatedView").find(x => x.props.pointerEvents === "none").props;
  assert.equal(overlay.accessibilityElementsHidden, true);
  assert.equal(overlay.style[1].borderRadius, 14);
  const target = () => tree.root.findByType("Pressable").props;
  await act(async () => target().onPressIn({}));
  assert.deepEqual(haptics, []);
  assert.ok(animations.some(x => x.kind === "timing" && x.target === 1 && x.spec.duration === 55));
  await act(async () => target().onPressOut({}));
  assert.ok(animations.some(x => x.kind === "timing" && x.target === 0 && x.spec.duration === 80));
  await act(async () => target().onPress({}));
  assert.deepEqual(haptics, ["tab"]);
  assert.deepEqual(events, ["in", "out", "press"]);
  await act(async () => tree.unmount());
  assert.ok(cancelled.length > 0);
});

test("reduced motion and disabled controls never animate", async () => {
  for (const disabled of [false, true]) {
    const { Press, animations, haptics } = fixture(true);
    let tree;
    await act(async () => { tree = create(React.createElement(Press, {
      disabled, feedbackColor: "#ff6600", hapticKind: "tab", onPress: () => {},
    }, "Open")); });
    const target = () => tree.root.findByType("Pressable").props;
    await act(async () => target().onPressIn({}));
    await act(async () => target().onPressOut({}));
    if (disabled) await act(async () => target().onPress({}));
    assert.deepEqual(animations, []);
    assert.deepEqual(haptics, []);
    await act(async () => tree.unmount());
  }
});
