import assert from "node:assert/strict";
import {test} from "node:test";
import {readAgentStudio,saveAgentStudio} from "../src/native/agentStudio.ts";
const owner="11111111-1111-4111-8111-111111111111", other="22222222-2222-4222-8222-222222222222", origin="https://acceptance.example";
const draft={publicName:"  Agent A  ",agencyName:" Agency ",headline:" Basketball ",description:" Work ",country:" Spain ",websiteUrl:"https://agency.example",isPublished:true};
const showcase={public_name:"Agent A",agency_name:"Agency",headline:"Basketball",description:"Work",country:"Spain",website_url:"https://agency.example/",is_published:true,review_status:"unreviewed"};
const payload={profile:{id:owner,account_type:"agent",moderation_status:"normal",identity_checked:false},showcase};
const ack={ok:true,publicly_visible:true,review_status:"unreviewed"};
const signal=()=>new AbortController().signal;
const response=(url,body,extra={})=>({ok:true,status:200,url,redirected:false,json:async()=>body,...extra});
const client=(after=payload,receipt=ack)=>{const calls=[];return {calls,fetcher:async(url,init)=>{calls.push({url,init});return response(url,init.method==="PUT"?receipt:after);}}};
test("published showcase confirmed only by exact owner-scoped readback",async()=>{
 const f=client();assert.deepEqual(await saveAgentStudio(origin,"token",owner,draft,signal(),f.fetcher),{publiclyVisible:true,reviewStatus:"unreviewed"});
 assert.deepEqual(f.calls.map(c=>c.init.method),["PUT","GET"]);
 for(const c of f.calls){assert.equal(c.url,origin+"/api/network/agent-studio");assert.equal(c.init.headers.Authorization,"Bearer token");assert.equal(c.init.redirect,"error");}
 assert.deepEqual(JSON.parse(f.calls[0].init.body),{public_name:"Agent A",agency_name:"Agency",headline:"Basketball",description:"Work",country:"Spain",website_url:"https://agency.example/",is_published:true});
});
test("saved draft cannot be reported public",async()=>{
 const f=client({...payload,showcase:{...showcase,is_published:false}},{...ack,publicly_visible:false});
 assert.equal((await saveAgentStudio(origin,"token",owner,{...draft,isPublished:false},signal(),f.fetcher)).publiclyVisible,false);
});
test("wrong owner or absent owner receipt denied",async()=>{
 for(const id of [other,undefined]){const f=client({...payload,profile:{...payload.profile,id}});await assert.rejects(readAgentStudio(origin,"token",owner,signal(),f.fetcher));await assert.rejects(saveAgentStudio(origin,"token",owner,draft,signal(),f.fetcher));assert.equal(f.calls.filter(c=>c.init.method==="PUT").length,1);}
});
test("wrong fields, publication or review status fail closed without another write",async()=>{
 for(const change of [{public_name:"Other"},{agency_name:"Other"},{headline:"Other"},{description:"Other"},{country:"Other"},{website_url:"https://elsewhere.example/"},{is_published:false},{review_status:"approved"}]){const f=client({...payload,showcase:{...showcase,...change}});await assert.rejects(saveAgentStudio(origin,"token",owner,draft,signal(),f.fetcher),/Save not confirmed/);assert.deepEqual(f.calls.map(c=>c.init.method),["PUT","GET"]);}
});
test("missing row and inconsistent moderation cannot confirm publication",async()=>{
 for(const after of [{...payload,showcase:null},{...payload,profile:{...payload.profile,moderation_status:"restricted"}}]){const f=client(after);await assert.rejects(saveAgentStudio(origin,"token",owner,draft,signal(),f.fetcher));assert.equal(f.calls.length,2);}
});
test("unsafe URL and redirected or missing final URLs never parse private responses",async()=>{
 let reads=0;for(const extra of [{url:""},{url:"https://elsewhere.example"},{redirected:true}])await assert.rejects(readAgentStudio(origin,"token",owner,signal(),async(url)=>response(url,payload,{...extra,json:async()=>{reads++;return payload}})));
 assert.equal(reads,0);for(const bad of ["", "http://acceptance.example","https://user:pass@acceptance.example","https://acceptance.example/other"]){await assert.rejects(readAgentStudio(bad,"token",owner,signal(),()=>assert.fail("no call")));}
});
test("unsafe website in readback cannot be accepted",async()=>{const f=client({...payload,showcase:{...showcase,website_url:"http://agency.example"}});await assert.rejects(readAgentStudio(origin,"token",owner,signal(),f.fetcher));});
test("interrupted readback never retries mutation",async()=>{
 const c=new AbortController();let entered;const ready=new Promise(r=>entered=r);let writes=0;
 const pending=saveAgentStudio(origin,"token",owner,draft,c.signal,async(url,init)=>{if(init.method==="PUT"){writes++;return response(url,ack);}entered();return new Promise(()=>{});});
 await ready;c.abort();await assert.rejects(pending,/cancelled/);assert.equal(writes,1);
});
