import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import React from "react";
import { act, create } from "react-test-renderer";
import ts from "typescript";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const req = createRequire(import.meta.url);
const source = readFileSync(new URL("../components/CourtCardPress.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;

function fixture({ reduced = false, platform = "ios" } = {}) {
  const ink = "#abcdef";
  const feedback = [], animations = [], cancellations=[];
  const exports = {};
  const stubs = {
    "react-native": {
      Platform: { OS: platform }, StyleSheet: { flatten: value => Array.isArray(value) ? Object.assign({}, ...value.filter(Boolean)) : value, absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } },
      Pressable: ({ children, fakePressed, style, ...props }) => {
        const state = { pressed: Boolean(fakePressed) };
        return React.createElement("Pressable", { ...props, style: typeof style === "function" ? style(state) : style }, children(state));
      },
    },
    "react-native-reanimated": {
      __esModule: true, default: { View: "AnimatedLayer" }, cubicBezier: (...points) => points,
      cancelAnimation: value => cancellations.push(value),
      useSharedValue: initial => {
        const current = React.useRef(initial);
        return { get: () => current.current, set: next => { current.current = next; } };
      },
      useAnimatedStyle: fn => fn(),
      withTiming: (target, spec) => { animations.push({ kind: "timing", target, spec }); return target; },
      withSpring: (target, spec) => { animations.push({ kind: "spring", target, spec }); return target; },
    },
    "../src/motion/config": { motion: { pressFeedback: 90, spring: { damping: 22, stiffness: 260, mass: .8 } } },
    "../src/motion/Provider": { useMotionSetting: () => reduced },
    "../src/native/haptics": { useHaptics: () => result => feedback.push(result) },
    "../src/theme": { useEntryTheme: () => ({ accentText: ink }) },
  };
  new Function("require", "exports", code)(id => stubs[id] ?? req(id), exports);
  return { Card: exports.CourtCardPress, feedback, animations, cancellations };
}

test("card overlay uses the shared duration without affecting the single touch target", async () => {
  const { Card, feedback, animations, cancellations } = fixture();
  const events = [];
  const previews = [];
  const props = { accessibilityRole: "link", accessibilityLabel: "Fixture team", feedbackRadius: 12, onPress: ev => events.push(ev), onLongPress: ev => previews.push(ev), style: { minHeight: 48, flexDirection: "row", paddingVertical: 3 } };
  let tree;
  await act(async () => { tree = create(React.createElement(Card, props, "Team")); });
  assert.equal(tree.root.findByType("Pressable").props.accessibilityLabel, "Fixture team");
  assert.equal(tree.root.findByType("Pressable").props.style.minHeight, 48);
  const overlay = () => tree.root.findAllByType("AnimatedLayer").find(view => view.props.pointerEvents === "none").props;
  const visual = () => tree.root.findAllByType("AnimatedLayer").find(view => !view.props.pointerEvents).props;
  assert.equal(overlay().style[1].opacity, 0);
  assert.equal(tree.root.findByType("Pressable").props.style.paddingVertical, undefined);
  assert.equal(visual().style[1].paddingVertical, 3);
  assert.equal(visual().style[1].flexDirection, "row");
  assert.equal(tree.root.findByType("Pressable").props.style.transform, undefined);
  await act(async () => tree.update(React.createElement(Card, { ...props, fakePressed: true }, "Team")));
  const layer = overlay();
  assert.equal(layer.pointerEvents, "none");
  assert.equal(layer.accessibilityElementsHidden, true);
  assert.equal(layer.style[0].position, "absolute");
  assert.equal(layer.style[1].borderRadius, 12);
  assert.equal(layer.style[1].opacity,.10);
  assert.equal(layer.style[1].borderCurve,"continuous");
  assert.equal(layer.style[2].transitionProperty, "opacity");
  assert.equal(layer.style[2].transitionDuration, "90ms");
  assert.deepEqual(feedback, [], "a press-in does not send haptics");
  const evt = { nativeEvent: { property: "original" } };
  await act(async () => tree.root.findByType("Pressable").props.onPressIn(evt));
  assert.equal(animations[0].kind, "timing");
  assert.equal(animations[0].target, .98);
  await act(async () => tree.root.findByType("Pressable").props.onPressOut(evt));
  assert.equal(animations[1].kind, "spring");
  assert.equal(animations[1].target, 1);
  await act(async () => tree.root.findByType("Pressable").props.onLongPress(evt));
  assert.deepEqual(previews, [evt]);
  assert.deepEqual(feedback, []);
  await act(async () => tree.root.findByType("Pressable").props.onPress(evt));
  assert.deepEqual(feedback, ["tab"]);
  assert.deepEqual(events, [evt]);
  const cancellationsBeforeUnmount=cancellations.length;
  await act(async () => tree.unmount());
  assert.ok(cancellations.length>cancellationsBeforeUnmount,"recycled/unmounted cards release their finite animation");
});

test("reduced motion keeps immediate feedback; web and disabled presses do not vibrate", async () => {
  for (const [platform, disabled] of [["web", false], ["ios", true]]) {
    const { Card, feedback, animations } = fixture({ reduced: true, platform });
    const events = [];
    let tree;
    await act(async () => { tree = create(React.createElement(Card, { fakePressed: true, disabled, onPress: e => events.push(e) }, "Team")); });
    const layers = tree.root.findAllByType("AnimatedLayer");
    const layer = layers.find(view => view.props.pointerEvents === "none").props.style;
    if (platform === "web") assert.equal(layers.length, 1);
    assert.equal(layer[2], undefined);
    assert.equal(layer[1].opacity > 0, !disabled);
    await act(async () => tree.root.findByType("Pressable").props.onPressIn({}));
    await act(async () => tree.root.findByType("Pressable").props.onPressOut({}));
    await act(async () => tree.root.findByType("Pressable").props.onPress({}));
    assert.deepEqual(animations, []);
    assert.deepEqual(feedback, []);
    assert.equal(events.length, disabled ? 0 : 1);
    await act(async () => tree.unmount());
  }
});
