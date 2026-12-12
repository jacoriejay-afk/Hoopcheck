import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import React from "react";
import {act,create} from "react-test-renderer";
import ts from "typescript";
import * as guidance from "../src/native/intelligenceGuide.ts";

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const require=createRequire(import.meta.url);
for(const native of [false,true]){
 test(`Guidance lookup, recovery and source selection on ${native?"native":"web"}`,async()=>{
  const destinations=[];
  const modules={
   "expo-router":{useRouter:()=>({push:path=>destinations.push(path)})},
   "next/link":{__esModule:true,default:"a"},
   "react-native":{View:"View",Text:"Text"},
   "../src/primitives":{GlassCard:"Card",Button:"Button",Input:"Input"},
   "../src/theme":{useEntryTheme:()=>({})},
  };
  const path=native?"../components/IntelligenceGuide.tsx":"../../../components/IntelligenceGuide.tsx";
  const source=readFileSync(new URL(path,import.meta.url),"utf8");
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  const exports={};
  vm.runInNewContext(code,{exports,require:id=>id.endsWith("/intelligenceGuide")?guidance:modules[id]??require(id)});
  let tree;
  await act(()=>{tree=create(React.createElement(native?exports.IntelligenceGuide:exports.default));});
  const button=label=>tree.root.findAllByType(native?"Button":"button").find(node=>node.props.children===label);
  const press=label=>act(()=>button(label).props[native?"onPress":"onClick"]());
  try{
   await press("Ask a basketball question");
   const input=tree.root.findByType(native?"Input":"input");
   const type=value=>act(()=>native?input.props.onChangeText(value):input.props.onChange({target:{value}}));
   const submit=()=>native?press("Find guidance"):act(()=>tree.root.findByType("form").props.onSubmit({preventDefault(){}}));
   assert.equal(button("Find guidance").props.disabled,true);
   await type("Who won yesterday?");await submit();
   assert.match(JSON.stringify(tree.toJSON()),/No supported guidance matched/);
   await type("How can I verify a club?");await submit();
   assert.match(JSON.stringify(tree.toJSON()),/Confirm the current club/);
   for(const topic of guidance.intelligenceTopics){
    await press(topic.title);
    assert.ok(JSON.stringify(tree.toJSON()).includes(topic.answer));
    if(native){
     await press("Open related HoopCheck tool");
     assert.equal(destinations.at(-1),topic.webPath==="/pre-sign"?"/pre-sign":topic.nativePath);
    }else assert.equal(tree.root.findByType("a").props.href,topic.webPath);
   }
   await press("Close guidance");
   assert.equal(tree.root.findAllByType(native?"Input":"input").length,0);
  }finally{await act(()=>tree.unmount());}
 });
}
