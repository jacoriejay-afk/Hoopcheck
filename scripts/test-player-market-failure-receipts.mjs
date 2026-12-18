import {test} from "node:test";
import assert from "node:assert/strict";
import {createMarketTransport} from "../lib/player-market/player-market-transport.mjs";

const owner="11111111-1111-4111-8111-111111111111";
const endpoint="https://hoopcheck.online/api/player-market";
const payload={action:"jobs",position:"",offset:0};
function fixture(status,body,{url=endpoint,declared,changed=false,platform="web"}={}){
 let reads=0,calls=0;
 const transport=createMarketTransport({platform,enabled:true,ownerId:owner,
   getSession:async()=>({userId:owner,token:changed&&++reads>1?"rotated":"fixture"}),
   fetcher:async(_url,request)=>{calls++;assert.equal(request.redirect,"error");return {
     status,ok:status>=200&&status<300,url,redirected:false,headers:{get:()=>declared??null},
     text:async()=>typeof body==="string"?body:JSON.stringify(body)
   };}
 });
 return {read:()=>transport(payload),calls:()=>calls};
}

test("Market returns distinct local steps only from exact first-party receipts",async()=>{
 for(const [status,code,copy] of [[401,null,/Sign in/],[403,"verify",/two-step/],[403,"premium",/Premium/],[403,"restricted",/this account/],[503,"unavailable",/could not be verified/],[503,"unconfirmed",/confirm this request/],[503,"held",/not available yet/]]){
  const f=fixture(status,{ok:false,code,error:"internal fixture; must not render"});
  const result=await f.read();assert.equal(result.ok,false);assert.match(result.error,copy);
  assert.doesNotMatch(result.error,/internal fixture/);assert.equal(f.calls(),1);
 }
});
test("Market never trusts arbitrary, mismatched or oversized gateway replies",async()=>{
 for(const [status,body,options] of [[503,{ok:false,code:"premium"}],[403,{ok:false,code:"toString"}],[200,{ok:true,data:null}],[200,"<html>"],[403,{ok:false,code:"premium"},{declared:"999999"}],[403,{ok:false,code:"premium"},{url:"https://other.invalid/api/player-market"}]]){
  const r=await fixture(status,body,options).read();assert.equal(r.ok,false);
  assert.doesNotMatch(r.error,/Premium/);
 }
 const stale=await fixture(403,{ok:false,code:"premium"},{changed:true}).read();assert.match(stale.error,/session changed/);
});
test("Valid empty market data is still shown as a legitimate empty result",async()=>{
 const f=fixture(200,{ok:true,data:[]});
 assert.deepEqual(await f.read(),{ok:true,data:[]});assert.equal(f.calls(),1);
});

test("native Market classifies the same signed gateway receipts",async()=>{
 for(const [status,code,copy] of [[403,"verify",/two-step/],[403,"premium",/Premium/],[503,"held",/not available yet/]]){
  const f=fixture(status,{ok:false,code},{platform:"native"});
  const result=await f.read();
  assert.equal(result.ok,false);
  assert.match(result.error,copy);
  assert.equal(f.calls(),1);
 }
});
