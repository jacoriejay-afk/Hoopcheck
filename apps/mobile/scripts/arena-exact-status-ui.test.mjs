import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import React from "react";
import ts from "typescript";
import { act,create } from "react-test-renderer";

const require=createRequire(import.meta.url);
const code=ts.transpileModule(readFileSync(new URL("../components/ArenaSelfAttendance.tsx",import.meta.url),"utf8"),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},
}).outputText;
const owner="11111111-1111-4111-8111-111111111111",gameId="22222222-2222-4222-8222-222222222222";

test("Arena receipt loss uses exact private status; empty history never enables a duplicate submit",async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const calls=[];let committed=false,sessionChanged;
 const session={user:{id:owner},access_token:"fixture-token"};
 const account={user:{id:owner,accountType:"player"},features:{canUseLiveGameHub:true,canWriteHoopFeed:true}};
 const supabase={auth:{
   getSession:async()=>({data:{session},error:null}),
   onAuthStateChange(listener){sessionChanged=listener;return {data:{subscription:{unsubscribe(){}}}};},
 }};
 const fixture={
   react:React,"react/jsx-runtime":require("react/jsx-runtime"),
   "react-native":{Text:"text",View:"view",Platform:{OS:"ios"}},
   "expo-router":{useRouter:()=>({push(){throw Error("Unexpected navigation");}})},
   "./BrandMoment":{BrandMoment:"moment"},"./DirectoryIdentity":{DirectoryCrest:"crest"},
   "../src/native/firstPartyJsonFetch":{firstPartyJsonFetch:()=>{throw Error("Unexpected transport");}},
   "../src/native/drafts":{useNativeArenaFeedDraft:()=>()=>false},
   "../src/native/arenaShareDraft":{arenaAttendanceDraft:()=>null},
   "../src/primitives":{Button:"button"},
   "../src/theme":{useEntryTheme:()=>({})},
   "../src/native/useActiveScreen":{useActiveScreen:()=>true},
   "../src/native/useNativeAccount":{useNativeAccount:()=>({account})},
   "../src/lib/supabase":{supabase},
   "../src/native/awaitAbortable":{awaitAbortable:fn=>fn()},
   "../src/native/arenaSelfCheckIn":{
     nativeArenaSelfEnabled:true,
     async readArenaSelfStatus(id,token){assert.equal(id,gameId);assert.equal(token,session.access_token);calls.push("status");return committed?"self_reported":"not_recorded";},
     async readArenaSelfHistory(token){assert.equal(token,session.access_token);calls.push("history");return [];},
     async submitArenaSelf(id,consent,token){assert.equal(id,gameId);assert.equal(consent,true);assert.equal(token,session.access_token);calls.push("submit");committed=true;throw Error("Fixture receipt lost");},
   },
 };
 const componentExports={};
 new Function("require","exports",code)(name=>{
   assert.ok(Object.hasOwn(fixture,name),name);return fixture[name];
 },componentExports);
 let tree;const button=label=>tree.root.findAllByType("button").find(node=>node.props.children===label);
 const tap=async label=>{const control=button(label);assert.ok(control,label);assert.ok(!control.props.disabled);await act(async()=>{await control.props.onPress();});};
 try{
   await act(async()=>{tree=create(React.createElement(componentExports.ArenaSelfAttendance,{owner,gameId}));});
   assert.equal(button("Record my attendance"),undefined);
   await tap("Check attendance for this game");
   await tap("I confirm I attended this game");
   await tap("Record my attendance");
   await tap("View latest attendance history");
   assert.equal(button("Record my attendance"),undefined);
   await act(async()=>{sessionChanged("TOKEN_REFRESHED");});
   assert.equal(button("Record my attendance"),undefined);
   await tap("Check attendance for this game");
   assert.equal(button("Record my attendance"),undefined);
   assert.ok(tree.root.findAllByType("text").some(node=>node.props.children==="Attendance recorded · Unverified"));
   assert.deepEqual(calls,["status","submit","history","status"]);
 }finally{if(tree)await act(async()=>{tree.unmount();});}
});
