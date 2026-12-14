import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import React from "react";
import {act,create} from "react-test-renderer";
import ts from "typescript";
import * as history from "../src/native/searchHistory.ts";
import * as searchCopy from "../../../lib/mobile-copy/search-surface-copy.ts";
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const require=createRequire(import.meta.url);
function load(path,stubs,globals={}){
 const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,require:id=>stubs[id]??require(id),...globals});return exports;
}
for(const native of [false,true])test((native?"native":"web")+" search history: select, remove, clear, remount, account switch and failure recovery",async()=>{
 let owner="account-a",failure=false,selected="",language="en";
 const data=new Map(),listeners=new Set();
 const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>{if(failure)throw Error("storage unavailable");data.set(key,value);},removeItem:key=>{if(failure)throw Error("storage unavailable");data.delete(key);}};
 const window={localStorage:storage,addEventListener:(_e,fn)=>listeners.add(fn),removeEventListener:(_e,fn)=>listeners.delete(fn)};
 const asyncStorage={getItem:async k=>storage.getItem(k),setItem:async(k,v)=>storage.setItem(k,v),removeItem:async k=>storage.removeItem(k),multiRemove:async keys=>keys.forEach(k=>data.delete(k))};
 const mod=native?load("../components/RecentSearches.tsx",{"@react-native-async-storage/async-storage":{default:asyncStorage},"react-native":{Text:"Text",View:"View",Pressable:"Pressable"},"../src/theme":{useEntryTheme:()=>({})},"../src/native/useNativeAccount":{useNativeAccount:()=>({account:owner?{user:{id:owner}}:null})},"../src/native/searchHistory":history,"../../../lib/mobile-copy/search-surface-copy":searchCopy,"../src/native/NativeLanguageProvider":{useNativeLanguage:()=>({language})}}):load("../../../components/SearchHistory.tsx",{"../apps/mobile/src/native/searchHistory":history,"../lib/mobile-copy/search-surface-copy":searchCopy},{window});
 let tree,api;
 function Harness(){api=native?mod.useRecentSearches():mod.useSearchHistory(owner);const Component=native?mod.RecentSearches:mod.SearchHistory;return React.createElement(Component,{items:native?api.recents:api.items,error:api.error,language,onSelect:v=>{selected=v;},onRemove:api.remove,onClear:api.clear});}
 const mount=async()=>{if(tree)await act(()=>tree.unmount());await act(async()=>{tree=create(React.createElement(Harness));});};
 const remember=value=>act(async()=>{api.remember(value);});
 const body=()=>JSON.stringify(tree.toJSON());
 const controls=()=>tree.root.findAllByType(native?"Pressable":"button");
 const click=async predicate=>act(async()=>{const b=controls().find(predicate);assert.ok(b,"missing history control");(native?b.props.onPress:b.props.onClick)();});
 const named=(s)=>b=>b.props[native?"accessibilityLabel":"aria-label"]===s;
 try{
  await mount();await remember("Paris");await remember("Baku");await remember("paris");
  assert.deepEqual(Array.from(native?api.recents:api.items),["paris","Baku"]);
  await click(b=>native?b.findAllByType("Text").some(t=>t.props.children==="Baku"):b.props.children==="Baku");assert.equal(selected,"Baku");
  await click(named("Remove search Baku"));assert.doesNotMatch(body(),/Baku/);
  await mount();assert.match(body(),/paris/);
  owner="account-b";await act(async()=>tree.update(React.createElement(Harness)));assert.doesNotMatch(body(),/paris/);await remember("Rome");
  owner="account-a";await act(async()=>tree.update(React.createElement(Harness)));assert.match(body(),/paris/);assert.doesNotMatch(body(),/Rome/);
  language="ar";await act(async()=>tree.update(React.createElement(Harness)));assert.match(body(),/عمليات البحث الأخيرة/);assert.match(body(),/paris/);
  language="en";await act(async()=>tree.update(React.createElement(Harness)));
  failure=true;await click(named("Clear all search history"));assert.match(body(),/Search history is unavailable/);assert.match(body(),/paris/);
  failure=false;await click(named("Clear all search history"));assert.doesNotMatch(body(),/paris/);
  await mount();assert.doesNotMatch(body(),/paris/);
  owner="account-b";await act(async()=>tree.update(React.createElement(Harness)));assert.match(body(),/Rome/);
  owner=null;await act(async()=>tree.update(React.createElement(Harness)));assert.doesNotMatch(body(),/Rome/);
 }finally{if(tree)await act(()=>tree.unmount());}
});
