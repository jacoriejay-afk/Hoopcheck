import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import React from "react";
import {act,create} from "react-test-renderer";
import ts from "typescript";
import {parsePayHistory} from "../../../lib/pre-sign/pay-history.ts";
import {awaitAbortable} from "../src/native/awaitAbortable.ts";

import {readPreSignPayHistory} from "../src/native/preSignPayHistoryClient.ts";

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const require=createRequire(import.meta.url);
const month={month:"2026-09-01",total:3,on_time:1,late:2,missing:0};
test("payment history rejects small samples, unexpected fields and contradictory totals",()=>{
 for(const months of [[{...month,total:2,late:1}],[{...month,player_id:"private"}],[{...month,total:4}],[month,month]]){
  assert.throws(()=>parsePayHistory({months}));
 }
});
test("native Pre-Sign recovers from denial, distinguishes empty history and clears results on a session change",async()=>{
 let status=403,months=[],event;
 const owner="00000000-0000-4000-8000-000000000001",teamId="00000000-0000-4000-8000-000000000002";
 const stubs={
  "../src/native/preSignPayHistoryClient":{readPreSignPayHistory},
  "react-native":{View:"View",Text:"Text"},
  "../src/theme":{useEntryTheme:()=>({})},
  "../src/primitives":{Button:"Button"},
  "../src/native/useActiveScreen":{useActiveScreen:()=>true},
  "../src/native/awaitAbortable":{awaitAbortable},
  "../../../lib/pre-sign/pay-history":{parsePayHistory},
  "../src/lib/supabase":{supabase:{auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:"test"}}}),onAuthStateChange:fn=>{event=fn;return {data:{subscription:{unsubscribe(){}}}};}}}},
  "../src/native/firstPartyJsonFetch":{firstPartyJsonFetch:async(url,init)=>{
   assert.equal(url,"https://fixture.invalid/api/team-pay-checkins?teamId="+teamId);
   assert.equal(init.headers.Authorization,"Bearer test");
   return {url,status,ok:status===200,redirected:false,json:async()=>({months})};
  }},
 };
 const code=ts.transpileModule(readFileSync(new URL("../components/PreSignPayHistory.tsx",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,require:id=>stubs[id]??require(id),setTimeout,clearTimeout,AbortController,process:{env:{EXPO_PUBLIC_HOOPCHECK_API_URL:"https://fixture.invalid"}}});
 let tree;await act(()=>{tree=create(React.createElement(exports.PreSignPayHistory,{teamId,owner}));});
 const load=()=>act(async()=>{tree.root.findByType("Button").props.onPress();});
 try{
  await load();assert.match(JSON.stringify(tree.toJSON()),/unavailable for this account/);
  status=200;await load();assert.match(JSON.stringify(tree.toJSON()),/No month has enough/);
  months=[month];await load();assert.match(JSON.stringify(tree.toJSON()),/2026-09/);
  await act(()=>event("SIGNED_OUT"));assert.doesNotMatch(JSON.stringify(tree.toJSON()),/2026-09/);
 }finally{await act(()=>tree.unmount());}
});

test("web Pre-Sign payment reports enforce initiating account, recover denial and clear private reports on session change",async()=>{
 let status=403,months=[],event,scopeOwner="00000000-0000-4000-8000-000000000001",requests=0;
 const owner=scopeOwner,teamId="00000000-0000-4000-8000-000000000002",url="https://hoopcheck.online/api/team-pay-checkins?teamId="+teamId;
 const stubs={
  "../lib/verified-scope":{verified:async()=>({owner:scopeOwner,bearer:"Bearer test"}),assertCurrentScope:async scope=>{assert.equal(scope.owner,scopeOwner);}},
  "../lib/pre-sign/pay-history":{parsePayHistory},
  "../apps/mobile/src/native/awaitAbortable":{awaitAbortable},
  "../lib/supabase":{supabase:{auth:{onAuthStateChange:fn=>{event=fn;return {data:{subscription:{unsubscribe(){}}}};}}}},
 };
 const code=ts.transpileModule(readFileSync(new URL("../../../components/PreSignPayHistory.tsx",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,require:id=>stubs[id]??require(id),setTimeout,clearTimeout,AbortController,URL,window:{location:{origin:"https://hoopcheck.online"}},fetch:async(target,init)=>{
  requests++;assert.equal(target,url);assert.equal(init.headers.Authorization,"Bearer test");assert.equal(init.cache,"no-store");
  return {url,status,ok:status===200,redirected:false,json:async()=>({months})};
 }});
 let tree;await act(()=>{tree=create(React.createElement(exports.default,{teamId,owner}));});
 const load=()=>act(async()=>{tree.root.findByType("button").props.onClick();});
 try{
  await load();assert.match(JSON.stringify(tree.toJSON()),/unavailable for this account/);
  status=200;await load();assert.match(JSON.stringify(tree.toJSON()),/No month has enough/);
  months=[month];await load();assert.match(JSON.stringify(tree.toJSON()),/2026-09/);
  await act(()=>event("SIGNED_OUT"));assert.doesNotMatch(JSON.stringify(tree.toJSON()),/2026-09/);
  scopeOwner=teamId;const before=requests;await load();assert.equal(requests,before);assert.match(JSON.stringify(tree.toJSON()),/could not be loaded/);
 }finally{await act(()=>tree.unmount());}
});
