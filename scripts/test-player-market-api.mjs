import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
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

test("server refuses unexpected private fields before any Player Market response reaches a client",async()=>{
 const job={id,team_name:"Fixture",country:"Spain",title:"Guard",position:"PG",description:"Fixture",deadline:"2027-01-01T00:00:00Z"};
 const base={enabled:true,token,payload:{action:"jobs",position:"",offset:0},authenticate:async()=>({authenticated:true,role:"player"})};
 assert.equal((await executeMarketRequest({...base,execute:async()=>({data:[job]})})).status,200);
 for(const value of [{...job,email:"private@example.invalid"},{...job,deadline:"invalid"}]){
  const result=await executeMarketRequest({...base,execute:async()=>({data:[value]})});assert.equal(result.status,503);assert.doesNotMatch(JSON.stringify(result),/private@example/);
 }
 const result=await executeMarketRequest({...base,payload:{action:"my_alert_preferences"},execute:async()=>({data:{enabled:true,position:"PG",country:"Spain",private_note:"hidden"}})});
 assert.equal(result.status,403);assert.doesNotMatch(JSON.stringify(result),/hidden/);
});

test("held HTTP route keeps caller token, verified session, MFA, adult and fresh role checks before the dispatcher",()=>{
 const source=readFileSync(new URL("../app/api/player-market/route.ts",import.meta.url),"utf8");
 for(const fragment of ['MARKET_DATABASE_ACCEPTED:boolean=false','jwt!==token','client.auth.getUser(jwt)','native2MediaSessionAllowed(client,jwt,data.user)','profile.data.is_adult!==true','profile.data.moderation_status!=="normal"','current.owner!==initiating.owner','current.role!==initiating.role','client.rpc("player_market_execute",{p_operation:operation})'])assert.ok(source.includes(fragment),fragment);
 assert.ok(source.indexOf("const current=await authorize(jwt)")<source.indexOf('client.rpc("player_market_execute"'));
 assert.doesNotMatch(source,/SERVICE_ROLE/);
});
