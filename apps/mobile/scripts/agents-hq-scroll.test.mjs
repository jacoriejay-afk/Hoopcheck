import {test} from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import vm from "node:vm";
import {createRequire} from "node:module";
import ts from "typescript";
import React from "react";
import {act,create} from "react-test-renderer";

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const require=createRequire(import.meta.url);
const code=ts.transpileModule(readFileSync(new URL("../app/account/agents-hq.tsx",import.meta.url),"utf8"),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}
}).outputText;
async function fixture(role,{tier="pro",showPremium=false}={}){
 const paths=[],exports={};
 const stubs={
  "react-native":{ScrollView:"ScrollView",Text:"Text",View:"View"},
  "../../components/AppText":{AppText:"Text"},
  "expo-router":{useRouter:()=>({push:value=>paths.push(value)})},
  "../../components/PremiumTalentWorkbench":{PremiumTalentWorkbench:"PremiumTalentWorkbench"},
  "../../src/primitives":{Button:"Button",GlassCard:"Card"},
  "../../src/theme":{useEntryTheme:()=>({background:"#101010",foreground:"#fff",muted:"#aaa",spacing:{lg:16,xl:24,sm:8,md:12},type:{ui:{},body:{},title:{},section:{}}})},
  "../../src/native/useNativeAccount":{useNativeAccount:()=>({account:role?{user:{id:"fixture-owner",accountType:role},tier,hasPaidMembership:tier!=="free"}:null,loading:!role,retry:()=>{}})},
 };
 vm.runInNewContext(code,{exports,process:{env:{EXPO_PUBLIC_HOOPCHECK_PREMIUM_TALENT_WORKBENCH:String(showPremium)}},require:key=>Object.hasOwn(stubs,key)?stubs[key]:require(key)});
 let tree;await act(async()=>{tree=create(React.createElement(exports.default));});
 return {tree,paths};
}
test("all Agent HQ actions sit in one bounded scroll viewport for agent and scout",async()=>{
 for(const role of ["agent","scout"]){
  const {tree,paths}=await fixture(role);
  const scroll=tree.root.findByType("ScrollView");
  assert.equal(scroll.props.style.flex,1);
  assert.equal(scroll.props.contentContainerStyle.maxWidth,680);
  assert.ok(scroll.props.contentContainerStyle.paddingBottom>=24);
  const buttons=scroll.findAllByType("Button");
  assert.equal(buttons.length,6);
  await act(async()=>{for(const button of buttons)button.props.onPress();});
  assert.deepEqual(paths,["/players","/teams","/connections","/account/network?kind=agents","/account/agent-studio","/account/creator-studio"]);
  for(const path of paths)assert.ok(existsSync(new URL(`../app${path.split("?")[0]}.tsx`,import.meta.url)),path+" must be an actual Expo Router file");
  await act(async()=>tree.unmount());
 }
});
test("other and unverified accounts do not render private HQ action cards",async()=>{
 for(const role of ["fan",null]){
  const {tree,paths}=await fixture(role);
  assert.equal(tree.root.findAllByType("Card").length,0);
  assert.deepEqual(paths,[]);
  await act(async()=>tree.unmount());
 }
});

test("Premium workbench stays in the same scroll view and requires both the flag and the correct paid role",async()=>{
 for(const [role,tier,showPremium,expected] of [["agent","premium",true,1],["scout","pro",true,0],["agent","premium",false,0],["fan","premium",true,0]]){
  const {tree}=await fixture(role,{tier,showPremium});
  assert.equal(tree.root.findAllByType("PremiumTalentWorkbench").length,expected);
  if(expected)assert.equal(tree.root.findByType("ScrollView").findByType("PremiumTalentWorkbench").props.role,role);
  await act(async()=>tree.unmount());
 }
});
