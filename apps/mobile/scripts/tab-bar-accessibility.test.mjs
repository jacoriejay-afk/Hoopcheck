import {chromeMaximumWidth} from "../src/native/secondaryChrome.ts";
import {mainDockDestinations,visibleMainDock,mainDockRoutes,mainDockSelection,hideMainDock} from "../src/native/mainDock.ts";
import {effectiveDockLayout} from "../src/native/main-dock-preference.ts";
import {nativeDirection} from "../src/native/languageCopy.ts";
import {chromeReflectionColors,courtChrome,courtChromeOpacity} from "../src/native/courtChrome.ts";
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

async function render(accountType, path, platform = "ios", unread = 0, hidden = false, {offline=false,loading=false,enabled=true,renderer=true,layout="standard",tier="pro"}={}) {
  const navigations = [];
  const alerts = [];
  const exports = {};
  const stubs = {
    '../src/native/NativeLanguageProvider': {useNativeLanguage:()=>({language:'en'})},
    '../src/native/navigationCopy': {nativeNavigationText},
    '../src/native/languageCopy': {nativeDirection},
    '../src/native/mainDock': {mainDockDestinations,visibleMainDock,mainDockRoutes,mainDockSelection,hideMainDock},
    '../src/native/main-dock-preference': {effectiveDockLayout},
    '../src/native/use-main-dock-preference': {useMainDockPreference: owner=>({layout:owner?layout:'standard'})},
    '../src/native/cameraCapture': {nativeCameraEnabled:enabled},
    '../src/native/highlightExport': {highlightRendererAvailable:()=>renderer},
    '../src/native/privateVideoCapture': {privateCaptureAllowed:(_p,role,os,enabled,_flags,paid)=>Boolean(role)&&os!=="web"&&enabled&&paid},
    '../src/native/nativeChromeVisibility': {useIsNativeChromeHidden:()=>hidden},
    '../src/native/secondaryChrome': {chromeMaximumWidth},
    '../src/native/courtChrome': {chromeReflectionColors,courtChrome,courtChromeOpacity},
    'expo-blur': { BlurView: 'BlurView' },
    'expo-linear-gradient': { LinearGradient: 'LinearGradient' },
    'expo-glass-effect': { GlassView: 'GlassView', isGlassEffectAPIAvailable: () => false, isLiquidGlassAvailable: () => false },
    'react-native': { Alert: { alert:(...args)=>alerts.push(args) }, Platform: { OS: platform }, StyleSheet: { absoluteFill: {}, hairlineWidth: 1, flatten: style => Array.isArray(style) ? Object.assign({}, ...style.filter(Boolean)) : style }, AccessibilityInfo: { isReduceTransparencyEnabled: platform === "ios" ? async () => true : undefined, addEventListener: () => ({ remove() {} }) }, Keyboard: { addListener: () => ({ remove() {} }) }, Pressable: ({ children, ...props }) => React.createElement('Pressable', props, typeof children === 'function' ? children({ pressed: false }) : children), Text: 'Text', View: 'View' },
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
    'expo-router': { usePathname: () => path, useRouter: () => ({ navigate: route => navigations.push(route), push: route => navigations.push(route), setParams: params => navigations.push(params) }) },
    './ArenaIcon': { ArenaIcon: 'ArenaIcon' },
    './Sheet': { Sheet: ({open,children})=>open?React.createElement('Sheet',null,children):null },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    '../src/native/reducedTransparency': { observeReducedTransparency },
    '../src/native/glassPreference': { glassMaterial },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ left: 0, right: 0, bottom: 0 }) },
    'react-native-reanimated': {
      __esModule: true, default: { View: 'AnimatedView' },
      useAnimatedStyle: fn => fn(), useSharedValue: value => React.useRef({value,get(){return this.value;},set(next){this.value=next;}}).current,
      Easing: {out: fn=>fn,cubic: value=>value}, cubicBezier: (...args)=>args,
      cancelAnimation: () => {}, withSpring: value => value, withTiming: value => value, withSequence: (...values) => values[values.length - 1],
    },
    '../src/motion/Provider': { useMotionSetting: () => true },
    '../src/motion/config': { motion: { shortFade: 0, spring: {} } },
    '../src/native/haptics': { useHaptics: () => () => {} },
    '../src/theme': { useEntryTheme: () => ({ courtside: { navigation: { radius: 24, height: 56, iconSize: 24, safeBottom: 9, tabHeight: 52, indicatorHeight: 2, horizontalInset: 9, tabPadding: 5, tabGap: 2 } }, spacing: {lg:16,xs:4}, radius: {control:10}, glass: {navigationRadius:24,blurIntensity:55,material:"system"}, navigationShadow: {shadowOpacity:.09}, surface: '#fff', background: '#fff', border: '#ddd', muted: '#333', foreground: '#000', accent: '#f60', accentSurface: '#fee', glassFill: 'rgba(255,255,255,.6)', glassBorder: '#eee', dark: false, type: { ui: { fontFamily: 'System' }, navigationLabel: {fontSize:11,lineHeight:15} } }) },
    '../src/native/useHoopChatUnread': { useHoopChatUnread: () => unread },
    '../../../lib/mobile-copy/messaging-copy': { messagingCopy },
    '../src/native/network': { useNetwork: () => ({ offline }) },
    '../src/native/useNativeAccount': { useNativeAccount: () => ({ loading, account: accountType ? { user: { id:"fixture-owner",accountType }, tier, hasPaidMembership:tier!=="free", features: {canReadHoopFeed: accountType==='player', canWriteHoopFeed: accountType==='player'} } : null }) },
  };
  const compile = input => ts.transpileModule(input, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const load = (input, output) => vm.runInNewContext(compile(input), { exports:output, require: id => Object.hasOwn(stubs, id) ? stubs[id] : require(id) });
  const glassExports = {}; load(glassSource,glassExports); stubs['./GlassSurface']=glassExports;
  load(source,exports);
  let tree;
  await act(async () => { tree = create(React.createElement(exports.TabBar)); });
  return { tree, navigations, alerts };
}


test("signed-in dock uses named icons without visible labels and gates actual native capture",async()=>{
  for(const role of ["fan","player","coach",null]){
    const {tree,navigations,alerts}=await render(role,"/dashboard");
    try{
      const controls=tree.root.findAllByType("Pressable");
      assert.deepEqual(controls.map(control=>control.props.accessibilityLabel),["Home","Search & Explore","HoopCam","HoopChat","Profile"]);
      assert.equal(controls.filter(control=>control.props.accessibilityState.selected).length,1);
      for(const control of controls){assert.equal(control.props.accessibilityRole,"tab");assert.equal(control.findAllByType("Text").length,0);}
      await act(async()=>tree.root.findByProps({testID:"orange-dock-camera"}).props.onPress());
      assert.deepEqual(JSON.parse(JSON.stringify(navigations)),[{pathname:"/account/highlight-camera",params:{capture:"1"}}]);
      assert.deepEqual(alerts,[]);
    }finally{await act(async()=>tree.unmount());}
  }
});
test("camera access issues open the guarded route without a generic unavailable alert",async()=>{
  for(const gate of [{offline:true},{loading:true},{enabled:false},{renderer:false}]){
    const {tree,navigations,alerts}=await render("player","/dashboard","android",0,false,gate);
    try{
      const camera=tree.root.findAllByType("Pressable")[2];
      assert.equal(camera.props.accessibilityLabel,"HoopCam");
      await act(async()=>camera.props.onPress());
      assert.deepEqual(JSON.parse(JSON.stringify(navigations)),[{pathname:"/account/highlight-camera",params:{capture:"1"}}]);
      assert.deepEqual(alerts,[]);
    }finally{await act(async()=>tree.unmount());}
  }
});
test("verified Free accounts go to Membership before capture",async()=>{
 const {tree,navigations}=await render("player","/dashboard","ios",0,false,{tier:"free"});
 try{
  await act(async()=>tree.root.findByProps({testID:"orange-dock-camera"}).props.onPress());
  assert.deepEqual(navigations,["/membership"]);
 }finally{await act(async()=>tree.unmount());}
});
test("web keeps safe native fallbacks and does not advertise a nonworking camera",async()=>{
  const {tree}=await render("player","/dashboard","web");
  try{assert.equal(tree.root.findAllByType("Pressable").length,4);}finally{await act(async()=>tree.unmount());}
});
test("iOS main routes float one dock with reserved scroll clearance; secondary routes remain in flow and immersive routes hide it",async()=>{
  for(const path of ["/dashboard","/feed","/search","/notifications","/account","/messages","/settings","/appearance","/account/attendance","/account/personal-attendance","/teams","/coaches","/leagues","/womens","/womens/leagues","/players","/connections","/teams/example","/players/example","/womens/leagues/example","/teams/example/review"]){
    const {tree}=await render("player",path);
    try{assert.equal(tree.root.findByProps({testID:"native-tab-bar"}).props.style.position,["/dashboard","/search","/account","/messages","/feed","/settings","/appearance","/account/attendance","/account/personal-attendance","/teams","/leagues","/womens","/womens/leagues","/coaches","/players","/connections"].includes(path)?"absolute":undefined);}finally{await act(async()=>tree.unmount());}
  }
  for(const [path,hidden] of [["/messages",true],["/reels",false],["/account/highlight-camera",false]]){
    const {tree}=await render("player",path,"ios",0,hidden);
    assert.equal(tree.toJSON(),null);await act(async()=>tree.unmount());
  }
});
test("the dock maps related routes to their single intended destination",async()=>{
  const mappings=[["/feed","home"],["/fan-feed","home"],["/hoopgroups","home"],["/team-hub/groups/team","home"],["/feed-welcome","home"],["/fan-live","home"],["/messages","messages"],["/settings","profile"],["/membership","profile"],["/connections","profile"],["/teams","explore"],["/coaches/example","explore"],["/leagues/example","explore"],["/womens/leagues/example","explore"]];
  for(const [path,id] of mappings){
    const {tree}=await render("player",path);
    try{
      assert.equal(tree.root.findByProps({testID:"orange-dock-"+id}).props.accessibilityState.selected,true);
      assert.equal(tree.root.findAllByType("Pressable").filter(node=>node.props.accessibilityState.selected).length,1);
    }finally{await act(async()=>tree.unmount());}
  }
});
test("message dock announces the server-verified unread total",async()=>{
  const {tree}=await render("player","/messages","ios",103);
  const tab=tree.root.findAllByType("Pressable").find(node=>node.props.testID==="orange-dock-messages");
  assert.equal(tab.props.accessibilityLabel,"HoopChat, 103 Unread");
  assert.equal(tab.findByProps({testID:"hoopchat-dock-unread"}).findByType("Text").props.children,"99+");
  assert.equal(tree.root.findAllByProps({testID:"hoopchat-dock-unread"}).length,1);
  await act(async()=>tree.unmount());
});

test("Quick Court long hold opens shortcuts without navigating or opening capture",async()=>{
 const {tree,navigations}=await render("player","/dashboard");
 try{const home=tree.root.findByProps({testID:"orange-dock-home"});
 await act(async()=>home.props.onLongPress());
 assert.deepEqual(navigations,[]);
 const sheet=tree.root.findByType("Sheet");
 const links=sheet.findAllByType("Pressable");
 assert.ok(links.length>0);
 await act(async()=>links[0].props.onPress());
 assert.deepEqual(navigations,["/feed"]);
 }finally{await act(async()=>tree.unmount());}
});

test("custom dock retains its center camera and chat, selects Feed and keeps denied accounts on Explore",async()=>{
  for(const role of ["player","fan"]) {
    const {tree,navigations}=await render(role,"/fan-feed","ios",1,false,{layout:"chat-feed"});
    try {
      const controls=tree.root.findAllByType("Pressable");
      assert.deepEqual(controls.map(c=>c.props.testID),[
        "orange-dock-home", "orange-dock-messages", "orange-dock-camera",
        role==="player"?"orange-dock-feed":"orange-dock-explore", "orange-dock-profile",
      ]);
      assert.ok(controls[1].props.accessibilityLabel.includes("Unread"));
      assert.equal(controls[role==="player"?3:0].props.accessibilityState.selected,true);
      await act(async()=>controls[3].props.onPress());
      assert.deepEqual(navigations,[role==="player"?"/feed":"/search"]);
    } finally {await act(async()=>tree.unmount());}
  }
});


test("floating iOS Home dock has a matching scroll reservation and transparent surround",async()=>{
  const home=readFileSync(new URL("../app/dashboard.tsx",import.meta.url),"utf8");
  assert.match(home,/paddingBottom:insets.bottom\+100/);
  const {tree}=await render("player","/dashboard");
  try{const dock=tree.root.findByProps({testID:"native-tab-bar"});assert.equal(dock.props.style.backgroundColor,"transparent");assert.equal(dock.props.pointerEvents,"box-none");assert.equal(dock.props.style.bottom,0);}finally{await act(async()=>tree.unmount());}
});


test("every floating main route reserves bottom content clearance; full screen chat and reels keep their controls",()=>{
 const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
 assert.match(read("../app/account.tsx"),/paddingBottom:Platform.OS==="ios"\?100:theme.spacing.xl/);
 assert.match(read("../app/search.tsx"),/paddingBottom: 100/);
 assert.match(read("../app/messages.tsx"),/paddingBottom:embedded\?120:Platform.OS==="ios"\?100:35/);
 assert.match(read("../app/messages.tsx"),/useNativeChromeHidden\(!embedded&&opened\)/);
 assert.match(read("../app/feed.tsx"),/paddingBottom: focusedPost\|\|immersive\?24:Platform.OS==="ios"\?100:32/);
 assert.match(read("../app/feed.tsx"),/useNativeChromeHidden\(focusedPost \|\| \(immersive && canRead\) \|\| \(Platform.OS==="ios" && reels\)\)/);
});


test("floating settings and attendance screens reserve bottom safe-area clearance",()=>{
 for(const path of ["../app/settings.tsx","../app/appearance.tsx","../app/account/attendance.tsx","../app/account/personal-attendance.tsx"]){
  const source=readFileSync(new URL(path,import.meta.url),"utf8");
  assert.match(source,/useSafeAreaInsets\(\)/);
  assert.match(source,/paddingBottom:\s*Platform.OS==="ios"\?insets.bottom\+100/);
 }
});


test("directory and connections lists preserve iOS floating dock clearance",()=>{
 for(const path of ["../components/TeamDirectoryScreen.tsx","../components/LeagueDirectoryScreen.tsx","../app/coaches.tsx","../app/players.tsx"]){
  const source=readFileSync(new URL(path,import.meta.url),"utf8");
  assert.match(source,/contentContainerStyle=\{\[styles.list,Platform.OS==="ios"\?\{paddingBottom:100\}:null\]\}/);
 }
 assert.match(readFileSync(new URL("../app/connections.tsx",import.meta.url),"utf8"),/paddingBottom:Platform.OS==="ios"\?100:theme.spacing.lg/);
});
