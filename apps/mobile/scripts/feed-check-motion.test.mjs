import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { act, create } from 'react-test-renderer';
import {shouldConfirmFeedCheck} from '../src/motion/checkFeedback.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url);

test('Check motion requires a scoped server-confirmed pulse, never a refresh or Reduce Motion', async () => {
  let reduced = false;
  let celebrations = 0, countMotions=0;
  let presses = 0, haptics = 0, feedback = 0;
  const exports = {};
  const stub = {
    'react-native': { Pressable: 'Pressable', Text: 'Text' },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    'react-native-reanimated': {
      __esModule: true,
      default: { View: 'AnimatedView' },
      cancelAnimation() {},
      useSharedValue(value) {
        const cell = React.useRef({ value, get() { return this.value; }, set(next) { this.value = next; } });
        return cell.current;
      },
      useAnimatedStyle(effect) { return effect(); },
      withTiming(value) { if (value > 1) celebrations++; else if(value<0) countMotions++; else feedback++; return value; },
      withSpring(value) { return value; },
      withSequence(...values) { return values.at(-1); },
    },
    '../src/motion/checkFeedback': {shouldConfirmFeedCheck},
    '../src/motion/Provider': { useMotionSetting: () => reduced },
    '../src/motion/config': { motion: { spring: { damping: 18 }, pressFeedback: 90 } },
    '../src/native/haptics': { useHaptics: () => value => { assert.equal(value, 'check'); haptics++; } },
    '../src/theme': { useEntryTheme: () => ({
      accent: '#DD752A', muted: '#777777', foreground: '#FFFFFF',
      accentSurface: '#202020', chip: '#333333', radius: { pill: 999 }, spacing: {xs:4,sm:8}, touch: {standard:44}, type: {numbers:{fontVariant:['tabular-nums']}},
    }) },
  };
  const source = readFileSync(new URL('../components/FeedCheckAction.tsx', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, require: id => stub[id] || require(id) });
  const view = (checked, pulseKey, count = 1, disabled = false) =>
    React.createElement(exports.FeedCheckAction, {
      checked, pulseKey, count, disabled, busy: false, onPress: () => { presses++; },
    });
  let tree;
  await act(async () => { tree = create(view(true, 0)); });
  assert.equal(celebrations, 0, 'initial server state never animates');
  await act(async () => tree.update(view(false, 0)));
  await act(async () => tree.update(view(true, 0, 2)));
  assert.equal(celebrations, 0, 'unchecked to checked from a refresh is not a receipt');
  await act(async () => tree.update(view(false, 0)));
  await act(async () => tree.update(view(true, 1, 3)));
  assert.equal(celebrations, 1, 'one confirmed Check receipt pulses once');
  assert.equal(countMotions,1);assert.equal(haptics,0,"server acknowledgment must not add a second haptic");
  assert.match(JSON.stringify(tree.toJSON()),/Checked · 3/,'only the real returned count is rendered');
  await act(async () => tree.update(view(true, 1, 4)));
  assert.equal(celebrations, 1, 'poll updates with the same receipt do not repeat motion');
  await act(async () => tree.update(view(false, 0)));
  assert.equal(celebrations, 1, 'resetting a receipt on account switch stays still');
  reduced = true;
  await act(async () => tree.update(view(true, 1, 5)));
  assert.equal(celebrations, 1, 'Reduce Motion suppresses a new confirmed receipt');
  const button = () => tree.root.findByType('Pressable');
  await act(async () => { button().props.onPressIn(); button().props.onPressOut(); button().props.onPress(); });
  assert.equal(presses,1); assert.equal(haptics,0); assert.equal(feedback,0,'Reduce Motion suppresses press animation');
  reduced = false;
  await act(async () => tree.update(view(true,1,5)));
  await act(async () => { button().props.onPressIn(); button().props.onPressOut(); button().props.onPress(); });
  assert.equal(presses,2); assert.equal(haptics,1); assert.equal(feedback,1,'Immediate press response is independent of the server receipt');
  await act(async () => tree.update(view(true,1,5,true)));
  await act(async () => { button().props.onPressIn(); button().props.onPress(); });
  assert.equal(presses,2); assert.equal(haptics,1); assert.equal(feedback,1,'Disabled controls cannot trigger feedback or mutation');
  assert.equal(countMotions,1,'refresh and reduced motion cannot replay count feedback');
  await act(async () => tree.unmount());
});

test('malformed totals, unchanged pulses, unchecked state and reduced motion stay still',()=>{
 for(const count of [undefined,NaN,Infinity,-1,0,1.1])assert.equal(shouldConfirmFeedCheck(1,2,true,count,false),false);
 assert.equal(shouldConfirmFeedCheck(1,2,false,2,false),false);
 assert.equal(shouldConfirmFeedCheck(1,2,true,2,true),false);
 assert.equal(shouldConfirmFeedCheck(2,2,true,2,false),false);
 assert.equal(shouldConfirmFeedCheck(2,1,true,2,false),false);
 assert.equal(shouldConfirmFeedCheck(1,2,true,2,false),true);
});
