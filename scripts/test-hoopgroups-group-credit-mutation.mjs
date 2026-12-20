import assert from "node:assert/strict";
import {test} from "node:test";
import {groupCreditMutation,groupCreditPending} from "../lib/hoopgroups/group-credit-mutation.ts";
const id=n=>"11111111-1111-4111-8111-"+String(n).padStart(12,"0");
const bearer="Bearer fixture.auth.token",headers={Authorization:bearer,"Content-Type":"application/json"};
const base="https://example.test/api/hoopgroups/credits";
const invite={action:"invite",spaceId:id(1),channelId:id(2),postId:id(3),targetId:id(4),kind:"collaboration"};
const req=(body,opts={})=>new Request(base,{method:"POST",headers,body:JSON.stringify(body),...opts});
test("invite write uses exact scoped bearer, RPC, and receipt",async()=>{
 const r=await groupCreditMutation(req(invite),{enabled:()=>true,connect(token){
  assert.equal(token,bearer);return {verify:async()=>id(5),pending:async()=>{},mutate:async arg=>{
   assert.deepEqual(arg,{rpc:"invite_hoop_group_credit",args:{p_space:id(1),p_channel:id(2),p_post:id(3),p_target:id(4),p_kind:"collaboration"},state:"pending"});
   return {data:{ok:true,state:"pending"},error:null};
  }};
 }});
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,state:"pending"});assert.match(r.headers.get("cache-control"),/no-store/);
});
test("decisions contain only scope and invitation token, no author/recipient override",async()=>{
 let verified=0;const r=await groupCreditMutation(req({action:"accept",spaceId:id(1),channelId:id(2),inviteToken:id(6)}),{enabled:()=>true,connect(){
 return {verify:async()=>{verified++;return id(5);},pending:async()=>{},mutate:async arg=>{
 assert.deepEqual(arg,{rpc:"decide_hoop_group_credit",args:{p_space:id(1),p_channel:id(2),p_invite:id(6),p_action:"accept"},state:"accepted"});
 return {data:{ok:true,state:"accepted"},error:null};
 }};
 }});assert.equal(r.status,200);assert.equal(verified,2);
});
test("hold, oversized input, extra identity and stale-caller write do not leak a success",async()=>{
 const prohibit=()=>{assert.fail("No mutation allowed");};
 assert.equal((await groupCreditMutation(req(invite),{enabled:()=>false,connect:prohibit})).status,503);
 assert.equal((await groupCreditMutation(req({...invite,actor:id(10)}),{enabled:()=>true,connect:prohibit})).status,400);
 assert.equal((await groupCreditMutation(req({...invite,kind:"x".repeat(600)}),{enabled:()=>true,connect:prohibit})).status,400);
 let checks=0;
 const r=await groupCreditMutation(req(invite),{enabled:()=>true,connect(){return {verify:async()=>++checks===1?id(5):id(6),pending:async()=>{},mutate:async()=>({data:{ok:true,state:"pending"},error:null})};}});
 assert.equal(r.status,403);
});
test("pending GET is exact caller-only output, rejects attempts to return user IDs",async()=>{
 const request=new Request(base+"?spaceId="+id(1)+"&channelId="+id(2),{headers});
 const row={inviteToken:id(7),authorLabel:"Ada",kind:"tag",expiresAt:new Date(Date.now()+60000).toISOString()};
 const bindings=data=>({enabled:()=>true,connect(token){
 assert.equal(token,bearer);return {verify:async()=>id(5),mutate:async()=>{},pending:async scope=>{assert.deepEqual(scope,{p_space:id(1),p_channel:id(2)});return {data,error:null};}};
 }});
 const r=await groupCreditPending(request,bindings([row]));assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,invites:[row]});
 assert.equal((await groupCreditPending(request,bindings([{...row,authorId:id(9)}]))).status,503);
});
