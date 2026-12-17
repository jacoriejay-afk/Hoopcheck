import test from "node:test";
import assert from "node:assert/strict";
import {readPlayerHighlights} from "./player-highlights.ts";
const owner="11111111-1111-4111-8111-111111111111",player="22222222-2222-4222-8222-222222222222";
const endpoint="https://fixture.invalid/api/hoopreels/catalog?player="+player;
function fixture({tokens=["one","one"],redirected=false,reply={configured:true,highlights:[{id:player,caption:"Ready"}]},responseUrl=endpoint}={}){
 let reads=0;
 return {client:{auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:tokens[reads++]}}})}},
  origin:"https://fixture.invalid",player,owner,signal:new AbortController().signal,
  fetcher:async (url,init)=>{
   assert.equal(url,endpoint);assert.equal(init.cache,"no-store");assert.equal(init.redirect,"error");
   assert.equal(init.headers.Authorization,"Bearer one");
   return {ok:true,url:responseUrl,redirected,json:async()=>reply};
  }};
}
test("highlights disclose only exact navigation labels",async()=>{
 assert.deepEqual(await readPlayerHighlights(fixture()),[{id:player,caption:"Ready"}]);
 assert.deepEqual(await readPlayerHighlights(fixture({reply:{configured:false,posts:[]}})),[]);
});
test("changed sessions, redirected replies, and unexpected fields fail closed",async()=>{
 for(const opts of [{tokens:["one","two"]},{redirected:true},{responseUrl:"https://other.invalid"},{reply:{configured:true,highlights:[{id:player,caption:"No",reel_source:{}}]}},{reply:{configured:true,highlights:[{id:player,caption:"One"},{id:player,caption:"Duplicate"}]}}]){
  await assert.rejects(()=>readPlayerHighlights(fixture(opts)));
 }
});
