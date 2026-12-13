import assert from "node:assert/strict";
import {test} from "node:test";
import {groupModeration} from "../src/native/groupModeration.ts";
const id=n=>"11111111-1111-4111-8111-"+String(n).padStart(12,"0");
const row={id:id(1),space_id:id(2),channel_id:id(3),body:"Fixture message",moderation_status:"pending"};
const endpoint="https://api.test/api/hoopgroups/moderate?spaceId="+id(2);
const receipt=(value,url=endpoint,status=200,redirected=false)=>({ok:status===200,status,url,redirected,json:async()=>value});
test("group owner queue requests only the selected space before server limit",async()=>{
 const result=await groupModeration("https://api.test","token",id(2),undefined,async(url,options)=>{
  assert.equal(url,endpoint);assert.equal(options.headers.Authorization,"Bearer token");
  assert.equal(options.method,"GET");assert.equal(options.redirect,"error");
  return receipt({posts:[row]});
 });assert.deepEqual(result,[row]);
});
test("moderation action needs exact confirmed ID and status; disabled or malformed queues never pass",async()=>{
 const action={id:id(1),status:"approved"};
 await groupModeration("https://api.test","token",id(2),action,async(url,options)=>{
  assert.equal(url,endpoint);assert.equal(options.method,"PATCH");assert.deepEqual(JSON.parse(options.body),action);return receipt({post:{id:action.id,moderation_status:action.status,space_id:id(2)}});
 });
 await assert.rejects(groupModeration("https://api.test","token",id(2),action,async()=>receipt({post:{id:id(4),moderation_status:"approved",space_id:id(2)}})));
 await assert.rejects(groupModeration("https://api.test","token",id(2),undefined,async()=>receipt({error:"Disabled"},endpoint,503)),/not active/);
 await assert.rejects(groupModeration("https://api.test","token",id(2),undefined,async()=>receipt({posts:[{...row,moderation_status:"approved"}]})));
 await assert.rejects(groupModeration("http://api.test","token",id(2),undefined,async()=>{throw Error("unexpected");}),/verified/);
});
test("moderation rejects wrong group, duplicate rows, wrong origin and redirects",async()=>{
 for(const response of [receipt({posts:[{...row,space_id:id(5)}]}),receipt({posts:[row,row]}),receipt({posts:[row]},"https://elsewhere.test"),receipt({posts:[row]},endpoint,200,true)]){
  await assert.rejects(groupModeration("https://api.test","token",id(2),undefined,async()=>response));
 }
});
test("moderation cancels a stale pending request without replay",async()=>{
 const c=new AbortController();let calls=0;
 const read=groupModeration("https://api.test","token",id(2),undefined,async()=>{calls++;return new Promise(()=>{});},c.signal);
 await Promise.resolve();c.abort();await assert.rejects(read);assert.equal(calls,1);
});

test("moderation acknowledgement must identify the selected community",async()=>{
 const action={id:id(1),status:"approved"};
 for(const post of [{id:action.id,moderation_status:action.status},{id:action.id,moderation_status:action.status,space_id:id(5)}]){
  await assert.rejects(groupModeration("https://api.test","token",id(2),action,async()=>receipt({post})),/confirmed/);
 }
});
