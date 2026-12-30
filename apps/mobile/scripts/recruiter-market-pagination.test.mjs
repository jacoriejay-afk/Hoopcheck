import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import React from "react";
import {act,create} from "react-test-renderer";
import ts from "typescript";
import * as market from "../../../lib/player-market/player-market-client.ts";
import * as board from "../../../lib/player-market/recruiting-board.ts";
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const require=createRequire(import.meta.url);
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const team={team_id:id(100),team_name:"Authorized team",country:"US"};
const job=n=>({id:id(n),team_id:team.team_id,team_name:team.team_name,title:"Opportunity "+n,position:"PG",status:"active",deadline:"2027-01-01T00:00:00Z"});
const applicant=(n,jobId)=>({id:id(200+n),opportunity_id:jobId,player_id:id(400+n),display_name:"Applicant "+n,position:"PG",years_pro:1,status:"submitted",submitted_at:"2026-12-01T00:00:00Z"});
function component(native){
 const Button=({onPress,children,...props})=>React.createElement("button",{...props,onClick:onPress},children);
 const Input=props=>React.createElement("input",props);
 const stubs={"../lib/player-market/recruiting-board":board,"../../../lib/player-market/recruiting-board":board,"./LanguageProvider":{useLanguage:()=>({language:"en"})},"../src/native/NativeLanguageProvider":{useNativeLanguage:()=>({language:"en"})},"../lib/player-market-client":market,"../../../lib/player-market/player-market-client":market,
  "./AppText":{AppText:"span"},"./BrandHeading":{BrandHeading:"h2"},"react-native":{View:"div",Text:"span",ScrollView:"div"},"../src/primitives":{Button,Input,GlassCard:"article"},"../src/theme":{useEntryTheme:()=>({spacing:{md:12,xxl:32,sm:8,xs:4},type:{body:{fontSize:15},metadata:{fontSize:13}},radius:{},entityHero:{}})}};
 const path=native?"../components/RecruiterMarketPanel.tsx":"../../../components/RecruiterMarketPanel.tsx";
 const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,require:name=>stubs[name]??require(name),AbortController});
 return native?exports.RecruiterMarketPanel:exports.default;
}
for(const native of [false,true])test((native?"native":"web")+" Recruiter HQ pages jobs and exact applicants, recovers a bad receipt without writes",async()=>{
 const calls=[];let wrong=false;
 const transport=async op=>{
  calls.push(op);
  if(op.action==="recruiter_teams")return {ok:true,data:[team]};
  if(op.action==="recruiter_jobs")return {ok:true,data:op.offset===0?Array.from({length:24},(_,i)=>job(i+1)):[job(25)]};
  if(op.action==="recruiter_applicants")return {ok:true,data:wrong?[applicant(1,id(99))]:op.offset===0?Array.from({length:24},(_,i)=>applicant(i+1,op.jobId)):[applicant(25,op.jobId)]};
  throw Error("Unexpected mutation");
 };
 const Screen=component(native);let tree;
 const find=text=>tree.root.findAllByType("button").find(b=>b.props.children===text);
 const click=async text=>{const b=find(text);assert.ok(b&&!b.props.disabled,text);await act(async()=>b.props.onClick());};
 await act(async()=>{tree=create(React.createElement(Screen,{transport}));});
 try{
  assert.equal(find("Previous opportunities").props.disabled,true);
  await click("View applicants");assert.equal(find("Previous applicants").props.disabled,true);
  await click("Next applicants");assert.ok(calls.some(op=>op.action==="recruiter_applicants"&&op.jobId===id(1)&&op.offset===24));
  assert.equal(find("Next applicants").props.disabled,true);
  await click("Previous applicants");
  await click("Next opportunities");assert.ok(calls.some(op=>op.action==="recruiter_jobs"&&op.offset===24));assert.equal(find("Next applicants"),undefined);
  assert.equal(find("Next opportunities").props.disabled,true);
  wrong=true;await click("View applicants");assert.ok(find("Refresh and check status"));assert.equal(find("Next applicants"),undefined);
  wrong=false;await click("Refresh and check status");assert.ok(calls.some(op=>op.action==="recruiter_applicants"&&op.jobId===id(25)&&op.offset===0));
  assert.ok(find("Next applicants"));await click("Previous opportunities");assert.equal(find("Next applicants"),undefined);
  assert.ok(calls.every(op=>["recruiter_teams","recruiter_jobs","recruiter_applicants"].includes(op.action)));
 }finally{await act(()=>tree.unmount());}
});
test("recruiter page guards reject oversized, duplicate and cross-job receipts and cap offsets",()=>{
 assert.equal(market.marketNextPageAllowed(0,24),true);assert.equal(market.marketNextPageAllowed(9984,24),false);assert.equal(market.marketNextPageAllowed(0,23),false);
 assert.equal(market.validRecruiterPage([job(1),job(1)]),false);assert.equal(market.validRecruiterPage(Array.from({length:25},(_,i)=>job(i+1))),false);
 assert.equal(market.validRecruiterPage([applicant(1,id(2))],id(1)),false);assert.equal(market.validRecruiterPage([applicant(1,id(1))],id(1)),true);
});
