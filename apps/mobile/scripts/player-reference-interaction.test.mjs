import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import React from "react";
import {act,create} from "react-test-renderer";
import ts from "typescript";
import * as transport from "../src/native/playerReferences.ts";
import {awaitAbortable} from "../src/native/awaitAbortable.ts";
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const require=createRequire(import.meta.url);
const ids=["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222","33333333-3333-4333-8333-333333333333"];
const connectionId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
// UI/transport fixture complements the independent PostgreSQL actor matrix;
// it does not replace the actual SQL permission and persistence rehearsal.
for(const native of [false,true])test((native?"native":"web")+" private reference journey: request, peer consent, reload, withdrawal, decline and denial",async()=>{
 let actor=ids[0],state="none",lost=false,writes=0,blocked=false;
 const subscribers=new Set();
 const env={NEXT_PUBLIC_HOOPCHECK_PLAYER_REFERENCES_ENABLED:"true",EXPO_PUBLIC_HOOPCHECK_PLAYER_REFERENCES_ENABLED:"true",EXPO_PUBLIC_HOOPCHECK_API_URL:"https://hoopcheck.online"};
 const session=()=>({user:{id:actor},access_token:"fixture-"+actor});
 const supabase={auth:{getSession:async()=>({data:{session:session()},error:null}),onAuthStateChange:fn=>{subscribers.add(fn);return {data:{subscription:{unsubscribe(){subscribers.delete(fn);}}}};}}};
 const request=async(url,opts)=>{
  assert.equal(url,"https://hoopcheck.online/api/player-references");assert.equal(opts.headers.Authorization,"Bearer fixture-"+actor);assert.equal(opts.cache,"no-store");
  const input=JSON.parse(opts.body);assert.equal(input.connectionId,connectionId);
  if(actor===ids[2]||blocked&&input.action!=="revoke")return {ok:false,status:403,url,redirected:false};
  if(input.action!=="read"){
   writes++;
   if(input.action==="request"){assert.equal(actor,ids[0]);if(state==="none")state="pending";}
   else if(input.action==="accept"||input.action==="decline"){assert.equal(actor,ids[1]);assert.equal(state,"pending");state=input.action==="accept"?"accepted":"declined";}
   else if(input.action==="revoke"){assert.ok(["pending","accepted"].includes(state));state="revoked";}
   if(lost){lost=false;throw Error("Lost acknowledgement");}
  }
  return {ok:true,url,redirected:false,json:async()=>({state,canRequest:state==="none"&&actor===ids[0],canRespond:state==="pending"&&actor===ids[1],canRevoke:state==="pending"||state==="accepted"})};
 };
 const stubs={
  "../lib/supabase":{supabase},"../src/lib/supabase":{supabase},
  "../apps/mobile/src/native/playerReferences":{...transport,requestPlayerReference:(...args)=>transport.requestPlayerReference(...args,request)},
  "../src/native/playerReferences":transport,
  "../apps/mobile/src/native/awaitAbortable":{awaitAbortable},"../src/native/awaitAbortable":{awaitAbortable},
  "../src/native/firstPartyJsonFetch":{firstPartyJsonFetch:request},
  "../src/theme":{useEntryTheme:()=>({})},"../src/primitives":{Button:"Button"},"react-native":{Text:"Text",View:"View"},
 };
 const source=readFileSync(new URL(native?"../components/PlayerReferencePanel.tsx":"../../../components/PlayerReferencePanel.tsx",import.meta.url),"utf8");
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,require:id=>stubs[id]??require(id),process:{env},window:{location:{origin:"https://hoopcheck.online"}},URL,setTimeout,clearTimeout,AbortController});
 const Panel=native?exports.PlayerReferencePanel:exports.default;
 let tree;
 const mount=async who=>{if(tree)await act(()=>tree.unmount());actor=who;await act(()=>{tree=create(React.createElement(Panel,{userId:who,connectionId,offline:false}));});};
 const buttons=()=>tree.root.findAllByType(native?"Button":"button");
 const has=label=>buttons().some(b=>b.props.children===label);
 const click=label=>act(async()=>{const b=buttons().find(x=>x.props.children===label);assert.ok(b,label);(native?b.props.onPress:b.props.onClick)();});
 const body=()=>JSON.stringify(tree.toJSON());
 try{
  await mount(ids[0]);await click("Check reference status");assert.ok(has("Request reference consent"));
  lost=true;await click("Request reference consent");assert.match(body(),/Refresh before retrying/);assert.equal(writes,1);assert.equal(state,"pending");
  await click("Check reference status");assert.match(body(),/Awaiting consent/);assert.ok(!has("Agree to discuss"));assert.equal(writes,1);
  await mount(ids[1]);await click("Check reference status");assert.ok(has("Agree to discuss"));await click("Agree to discuss");assert.match(body(),/Agreed to discuss/);assert.equal(state,"accepted");
  await mount(ids[0]);await click("Check reference status");assert.match(body(),/Agreed to discuss/);
  blocked=true;await click("Withdraw consent / request");assert.match(body(),/Consent withdrawn/);assert.equal(state,"revoked");assert.ok(!has("Request reference consent"));
  blocked=false;await mount(ids[1]);await click("Check reference status");assert.match(body(),/Consent withdrawn/);
  actor=ids[2];await act(()=>{for(const cb of subscribers)cb("SIGNED_IN",session());});assert.doesNotMatch(body(),/Consent withdrawn/);
  await mount(ids[2]);await click("Check reference status");assert.match(body(),/Reference state unavailable/);assert.ok(!has("Agree to discuss"));
  state="pending";await mount(ids[1]);await click("Check reference status");await click("Decline");assert.match(body(),/Declined/);assert.equal(state,"declined");
  state="expired";await click("Check reference status");assert.match(body(),/Request expired/);assert.ok(!has("Agree to discuss"));
 }finally{if(tree)await act(()=>tree.unmount());}
});
