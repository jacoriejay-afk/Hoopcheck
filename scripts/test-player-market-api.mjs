import test from "node:test";
import assert from "node:assert/strict";
import {executeMarketRequest} from "../lib/player-market-api.mjs";
const id="00000000-0000-4000-8000-000000000001";
const token="fixture-token";
test("disabled gate does not authenticate or execute",async()=>{
 let calls=0;
 const r=await executeMarketRequest({enabled:false,token,payload:{action:"jobs",position:"",offset:0},authenticate:async()=>{calls++;},execute:async()=>{calls++;}});
 assert.equal(r.status,503);assert.equal(calls,0);
});
test("invalid requests and caller identity injection never reach adapter",async()=>{
 let calls=0;const ctx={enabled:true,token,authenticate:async()=>{calls++;},execute:async()=>{calls++;}};
 assert.equal((await executeMarketRequest({...ctx,token:""})).status,401);
 assert.equal((await executeMarketRequest({...ctx,payload:{action:"apply",jobId:id,shareConsent:true,userId:id}})).status,400);
 assert.equal(calls,0);
});
test("verify same token, enforce role and require genuine success",async()=>{
 let calls=0;const ctx={enabled:true,token,payload:{action:"withdraw",applicationId:id},authenticate:async jwt=>{assert.equal(jwt,token);return {authenticated:true,role:"player"};},execute:async(jwt,op)=>{calls++;assert.equal(jwt,token);assert.deepEqual(op,{action:"withdraw",applicationId:id});return {data:true,error:null};}};
 assert.equal((await executeMarketRequest(ctx)).status,200);
 assert.equal((await executeMarketRequest({...ctx,authenticate:async()=>null})).status,401);
 assert.equal((await executeMarketRequest({...ctx,authenticate:async()=>({authenticated:true,role:"agent"})})).status,403);
 assert.equal(calls,1);
 assert.equal((await executeMarketRequest({...ctx,execute:async()=>({data:false})})).status,409);
 assert.equal((await executeMarketRequest({...ctx,execute:async()=>({error:"secret"})})).status,503);
 assert.equal((await executeMarketRequest({...ctx,execute:async()=>{throw Error("secret");}})).status,503);
});
test("read results require expected response shapes",async()=>{
 const ctx={enabled:true,token,payload:{action:"jobs",position:"",offset:0},authenticate:async()=>({authenticated:true,role:"player"})};
 assert.deepEqual((await executeMarketRequest({...ctx,execute:async()=>({data:[]})})).body,{ok:true,data:[]});
 assert.equal((await executeMarketRequest({...ctx,execute:async()=>({data:null})})).status,503);
 assert.equal((await executeMarketRequest({...ctx,execute:async()=>({data:Array(101).fill({})})})).status,503);
 assert.equal((await executeMarketRequest({...ctx,payload:{action:"my_alert_preferences"},execute:async()=>({data:null})})).status,403);
});
