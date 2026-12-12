import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import React from "react";
import {act,create} from "react-test-renderer";
import ts from "typescript";
import * as progress from "../src/native/preSignProgress.ts";
import * as checks from "../../../lib/pre-sign/checks.ts";

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const require=createRequire(import.meta.url);

test("web checklist persists by reviewer and restores an uncertain write without replay",async()=>{
 const owners=["00000000-0000-4000-8000-000000000001","00000000-0000-4000-8000-000000000002"];
 let owner=owners[0],notify,fail=false,writes=0,query="";
 const items=new Map();
 const localStorage={
  getItem:key=>items.get(key)??null,
  setItem(key,value){items.set(key,value);writes++;if(fail){fail=false;throw Error("Lost receipt");}},
  removeItem:key=>items.delete(key),
 };
 const stubs={
  "next/link":{default:"a"},
  "next/navigation":{useSearchParams:()=>new URLSearchParams(query)},
  "../../components/ContractRedFlagCheck":{default:() => null},
  "../../components/PreSignPayHistory":{default:() => null},
  "../../lib/pre-sign/checks":checks,
  "../../apps/mobile/src/native/preSignProgress":progress,
  "../../lib/supabase":{supabase:{auth:{onAuthStateChange(cb){notify=()=>cb(owner?"SIGNED_IN":"SIGNED_OUT",owner?{user:{id:owner}}:null);notify();return {data:{subscription:{unsubscribe(){}}}};}}}},
 };
 const source=readFileSync(new URL("../../../app/pre-sign/page.tsx",import.meta.url),"utf8");
 const code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,require:id=>stubs[id]??require(id),window:{localStorage},URLSearchParams,process:{env:{NEXT_PUBLIC_HOOPCHECK_PLAYER_REFERENCES_ENABLED:"true"}}});
 let tree;const mount=()=>act(async()=>{tree=create(React.createElement(exports.default));});
 const checkbox=()=>tree.root.findAllByType("input")[0];
 const clickButton=text=>act(async()=>tree.root.findAllByType("button").find(b=>b.props.children===text).props.onClick());
 await mount();
 try{
  assert.ok(tree.root.findAllByType("a").some(link=>link.props.href==="/messages"));
  fail=true;await act(async()=>checkbox().props.onChange());
  assert.equal(checkbox().props.disabled,true);await clickButton("Reload checklist");
  assert.equal(checkbox().props.checked,true);assert.equal(writes,1);
  owner=owners[1];await act(async()=>notify());assert.equal(checkbox().props.checked,false);
  owner=owners[0];await act(async()=>notify());assert.equal(checkbox().props.checked,true);
  await act(()=>tree.unmount());await mount();assert.equal(checkbox().props.checked,true);
  await clickButton("Reset checklist");assert.equal(checkbox().props.checked,false);assert.equal(items.size,0);
  const club="00000000-0000-4000-8000-000000000003";
  const navigate=async value=>{query=value;await act(async()=>tree.update(React.createElement(exports.default)));};
  const men="directory=men&teamId="+club,women="directory=women&teamId="+club;
  await navigate(men);assert.equal(checkbox().props.checked,false);
  await act(async()=>checkbox().props.onChange());assert.equal(checkbox().props.checked,true);
  await navigate(women);assert.equal(checkbox().props.checked,false);
  await navigate(men);assert.equal(checkbox().props.checked,true);
  owner=null;await act(async()=>notify());assert.equal(checkbox().props.checked,false);assert.ok(!tree.root.findAllByType("a").some(link=>link.props.href==="/messages"));
  await act(async()=>checkbox().props.onChange());assert.equal(checkbox().props.checked,true);
  owner=owners[1];await act(async()=>notify());assert.equal(checkbox().props.checked,false);
  owner=owners[0];await act(async()=>notify());assert.equal(checkbox().props.checked,true);
  await navigate("");assert.equal(checkbox().props.checked,false);
  await navigate(men);await clickButton("Reset checklist");assert.equal(checkbox().props.checked,false);
  owner=null;await act(async()=>notify());assert.equal(checkbox().props.checked,true);
  await clickButton("Reset checklist");assert.equal(items.size,0);
 }finally{await act(()=>tree.unmount());}
});
