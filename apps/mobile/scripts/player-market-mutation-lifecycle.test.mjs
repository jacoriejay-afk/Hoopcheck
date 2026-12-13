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
 const next=async(op)=>{calls.push(op);return {ok:true,data:op.action==="jobs"?[job]:op.action==="my_applications"?[]:null};};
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

for(const native of [false,true])test((native?"native":"web")+" job board reflects owned application status, supports withdrawal and blocks known duplicates",async()=>{
 const Screen=component(native),calls=[];let rows=[],tree,invalid=false;
 const application={id:id(2),opportunity_id:job.id,status:"submitted",submitted_at:"2026-12-12T00:00:00Z"};
 const transport=async(op)=>{
  calls.push(op);
  if(op.action==="jobs")return {ok:true,data:[job]};
  if(op.action==="my_applications")return {ok:true,data:invalid?[application,application]:rows};
  if(op.action==="apply"){rows=[application];return {ok:true,data:application.id};}
  if(op.action==="withdraw"){rows=[{...application,status:"withdrawn"}];return {ok:true,data:true};}
  throw Error("Unexpected "+op.action);
 };
 const textOf=node=>typeof node==="string"?node:Array.isArray(node)?node.map(textOf).join(""):node?.props?.children?textOf(node.props.children):"";
 const button=label=>tree.root.findAllByType("button").find(b=>textOf(b.props.children)===label);
 const settle=async()=>{if(native)await new Promise(r=>setTimeout(r,250));};
 const click=async label=>{const b=button(label);assert.ok(b&&!b.props.disabled,label);await act(async()=>b.props.onClick());await act(settle);};
 const renderedText=node=>typeof node==="string"?node:Array.isArray(node)?node.map(renderedText).join(""):node?.children?renderedText(node.children):"";
 const json=()=>renderedText(tree.toJSON());
 await act(async()=>{tree=create(React.createElement(Screen,{transport,canPlay:true,canRecruit:false}));});await act(settle);
 try{
  assert.equal(button("Apply").props.disabled,true);
  const field=tree.root.findAllByType("input").find(x=>native?x.props.accessibilityLabel==="Consent to share recruiting profile":x.props.type==="checkbox");
  assert.ok(field);await act(async()=>native?field.props.onValueChange(true):field.props.onChange({target:{checked:true}}));
  await click("Apply");assert.match(json(),/Submitted/);assert.match(json(),new RegExp(job.id));assert.equal(calls.filter(x=>x.action==="apply").length,1);
  await click("Job board");assert.match(json(),/Application: Submitted/);assert.equal(button("Apply"),undefined);
  await click("View application history");await click("Withdraw");assert.match(json(),/Withdrawn/);assert.equal(button("Withdraw"),undefined);
  await click("Job board");assert.match(json(),/Application: Withdrawn/);assert.equal(button("Apply"),undefined);
  assert.equal(calls.filter(x=>x.action==="withdraw").length,1);
  invalid=true;await click("Applications");assert.match(json(),/could not be loaded/i);assert.equal(button("Withdraw"),undefined);
  invalid=false;await click("Refresh and check status");assert.match(json(),/Withdrawn/);assert.equal(calls.filter(x=>x.action==="apply").length,1);
 }finally{await act(async()=>tree.unmount());}
});
test("application history rejects ambiguous IDs, malformed receipts and records beyond the bounded contract",()=>{
 const a={id:id(2),opportunity_id:id(3),status:"closed",submitted_at:"2026-12-12T00:00:00Z"};
 assert.equal(market.validMarketApplicationHistory([a]),true);
 assert.equal(market.validMarketApplicationHistory([a,{...a,id:id(4)}]),false);
 assert.equal(market.validMarketApplicationHistory([a,{...a,opportunity_id:id(4)}]),false);
 assert.equal(market.validMarketApplicationHistory([{...a,status:"unknown"}]),false);
 assert.equal(market.validMarketApplicationHistory(Array(101).fill(a)),false);
 assert.equal(market.marketApplicationForJob([a],id(3)),a);
});
