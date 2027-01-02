import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { act, create } from "react-test-renderer";
import ts from "typescript";
import { chromeMaximumWidth,iosChromeGutter } from "../src/native/secondaryChrome.ts";
import { createBackActionGate } from "../src/native/backActionGate.ts";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
function component(name, { source = name, width = 320, fontScale = 1.7, language = "ar", platform = "ios", feedback = [] } = {}) {
  const input = readFileSync(new URL(`../components/${source}.tsx`, import.meta.url), "utf8");
  const js = ts.transpileModule(input, { compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  const mock = {
    "react": React,
    "react-native": { Platform: { OS:platform }, View: "View", Pressable: "Pressable", Text: "Text", StyleSheet:{hairlineWidth:1}, useWindowDimensions: () => ({ width, fontScale }) },
    "react-native-safe-area-context": { useSafeAreaInsets: () => ({ left: 15, right: 11, top: 50 }) },
    "@expo/vector-icons": { Ionicons: "Ionicons" },
    "expo-router": { useRouter: () => ({ navigate() {} }), usePathname: () => "/dashboard" },
    "../src/native/useActiveScreen": { useActiveScreen: () => true },
    "../src/native/haptics":{useHaptics:()=>kind=>feedback.push(kind)},
    "../src/editorialType":{useEditorialType:()=>()=>({fontSize:15})},
    "../src/native/secondaryChrome": { chromeMaximumWidth,iosChromeGutter },
    "../src/native/courtChrome": { courtChrome: { ink: "#fff" } },
    "../src/theme": { useEntryTheme: () => ({ dark: false, chrome: {ink: "#171410"}, background: "#fff", accentText:"#9f350f",accentSurface:"#fad7c3",foreground:"#171410",muted:"#615c66",border:"#ddd",radius:{control:22},glass:{navigationRadius:24},spacing: { xs: 4, sm: 8 }, touch: { prominent: 50 }, courtside: { navigation: { touchTarget: 44, iconSize: 23 } } }) },
    "../src/native/NativeLanguageProvider": { useNativeLanguage: () => ({ language }) },
    "../src/native/navigationCopy": { nativeNavigationText: (_, key) => key },
    "../src/native/featureCopy": { nativeFeatureText: (_, key) => key },
    "../src/native/languageCopy": { nativeDirection: code => code === "ar" ? "rtl" : "ltr", nativeText: (_, key) => key },
    "../../../lib/mobile-copy/settings-alert-copy": { settingsAlertText: (_, key) => key },
    "./GlassSurface": { GlassSurface: "GlassSurface" },
    "./CourtPress": { CourtPress: "CourtPress" },
    ...(["NativePageHeader","OrangeIdentityHeader"].includes(source)?{"./NativeBackButton": { NativeBackButton: component("NativeBackButton",{width,fontScale,language,platform,feedback}) }}:{}),
    "../src/native/backActionGate":{createBackActionGate},
    "../src/motion/Provider": {useMotionSetting:()=>false},
    "../src/motion/config": {motion:{pressFeedback:55,easeOut:"ease",spring:{},tabIconPress:.97}},
    "react-native-reanimated": {__esModule:true,default:{View:"AnimatedView"},cancelAnimation(){},
      useSharedValue:initial=>{const ref=React.useRef(null);if(!ref.current){let value=initial;ref.current={get:()=>value,set:next=>{value=next;}};}return ref.current;},
      useAnimatedStyle:fn=>fn(),withTiming:value=>value,withSpring:value=>value},
    "./AlertBell": { AlertBell: "AlertBell" },
    "./BrandLockup": { BrandLockup: "BrandLockup", BrandMark: "BrandMark" },
    "./BrandHeading": { BrandHeading: "BrandHeading" },
    "./BrandLogo": { BrandLogo: "BrandLogo" },
  };
  if(source==="NativeBackButton")mock["./CourtPress"]={CourtPress:component("CourtPress",{width,fontScale,language,platform,feedback})};
  new Function("exports", "require", "React", js)(exports, module => { assert.ok(module in mock, module); return mock[module]; }, React);
  return exports[name];
}

test("320 dp RTL header fits the original mark independently of the action and safe-area widths", async () => {
  const Header = component("OrangeIdentityHeader");
  let tree;
  await act(async () => { tree = create(React.createElement(Header, { includeTopInset: true, onBack() {} }, React.createElement("CameraAction"))); });
  const layout = () => tree.root.findAllByType("View").find(node => node.props.onLayout);
  assert.equal(tree.root.findByType("GlassSurface").props.style.direction, "rtl");
  assert.equal(tree.root.findByType("GlassSurface").props.edgeTracer, "header");
  assert.equal(tree.root.findByProps({ testID: "orange-identity-header" }).props.style.paddingLeft, 15);
  assert.equal(tree.root.findByProps({ testID: "orange-identity-header" }).props.style.paddingRight, 15);
  assert.equal(tree.root.findByProps({ testID: "orange-identity-header" }).props.style.paddingTop, 50);
  assert.ok(tree.root.findByType("BrandMark"));
  const measure = width => act(async () => layout().props.onLayout({ nativeEvent: { layout: { width } } }));
  await measure(107.9);
  assert.equal(tree.root.findAllByType("BrandLockup").length, 0);
  await measure(108);
  assert.ok(tree.root.findByType("BrandLockup"));
  assert.ok(tree.root.findByType("CameraAction"));
  assert.equal(tree.root.findByType("AlertBell").props.ink, "#171410");
  await act(async () => tree.unmount());
});

test("320 dp scaled RTL page title stays complete and can grow around its trailing action", async () => {
  const Header = component("NativePageHeader");
  const title = "إعدادات الملفّ الشخصي وإدارة البيانات";
  let tree;
  await act(async () => { tree = create(React.createElement(Header, { title, onBack() {}, trailing: React.createElement("SaveAction") })); });
  const header=tree.root.findByProps({testID:"native-page-header"});
  assert.equal(header.props.style.paddingLeft,15);
  assert.equal(header.props.style.paddingRight,15);
  const heading = tree.root.findByType("BrandHeading");
  assert.equal(heading.props.children, title);
  assert.equal(heading.props.accessibilityLabel, title);
  assert.equal(heading.props.style.writingDirection, "rtl");
  assert.equal(heading.props.numberOfLines, undefined);
  assert.notEqual(heading.props.allowFontScaling, false);
  assert.equal(tree.root.findByType("Ionicons").props.name, "chevron-forward");
  assert.equal(tree.root.findByType("SaveAction").parent.props.style.maxWidth, "40%");
  assert.equal(tree.root.findByType("GlassSurface").props.style.height, undefined);
  await act(async () => tree.unmount());
});

test("floating detail chrome leaves space behind the glass while keeping the status area legible", async () => {
  const Header = component("NativePageHeader");
  let tree;
  await act(async () => { tree = create(React.createElement(Header, { title: "Team profile", overlay: true, onBack() {} })); });
  const header = tree.root.findByProps({ testID: "native-page-header" });
  assert.equal(header.props.style.backgroundColor, "transparent");
  assert.equal(header.props.pointerEvents, "box-none");
  const status = header.findAllByType("View").find(node => node.props.style?.position === "absolute");
  assert.equal(status.props.style.height, 50);
  assert.equal(status.props.style.backgroundColor, "#fff");
  assert.equal(status.props.pointerEvents, "none");
  assert.equal(header.findByType("GlassSurface").props.clearChrome, true);
  assert.equal(header.findByProps({ testID:"native-page-header-backdrop" }).props.style.backgroundColor,"transparent");
  await act(async () => {
    tree.update(React.createElement(Header, { title: "Settings", onBack() {} }));
  });
  assert.equal(tree.root.findByProps({ testID: "native-page-header" }).props.style.backgroundColor, "transparent");
  await act(async () => tree.unmount());
});

test("regular HoopFeed uses one clear Glass toolbar and preserves all 44pt RTL actions", async () => {
  const feedback=[];const Header=component("FeedReadingHeader",{feedback});
  let tree,back=0,expand=0;
  await act(async()=>{tree=create(React.createElement(Header,{backLabel:"Back",expandLabel:"Full screen",cameraAction:React.createElement("CameraAction"),onBack:()=>back++,onExpand:()=>expand++}));});
  const glass=tree.root.findByType("GlassSurface");
  assert.equal(glass.props.testID,"feed-reading-top-glass");
  assert.equal(glass.props.clearChrome,true);
  assert.equal(glass.props.edgeTracer,"header");
  assert.equal(glass.props.style.direction,"rtl");
  assert.equal(glass.props.style.backgroundColor,undefined);
  assert.equal(glass.findByType("BrandHeading").props.children,"HoopFeed");
  assert.equal(glass.findByType("AlertBell").props.ink,"#171410");
  assert.ok(glass.findByType("CameraAction"));
  const backButton=glass.findByProps({testID:"feed-reading-back"});
  assert.equal(backButton.findByType("Ionicons").props.name,"arrow-forward");
  assert.equal(backButton.props.style({pressed:false}).minWidth,44);
  const expandButton=glass.findByProps({accessibilityLabel:"Full screen"});
  assert.equal(expandButton.props.style({pressed:false}).minHeight,44);
  backButton.props.onPress();expandButton.props.onPress();
  assert.equal(back,1);assert.equal(expand,1);assert.deepEqual(feedback,["tab"]); // The expand caller already owns its haptic.
  await act(async()=>tree.unmount());
});

test("Android retains the solid fallback behind the shared page header",async()=>{
  const Header=component("NativePageHeader",{platform:"android"});
  let tree;await act(async()=>{tree=create(React.createElement(Header,{title:"Settings"}));});
  assert.equal(tree.root.findByType("GlassSurface").props.solid,true);
  assert.equal(tree.root.findByProps({testID:"native-page-header-backdrop"}).props.style.backgroundColor,"#fff");
  await act(async()=>tree.unmount());
});

test("Only explicit iOS scroll header overlay measures its height and keeps the status strip safe",async()=>{
 const Header=component("OrangeIdentityHeader");let tree,measured=0;
 await act(async()=>{tree=create(React.createElement(Header,{includeTopInset:true,floating:true,onHeight:h=>{measured=h;}}));});
 const header=tree.root.findByProps({testID:"orange-identity-header"});
 assert.equal(header.props.style.position,"absolute");assert.equal(header.props.style.backgroundColor,"transparent");assert.equal(header.props.pointerEvents,"box-none");
 const safe=header.findAllByType("View").find(node=>node.props.style?.position==="absolute"&&node.props.style?.height===50);
 assert.equal(safe.props.pointerEvents,"none");assert.equal(safe.props.style.backgroundColor,"#fff");
 await act(async()=>header.props.onLayout({nativeEvent:{layout:{height:116}}}));assert.equal(measured,116);
 await act(async()=>tree.unmount());
 const Android=component("OrangeIdentityHeader",{platform:"android"});
 await act(async()=>{tree=create(React.createElement(Android,{includeTopInset:true,floating:true}));});
 assert.equal(tree.root.findByProps({testID:"orange-identity-header"}).props.style.position,undefined);
 await act(async()=>tree.unmount());
});

test("shared detail Back gives one preference-routed haptic and preserves the 44pt hit target",async()=>{
 const feedback=[],Header=component("NativePageHeader",{feedback});let tree,back=0;
 await act(async()=>{tree=create(React.createElement(Header,{title:"Settings",onBack:()=>back++}));});
  const control=tree.root.findByType("Pressable");assert.equal(control.props.style.width,44);assert.equal(control.props.style.height,44);
  assert.equal(control.props.accessibilityLabel,"Back");
  await act(async()=>{control.props.onPressIn({});control.props.onPressOut({});});
 await act(async()=>control.props.onPress());assert.equal(back,1);assert.deepEqual(feedback,["tab"]);
  await act(async()=>control.props.onPress());assert.equal(back,1);assert.deepEqual(feedback,["tab"]);
 await act(async()=>tree.unmount());
});
test("group switch row mirrors chevron and direction and uses a single lightweight selection haptic",async()=>{
 for(const language of ["en","ar"]){const feedback=[],Link=component("GroupSwitchLink",{source:"GroupCourtside",language,feedback});let tree,opened=0;
  await act(async()=>{tree=create(React.createElement(Link,{label:"Groups",detail:"Browse",onPress:()=>opened++}));});
  const row=tree.root.findByType("Pressable");assert.equal(row.props.style({pressed:false}).direction,language==="ar"?"rtl":"ltr");
  assert.equal(row.props.style({pressed:false}).minHeight,54);assert.equal(row.props.style({pressed:true}).backgroundColor,"#fad7c3");
  assert.equal(row.findAllByType("Ionicons").at(-1).props.name,language==="ar"?"chevron-back":"chevron-forward");
  await act(async()=>row.props.onPress());assert.equal(opened,1);assert.deepEqual(feedback,["tab"]);
  await act(async()=>tree.unmount());
 }
});
