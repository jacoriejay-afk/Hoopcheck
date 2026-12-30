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
const job=n=>({id:id(n),team_name:"Fixture",country:"US",title:"Guard "+n,position:"PG",description:"Full opportunity details",deadline:"2027-01-01T00:00:00Z",recruiter_display_name:"Verified recruiter",match_reason:"Position"});
function load(path,stubs){
 const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,require:name=>stubs[name]??require(name),AbortController});
 return exports;
}
function component(native){
 const hook=load(native?"../src/native/useMarketAlerts.ts":"../../../lib/use-market-alerts.ts",{"./player-market-client":market,"../../../../lib/player-market/player-market-client":market});
 const Button=({onPress,children,...props})=>React.createElement("button",{...props,onClick:onPress},children);
 const stubs={"../lib/use-market-alerts":hook,"../src/native/useMarketAlerts":hook,"./AppText":{AppText:"span"},"./BrandHeading":{BrandHeading:"h2"},"react-native":{ScrollView:"div",Text:"span",Switch:"switch"},"../src/primitives":{Button,GlassCard:"article",Input:"input"},"../src/theme":{useEntryTheme:()=>({spacing:{md:12,xxl:32,sm:8,xs:4},type:{body:{fontSize:15},metadata:{fontSize:13}}})}};
 const screen=load(native?"../components/MarketAlertsPanel.tsx":"../../../components/MarketAlertsPanel.tsx",stubs);
 return native?screen.MarketAlertsPanel:screen.default;
}
for(const native of [false,true])test((native?"native":"web")+" matching alerts apply only with per-job consent, refresh after success and recover without replay",async()=>{
 const Screen=component(native);let tree,rows=[job(1),job(2)],deny=false,release,signal;
 const calls=[],preferences={enabled:true,position:"PG",country:"US"};
 const transport=async(op,s)=>{
  calls.push(op);
  if(op.action==="my_alert_preferences")return {ok:true,data:preferences};
  if(op.action==="my_matching_alerts")return {ok:true,data:rows};
  if(op.action==="apply"){
   if(deny)return {ok:false,error:"Application change could not be confirmed. Check Applications before retrying."};
   signal=s;return new Promise(resolve=>{release=()=>{rows=rows.filter(j=>j.id!==op.jobId);resolve({ok:true,data:id(9)});};});
  }
  throw Error("Unexpected "+op.action);
 };
 const render=t=>React.createElement(Screen,{transport:t});
 const buttons=label=>tree.root.findAllByType("button").filter(b=>b.props.children===label);
 const switches=()=>native?tree.root.findAllByType("switch").filter(x=>x.props.accessibilityLabel==="Consent to share recruiting profile"):tree.root.findAllByType("input").filter(x=>x.props.type==="checkbox").slice(1);
 const consent=async(index,value)=>{const s=switches()[index];await act(async()=>native?s.props.onValueChange(value):s.props.onChange({target:{checked:value}}));};
 await act(async()=>{tree=create(render(transport));});
 try{
  assert.equal(buttons("Apply").length,2);assert.ok(buttons("Apply").every(b=>b.props.disabled));
  assert.match(JSON.stringify(tree.toJSON()),/Full opportunity details/);
  await consent(0,true);assert.equal(buttons("Apply")[0].props.disabled,false);assert.equal(buttons("Apply")[1].props.disabled,true);
  const apply=buttons("Apply")[0].props.onClick;
  await act(async()=>{apply();apply();});assert.equal(calls.filter(x=>x.action==="apply").length,1);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(x=>x.action==="apply"))),{action:"apply",jobId:id(1),shareConsent:true});
  assert.ok(signal&&!signal.aborted);assert.ok(buttons("Apply").every(b=>b.props.disabled));
  await act(async()=>release());assert.equal(buttons("Apply").length,1);assert.equal(buttons("Apply")[0].props.disabled,true);assert.match(JSON.stringify(tree.toJSON()),/Application submitted/);
  deny=true;await consent(0,true);await act(async()=>buttons("Apply")[0].props.onClick());
  assert.match(JSON.stringify(tree.toJSON()),/Check Applications/);assert.equal(buttons("Apply").length,0);
  await act(async()=>buttons("Retry")[0].props.onClick());assert.equal(buttons("Apply")[0].props.disabled,true);assert.equal(calls.filter(x=>x.action==="apply").length,2);
  deny=false;await consent(0,true);await act(async()=>buttons("Apply")[0].props.onClick());const pending=signal;
  const other=async op=>({ok:true,data:op.action==="my_alert_preferences"?{enabled:false,position:"",country:""}:[]});
  await act(async()=>tree.update(render(other)));assert.equal(pending.aborted,true);
  await act(async()=>release());assert.equal(buttons("Apply").length,0);assert.doesNotMatch(JSON.stringify(tree.toJSON()),/Application submitted|Verified recruiter/);
 }finally{await act(async()=>tree.unmount());}
});
