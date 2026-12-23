import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../components/Sheet.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;

// Exercise the shared component's dismissal policy without substituting a fake
// animation for the SDK54 library's native gesture/scroll implementation.
function renderSheet({ reduced = false, os = "android" } = {}) {
  const calls = { present: 0, dismiss: 0, closed: 0, back: null, removed: 0, feedback: [] };
  const handle = { present: () => calls.present++, dismiss: () => calls.dismiss++ };
  const state = [];
  let index;
  let layoutEffects;
  let effects;
  const ctx = { exports: {}, require: name => {
    if (name === "react") return {
      useRef: initial => {
        const i = index++;
        if (state[i] === undefined) state[i] = { current: i === 0 ? handle : initial };
        return state[i];
      },
      useCallback: (fn, deps) => {
        const i = index++;
        if (!state[i] || deps.some((value, j) => !Object.is(value, state[i].deps[j]))) state[i] = { fn, deps };
        return state[i].fn;
      },
      useImperativeHandle: (ref, init, deps) => layoutEffects.push([index++, () => {
        if (!ref) return;
        ref.current = init();
        return () => { ref.current = null; };
      }, [ref, ...deps]]),
      useEffect: (fn, deps) => effects.push([index++, fn, deps]),
      useLayoutEffect: (fn, deps) => layoutEffects.push([index++, fn, deps]),
      useState: initial => [initial, () => {}],
    };
    if (name === "react/jsx-runtime") return { Fragment: "Fragment", jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
    if (name === "react-native") return { Platform: { OS: os }, BackHandler: { addEventListener: (kind, cb) => {
      assert.equal(kind, "hardwareBackPress");
      calls.back = cb;
      return { remove: () => { calls.removed++; calls.back = null; } };
    } }, Text: "Text", View: "View", Pressable: "Pressable" };
    if (name === "react-native-reanimated") return { ReduceMotion: { Always: "always", System: "system" } };
    if (name === "@gorhom/bottom-sheet") return { BottomSheetModal: "Modal", BottomSheetBackdrop: "Backdrop", BottomSheetScrollView: "ScrollView" };
    if (name === "react-native-safe-area-context") return { useSafeAreaInsets: () => ({ bottom: 16 }) };
    if (name === "../src/motion/Provider") return { useMotionSetting: () => reduced };
    if (name === "../src/native/haptics") return {useHaptics:()=>kind=>calls.feedback.push(kind)};
    if (name === "./BrandHeading") return {BrandHeading:"BrandHeading"};
    if (name === "../src/theme") return { useEntryTheme: () => ({ dark: true, glass: { material: "solid",navigationRadius:24 }, radius: {hero:17}, spacing: {}, touch: {}, type: {} }) };
    if (name === "../src/motion/config") return { motion: { spring: { damping: 22, stiffness: 260, mass: 0.8 } } };
    if (name === "../src/native/reducedTransparency" || name === "expo-blur") return {};
    throw new Error(name);
  } };
  runInNewContext(compiled, ctx);
  const close = () => calls.closed++;
  const scope = { calls, render: (props = {}) => {
    index = 0;
    layoutEffects = [];
    effects = [];
    const tree = ctx.exports.Sheet({ open: true, title: "Sheet", onClose: close, ...props });
    for (const [i, fn, deps] of [...layoutEffects, ...effects]) {
      if (state[i]?.deps.length === deps.length && deps.every((v, j) => Object.is(v, state[i].deps[j]))) continue;
      state[i]?.cleanup?.();
      state[i] = { deps, cleanup: fn() };
    }
    const body = tree.props.children.props.children;
    return { modal: tree.props, body: body.props, close: body.props.children.at(-1).props, backdrop: tree.props.backdropComponent({}).props.children.props };
  } };
  return scope;
}

test("standard motion uses SDK snap/dismiss with vertical handle only and an independent scroll body", () => {
  const { calls, render } = renderSheet();
  const { modal, body, backdrop } = render();
  assert.equal(calls.present, 1);
  assert.equal(modal.enablePanDownToClose, true);
  assert.equal(modal.enableHandlePanningGesture, true);
  assert.equal(modal.enableContentPanningGesture, false);
  assert.deepEqual(Array.from(modal.activeOffsetY), [-8, 8]);
  assert.deepEqual(Array.from(modal.failOffsetX), [-18, 18]);
  assert.ok(modal.animationConfigs.stiffness > 0);
  assert.equal(modal.overrideReduceMotion, "system");
  assert.equal(body.accessibilityViewIsModal, true);
  assert.equal(backdrop.pressBehavior, "close");
  assert.equal(calls.back(), true);
  assert.equal(calls.dismiss, 1);
  modal.onDismiss();
  assert.equal(calls.closed, 1);
});

test("a sheet locked during an operation blocks user-close paths and recovers an in-flight dismissal", () => {
  const { calls, render } = renderSheet();
  const first = render();
  const { modal, body, close, backdrop } = render({ dismissible: false });
  assert.equal(modal.enablePanDownToClose, false);
  assert.equal(modal.enableHandlePanningGesture, false);
  assert.equal(backdrop.pressBehavior, "none");
  assert.equal(close.accessibilityState.disabled, true);
  first.close.onPress(); // A stale callback must still honor the latest lock.
  body.onAccessibilityEscape();
  assert.equal(calls.back(), true);
  assert.equal(calls.dismiss, 0);
  assert.deepEqual(calls.feedback,[]);
  modal.onDismiss();
  assert.equal(calls.present, 2);
  assert.equal(calls.closed, 0);
});

test("reduced motion disables translation and preserves explicit closing and controlled teardown", () => {
  const { calls, render } = renderSheet({ reduced: true, os: "web" });
  const { modal, close, backdrop } = render();
  assert.equal(modal.enableHandlePanningGesture, false);
  assert.equal(modal.enablePanDownToClose, false);
  assert.equal(modal.animateOnMount, false);
  assert.equal(modal.overrideReduceMotion, "always");
  assert.equal(backdrop.pressBehavior, "close");
  close.onPress();
  assert.equal(calls.dismiss, 1);
  render({ open: false });
  assert.equal(calls.dismiss, 2);
  modal.onDismiss();
  assert.equal(calls.closed, 0);
});

test("iOS sheet corners and finite spring use theme; close tap haptic is single and title delegates script fallback",()=>{
 const {calls,render}=renderSheet({os:"ios"});const {modal,body,close}=render({title:"الإعدادات"});
 assert.equal(modal.backgroundStyle.borderTopLeftRadius,24);assert.equal(modal.backgroundStyle.borderTopRightRadius,24);assert.equal(modal.backgroundStyle.borderCurve,"continuous");
 assert.equal(modal.animationConfigs.overshootClamping,true);
 assert.equal(body.children[0].type,"BrandHeading");assert.equal(body.children[0].props.accessibilityRole,"header");assert.equal(body.children[0].props.children,"الإعدادات");
 close.onPress();close.onPress();assert.equal(calls.dismiss,1);assert.deepEqual(calls.feedback,["tab"]);modal.onDismiss();assert.equal(calls.closed,1);
});
