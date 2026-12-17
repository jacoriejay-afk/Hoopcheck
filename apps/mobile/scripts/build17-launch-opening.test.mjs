import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import React from "react";
import { act, create } from "react-test-renderer";
import ts from "typescript";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const code = ts.transpileModule(read("../components/AppOpening.native.tsx"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
}).outputText;

const exports = {};
const stubs = {
  "react-native": { Image: "Image", View: "View", StyleSheet: { create: value => value, absoluteFillObject: {} } },
  "expo-status-bar": { StatusBar: "StatusBar" },
  "../assets/hoopcheck-mark-splash.png": "bundled-mark",
  "../assets/launch-wordmark.png": "bundled-wordmark",
};
new Function("exports", "require", "React", code)(exports, name => {
  assert.ok(name in stubs, "Opening must not depend on optional playback or animation: " + name);
  return stubs[name];
}, React);
const Opening = exports.AppOpening;

test("startup and resume render the native splash artwork and clear immediately on readiness", async () => {
  const splash = JSON.parse(read("../app.json")).expo.plugins.find(x => Array.isArray(x) && x[0] === "expo-splash-screen")[1];
  let tree;
  await act(async () => { tree = create(React.createElement(Opening, { ready: false })); });
  for (let cycle = 0; cycle < 2; cycle++) {
    const screen = tree.root.findByProps({ testID: "brand-app-opening" });
    const [mark, wordmark] = tree.root.findAllByType("Image");
    assert.equal(wordmark.props.source, "bundled-wordmark");
    assert.equal(wordmark.props.fadeDuration, 0);
    assert.equal(wordmark.props.style.tintColor, "#FFFFFF");
    assert.equal(screen.props.style.backgroundColor, splash.backgroundColor);
    assert.equal(mark.props.source, "bundled-mark");
    assert.equal(mark.props.style.width, splash.imageWidth);
    assert.equal(mark.props.resizeMode, splash.resizeMode);
    assert.equal(mark.props.fadeDuration, 0);
    await act(async () => tree.update(React.createElement(Opening, { ready: true })));
    assert.equal(tree.toJSON(), null);
    await act(async () => tree.update(React.createElement(Opening, { ready: false })));
  }
  await act(async () => tree.unmount());
});
