import assert from "node:assert/strict";
import { test } from "node:test";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {createNativeRuntimeLatch} from "../src/lib/runtimeEnvironmentCore.ts";
import {REVIEW_SUPABASE_ORIGIN,PRODUCTION_SUPABASE_ORIGIN} from "../../../lib/auth/apple-review-context.ts";
const source=rel=>readFileSync(new URL(rel,import.meta.url),"utf8");
const normal={supabaseUrl:" https://ordinary.example.test ",supabaseKey:"ordinary-key",apiOrigin:" https://api.example.test/ "};
const review={database:REVIEW_SUPABASE_ORIGIN,api:"https://review.example.com",approvedApi:"https://review.example.com",publishableKey:"sb_publishable_fixture",approvedPublishableKey:"sb_publishable_fixture"};
test("actual latch availability is default-dark, pins exact Test and cannot change selected instance",()=>{
 assert.equal(createNativeRuntimeLatch(normal).reviewEntryAvailable(),false);
 for(const patch of [{database:PRODUCTION_SUPABASE_ORIGIN},{api:"https://hoopcheck.online",approvedApi:"https://hoopcheck.online"},{approvedApi:"https://wrong.example.com"},{publishableKey:"sb_secret_bad",approvedPublishableKey:"sb_secret_bad"}])assert.equal(createNativeRuntimeLatch(normal,{...review,...patch}).reviewEntryAvailable(),false);
 const ordinary=createNativeRuntimeLatch(normal,review);assert.equal(ordinary.reviewEntryAvailable(),true);assert.deepEqual(ordinary.read(),{...normal,mode:"ordinary",review:null});assert.equal(ordinary.reviewEntryAvailable(),false);assert.throws(()=>ordinary.selectReviewBeforeImport());
 const isolated=createNativeRuntimeLatch(normal,review);assert.equal(isolated.selectReviewBeforeImport().review.database,REVIEW_SUPABASE_ORIGIN);assert.equal(isolated.read().mode,"apple-review");assert.equal(isolated.reviewEntryAvailable(),false);assert.ok(Object.isFrozen(isolated.read()));
 const bad=createNativeRuntimeLatch(normal,{...review,database:PRODUCTION_SUPABASE_ORIGIN});assert.throws(()=>bad.selectReviewBeforeImport());assert.throws(()=>bad.read());
});
function simulate(available,platform="ios",fail=false){
 const events=[];let component,selectedRoot;
 const createElement=(type,props,...children)=>({type,props,children});
 const runtime={nativeEnvironment:()=>events.push("read"),reviewEntryAvailable:()=>available,selectPinnedReviewEnvironment:()=>{events.push("select-review");if(fail)throw Error("unavailable")}};
 const req=name=>{events.push(name);if(name==="react-native")return {Platform:{OS:platform},View:"View",Text:"Text",Pressable:"Pressable"};if(name==="react")return {createElement,useRef:()=>({current:false}),useState:init=>[init,value=>{selectedRoot=value}]};if(name==="expo")return {registerRootComponent:value=>{component=value}};if(name==="expo-router")return {ExpoRoot:"Router"};if(name==="expo-router/entry")return {};throw Error(name)};
 req.context=path=>{events.push("routes:"+path);return {}};
 const entry=source("../pre-router-entry.js");
 assert.equal(JSON.parse(source("../package.json")).main,"pre-router-entry.js");
 runInNewContext(entry.replace(/^import \{[^}]+\} from "\.\/src\/lib\/runtimeEnvironment\.ts";/m,"const {nativeEnvironment,reviewEntryAvailable,selectPinnedReviewEnvironment}=__runtime;"),{require:req,__runtime:runtime});
 return {events,component,root:()=>selectedRoot};
}
test("ordinary entry preserves direct Expo Router startup; no chooser when absent or non-iOS",()=>{
 assert.deepEqual(simulate(false).events,["read","expo-router/entry"]);
 assert.deepEqual(simulate(true,"android").events,["react-native","read","expo-router/entry"]);
});
test("visible configured iOS choice seals exact context before evaluating any routes",()=>{
 for(const [index,prefix] of [[2,["read"]],[3,["select-review","read"]]]){
  const fixture=simulate(true);assert.deepEqual(fixture.events,["react-native","react","expo"]);
  const chooser=fixture.component();assert.equal(chooser.children[index].props.accessibilityRole,"button");chooser.children[index].props.onPress();
  assert.deepEqual(fixture.events.slice(3),[...prefix,"expo-router","routes:./app"]);
  assert.equal(fixture.root().type,"Router");
 }
 const failed=simulate(true,"ios",true);failed.component().children[3].props.onPress();assert.deepEqual(failed.events.slice(3),["select-review"]);assert.equal(failed.root(),true);
});
test("embedded environment only exposes selection if exact approved build values supplied",async()=>{
 const prefix="EXPO_PUBLIC_HOOPCHECK_APP_REVIEW_";
 process.env.EXPO_PUBLIC_SUPABASE_URL=normal.supabaseUrl;process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=normal.supabaseKey;process.env.EXPO_PUBLIC_HOOPCHECK_API_URL=normal.apiOrigin;
 delete process.env[prefix+"ENTRY_ENABLED"];
 const dark=await import("../src/lib/runtimeEnvironment.ts?dark");
 assert.equal(dark.reviewEntryAvailable(),false);assert.equal(dark.nativeEnvironment().mode,"ordinary");
 Object.assign(process.env,{[prefix+"ENTRY_ENABLED"]:"true",[prefix+"SUPABASE_URL"]:review.database,[prefix+"API_ORIGIN"]:review.api,[prefix+"APPROVED_API_ORIGIN"]:review.approvedApi,[prefix+"PUBLISHABLE_KEY"]:review.publishableKey,[prefix+"APPROVED_PUBLISHABLE_KEY"]:review.approvedPublishableKey});
 const ready=await import("../src/lib/runtimeEnvironment.ts?ready");assert.equal(ready.reviewEntryAvailable(),true);ready.selectPinnedReviewEnvironment();assert.equal(ready.nativeEnvironment().review.api,review.api);
 process.env[prefix+"APPROVED_API_ORIGIN"]="https://wrong.example.com";
 const drift=await import("../src/lib/runtimeEnvironment.ts?drift");assert.equal(drift.reviewEntryAvailable(),false);assert.equal(drift.nativeEnvironment().mode,"ordinary");
});
