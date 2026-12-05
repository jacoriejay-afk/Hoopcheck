import {test} from "node:test";import assert from "node:assert/strict";
import {deliverPrivateChatPush,createOfflinePushProvider,reconcilePrivateChatPushReceipt} from "./private-chat-push-worker.mjs";
const id="11111111-1111-4111-8111-111111111111",device="22222222-2222-4222-8222-222222222222",fence="33333333-3333-4333-8333-333333333333";
const lease={state:"leased",notice_id:id,device_id:device,fence};
function mock(recipient={platform:"ios",token:"ExpoPushToken[fixture_token_123456789]"},claim=lease,ack=true){const calls=[];return {calls,client:{async rpc(name,args){calls.push([name,args]);return {data:name==="claim_private_chat_push"?claim:name==="resolve_private_chat_push"?recipient:ack};}}};}
test("only generic notification payload goes to offline provider; no sensitive identifiers",async()=>{
 const f=mock(),p=createOfflinePushProvider();assert.equal(await deliverPrivateChatPush(f.client,p),"sent");
 assert.deepEqual(p.receipts,[{title:"HoopCheck",body:"You have a new update.",data:{path:"/notifications"}}]);
 assert.deepEqual(f.calls[2][1],{p_notice:id,p_device:device,p_fence:fence,p_outcome:"sent"});
});
test("revoked recipient, disabled state, invalid token and uncertain delivery",async()=>{
 const p=createOfflinePushProvider(),r=mock(null);assert.equal(await deliverPrivateChatPush(r.client,p),"cancelled");assert.equal(p.receipts.length,0);
 assert.equal(await deliverPrivateChatPush(mock(null,{state:"disabled"}).client,p),"disabled");
 assert.equal(await deliverPrivateChatPush(mock().client,{async send(){throw Error("timeout");}}),"uncertain");
 assert.equal(await deliverPrivateChatPush(mock().client,createOfflinePushProvider("not_accepted")),"retry");
 assert.equal(await deliverPrivateChatPush(mock().client,createOfflinePushProvider("invalid_token")),"invalid_token");
 await assert.rejects(deliverPrivateChatPush(mock({platform:"ios",token:"bad"}).client,p));
 await assert.rejects(deliverPrivateChatPush(mock(undefined,lease,false).client,p),/do not replay/);
});

import {createExpoPushProvider} from "./expo-private-chat-push-provider.mjs";
import {runPrivateChatPush} from "./run-private-chat-push.mjs";
const ticket="44444444-4444-4444-8444-444444444444";
test("Expo ticket adapter sends only generic content and persists a real ticket",async()=>{
 const f=mock(),calls=[];
 const p=createExpoPushProvider({accessToken:"fixture-access",fetcher:async(url,init)=>{
  calls.push([url,JSON.parse(init.body)]);assert.equal(init.redirect,"error");assert.equal(init.headers.Authorization,"Bearer fixture-access");
  return Response.json({data:{status:"ok",id:ticket}});
 }});
 assert.equal(await deliverPrivateChatPush(f.client,p),"sent");
 assert.deepEqual(calls,[["https://exp.host/--/api/v2/push/send",{to:"ExpoPushToken[fixture_token_123456789]",title:"HoopCheck",body:"You have a new update.",data:{path:"/notifications"},ttl:300}]]);
 assert.deepEqual(f.calls[2],["finish_private_chat_push_ticket",{p_notice:id,p_device:device,p_fence:fence,p_ticket:ticket}]);
});
test("malformed response and HTTP failure are uncertain, explicit invalid token is revoked",async()=>{
 for(const [reply,expected] of [[Response.json({data:{status:"ok",id:"bad"}}),"uncertain"],[new Response("unavailable",{status:503}),"uncertain"],[Response.json({data:{status:"error",details:{error:"DeviceNotRegistered"}}}),"invalid_token"],[Response.json({data:{status:"error",details:{error:"MessageRateExceeded"}}}),"retry"],[new Response(" ".repeat(17000)),"uncertain"]]){
  const f=mock(),p=createExpoPushProvider({accessToken:"fixture-access",fetcher:async()=>reply});
  assert.equal(await deliverPrivateChatPush(f.client,p),expected);
 }
});
test("receipt lookup only sends ticket identity, never replays delivery",async()=>{
 const calls=[];const db={async rpc(name,args){calls.push([name,args]);return {data:name==="claim_private_chat_push_receipt"?{state:"leased",ticket_id:ticket,fence}:true};}};
 const p=createExpoPushProvider({accessToken:"fixture-access",fetcher:async(url,init)=>{assert.equal(url,"https://exp.host/--/api/v2/push/getReceipts");assert.deepEqual(JSON.parse(init.body),{ids:[ticket]});return Response.json({data:{[ticket]:{status:"error",details:{error:"DeviceNotRegistered"}}}});}});
 assert.equal(await reconcilePrivateChatPushReceipt(db,p),"invalid_token");
 assert.deepEqual(calls[1],["finish_private_chat_push_receipt",{p_ticket:ticket,p_fence:fence,p_outcome:"invalid_token"}]);
});
test("real runner is default off before network or queue access",async()=>{
 await assert.rejects(runPrivateChatPush({env:{},mode:"send",fetcher:async()=>{throw Error("unexpected network")}}),/held/);
});
