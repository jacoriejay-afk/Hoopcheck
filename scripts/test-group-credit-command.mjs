import assert from "node:assert/strict";
import test from "node:test";
import {createGroupCreditCommandClient,groupCreditCommandsAccepted} from "../lib/hoopgroups/group-credit-command.mjs";

const uid=n=>"4a3446a1-e501-43ea-8827-"+String(n).padStart(12,"0");
const owner=uid(1), view={spaceId:uid(2),channelId:uid(3),postId:uid(4)};
const invite={action:"invite",...view,targetId:uid(5),kind:"collaboration"};
const token="hdr.body.sig";
const current=()=>({userId:owner,accessToken:token});
const args=over=>({surface:"group",owner,view,command:invite,active:()=>true,signal:new AbortController().signal,...over});
const reply=(url,data={ok:true,state:"pending"})=>({url,ok:true,redirected:false,json:async()=>data});

test("held client cannot even resolve a private session or network request",async()=>{
  let hits=0;
  const run=createGroupCreditCommandClient({accepted:groupCreditCommandsAccepted,readSession(){hits++;},request(){hits++;}});
  await assert.rejects(run(args()),/aren’t available/);
  assert.equal(hits,0);
});
test("the invite is scoped to the mounted post and the signed actor travels only in the bearer",async()=>{
 let hits=0;
 const run=createGroupCreditCommandClient({accepted:true,readSession:current,async request(url,init){
   hits++;assert.equal(url,"https://hoopcheck.online/api/hoopgroups/credits");
   assert.equal(init.headers.Authorization,"Bearer "+token);
   assert.equal(init.credentials,"omit");assert.equal(init.redirect,"error");assert.equal(init.cache,"no-store");
   assert.deepEqual(JSON.parse(init.body),invite);
   return reply(url);
 }});
 for(const command of [{...invite,actor:owner},{...invite,targetId:owner},{...invite,channelId:uid(7)},{...invite,postId:uid(8)}])await assert.rejects(run(args({command})));
 assert.equal(hits,0);assert.deepEqual(await run(args()),{state:"pending"});assert.equal(hits,1);
});
test("accept or decline from a scoped group inbox and never assume pending is accepted",async()=>{
 const channel={spaceId:view.spaceId,channelId:view.channelId};
 for(const [action,state] of [["accept","accepted"],["decline","declined"]]){
  const command={action,...channel,inviteToken:uid(8)};
  const run=createGroupCreditCommandClient({accepted:true,readSession:current,async request(url,{body}){
    assert.deepEqual(JSON.parse(body),command);return reply(url,{ok:true,state});
  }});
  assert.deepEqual(await run(args({view:channel,command})),{state});
 }
});
test("Fan Group decisions bind directory/club/group/post and allow a confirmed revoke",async()=>{
 const scope={directory:"women",clubId:uid(7),groupId:uid(8),postId:uid(9)}, command={action:"revoke",...scope,inviteToken:uid(11)};
 const run=createGroupCreditCommandClient({accepted:true,readSession:current,async request(url,{body}){
  assert.equal(url,"https://hoopcheck.online/api/team-hq/fan-group-credits");
  assert.deepEqual(JSON.parse(body),command);return reply(url,{ok:true,state:"revoked"});
 }});
 await assert.rejects(run(args({surface:"fan",view:scope,command:{...command,directory:"men"}})),/scope changed/);
 assert.deepEqual(await run(args({surface:"fan",view:scope,command})),{state:"revoked"});
});
test("redirects, match failures, account switches and scoped-view changes never show success or retry",async()=>{
 for(const mode of ["redirect","actor","token","state","id","view"]){
  let reads=0,calls=0,active=true;
  const run=createGroupCreditCommandClient({accepted:true,readSession(){
    if(++reads===1)return current();
    return mode==="actor"?{...current(),userId:uid(20)}:mode==="token"?{...current(),accessToken:"new.body.sig"}:current();
  },async request(url){
    calls++;
    if(mode==="redirect")return {...reply(url),redirected:true};
    if(mode==="state")return reply(url,{ok:true,state:"accepted"});
    if(mode==="id")return reply(url,{ok:true,state:"pending",userId:uid(2)});
    if(mode==="view")active=false;
    return reply(url);
  }});
  await assert.rejects(run(args({active:()=>active})),/not confirmed/);
  assert.equal(calls,1);
 }
});
test("cancellation while waiting is unconfirmed, not a retryable success",async()=>{
 const controller=new AbortController();
 let calls=0;
 const run=createGroupCreditCommandClient({accepted:true,readSession:current,async request(){
  calls++;queueMicrotask(()=>controller.abort());return new Promise(()=>{});
 }});
 await assert.rejects(run(args({signal:controller.signal})),/not confirmed/);assert.equal(calls,1);
});

const {createGroupCreditInboxClient}=await import("../lib/hoopgroups/group-credit-command.mjs");
const pending={inviteToken:uid(9),kind:"collaboration",authorLabel:"Pro Hooper",expiresAt:new Date(Date.now()+3600_000).toISOString()};
test("only the signed recipient scope can display bounded opaque invitation receipts",async()=>{
 const view={spaceId:uid(2),channelId:uid(3)};
 const run=createGroupCreditInboxClient({accepted:true,readSession:current,async request(url,init){
  assert.equal(url,"https://hoopcheck.online/api/hoopgroups/credits?spaceId="+uid(2)+"&channelId="+uid(3));
  assert.equal(init.method,"GET");assert.equal(init.headers.Authorization,"Bearer "+token);
  assert.equal(init.credentials,"omit");assert.equal(init.cache,"no-store");
  return reply(url,{ok:true,invites:[pending]});
 }});
 assert.deepEqual(await run(args({view})),[pending]);
});
test("Fan Group inbox cannot accept raw profile IDs or a non-collab kind",async()=>{
 const scope={directory:"men",clubId:uid(5),groupId:uid(6),postId:uid(7)};
 for(const invite of [pending,null,{...pending,userId:uid(8)},{...pending,kind:"tag"},{...pending,expiresAt:"2020-01-01T00:00:00Z"}]){
  const run=createGroupCreditInboxClient({accepted:true,readSession:current,async request(url){
    assert.ok(url.includes("directory=men&clubId="+uid(5)+"&groupId="+uid(6)+"&postId="+uid(7)));
    return reply(url,{ok:true,invite});
  }});
  const call=run(args({surface:"fan",view:scope}));
  if(invite===pending||invite===null)assert.deepEqual(await call,invite?[invite]:[]);
  else await assert.rejects(call,/weren’t confirmed/);
 }
});
test("the inbox is hidden when held and discards results after session/token changes",async()=>{
 const view={spaceId:uid(2),channelId:uid(3)};
 let calls=0;
 const held=createGroupCreditInboxClient({readSession:current,async request(){calls++;}});
 await assert.rejects(held(args({view})),/aren’t available/);assert.equal(calls,0);
 let reads=0;
 const swapped=createGroupCreditInboxClient({accepted:true,readSession:()=>++reads===1?current():{...current(),accessToken:"new.body.sig"},
  request:async(url)=>reply(url,{ok:true,invites:[pending]})});
 await assert.rejects(swapped(args({view})),/weren’t confirmed/);
});
