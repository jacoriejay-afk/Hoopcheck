import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import React from "react";
import { act, create } from "react-test-renderer";
import ts from "typescript";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url);
const code = ts.transpileModule(readFileSync(new URL("../components/AppOpening.native.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function load(reduced = false, supportsIdle = true) {
  const exports = {};
  const state = { playback: 0, idle: null, frame: null, deadline: null, listener: null, status: null };
  const fade = { duration: () => fade, easing: () => fade, reduceMotion: () => fade };
  const stubs = {
    "react-native": {
      AppState: { currentState: "active", addEventListener: (_, callback) => {
        state.listener = callback;
        return { remove: () => { state.listener = null; } };
      } },
      Image: "Image", View: "View",
      StyleSheet: { create: value => value, absoluteFill: {}, absoluteFillObject: {} },
      useWindowDimensions: () => ({ width: 390, height: 844 }),
    },
    "expo-status-bar": { StatusBar: "StatusBar" },
    "expo-video": { VideoView: "VideoView", useVideoPlayer: (_, configure) => {
      const player = {
        play: () => { state.playback++; },
        addListener: (event, callback) => {
          assert.equal(event, "statusChange");
          state.status = callback;
          return { remove: () => { state.status = null; } };
        },
      };
      configure(player);
      assert.equal(player.muted, true);
      return player;
    } },
    "react-native-reanimated": { default: { View: "AnimatedView" }, FadeInDown: fade, FadeOut: fade, ReduceMotion: { System: "system" } },
    "../src/motion/Provider": { useMotionSetting: () => reduced },
    "../src/motion/config": { motion: { fade: 160, easeOut: () => {} } },
    "../assets/launch-wordmark.png": 3, "../assets/launch-globe.webp": 1, "../assets/launch-globe.mp4": 2,
    "./BrandLockup": { BrandLockup: "BrandLockup" },
  };
  new Function("require", "exports", "requestAnimationFrame", "cancelAnimationFrame", "setTimeout", "clearTimeout", "requestIdleCallback", "cancelIdleCallback", code)(
    id => stubs[id] ?? require(id), exports,
    callback => { state.frame = callback; }, () => { state.frame = null; },
    callback => { state.deadline = callback; }, () => { state.deadline = null; },
    supportsIdle ? callback => { state.idle = callback; } : undefined, () => { state.idle = null; },
  );
  return { state, Opening: exports.AppOpening };
}

test("readiness removes the visual immediately even before a video frame", async () => {
  const { state, Opening } = load();
  let tree;
  await act(async () => { tree = create(React.createElement(Opening, { ready: false })); });
  try {
    const overlay = tree.root.findByProps({ testID: "brand-cold-open" });
    assert.equal(tree.root.findByProps({ source: 3 }).props.resizeMode, "contain");
    assert.equal(overlay.props.pointerEvents, "none");
    assert.equal(overlay.props.accessibilityElementsHidden, true);
    assert.equal(tree.root.findByProps({ source: 1 }).props.source, 1);
    assert.equal(state.idle, null);
    assert.equal(state.playback, 0);
    await act(async () => tree.root.findByProps({ source: 1 }).props.onLoadEnd());
    const scheduled = state.idle;
    assert.equal(typeof scheduled, "function");
    await act(async () => { tree.update(React.createElement(Opening, { ready: true })); });
    assert.equal(tree.toJSON(), null);
    assert.equal(state.playback, 0);
    await act(async () => scheduled());
    assert.equal(state.playback, 0);
    assert.equal(state.idle, null);
    assert.equal(state.frame, null);
    assert.equal(state.deadline, null);
  } finally { await act(async () => tree.unmount()); }
});

test("background cancels a playing intro and motion reduction skips it", async () => {
  for (const reduced of [false, true]) {
    const { state, Opening } = load(reduced);
    let tree;
    await act(async () => { tree = create(React.createElement(Opening, { ready: false })); });
    try {
      if (!reduced) {
        await act(async () => tree.root.findByProps({ source: 1 }).props.onLoadEnd());
        await act(async () => state.idle());
        assert.equal(state.playback, 1);
        assert.equal(tree.root.findByType("VideoView").props.nativeControls, false);
        await act(async () => state.listener("background"));
      }
      assert.equal(tree.toJSON(), null);
      assert.equal(state.listener, null);
      assert.equal(state.status, null);
      assert.equal(state.deadline, null);
      assert.equal(state.playback, reduced ? 0 : 1);
    } finally { await act(async () => tree.unmount()); }
  }
});

test("a failed idle video releases the player and keeps the existing poster", async () => {
  const { state, Opening } = load();
  let tree;
  await act(async () => { tree = create(React.createElement(Opening, { ready: false })); });
  try {
    assert.equal(state.frame, null);
    await act(async () => tree.root.findByProps({ source: 1 }).props.onLoadEnd());
    await act(async () => state.idle());
    assert.equal(state.playback, 1);
    await act(async () => state.status({ status: "error" }));
    assert.equal(state.status, null);
    assert.equal(tree.root.findAllByType("VideoView").length, 0);
    assert.equal(tree.root.findByProps({ source: 1 }).props.source, 1);
  } finally { await act(async () => tree.unmount()); }
});

test("runtime without cancellable idle callbacks keeps a static poster", async () => {
  const { state, Opening } = load(false, false);
  let tree;
  await act(async () => { tree = create(React.createElement(Opening, { ready: false })); });
  try {
    await act(async () => tree.root.findByProps({ source: 1 }).props.onLoadEnd());
    assert.equal(state.frame, null);
    assert.equal(state.idle, null);
    assert.equal(state.playback, 0);
    assert.equal(tree.root.findByProps({ source: 3 }).props.source, 3);
  } finally { await act(async () => tree.unmount()); }
});
