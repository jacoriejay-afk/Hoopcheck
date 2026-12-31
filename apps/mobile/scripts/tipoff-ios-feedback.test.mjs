import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import {IOS_HEADER_COLLAPSED_MARK_SCALE,iosScrollEdgeProgress} from "../src/motion/iosScrollEdge.ts";

const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");

test("Tip-Off uses the iOS haptic grammar without changing Android or vibrating on web",()=>{
 const recorded=[];
 const platform={OS:"ios"},preferences={haptics:true};
 const calls=(name)=>kind=>{recorded.push(kind===undefined?name:name+":"+kind);return Promise.resolve();};
 const modules={
  react:{useCallback:fn=>fn},
  "react-native":{Platform:platform},
  "expo-haptics":{
   ImpactFeedbackStyle:{Light:"Light",Medium:"Medium",Rigid:"Rigid"},
   NotificationFeedbackType:{Success:"Success",Error:"Error"},
   selectionAsync:calls("selection"),impactAsync:calls("impact"),notificationAsync:calls("notification"),
  },
  "./preferences":{useDevicePreferences:()=>({preferences})},
 };
 const exports={};
 vm.runInNewContext(ts.transpileModule(read("../src/native/haptics.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:id=>modules[id]});
 const play=exports.useHaptics();
 for(const result of ["tab","check","save","refresh","publication","reviewSubmitted","error"])play(result);
 assert.deepEqual(recorded,["selection","impact:Medium","impact:Light","impact:Rigid","notification:Success","notification:Success","notification:Error"]);
 recorded.length=0;platform.OS="android";
 for(const result of ["tab","check","save","refresh","publication"])play(result);
 assert.deepEqual(recorded,["impact:Light","impact:Light","impact:Light"]);
 recorded.length=0;platform.OS="web";play("error");
 platform.OS="ios";preferences.haptics=false;play("check");
 assert.deepEqual(recorded,[]);
});

test("native edge gestures stay separate from tab switches, and only pull gestures vibrate",()=>{
 const layout=read("../app/_layout.tsx"),feed=read("../app/feed.tsx"),sheet=read("../components/Sheet.tsx");
 assert.match(layout,/reduced \|\| peerRoutes\.has\(route\.name\) \? "none"/);
 assert.match(layout,/Platform\.OS === "ios" \? "default" : "slide_from_right"/);
 assert.match(layout,/gestureEnabled:\s*!entryRoutes\.has\(route\.name\) && route\.name !== "index" &&\s*\(Platform\.OS === "ios" \|\| !peerRoutes\.has\(route\.name\)\)/);
 assert.match(layout,/fullScreenGestureEnabled: false/);
 assert.match(feed,/if \(refreshRequest\.current !== null\) return;\s*if \(fromPull\) haptic\("refresh"\)/);
 assert.match(feed,/onRefresh=\{\(\)=>void refreshFeed\(true\)\}/);
 assert.equal([...feed.matchAll(/refreshFeed\(true\)/g)].length,1);
 assert.match(feed,/if \(viewer\.current\.focused\) haptic\("publication"\)/);
 assert.match(sheet,/BottomSheetScrollView[^>]*Platform\.OS === "ios" \? "interactive"/);
});

test("Home's iOS wordmark follows the 52pt scroll edge without layout or JS updates",()=>{
  assert.deepEqual([-20,0,13,26,39,52,600,NaN].map(iosScrollEdgeProgress),[0,0,.25,.5,.75,1,1,0]);
  assert.equal(IOS_HEADER_COLLAPSED_MARK_SCALE,.82);
  const home=read("../app/dashboard.tsx");
  assert.match(home,/useScrollChrome=Platform.OS==="ios"&&!reduced/);
  assert.match(home,/onScroll:event=>\{ scrollProgress.set\(iosScrollEdgeProgress\(event.contentOffset.y\)\); recordDockScroll\(event.contentOffset.y,false\); \}/);
  assert.match(home,/transformOrigin:direction==="rtl"\?"right center":"left center"/);
  assert.match(home,/scrollEdge:[^\n]*height:StyleSheet.hairlineWidth/);
  assert.equal([...home.matchAll(/<HomeBrandLockup/g)].length,1);
  assert.doesNotMatch(home,/runOnJS/);
});
