import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {requestPlayerReference} from "../src/native/playerReferences.ts";
const id="11111111-1111-4111-8111-111111111111",url="https://hoopcheck.online/api/player-references";
const payload={state:"none",canRequest:true,canRespond:false,canRevoke:false};
const signal=()=>new AbortController().signal;
test("reference transport accepts only canonical unredirected HTTPS response and bounded bearer",async()=>{
 const request=async()=>({ok:true,url,redirected:false,json:async()=>payload});
 assert.deepEqual(await requestPlayerReference(url,"token",id,"read",signal(),request),payload);
 for(const wrong of ["",url+"/","https://wrong.example/api/player-references"]){
  await assert.rejects(requestPlayerReference(url,"token",id,"read",signal(),async()=>({ok:true,url:wrong,redirected:false,json:()=>{throw Error("must not decode")}})));
 }
 await assert.rejects(requestPlayerReference(url,"token",id,"read",signal(),async()=>({ok:true,url,redirected:true,json:async()=>payload})));
 await assert.rejects(requestPlayerReference(url,"a b",id,"read",signal(),request));
 await assert.rejects(requestPlayerReference("http://hoopcheck.online/api/player-references","token",id,"read",signal(),request));
});
test("reference session changes discard previous consent on both surfaces",()=>{
 const native=readFileSync(new URL("../components/PlayerReferencePanel.tsx",import.meta.url),"utf8");
 const web=readFileSync(new URL("../../../components/PlayerReferencePanel.tsx",import.meta.url),"utf8");
 for(const source of [native,web]){
  assert.match(source,/after\.data\.session\.access_token!==data\.session\.access_token/);
  assert.match(source,/controller\.current!==abort/);
  assert.match(source,/controller\.current=null;lock\.current=false;setBusy\(false\);setState\(null\)/);
 }
 assert.match(native,/abort\.signal,firstPartyJsonFetch/);
});

test("reference consent rejects private extras, coerced states and contradictory capabilities",async()=>{
 const {parseReferenceState}=await import("../src/native/playerReferences.ts");
 assert.equal(parseReferenceState({...payload,requester_id:id}),null);
 assert.equal(parseReferenceState({...payload,state:["none"]}),null);
 assert.equal(parseReferenceState({state:"accepted",canRequest:false,canRespond:false,canRevoke:false}),null);
 assert.deepEqual(parseReferenceState({state:"revoked",canRequest:false,canRespond:false,canRevoke:false}),{state:"revoked",canRequest:false,canRespond:false,canRevoke:false});
});
