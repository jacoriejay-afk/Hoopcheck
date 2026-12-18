import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {confirmedFanGroupPending,executeFanGroupCreditMutation,parseFanGroupCreditMutation,parseFanGroupPendingQuery} from "../lib/team-hq/fan-group-credit-mutation.mjs";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const base={directory:"women",clubId:id(1),groupId:id(2),postId:id(3)};
const recipientCapability="A".repeat(43);
const invite={...base,action:"invite",kind:"collaboration",recipientCapability};
const action=(name)=>({...base,action:name,inviteToken:id(5)});
const signal=new AbortController().signal;
test("mutation requires exact scope and excludes caller IDs or a second target",()=>{
 for(const value of [null,{...invite,owner:id(4)},{...invite,targetId:id(4)},{...base,action:"invite",kind:"collaboration",targetId:id(4)},{...invite,recipientCapability:id(4)},{...invite,recipientCapability:"+".repeat(43)},{...invite,directory:"womens"},{...invite,kind:"mention"},{...invite,postId:null},{...action("accept"),targetId:id(4)},{...action("status")}]){
  assert.equal(parseFanGroupCreditMutation(value),null);
 }
 assert.deepEqual(parseFanGroupCreditMutation(invite),{p_action:"invite",p_directory:"women",p_club:id(1),p_group:id(2),p_post:id(3),p_recipient_capability:recipientCapability});
 for(const name of ["accept","decline","revoke"])assert.equal(parseFanGroupCreditMutation(action(name)).p_expected_invite,id(5));
});
test("hard hold never invokes auth or RPC, and an unverified session never mutates",async()=>{
 const never=()=>assert.fail("No request expected");
 const held=await executeFanGroupCreditMutation({enabled:false,token:"token",payload:invite,signal,authorize:never,rpc:never});
 assert.equal(held.status,503);
 const denied=await executeFanGroupCreditMutation({enabled:true,token:"token",payload:invite,signal,authorize:async()=>false,rpc:never});
 assert.equal(denied.status,403);
});
test("one verified mutation returns only the exact confirmed state",async()=>{
 let calls=0;
 for(const [payload,state] of [[invite,"pending"],[action("accept"),"accepted"],[action("decline"),"declined"],[action("revoke"),"revoked"]]){
  const receipt=await executeFanGroupCreditMutation({enabled:true,token:"bound-token",payload,signal,
   authorize:async token=>token==="bound-token",rpc:async (args,token)=>{calls++;assert.equal(args.p_action,payload.action);assert.equal(token,"bound-token");return {data:{ok:true,state},error:null};}});
  assert.deepEqual(receipt,{status:200,body:{ok:true,state}});
 }
 assert.equal(calls,4);
});
test("invalid, private, obsolete and unconfirmed receipts do not expose records or retry",async()=>{
 for(const result of [{data:{ok:true,state:"accepted",inviteId:id(9)},error:null},{data:{ok:true,state:"declined"},error:null},{data:null,error:{code:"42501",details:"private"}}]){
  let calls=0;
  const receipt=await executeFanGroupCreditMutation({enabled:true,token:"token",payload:action("accept"),signal,authorize:async()=>true,rpc:async()=>{calls++;return result;}});
  assert.equal(receipt.body.ok,false);assert.equal(calls,1);assert.doesNotMatch(JSON.stringify(receipt),/private|inviteId/);
 }
});
test("website source uses a fixed held route, publishable key, and existing verified session",()=>{
 const route=readFileSync(new URL("../app/api/team-hq/fan-group-credits/route.ts",import.meta.url),"utf8");
 assert.match(route,/FAN_GROUP_CREDITS_SERVER_ACCEPTED:boolean=false/);
 assert.match(route,/verifiedMediaSessionState/);assert.match(route,/client\.rpc\("fan_group_scoped_invite_by_capability"/);assert.doesNotMatch(route,/targetId/);assert.match(route,/client\.rpc\("fan_group_scoped_credit_mutate"/);
 assert.match(route,/NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);assert.equal((route.match(/startsWith\("sb_publishable_"\)/g)??[]).length,2);assert.doesNotMatch(route,/SUPABASE_SERVICE_ROLE_KEY/);
});

test("pending invitation is one exact scope and only has a valid expiring nonce and public label",()=>{
 const url="https://hoopcheck.online/api/team-hq/fan-group-credits?"+new URLSearchParams(base);
 assert.ok(parseFanGroupPendingQuery(url));
 for(const extra of ["&targetId="+id(4),"&postId="+id(3)])assert.equal(parseFanGroupPendingQuery(url+extra),null);
 assert.deepEqual(confirmedFanGroupPending({ok:true,invite:null}),{ok:true,invite:null});
 const valid={ok:true,invite:{inviteToken:id(5),kind:"collaboration",authorLabel:"clubinsider",expiresAt:"2026-12-25T08:00:00+00:00"}};
 const now=Date.parse("2026-12-18T08:00:00Z");
 assert.deepEqual(confirmedFanGroupPending(valid,now),valid);
 assert.equal(confirmedFanGroupPending(valid,now+9*86400000),null);
 assert.equal(confirmedFanGroupPending({ok:true,invite:{...valid.invite,authorId:id(1)}},now),null);
});


test("a Fan Group receipt does not survive loss of the signed session after a successful write",async()=>{
 let auth=0, writes=0;
 const result=await executeFanGroupCreditMutation({enabled:true,token:"bound-token",payload:invite,signal,
  authorize:async()=>++auth===1,
  rpc:async()=>{writes++;return {data:{ok:true,state:"pending"},error:null};}
 });
 assert.equal(writes,1);assert.equal(result.status,403);assert.equal(result.body.ok,false);
});

test("legacy raw invite is rejected before authorization; unavailable capabilities have no ID fallback",async()=>{
 const never=()=>assert.fail("No request expected");
 const legacy=await executeFanGroupCreditMutation({enabled:true,token:"signed-author",payload:{...base,action:"invite",kind:"collaboration",targetId:id(4)},signal,authorize:never,rpc:never});
 assert.equal(legacy.status,400);
 for(const privateReason of ["expired","opted out","wrong group","replayed"]){
  let calls=0;
  const response=await executeFanGroupCreditMutation({enabled:true,token:"signed-author",payload:invite,signal,
   authorize:async token=>token==="signed-author",rpc:async (args,token)=>{
    calls++;
    assert.equal(token,"signed-author");
    assert.equal(args.p_recipient_capability,recipientCapability);
    assert.equal(Object.hasOwn(args,"p_target"),false);
    return {data:null,error:{code:"42501",details:privateReason}};
   }});
  assert.equal(calls,1);
  assert.deepEqual(response,{status:403,body:{ok:false,error:"Fan Group action unavailable."}});
 }
});
