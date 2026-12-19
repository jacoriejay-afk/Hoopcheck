import assert from 'node:assert/strict';import{readFileSync}from'node:fs';import{test}from'node:test';import{createRequire}from'node:module';import vm from'node:vm';import ts from'typescript';import React from'react';import{act,create}from'react-test-renderer';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;const require=createRequire(import.meta.url);const owner='11111111-1111-4111-8111-111111111111';
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
async function fixture(){let onState,onAuth,current;const requests=[];const network={offline:false};const exports={};const source=readFileSync(new URL('../src/native/mfa.tsx',import.meta.url),'utf8');const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const stubs={'react-native':{AppState:{addEventListener:(_,callback)=>{onState=callback;return{remove(){}};}}},'../../../../lib/auth/mfa-core':{readMfaState:async()=>{const request=deferred();requests.push(request);return request.promise;}},'../lib/supabase':{supabase:{auth:{onAuthStateChange:callback=>{onAuth=callback;return{data:{subscription:{unsubscribe(){}}}};}}}},'./lockPolicy':{recordFreshSignIn(){}},'./network':{useNetwork:()=>network}};
 vm.runInNewContext(code,{exports,Date,require:id=>Object.hasOwn(stubs,id)?stubs[id]:require(id)});
 function Probe(){current=exports.useMfaSession();return null;}
 let tree;await act(async()=>{tree=create(React.createElement(exports.MfaSessionProvider,{userId:owner},React.createElement(Probe)));});
 const verified={owner,required:false,level:'aal2',expiresAt:Date.now()+3600000,factors:[]};
 return{tree,requests,network,verified,current:()=>current,state:value=>onState(value),auth:(event,session)=>onAuth(event,session),rerender:async userId=>act(async()=>tree.update(React.createElement(exports.MfaSessionProvider,{userId},React.createElement(Probe))))};
}
test('foreground retains an unexpired verified identity without opening a new lock presentation',async()=>{
 const f=await fixture();assert.equal(f.current().phase,'loading');await act(async()=>f.requests[0].resolve(f.verified));assert.equal(f.current().phase,'ready');
 await act(async()=>f.state('active'));assert.equal(f.requests.length,2);assert.equal(f.current().phase,'ready');
 await act(async()=>f.requests[1].resolve({...f.verified,required:true,level:'aal1'}));assert.equal(f.current().phase,'challenge');await act(async()=>f.tree.unmount());
});
test('auth changes conceal immediately and a stale foreground read cannot restore old proof',async()=>{
 const f=await fixture();await act(async()=>f.requests[0].resolve(f.verified));await act(async()=>f.state('active'));await act(async()=>f.auth('TOKEN_REFRESHED',{user:{id:owner}}));assert.equal(f.current().phase,'loading');
 await act(async()=>f.requests[1].resolve(f.verified));assert.equal(f.current().phase,'loading');await act(async()=>f.requests[2].resolve(f.verified));assert.equal(f.current().phase,'ready');await act(async()=>f.tree.unmount());
});
test('failed revalidation clears proof so going offline cannot recover a rejected session',async()=>{
 const f=await fixture();await act(async()=>f.requests[0].resolve(f.verified));await act(async()=>f.state('active'));await act(async()=>f.requests[1].reject(Error('Auth unavailable')));assert.equal(f.current().phase,'error');
 f.network.offline=true;await f.rerender(owner);assert.equal(f.current().phase,'error');assert.equal(f.current().state,null);await act(async()=>f.tree.unmount());
});
test('expired proof and account changes require fresh verification before revealing content',async()=>{
 const f=await fixture();await act(async()=>f.requests[0].resolve({...f.verified,expiresAt:Date.now()-1}));await act(async()=>f.state('active'));assert.equal(f.current().phase,'loading');
 await f.rerender('22222222-2222-4222-8222-222222222222');assert.equal(f.current().phase,'loading');assert.equal(f.current().owner,'22222222-2222-4222-8222-222222222222');await act(async()=>f.tree.unmount());
});

test('initial-session subscription echo does not restart owner verification',async()=>{
 const f=await fixture();assert.equal(f.requests.length,1);
 await act(async()=>f.auth('INITIAL_SESSION',{user:{id:owner}}));assert.equal(f.requests.length,1);
 await act(async()=>f.requests[0].resolve(f.verified));assert.equal(f.current().phase,'ready');
 await act(async()=>f.auth('INITIAL_SESSION',{user:{id:owner}}));assert.equal(f.current().phase,'ready');assert.equal(f.requests.length,1);
 await act(async()=>f.auth('SIGNED_OUT',null));assert.equal(f.current().phase,'loading');await act(async()=>f.tree.unmount());
});


test('same-token sign-in echoes do not hide an open workspace; a replacement token still requires proof',async()=>{
 const f=await fixture();
 const session={user:{id:owner},access_token:'verified-token'};
 await act(async()=>f.auth('INITIAL_SESSION',session));
 await act(async()=>f.requests[0].resolve(f.verified));
 await act(async()=>f.auth('SIGNED_IN',session));
 assert.equal(f.current().phase,'ready');
 assert.equal(f.requests.length,1);
 await act(async()=>f.auth('SIGNED_IN',{...session,access_token:'replacement-token'}));
 assert.equal(f.current().phase,'loading');
 assert.equal(f.requests.length,2);
 await act(async()=>f.tree.unmount());
});

test("manage two-factor sign-in only for the verified non-staff session",async()=>{
 const source=readFileSync(new URL("../app/account/security.tsx",import.meta.url),"utf8");
 const start=source.indexOf("async function checkAccountTwoFactorPolicy");
 const end=source.indexOf("type Setup",start);
 assert.ok(start>=0&&end>start);
 const fn=ts.transpileModule(source.slice(start,end),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const assess=new Function("context","with(context){"+fn+";return checkAccountTwoFactorPolicy('owner');}");
 for(const {data,error,level="aal2",matching=true,result} of [
  {data:false,result:"optional"},{data:true,result:"required"},
  {data:null,result:null},{data:false,error:{message:"no role data"},result:null},
  {data:false,level:"aal1",result:null},{data:false,matching:false,result:null},
 ]) {
  const calls=[];
  const context={
   supabase:{rpc(name){calls.push(name);return {setHeader(key,value){assert.equal(key,"Authorization");assert.equal(value,"Bearer fixture");return Promise.resolve({error,data});}};}},
   readStableMfaSession:async(client,id)=>{assert.equal(id,"owner");return {token:"fixture",assurance:{required:false,level}};},
   sameVerifiedSession:()=>matching,readWithDeadline:work=>work(),
  };
  if(result)assert.equal(await assess(context),result);else await assert.rejects(assess(context),/Verify security/);
  assert.equal(calls.length,level==="aal2"?1:0);
 }
 assert.match(source,/allowDisable = singleAuthenticator [^\n]+policy === "optional"/);
 assert.match(source,/await checkAccountTwoFactorPolicy\(owner\) !== "optional"\) throw Error/);
 assert.match(source,/singleAuthenticator && \(!allowDisable \|\| !confirmDisable\)/);
});
