import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import React from "react";
import {act,create} from "react-test-renderer";
import ts from "typescript";
import * as command from "../../../lib/hoopgroups/group-credit-command.mjs";

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const require=createRequire(import.meta.url);
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const owner=id(1),view={directory:"women",clubId:id(2),groupId:id(3),postId:id(4)},nonce=id(5);
const compile=(path,stubs={})=>{
 const compiled=ts.transpileModule(read(path),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};
 vm.runInNewContext(compiled,{exports,require:name=>stubs[name]??require(name),AbortController,Date,
  document:{visibilityState:"visible",addEventListener(){},removeEventListener(){}}});
 return exports;
};
const wait=()=>new Promise(resolve=>setTimeout(resolve,0));
const button=({onPress,children,...props})=>React.createElement("button",{...props,onClick:onPress},children);
function fixture(accepted,native){
 let session={user:{id:owner},access_token:"signed.fixture.token"},changed;
 const calls=[];
 const client={auth:{getSession:async()=>({data:{session},error:null}),onAuthStateChange:fn=>{changed=fn;return {data:{subscription:{unsubscribe:()=>{changed=undefined;}}}};}}};
 const request=async(url,init)=>{
  calls.push({url,init});
  return {ok:true,redirected:false,url,json:async()=>init.method==="GET"
   ?{ok:true,invite:{inviteToken:nonce,kind:"collaboration",authorLabel:"clubinsider",expiresAt:new Date(Date.now()+86400000).toISOString()}}
   :{ok:true,state:JSON.parse(init.body).action==="accept"?"accepted":"declined"}};
 };
 const commandModule={...command,groupCreditCommandsAccepted:accepted,
  createGroupCreditInboxClient:opts=>command.createGroupCreditInboxClient({...opts,request}),
  createGroupCreditCommandClient:opts=>command.createGroupCreditCommandClient({...opts,request})};
 const hook=compile("../../../lib/team-hq/use-scoped-fan-invitation.ts",{"../hoopgroups/group-credit-command.mjs":commandModule});
 const web={"../lib/supabase":{supabase:client},"../lib/hoopgroups/group-credit-command.mjs":commandModule,"../lib/team-hq/use-scoped-fan-invitation":hook};
 const mobile={"react-native":{View:"div"},"./AppText":{AppText:"span"},"../src/primitives":{Button:button},"../src/lib/supabase":{supabase:client},
  "../src/theme":{useEntryTheme:()=>({foreground:"#fff",muted:"#bbb"})},"../src/native/useActiveScreen":{useActiveScreen:()=>true},
  "../src/native/firstPartyJsonFetch":{firstPartyJsonFetch:request},"../../../lib/hoopgroups/group-credit-command.mjs":commandModule,
  "../../../lib/team-hq/use-scoped-fan-invitation":hook};
 return {calls,Component:compile(native?"../components/ScopedFanGroupInvitation.tsx":"../../../components/ScopedFanGroupInvitation.tsx",native?mobile:web).default,
  signOut:()=>{session=null;changed?.("SIGNED_OUT");}};
}
for(const native of [false,true]){
 const label=native?"native":"web";
 test(label+" stays dark before rollout and only reads the exact post on tap",async()=>{
  const f=fixture(false,native);let tree;
  await act(async()=>{tree=create(React.createElement(f.Component,{owner,view}));await wait();});
  assert.equal(tree.toJSON(),null);assert.deepEqual(f.calls,[]);
  await act(async()=>tree.unmount());
 });
 test(label+" accept and decline use only the displayed recipient nonce; signout clears it",async()=>{
  for(const action of ["accept","decline","signout"]){
   const f=fixture(true,native);let tree;
   await act(async()=>{tree=create(React.createElement(f.Component,{owner,view}));await wait();});
   assert.deepEqual(f.calls,[]);
   const click=async text=>{const b=tree.root.findAllByType("button").find(x=>x.props.children===text);assert.ok(b,text);await act(async()=>{b.props.onClick();await wait();});};
   await click("Check collaboration invitations");assert.equal(f.calls.length,1);
   assert.equal(new URL(f.calls[0].url).searchParams.get("postId"),view.postId);
   assert.equal(f.calls[0].init.headers.Authorization,"Bearer signed.fixture.token");
   if(action==="signout"){
    await act(async()=>f.signOut());
    assert.doesNotMatch(JSON.stringify(tree.toJSON()),/clubinsider|Accept collaboration/);
    assert.equal(f.calls.length,1);
   }else{
    await click(action==="accept"?"Accept collaboration":"Decline");assert.equal(f.calls.length,2);
    assert.deepEqual(JSON.parse(f.calls[1].init.body),{action,...view,inviteToken:nonce});
    assert.doesNotMatch(JSON.stringify(tree.toJSON()),new RegExp(nonce));
    assert.match(JSON.stringify(tree.toJSON()),new RegExp(action==="accept"?"Collaboration accepted":"Collaboration declined"));
   }
   await act(async()=>tree.unmount());
  }
 });
}
test("history mounts the release-held recipient panel only for an actual visible post by another author",()=>{
 for(const path of ["../components/ScopedFanGroupHistory.tsx","../../../components/ScopedFanGroupHistory.tsx"]){
  assert.match(read(path),/\{!postId&&<>\s*\{groupCreditCommandsAccepted&&row\.authorId!==userId&&<ScopedFanGroupInvitation owner=\{userId\} view=\{\{directory,clubId,groupId:membership\.groupId,postId:row\.id\}\}\/\>/);
 }
});
