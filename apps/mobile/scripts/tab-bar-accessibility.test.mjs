import {courtChrome,courtChromeOpacity} from "../src/native/courtChrome.ts";
import {messagingCopy} from "../../../lib/mobile-copy/messaging-copy.ts";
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

async function render(accountType, path, platform = "ios", unread = 0) {
  const navigations = [];
  const exports = {};
  const stubs = {
    '../src/native/NativeLanguageProvider': {useNativeLanguage:()=>({language:'en'})},
    '../src/native/navigationCopy': {nativeNavigationText},
    '../src/native/courtChrome': {courtChrome,courtChromeOpacity},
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
    'expo-router': { usePathname: () => path, useRouter: () => ({ navigate: route => navigations.push(route), setParams: params => navigations.push(params) }) },
    './ArenaIcon': { ArenaIcon: 'ArenaIcon' },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    '../src/native/reducedTransparency': { observeReducedTransparency },
    '../src/native/glassPreference': { glassMaterial },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ left: 0, right: 0, bottom: 0 }) },
    'react-native-reanimated': {
      __esModule: true, default: { View: 'AnimatedView' },
      useAnimatedStyle: fn => fn(), useSharedValue: value => React.useRef({value,get(){return this.value;},set(next){this.value=next;}}).current,
      Easing: {out: fn=>fn,cubic: value=>value},
      cancelAnimation: () => {}, withSpring: value => value, withTiming: value => value, withSequence: (...values) => values[values.length - 1],
    },
    '../src/motion/Provider': { useMotionSetting: () => true },
    '../src/motion/config': { motion: { shortFade: 0, spring: {} } },
    '../src/native/haptics': { useHaptics: () => () => {} },
    '../src/theme': { useEntryTheme: () => ({ courtside: { navigation: { radius: 24, height: 56, iconSize: 24, safeBottom: 9, tabHeight: 52, indicatorHeight: 2, horizontalInset: 9, tabPadding: 5, tabGap: 2 } }, spacing: {lg:16,xs:4}, radius: {control:10}, glass: {navigationRadius:24,blurIntensity:55,material:"system"}, navigationShadow: {shadowOpacity:.09}, surface: '#fff', background: '#fff', border: '#ddd', muted: '#333', foreground: '#000', accent: '#f60', accentSurface: '#fee', glassFill: 'rgba(255,255,255,.6)', glassBorder: '#eee', dark: false, type: { ui: { fontFamily: 'System' }, navigationLabel: {fontSize:11,lineHeight:15} } }) },
    '../src/native/useHoopChatUnread': { useHoopChatUnread: () => unread },
    '../../../lib/mobile-copy/messaging-copy': { messagingCopy },
    '../src/native/network': { useNetwork: () => ({ offline: false }) },
    '../src/native/useNativeAccount': { useNativeAccount: () => ({ account: accountType ? { user: { accountType }, features: {canReadHoopFeed: accountType==='player', canWriteHoopFeed: accountType==='player'} } : null }) },
  };
  const compile = input => ts.transpileModule(input, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const load = (input, output) => vm.runInNewContext(compile(input), { exports:output, require: id => Object.hasOwn(stubs, id) ? stubs[id] : require(id) });
  const glassExports = {}; load(glassSource,glassExports); stubs['./GlassSurface']=glassExports;
  load(source,exports);
  let tree;
  await act(async () => { tree = create(React.createElement(exports.TabBar)); });
  return { tree, navigations };
}

test('approved social dock uses five named icons without visible labels and gates Create',async()=>{
  for(const role of ['fan','player','coach',null]){
    const {tree,navigations}=await render(role,'/dashboard');
    try {
      const buttons=tree.root.findAllByType('Pressable');
      assert.equal(buttons.length,5);
      assert.deepEqual(buttons.map(b=>b.props.accessibilityLabel),['Feed','Explore','Create','Messages','You']);
      assert.deepEqual(buttons.map(b=>b.findByType('Ionicons').props.name),['home-outline','search-outline','add','chatbubble-outline','person-outline']);
      for(const button of buttons){assert.equal(button.findAllByType('Text').length,0);assert.ok(button.props.accessibilityLabel);}
      const createButton=tree.root.findByProps({testID:'orange-dock-create'});
      assert.equal(createButton.props.accessibilityRole,'button');
      assert.equal(createButton.props.disabled,role!=='player');
      await act(async()=>createButton.props.onPress());
      assert.deepEqual(JSON.parse(JSON.stringify(navigations)),role==='player'?[{pathname:'/feed',params:{compose:'1'}}]:[]);
      await act(async()=>tree.root.findByProps({testID:'orange-dock-feed'}).props.onPress());
      assert.equal(navigations.at(-1),'/feed');
    }finally{await act(async()=>tree.unmount());}
  }
});
test('feed and legacy fan-feed retain selected semantics and one active tab',async()=>{
  for(const path of ['/feed','/fan-feed']){
    const {tree}=await render('fan',path);
    try {
      const feed=tree.root.findByProps({testID:path==='/feed'?'orange-dock-feed':'tab-hoopfeed'});
      assert.equal(feed.props.accessibilityState.selected,true);
      assert.equal(feed.props.accessibilityLabel,path==='/feed'?'Feed':'HoopFeed');
      assert.equal(tree.root.findAllByType('Pressable').filter(tab=>tab.props.accessibilityState.selected).length,1);
    }finally{await act(async()=>tree.unmount());}
  }
});
test('web navigation does not call iOS-only transparency APIs',async()=>{
  const {tree}=await render('player','/dashboard','web');
  try{assert.equal(tree.root.findAllByType('Pressable').length,5);}finally{await act(async()=>tree.unmount());}
});
test('horizontal slide changes destinations but cannot trigger Create',async()=>{
  const {tree,navigations}=await render('player','/search');
  try{
    await act(async()=>tree.root.findByProps({testID:'native-tab-bar-content'}).props.onLayout({nativeEvent:{layout:{width:350}}}));
    const {gesture}=tree.root.findByType('GestureDetector').props;
    assert.equal(gesture.enabledValue,true);
    assert.deepEqual([...gesture.activeOffsetXValue],[-12,12]);
    assert.deepEqual([...gesture.failOffsetYValue],[-10,10]);
    await act(async()=>gesture.onEndValue({translationX:70},false));
    assert.deepEqual(navigations,[]);
    await act(async()=>gesture.onEndValue({translationX:70},true));
    assert.deepEqual(navigations,['/messages']);
  }finally{await act(async()=>tree.unmount());}
});
test('directory lists, account and forms stay in flow; only cleared pages float',async()=>{
  for(const path of ['/dashboard','/feed','/search','/notifications','/account','/teams','/coaches','/leagues','/womens','/players','/teams/example','/players/example','/womens/leagues/example','/teams/example/review','/womens/leagues']){
    const {tree}=await render('player',path);
    try{
      const style=tree.root.findByProps({testID:'native-tab-bar'}).props.style;
      if(['/feed','/search','/teams/example','/players/example','/womens/leagues/example'].includes(path)){assert.equal(style.position,'absolute');assert.equal(style.bottom,0);assert.equal(style.left,0);assert.equal(style.right,0);}
      else assert.notEqual(style.position,'absolute');
    }finally{await act(async()=>tree.unmount());}
  }
});
test('directory routes select Explore or legacy Search and keep scroll clearance',async()=>{
  for(const path of ['/teams','/coaches','/leagues','/womens','/players','/teams/example','/womens/leagues/example']){
    const {tree}=await render('player',path);
    try{
      const active=tree.root.findAllByType('Pressable').filter(tab=>tab.props.accessibilityState.selected);
      assert.equal(active.length,1);assert.ok(['Explore','Search'].includes(active[0].props.accessibilityLabel));
    }finally{await act(async()=>tree.unmount());}
  }
  for(const file of ['../components/TeamDirectoryScreen.tsx','../app/coaches.tsx','../components/LeagueDirectoryScreen.tsx','../app/players.tsx']){
    const screen=readFileSync(new URL(file,import.meta.url),'utf8');
    assert.ok(screen.includes('edges={["left", "right", "bottom"]}'));assert.match(screen,/paddingBottom:\s*12/);assert.ok(screen.includes('ListHeaderComponent={<>'));assert.ok(screen.includes('contentContainerStyle={styles.list}'));
  }
});
test('coach and league profiles keep the same Explore dock as team and player profiles',async()=>{
  for(const path of ['/coaches/example','/leagues/example','/womens/leagues/example']){
    const {tree}=await render('player',path);
    try{
      assert.equal(tree.root.findByProps({testID:'orange-dock-explore'}).props.accessibilityState.selected,true);
      assert.equal(tree.root.findByProps({testID:'native-tab-bar'}).props.style.position,'absolute');
      assert.equal(tree.root.findAllByProps({testID:'tab-search'}).length,0);
    }finally{await act(async()=>tree.unmount());}
  }
});
test('related screens expose the correct single active destination',async()=>{
  for(const [path,id] of [['/reels','orange-dock-feed'],['/hoopgroups','orange-dock-feed'],['/team-hub/groups/team','orange-dock-feed'],['/feed-welcome','tab-hoopfeed'],['/fan-live','tab-home'],['/messages','orange-dock-messages'],['/settings','orange-dock-you'],['/membership','orange-dock-you'],['/connections','tab-account'],['/about','tab-account']]){
    const {tree}=await render('player',path);
    try{assert.equal(tree.root.findByProps({testID:id}).props.accessibilityState.selected,true);assert.equal(tree.root.findAllByType('Pressable').filter(tab=>tab.props.accessibilityState.selected).length,1);}
    finally{await act(async()=>tree.unmount());}
  }
});

test("message dock badges use the verified total and are announced",async()=>{
  const {tree}=await render("player","/messages","ios",103);
  const tab=tree.root.findAllByType("Pressable").find(node=>node.props.testID==="orange-dock-messages");
  assert.equal(tab.props.accessibilityLabel,"Messages, 99+ Unread");
  assert.equal(tree.root.findAllByProps({testID:"hoopchat-dock-unread"}).length,1);
  await act(async()=>tree.unmount());
});
