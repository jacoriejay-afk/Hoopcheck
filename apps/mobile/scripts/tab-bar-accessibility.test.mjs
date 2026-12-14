import {courtChrome,courtChromeOpacity} from "../src/native/courtChrome.ts";
import {nativeNavigationText} from "../src/native/navigationCopy.ts";
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { glassMaterial } from "../src/native/glassPreference.ts";
import { observeReducedTransparency } from '../src/native/reducedTransparency.ts';
import { act, create } from 'react-test-renderer';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../components/TabBar.tsx', import.meta.url), 'utf8');
const glassSource = readFileSync(new URL('../components/GlassSurface.tsx', import.meta.url), 'utf8');

async function render(accountType, path, platform = "ios") {
  const navigations = [];
  const exports = {};
  const stubs = {
    '../src/native/NativeLanguageProvider': {useNativeLanguage:()=>({language:'en'})},
    '../src/native/navigationCopy': {nativeNavigationText},
    'expo-blur': { BlurView: 'BlurView' },
    'expo-linear-gradient': { LinearGradient: 'LinearGradient' },
    'expo-glass-effect': { GlassView: 'GlassView', isGlassEffectAPIAvailable: () => false, isLiquidGlassAvailable: () => false },
    'react-native': { Platform: { OS: platform }, StyleSheet: { absoluteFill: {}, hairlineWidth: 1, flatten: style => Array.isArray(style) ? Object.assign({}, ...style.filter(Boolean)) : style }, AccessibilityInfo: { isReduceTransparencyEnabled: platform === "ios" ? async () => true : undefined, addEventListener: () => ({ remove() {} }) }, Keyboard: { addListener: () => ({ remove() {} }) }, Pressable: ({ children, ...props }) => React.createElement('Pressable', props, typeof children === 'function' ? children({ pressed: false }) : children), Text: 'Text', View: 'View' },
    'react-native-gesture-handler': {
      GestureDetector: 'GestureDetector',
      Gesture: { Pan: () => {
        const gesture = {};
        for (const option of ['enabled', 'activeOffsetX', 'failOffsetY', 'runOnJS', 'onEnd']) {
          gesture[option] = value => { gesture[option + 'Value'] = value; return gesture; };
        }
        return gesture;
      } },
    },
    'expo-router': { usePathname: () => path, useRouter: () => ({ navigate: route => navigations.push(route) }) },
    './ArenaIcon': { ArenaIcon: 'ArenaIcon' },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    '../src/native/reducedTransparency': { observeReducedTransparency },
    '../src/native/glassPreference': { glassMaterial },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ left: 0, right: 0, bottom: 0 }) },
    'react-native-reanimated': {
      __esModule: true, default: { View: 'AnimatedView' },
      useAnimatedStyle: fn => fn(), useSharedValue: value => React.useRef({value,get(){return this.value;},set(next){this.value=next;}}).current,
      cubicBezier: () => x => x, Easing: {out: fn=>fn,cubic: value=>value},
      cancelAnimation: () => {}, withSpring: value => value, withTiming: value => value, withSequence: (...values) => values[values.length - 1],
    },
    '../src/native/courtChrome': {courtChrome,courtChromeOpacity},
    '../src/motion/Provider': { useMotionSetting: () => true },
    '../src/motion/config': { motion: { shortFade: 0, spring: {} } },
    '../src/native/haptics': { useHaptics: () => () => {} },
    '../src/theme': { useEntryTheme: () => ({ courtside: { navigation: { radius: 24, height: 56, iconSize: 24, safeBottom: 9, tabHeight: 52, indicatorHeight: 2, horizontalInset: 9, tabPadding: 5, tabGap: 2 } }, spacing: {lg:16,xs:4}, radius: {control:10}, glass: {navigationRadius:24,blurIntensity:55,material:"system"}, navigationShadow: {shadowOpacity:.09}, surface: '#fff', background: '#fff', border: '#ddd', muted: '#333', foreground: '#000', accent: '#f60', accentSurface: '#fee', glassFill: 'rgba(255,255,255,.6)', glassBorder: '#eee', dark: false, type: { ui: { fontFamily: 'System' }, navigationLabel: {fontSize:11,lineHeight:15} } }) },
    '../src/native/useNativeAccount': { useNativeAccount: () => ({ account: accountType ? { user: { accountType } } : null }) },
  };
  const compile = input => ts.transpileModule(input, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const load = (input, output) => vm.runInNewContext(compile(input), { exports:output, require: id => Object.hasOwn(stubs, id) ? stubs[id] : require(id) });
  const glassExports = {}; load(glassSource,glassExports); stubs['./GlassSurface']=glassExports;
  load(source,exports);
  let tree;
  await act(async () => { tree = create(React.createElement(exports.TabBar)); });
  return { tree, navigations };
}

test('tab accessible names match visible labels for fans, other accounts and loading state', async () => {
  for (const accountType of ['fan', 'player', 'coach', null]) {
    const { tree, navigations } = await render(accountType, '/dashboard');
    try {
      assert.equal(tree.root.findAllByProps({ accessibilityRole: 'tablist' }).length, 1);
      const tabs = tree.root.findAllByType('Pressable');
      assert.equal(tabs.length, 5);
      for (const tab of tabs) {
        assert.equal(tab.props.accessibilityRole, 'tab');
        assert.equal(tab.props.accessibilityLabel, tab.findByType('Text').props.children);
        if (['Home', 'Search'].includes(tab.props.accessibilityLabel)) {
          const icon = tab.findByType('Ionicons');
          const glyph = tab.props.accessibilityLabel.toLowerCase();
          assert.equal(icon.props.size, 22);
          assert.equal(icon.props.name, tab.props.accessibilityState.selected ? glyph : glyph + '-outline');
          assert.equal(icon.props.color, tab.props.accessibilityState.selected ? courtChrome.ink : courtChrome.quiet);
        } else {
          const icon = tab.findByType('ArenaIcon');
          assert.equal(icon.props.active, tab.props.accessibilityState.selected);
          assert.equal(icon.props.size, 24);
        }
      }
      const feed = tree.root.findByProps({ testID: 'tab-hoopfeed' });
      assert.equal(feed.props.accessibilityLabel, 'HoopFeed');
      assert.equal(feed.props.accessibilityState.selected, false);
      assert.equal(feed.props["aria-selected"], false);
      await act(async () => { feed.props.onPress(); });
      assert.deepEqual(navigations, ['/feed']);
    } finally { await act(async () => tree.unmount()); }
  }
});

test('fan feed tab retains selected semantics on feed and fan-feed routes', async () => {
  for (const path of ['/feed', '/fan-feed']) {
    const { tree } = await render('fan', path);
    try {
      const feed = tree.root.findByProps({ testID: 'tab-hoopfeed' });
      assert.equal(feed.props.accessibilityLabel, 'HoopFeed');
      assert.equal(feed.props.accessibilityState.selected, true);
      assert.equal(feed.props["aria-selected"], true);
      assert.equal(feed.findByType('ArenaIcon').props.name, 'feed');
      assert.equal(feed.findByType('ArenaIcon').props.active, true);
      assert.equal(tree.root.findAllByType('Pressable').filter(tab => tab.props.accessibilityState.selected).length, 1);
    } finally { await act(async () => tree.unmount()); }
  }
});

test('web navigation does not call iOS-only transparency APIs', async () => {
  const { tree } = await render('player', '/dashboard', 'web');
  try { assert.equal(tree.root.findAllByType('Pressable').length, 5); }
  finally { await act(async () => tree.unmount()); }
});

test("horizontal slide navigates one tab while vertical scrolling does not capture", async () => {
  const {tree,navigations}=await render("player","/dashboard");
  try {
    await act(async()=>tree.root.findByProps({testID:"native-tab-bar-content"}).props.onLayout({nativeEvent:{layout:{width:350}}}));
    const { gesture } = tree.root.findByType("GestureDetector").props;
    assert.equal(gesture.enabledValue, true);
    assert.deepEqual([...gesture.activeOffsetXValue], [-12, 12]);
    assert.deepEqual([...gesture.failOffsetYValue], [-10, 10]);
    await act(async () => gesture.onEndValue({ translationX: 70 }, false));
    assert.deepEqual(navigations, []);
    await act(async () => gesture.onEndValue({ translationX: 70 }, true));
    assert.deepEqual(navigations, ["/feed"]);
  } finally {await act(async()=>tree.unmount());}
});

test("directory lists, scrolling input and account routes reserve navigation space while other primary tabs float", async () => {
  for (const path of ["/dashboard", "/feed", "/search", "/notifications", "/account", "/teams", "/coaches", "/leagues", "/womens", "/players", "/teams/example", "/players/example", "/womens/leagues/example", "/teams/example/review", "/womens/leagues"]) {
    const { tree } = await render("player", path);
    try {
      const style = tree.root.findByProps({testID:"native-tab-bar"}).props.style;
      if (["/dashboard", "/feed", "/notifications", "/account", "/teams/example/review", "/womens/leagues", "/players", "/teams", "/coaches", "/leagues", "/womens"].includes(path)) assert.notEqual(style.position, "absolute");
      else {
        assert.equal(style.position, "absolute");
        assert.equal(style.bottom, 0);
        assert.equal(style.left, 0);
        assert.equal(style.right, 0);
      }
    } finally { await act(async () => tree.unmount()); }
  }
});


test("directory screens retain Search selection and safe bottom clearance", async () => {
  for (const path of ["/teams", "/coaches", "/leagues", "/womens", "/players", "/teams/example", "/womens/leagues/example"]) {
    const { tree } = await render("player", path);
    try {
      assert.equal(tree.root.findByProps({testID:"tab-search"}).props.accessibilityState.selected, true);
      assert.equal(tree.root.findAllByType("Pressable").filter(tab => tab.props.accessibilityState.selected).length, 1);
    } finally { await act(async () => tree.unmount()); }
  }
  for (const file of ["../components/TeamDirectoryScreen.tsx", "../app/coaches.tsx", "../components/LeagueDirectoryScreen.tsx", "../app/players.tsx"]) {
    const screen = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(screen, /edges=\{\["left", "right", "bottom"\]\}/);
    assert.match(screen, /paddingBottom:\s*12/);
    assert.match(screen, /ListHeaderComponent=\{<>/);
    assert.match(screen, /contentContainerStyle=\{styles\.list\}/);
  }
});


test("related screens expose one correct active tab", async () => {
  for (const [path, label] of [["/reels","hoopfeed"],["/hoopgroups","hoopfeed"],["/team-hub/groups/team","hoopfeed"],["/feed-welcome","hoopfeed"],["/fan-live","home"],["/messages","alerts"],["/settings","account"],["/membership","account"],["/connections","account"],["/about","account"]]) {
    const { tree } = await render("player", path);
    try {
      assert.equal(tree.root.findByProps({testID: "tab-" + label}).props.accessibilityState.selected, true);
      assert.equal(tree.root.findAllByType("Pressable").filter(tab => tab.props.accessibilityState.selected).length, 1);
    } finally { await act(async () => tree.unmount()); }
  }
});
