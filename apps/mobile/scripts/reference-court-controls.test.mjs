import { asphaltHomeSurface } from "../src/native/asphaltHome.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import {act,create} from "react-test-renderer";

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const require=createRequire(import.meta.url);
const source=readFileSync(new URL("../components/ReferenceCourt.tsx",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
function fixture({language="en",dark=false,width=390,fontScale=1,role}={}){
 const calls=[],feedback=[];
 const theme={dark,input:dark?"#151515":"#fff",border:"#555",accent:"#ff5400",accentText:"#bf3e00",muted:"#666",foreground:dark?"white":"black",button:"#f75a1f",onButton:"#111",accentSurface:"#fee9de",surface:"#ddd",type:{numbers:{}}};
 const native={Pressable:"Pressable",Text:"Text",TextInput:"TextInput",View:"View",useWindowDimensions:()=>({width,fontScale}),StyleSheet:{create:x=>x,hairlineWidth:.5,absoluteFill:{position:"absolute"}}};
 const stubs={
  "react-native":native,"react-native-svg":{default:"Svg",Path:"Path"},"./CourtCardPress":{CourtCardPress:"Card"},
  "./BrandHeading":{BrandHeading:"BrandHeading"},"@expo/vector-icons":{Ionicons:"Icon"},"expo-router":{useRouter:()=>({push:dest=>calls.push(dest)})},
  "../src/native/asphaltHome":{asphaltHomeSurface},"../src/native/haptics":{useHaptics:()=>kind=>feedback.push(kind)}, "../src/theme":{useEntryTheme:()=>theme},"../src/editorialType":{useEditorialType:()=>()=>({fontSize:15})},
  "../src/native/NativeLanguageProvider":{useNativeLanguage:()=>({language})},
  "../src/native/languageCopy":{nativeDirection:lang=>lang==="ar"||lang==="he"?"rtl":"ltr"},
  "../src/native/featureCopy":{nativeFeatureText:(_,value)=>value},
  "../src/native/playerProfiles":{canBrowsePlayers:value=>value!=="fan"},
  "../src/native/useNativeAccount":{useNativeAccount:()=>({account:role?{user:{accountType:role}}:undefined})},
  "../assets/courtside-arena.webp":1,
 };
 const exports={};vm.runInNewContext(code,{exports,require:key=>Object.hasOwn(stubs,key)?stubs[key]:require(key)});
 return {exports,theme,calls,feedback};
}
const render=async(Component,props)=>{let tree;await act(async()=>{tree=create(React.createElement(Component,props));});return tree;};
const style=values=>Object.assign({},...values.filter(Boolean));

test("Home and Directory share a focusable branded input with stable touch targets and mirrored RTL",async()=>{
 for(const [dark,language] of [[false,"en"],[true,"ar"]]){
  const {exports,theme,feedback}=fixture({dark,language});let edits=[],sent=0,focus=0,blur=0,cleared=0;
  const props={value:"",onChange:x=>edits.push(x),onSubmit:()=>sent++,onFocus:()=>focus++,onBlur:()=>blur++};
  const tree=await render(exports.ReferenceSearchField,props);
  const field=()=>tree.root.findByType("TextInput");
  const shell=()=>tree.root.findByProps({testID:"court-search-field"});
  assert.equal(style(shell().props.style).backgroundColor,undefined);
  assert.equal(field().props.style.textAlign,language==="ar"?"right":"left");
  assert.equal(field().props.keyboardAppearance,dark?"dark":"light");
  const action=tree.root.findByType("Pressable");
  assert.equal(action.props.style({pressed:false}).minHeight,44);
  assert.equal(action.findByType("Icon").props.name,language==="ar"?"arrow-back":"arrow-forward");
  await act(async()=>{field().props.onFocus();field().props.onChangeText("A");action.props.onPress();field().props.onSubmitEditing();});
  assert.equal(style(shell().props.style).borderBottomColor,theme.accentText);
  assert.deepEqual(edits,["A"]);assert.equal(sent,2);
  await act(async()=>field().props.onBlur());
  assert.equal(style(shell().props.style).borderBottomColor,theme.border);
  assert.equal(focus,1);assert.equal(blur,1);
  const directory={...props,clearLabel:"Clear search",onClear:()=>cleared++};
  await act(async()=>tree.update(React.createElement(exports.ReferenceSearchField,directory)));
  assert.equal(tree.root.findAllByType("Pressable").length,0);
  await act(async()=>tree.update(React.createElement(exports.ReferenceSearchField,{...directory,value:"A"})));
  assert.equal(tree.root.findByType("Pressable").props.accessibilityLabel,"Clear search");
  await act(async()=>tree.root.findByType("Pressable").props.onPress());assert.equal(cleared,1);assert.deepEqual(feedback,["tab","tab"]); // Physical buttons only; keyboard submit does not double-pulse.
  await act(async()=>tree.unmount());
 }
});

test("Quick access uses compact columns or full-width rows without changing routes or role visibility",async()=>{
 for(const [width,fontScale,language,expected] of [[390,1,"en","48.5%"],[320,1,"ar","100%"],[390,1.5,"he","100%"]]){
  const {exports,calls}=fixture({width,fontScale,language,role:"fan"});
  const tree=await render(exports.ReferenceCategories,{grid:true});
  const cards=tree.root.findAllByType("Card");
  assert.deepEqual(cards.map(node=>node.props.accessibilityLabel),["Men’s teams","Coaches","Leagues","Women’s basketball"]);
  assert.ok(cards.every(node=>style(node.props.style({pressed:false})).width===expected));
  assert.equal(cards[0].props.accessibilityHint,"Find and review professional teams");
  assert.equal(cards[0].findAllByType("Icon").at(-1).props.name,language==="en"?"arrow-forward":"arrow-back");
  await act(async()=>cards[0].props.onPress());assert.deepEqual(calls,["/teams"]);
  await act(async()=>tree.unmount());
 }
});
