import {createFeedDockRetapBus} from "../src/native/feedTabRetap.ts";
import {tipOffFinish} from "../src/native/tipOffPalette.ts";
import {hoopCamDockState} from "../src/native/hoopCamDockState.ts";
import {chromeMaximumWidth,iosChromeGutter} from "../src/native/secondaryChrome.ts";
import {mainDockDestinations,visibleMainDock,mainDockRoutes,mainDockSelection,hideMainDock,usesFloatingMainDock,mainDockBottomGap} from "../src/native/mainDock.ts";
import {effectiveDockLayout} from "../src/native/main-dock-preference.ts";
import {nativeDirection} from "../src/native/languageCopy.ts";
import {chromeReflectionColors,courtChrome,courtChromeOpacity,legacyClearChromeFloor} from "../src/native/courtChrome.ts";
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

async function render(accountType, path, platform = "ios", unread = 0, hidden = false, {offline=false,loading=false,enabled=true,renderer=true,layout="standard",tier="pro",supportedGlass=false,reduceTransparency=true,finish="system",reduceMotion=true}={}) {
  const retaps = [];
  const feedDockRetap=createFeedDockRetapBus();
  feedDockRetap.register("fixture-owner",()=>{retaps.push("fixture-owner");return true;});
  const navigations = [];
  const alerts = [];
  const feedback = [];
  const animations = [];
  const exports = {};
  let status={path,accountType,loading,securityOwner:"fixture-owner",phase:"ready"};
  const Status=React.createContext(status);
  const stubs = {
    '../src/native/nativeReelCatalog': {nativeCuratedReelsEnabled:true},
    '../../../lib/game-schedule/release': {gameSchedulePublished:false},
    '../src/native/playerProfiles': {canBrowsePlayers: role => ["player","coach","agent","scout","manager","club_admin"].includes(role)},
    '../src/native/NativeLanguageProvider': {useNativeLanguage:()=>({language:'en'})},
    '../src/native/navigationCopy': {nativeNavigationText},
    '../src/native/featureCopy': {nativeFeatureText:(_language,text)=>text},
    '../src/native/mfa': {useMfaSession:()=>{const state=React.useContext(Status);return {owner:state.securityOwner,phase:state.phase};}},
    '../src/native/hoopCamDockState': {hoopCamDockState},
    '../src/native/languageCopy': {nativeDirection},
    '../src/native/dockScroll': {dockCompact:{get:()=>0},resetDockScroll:()=>{}},
    '../src/native/mainDock': {mainDockDestinations,visibleMainDock,mainDockRoutes,mainDockSelection,hideMainDock,usesFloatingMainDock,mainDockBottomGap},
    '../src/native/main-dock-preference': {effectiveDockLayout},
    '../src/native/use-main-dock-preference': {useMainDockPreference: owner=>({layout:owner?layout:'standard'})},
    '../src/native/cameraCapture': {nativeCameraEnabled:enabled},
    '../src/native/highlightExport': {highlightRendererAvailable:()=>renderer},
    '../src/native/privateVideoCapture': {privateCaptureAllowed:(_p,role,os,enabled,_flags,paid)=>Boolean(role)&&os!=="web"&&enabled&&paid},
    '../src/native/nativeChromeVisibility': {useIsNativeChromeHidden:()=>hidden},
    '../src/native/secondaryChrome': {chromeMaximumWidth,iosChromeGutter},
    '../src/native/courtChrome': {chromeReflectionColors,courtChrome,courtChromeOpacity,legacyClearChromeFloor},
    'expo-blur': { BlurView: 'BlurView' },
    'expo-linear-gradient': { LinearGradient: 'LinearGradient' },
    'expo-glass-effect': { GlassView: 'GlassView', isGlassEffectAPIAvailable: () => supportedGlass, isLiquidGlassAvailable: () => supportedGlass },
    'react-native': { Alert: { alert:(...args)=>alerts.push(args) }, Platform: { OS: platform }, StyleSheet: { absoluteFill: {}, hairlineWidth: 1, flatten: style => Array.isArray(style) ? Object.assign({}, ...style.filter(Boolean)) : style }, AccessibilityInfo: { isReduceTransparencyEnabled: platform === "ios" ? async () => reduceTransparency : undefined, addEventListener: () => ({ remove() {} }) }, Keyboard: { addListener: () => ({ remove() {} }) }, Pressable: ({ children, ...props }) => React.createElement('Pressable', props, typeof children === 'function' ? children({ pressed: false }) : children), Text: 'Text', View: 'View' },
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
    'expo-router': { usePathname: () => React.useContext(Status).path, useRouter: () => ({ navigate: route => navigations.push(route), push: route => navigations.push(route), setParams: params => navigations.push(params) }) },
    './ArenaIcon': { ArenaIcon: 'ArenaIcon' },
    './TipOffChromeMotion': { TipOffChromeTracer: () => null },
    './Sheet': { Sheet: ({open,children,closeHandle,onClose})=>{
      const [dismissRequested,setDismissRequested]=React.useState(false);
      React.useImperativeHandle(closeHandle,()=>({requestClose:()=>{setDismissRequested(true);return true;}}),[]);
      return open?React.createElement('Sheet',{dismissRequested,onDismiss:onClose},children):null;
    } },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    '../src/native/reducedTransparency': { observeReducedTransparency },
    '../src/native/glassPreference': { glassMaterial },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ left: 0, right: 0, bottom: 0 }) },
    'react-native-reanimated': {
      __esModule: true, default: { View: 'AnimatedView' },
      useAnimatedStyle: fn => fn(), useSharedValue: value => React.useRef({value,get(){return this.value;},set(next){this.value=next;}}).current,
      Easing: {out: fn=>fn,cubic: value=>value}, cubicBezier: (...args)=>args,
      cancelAnimation: () => {}, withSpring: value => { animations.push(["spring",value]);return value; }, withTiming: value => { animations.push(["timing",value]);return value; }, withSequence: (...values) => values[values.length - 1],
    },
    '../src/motion/Provider': { useMotionSetting: () => reduceMotion },
    '../src/motion/config': { motion: { shortFade: 0, spring: {},tabIconPress:.97,dockHoldScale:.94 } },
    '../src/native/feedTabRetap': {feedDockRetap},
    '../src/native/haptics': { useHaptics: () => value => feedback.push(value) },
    '../src/theme': { useEntryTheme: () => ({ courtside: { navigation: { radius: 24, height: 56, iconSize: 24, safeBottom: 9, tabHeight: 52, indicatorHeight: 2, horizontalInset: 9, tabPadding: 5, tabGap: 2 } }, spacing: {lg:16,xs:4}, radius: {control:10}, glass: {navigationRadius:24,blurIntensity:55,material:finish}, navigationShadow: {shadowOpacity:.09}, mode: 'light', finish: tipOffFinish(false,platform), chrome: { gradient: ['#FFFAF1','#ECE4D8'], ink: '#171410', quiet: '#5D554A', border: '#B1A797', selected: 'rgba(72,49,32,0.08)' }, surface: '#fff', background: '#fff', border: '#ddd', muted: '#333', foreground: '#000', accent: '#f60', button: '#f60', onButton: '#000', accentSurface: '#fee', glassFill: 'rgba(255,255,255,.6)', glassBorder: '#eee', dark: false, type: { ui: { fontFamily: 'System' }, navigationLabel: {fontSize:11,lineHeight:15} } }) },
    '../src/native/useHoopChatUnread': { useHoopChatUnread: () => unread },
    '../../../lib/mobile-copy/messaging-copy': { messagingCopy },
    '../src/native/network': { useNetwork: () => ({ offline }) },
    '../src/native/useNativeAccount': { useNativeAccount: () => {const state=React.useContext(Status);return {loading:state.loading,account:state.accountType ? { user: {id:state.securityOwner,accountType:state.accountType}, tier, hasPaidMembership:tier!=="free", features: {canReadHoopFeed: state.accountType==='player', canWriteHoopFeed: state.accountType==='player'} } : null};} },
  };
  const compile = input => ts.transpileModule(input, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const load = (input, output) => vm.runInNewContext(compile(input), { exports:output, require: id => Object.hasOwn(stubs, id) ? stubs[id] : require(id) });
  const glassExports = {}; load(glassSource,glassExports); stubs['./GlassSurface']=glassExports;
  load(source,exports);
  let tree;
  const element=()=>React.createElement(Status.Provider,{value:status},React.createElement(exports.TabBar));
  await act(async () => { tree = create(element()); });
  async function update(values){status={...status,...values};await act(async()=>tree.update(element()));}
  return { tree, navigations, alerts, animations, feedback, update, retaps };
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
test("paid HoopCam keeps its accent during a page recheck without opening capture directly",async()=>{
 const {tree,navigations,update}=await render("player","/dashboard");
 const camera=()=>tree.root.findByProps({testID:"orange-dock-camera"});
 const accent=()=>camera().findAllByType("View").some(node=>node.props.style?.backgroundColor==="#f60");
 try{
  assert.equal(accent(),true);
  await update({path:"/feed",accountType:null,loading:true});
  assert.equal(accent(),true);
  assert.equal(camera().props.accessibilityState.busy,true);
  assert.equal(camera().props.accessibilityHint,"Checking account…");
  await act(async()=>camera().props.onPress());
  assert.deepEqual(JSON.parse(JSON.stringify(navigations)),[{pathname:"/account/highlight-camera",params:{capture:"1"}}]);
  await update({securityOwner:"other-owner"});
  assert.equal(accent(),false);
  await update({loading:false});
  assert.equal(camera().props.accessibilityState.busy,false);
  assert.equal(accent(),false);
 }finally{await act(async()=>tree.unmount());}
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
test("native dock floats only the verified scroll routes; immersive chat, Reels and camera hide it",async()=>{
  for(const path of ["/dashboard","/feed","/search","/notifications","/account","/teams","/coaches","/leagues","/womens","/players","/teams/example","/players/example","/coaches/example","/leagues/example","/womens/example","/womens/leagues","/womens/leagues/example","/teams/example/review"]){
    const {tree}=await render("player",path);
    try{assert.equal(tree.root.findByProps({testID:"native-tab-bar"}).props.style.position,["/dashboard","/feed","/search","/account"].includes(path)?"absolute":undefined);}finally{await act(async()=>tree.unmount());}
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
 const {tree,navigations,feedback}=await render("player","/dashboard");
 try{const home=tree.root.findByProps({testID:"orange-dock-home"});
 await act(async()=>home.props.onLongPress());
 assert.deepEqual(navigations,[]);
 const sheet=tree.root.findByType("Sheet");
 const links=sheet.findAllByType("Pressable");
 assert.ok(links.length>0);
 await act(async()=>{links[0].props.onPress();links[0].props.onPress();});
 assert.equal(sheet.props.dismissRequested,true);
 assert.deepEqual(feedback,["tab","tab"],"Hold and accepted tap respond before dismissal; double-tap is ignored");
 assert.deepEqual(navigations,[],"Shortcut must wait for the native dismissal");
 await act(async()=>{sheet.props.onDismiss();sheet.props.onDismiss();});
 assert.deepEqual(navigations,["/feed"]);
 assert.deepEqual(feedback,["tab","tab"],"Dismissal does not delay or repeat feedback");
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


test("supported iOS uses adaptive Liquid Glass over an actual floating backdrop without an alpha wash", async()=>{
  for (const reduceTransparency of [false,true]){
    const {tree}=await render("player","/dashboard","ios",0,false,{supportedGlass:true,reduceTransparency});
    try {
      const dock=tree.root.findByProps({testID:"native-tab-bar"});
      const glass=dock.findAllByType("GlassView");
      assert.equal(dock.props.pointerEvents,"box-none");
      assert.equal(dock.props.style.backgroundColor,undefined);
      assert.equal(dock.props.style.position,"absolute");
      for(const id of ["court-bottom-chrome","tip-off-profile-glass"]){
        const shell=dock.findAllByType("View").find(node=>node.props.testID===id);
        assert.equal(shell.props.style.at(-1).backgroundColor,undefined,"Caller cannot paint an opaque pill behind native glass");
        assert.equal(shell.props.style[0].backgroundColor,reduceTransparency?"#FFFAF1":"transparent");
      }
      assert.equal(dock.props.style.opacity,undefined);
      assert.equal(dock.findAllByProps({testID:"web-dock-backdrop"}).length,0);
      assert.equal(glass.length,reduceTransparency?0:2);
      assert.equal(dock.findAllByProps({testID:"legacy-ios-clear-chrome-floor"}).length,0,"Native and opaque accessibility material must not gain a face wash");
      if(!reduceTransparency){
        assert.ok(glass.every(view=>view.props.glassEffectStyle==="regular"));
        const rims=dock.findAllByType("LinearGradient");
        assert.equal(rims.length,4);
        assert.ok(rims.every(rim=>rim.props.style.height===1&&rim.props.style.left===6&&rim.props.style.right===6),"Only edge glints, never a face wash");
      } else assert.equal(dock.findAllByType("LinearGradient").length,0);
    } finally {await act(async()=>tree.unmount());}
  }
});

test("Android uses labeled tabs and ripple without loading either iOS glass panel", async()=>{
  const {tree}=await render("player","/dashboard","android",0,false,{supportedGlass:true,reduceTransparency:false});
  try {
    assert.equal(tree.root.findAllByType("GlassView").length,0);
    assert.equal(tree.root.findAllByProps({testID:"tip-off-profile-glass"}).length,0);
    assert.deepEqual(tree.root.findAllByType("Text").map(text=>text.props.children),["Home","Explore","HoopCam","HoopChat","Profile"]);
    assert.ok(tree.root.findAllByType("Pressable").every(tab=>tab.props.android_ripple&&tab.props.accessibilityRole==="tab"));
  }finally{await act(async()=>tree.unmount());}
});

test("iOS can explicitly choose tinted or solid; older iOS still uses blur", async()=>{
  const cases=[
    {finish:"tinted",supportedGlass:true,native:2,blur:0,style:"regular"},
    {finish:"clear",supportedGlass:true,native:2,blur:0,style:"clear"},
    {finish:"solid",supportedGlass:true,native:0,blur:0},
    {finish:"system",supportedGlass:false,native:0,blur:2},
  ];
  for(const entry of cases){
    const {tree}=await render("player","/dashboard","ios",0,false,{...entry,reduceTransparency:false});
    try {
      const views=tree.root.findAllByType("GlassView");
      assert.equal(views.length,entry.native,entry.finish);
      assert.equal(tree.root.findAllByType("BlurView").length,entry.blur,entry.finish);
      if(entry.style)assert.ok(views.every(view=>view.props.glassEffectStyle===entry.style));
      const floors=tree.root.findAllByProps({testID:"legacy-ios-clear-chrome-floor"});
      assert.equal(floors.length,entry.blur);
      for(const floor of floors){
        assert.equal(floor.props.pointerEvents,"none");
        assert.equal(floor.props.accessible,false);
        assert.equal(floor.props.importantForAccessibility,"no-hide-descendants");
        assert.equal(floor.props.style[1].backgroundColor,legacyClearChromeFloor("#FFFAF1",false));
      }
      if(entry.finish==="solid"){
        const wrapper=tree.root.findAllByType("View").find(node=>node.props.testID==="court-bottom-chrome");
        assert.notEqual(wrapper.props.style[0].backgroundColor,"transparent");
      }
    }finally{await act(async()=>tree.unmount());}
  }
});

test("iOS press compresses and springs back without delaying navigation or altering glass", async()=>{
  for(const [platform,reduceMotion] of [["ios",false],["ios",true],["android",false]]){
    const {tree,navigations,animations,feedback}=await render("player","/dashboard",platform,0,false,{
      supportedGlass:true,reduceTransparency:false,reduceMotion,
    });
    try {
      const tab=tree.root.findAllByType("Pressable").find(node=>node.props.testID==="orange-dock-explore");
      assert.ok(tab.props.style({pressed:false}).minHeight>=44);
      await act(async()=>tab.props.onPressIn());
      assert.deepEqual(navigations,[]);
      await act(async()=>tab.props.onPressOut());
      await act(async()=>tab.props.onPress());
      assert.deepEqual(navigations,["/search"]);
      assert.deepEqual(feedback,["tab"]);
      assert.deepEqual(animations,platform==="ios"&&!reduceMotion?[["timing",.97],["spring",1]]:[]);
      assert.equal(tree.root.findAllByType("GlassView").length,platform==="ios"?2:0);
    }finally{await act(async()=>tree.unmount());}
  }
});

// A reel opened within Feed must hide the native dock as well as the dedicated Reels route.
test("embedded iOS reels preserve immersive controls and Feed uses dock-aware clearance",()=>{
 const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
 assert.match(feed,/useNativeChromeHidden\(timelineFullScreen \|\| focusedPost \|\| \(immersive && canRead\) \|\| \(Platform.OS==="ios" && reels\)\)/);
 assert.match(feed,/const edgeToEdge=timelineFullScreen\|\|focusedPost\|\|immersive/);
 assert.match(feed,/paddingBottom: edgeToEdge\?24:32\+\(usesFloatingMainDock\("\/feed",Platform.OS\)\?mainDockScrollClearance:0\)/);
});


test("reselecting the exact native Feed dock sends only to its ready owner",async()=>{
 const {tree,navigations,retaps,feedback,update}=await render("player","/feed","ios",0,false,{layout:"chat-feed"});
 try{
  const press=()=>tree.root.findByProps({testID:"orange-dock-feed"}).props.onPress();
  await act(async()=>press());
  assert.deepEqual(retaps,["fixture-owner"]);assert.deepEqual(navigations,[]);assert.deepEqual(feedback,["tab"]);
  await update({phase:"loading"});
  await act(async()=>press());
  assert.deepEqual(retaps,["fixture-owner"]);assert.deepEqual(navigations,[]);
 }finally{await act(async()=>tree.unmount());}
});

test("Quick Court has one extra hold response only during non-reduced iOS touch",async()=>{
 for(const reduced of [false,true]){
  const {tree,navigations,animations}=await render("player","/dashboard","ios",0,false,{reduceMotion:reduced});
  try{const tab=tree.root.findAllByType("Pressable").find(node=>node.props.testID==="orange-dock-home");
   await act(async()=>tab.props.onPressIn());await act(async()=>tab.props.onLongPress({}));await act(async()=>tab.props.onPressOut());
   assert.deepEqual(navigations,[]);assert.ok(tree.root.findByType("Sheet"));
   assert.deepEqual(animations,reduced?[]:[["timing",.97],["timing",.94],["spring",1]]);
  }finally{await act(async()=>tree.unmount());}
 }
});
