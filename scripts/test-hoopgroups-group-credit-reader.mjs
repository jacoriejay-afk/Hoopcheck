import assert from "node:assert/strict";
import {test} from "node:test";
import {readGroupPostCredits} from "../lib/hoopgroups/group-credit-reader.ts";
const root="https://example.test/group-credits";
const id=n=>"11111111-1111-4111-8111-"+String(n).padStart(12,"0");
const query="?spaceId="+id(1)+"&channelId="+id(2)+"&postId="+id(3);
const auth="Bearer fake.signed.token";
const request=(url=root+query,headers={Authorization:auth},other={})=>new Request(url,{headers,...other});
test("held, malformed or unauthenticated request never queries a reader",async()=>{
 const readAsCaller=()=>{throw Error("Must not be called")};
 for (const [req,accepted,status] of [
  [request(),false,503],[request(root+query,{}),true,401],[request(root+query+"&postId="+id(8)),true,400],
  [request(root+query+"&userId="+id(4)),true,400],[request(root+query,{Authorization:"Bearer no-signature"}),true,401],
  [request(root+query,{Authorization:auth},{method:"POST"}),true,405]
 ]){
  const r=await readGroupPostCredits(req,{accepted,readAsCaller});assert.equal(r.status,status);
  assert.match(r.headers.get("cache-control"),/no-store/);
 }
});
test("viewer access is delegated to the exact same bearer and scope with no fallback",async()=>{
 let calls=0;
 const r=await readGroupPostCredits(request(),{accepted:true,readAsCaller:async(bearer,scope,signal)=>{
  calls++;assert.equal(bearer,auth);assert.deepEqual(scope,{p_space:id(1),p_channel:id(2),p_post:id(3)});assert.equal(signal.aborted,false);
  return {data:[{kind:"collaboration",displayName:"Maya"},{kind:"tag",displayName:"یاسمین"}],error:null};
 }});
 assert.equal(calls,1);assert.equal(r.status,200);assert.deepEqual(await r.json(),{rows:[{kind:"collaboration",displayName:"Maya"},{kind:"tag",displayName:"یاسمین"}]});assert.equal(r.headers.get("Vary"),"Authorization");
});
test("denied, excessive, corrupt or stale projected results never include private rows",async()=>{
 for(const data of [[{kind:"tag",displayName:"Name",userId:id(4)}],[{kind:"tag",displayName:id(4)}],Array.from({length:7},()=>({kind:"tag",displayName:"Name"})),null]){
  const r=await readGroupPostCredits(request(),{accepted:true,readAsCaller:async()=>({data,error:null})});
  assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:"Group credits unavailable"});
 }
 const controller=new AbortController();
 const r=await readGroupPostCredits(request(root+query,{Authorization:auth},{signal:controller.signal}),{accepted:true,readAsCaller:async()=>{controller.abort();return {data:[{kind:"tag",displayName:"Old"}],error:null};}});
 assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:"Group credits unavailable"});
});
