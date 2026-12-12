import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import React from "react";
import {act,create} from "react-test-renderer";
import ts from "typescript";
import * as market from "../../../lib/player-market/player-market-client.ts";
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const require=createRequire(import.meta.url);
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const job={id:id(1),team_name:"Fixture",country:"US",title:"Guard",position:"PG",description:"Fixture",deadline:"2027-01-01T00:00:00Z"};
function component(native){
 const Button=({onPress,children,...props})=>React.createElement("button",{...props,onClick:onPress},children);
 const Pressable=({onPress,children,...props})=>React.createElement("button",{...props,onClick:onPress},children);
 const stubs={"../lib/player-market-client":market,"../../../lib/player-market/player-market-client":market,
 "react-native":{View:"div",Text:"span",ScrollView:"div",Switch:"input",Pressable},"../src/primitives":{Button,Input:"input",GlassCard:"article"},"../src/theme":{useEntryTheme:()=>({type:{},radius:{},entityHero:{}})}};
 const path=native?"../components/PlayerMarketPanel.tsx":"../../../components/PlayerMarketPanel.tsx";
 const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,require:name=>stubs[name]??require(name),AbortController,setTimeout,clearTimeout});
 return native?exports.PlayerMarketPanel:exports.default;
}
for(const native of [false,true])test((native?"native":"web")+" Player Market fences an in-flight mutation, cancels on scope change and recovers on the new transport",async()=>{
 const Screen=component(native),calls=[];let release,signal,tree;
 const old=async(op,s)=>{
  calls.push(op);
  if(op.action==="jobs")return {ok:true,data:[job]};
  if(op.action==="save_job"){signal=s;return new Promise(resolve=>{release=resolve;});}
  return {ok:true,data:[]};
 };
 const next=async(op)=>{calls.push(op);return {ok:true,data:op.action==="jobs"?[job]:null};};
 const render=transport=>React.createElement(Screen,{transport,canPlay:true,canRecruit:false});
 const textOf=node=>typeof node==="string"?node:typeof node==="number"?String(node):Array.isArray(node)?node.map(textOf).join(""):node?.props?.children?textOf(node.props.children):"";
 const button=label=>tree.root.findAllByType("button").find(b=>textOf(b.props.children)===label);
 const save=native?"Save opportunity":"Save";
 const settle=async()=>{if(native)await new Promise(r=>setTimeout(r,250));};
 await act(async()=>{tree=create(render(old));});await act(settle);
 try{
  const target=button(save);assert.ok(target);
  await act(async()=>{target.props.onClick();target.props.onClick();});
  assert.equal(calls.filter(x=>x.action==="save_job").length,1);
  assert.ok(signal&&!signal.aborted);
  assert.equal(button("Free agents").props.disabled,true);
  await act(async()=>{button("Free agents").props.onClick();});
  assert.equal(calls.some(x=>x.action==="discover"),false);
  await act(async()=>tree.update(render(next)));assert.equal(signal.aborted,true);
  await act(settle);
  await act(async()=>release({ok:true,data:null}));
  assert.equal(JSON.stringify(tree.toJSON()).includes("Opportunity saved."),false);
  assert.ok(button(save)&&!button(save).props.disabled);
  await act(async()=>button(save).props.onClick());await act(settle);
  assert.equal(calls.filter(x=>x.action==="save_job").length,2);
  assert.equal(JSON.stringify(tree.toJSON()).includes("Opportunity saved."),true);
 }finally{await act(async()=>tree.unmount());}
});
