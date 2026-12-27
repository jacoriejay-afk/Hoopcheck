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
import {runPrivateChatPush,runPrivateChatPushBatch,pushDiagnosticCode} from "./run-private-chat-push.mjs";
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

test("host batch processes only acknowledged push jobs and halts on provider backoff or uncertain send",async()=>{
 const ref="abcdefghijklmnopqrst";
 const env={HOOPCHECK_PRIVATE_CHAT_PUSH_WORKER_ENABLED:"true",HOOPCHECK_PRIVATE_CHAT_PUSH_PROJECT_REF:ref,NEXT_PUBLIC_SUPABASE_URL:"https://"+ref+".supabase.co",SUPABASE_SERVICE_ROLE_KEY:"e30."+Buffer.from(JSON.stringify({role:"service_role",ref})).toString("base64url")+".fixture",HOOPCHECK_EXPO_PUSH_ACCESS_TOKEN:"fixture-access",HOOPCHECK_PRIVATE_CHAT_PUSH_MAX_JOBS:"5"};
 let calls=[],claims=0,send=0,ack=true;
 const createClient=async()=>({async rpc(name,args){
  calls.push(name);
  if(name==="private_chat_push_provider_ready")return {data:true};
  if(name==="claim_private_chat_push"){claims++;return {data:lease};}
  if(name==="resolve_private_chat_push")return {data:{platform:"ios",token:"ExpoPushToken[fixture_token_123456789]"}};
  return {data:ack};
 }});
 const fetcher=async(url,init)=>{
  assert.equal(url,"https://exp.host/--/api/v2/push/send");
  assert.equal(JSON.parse(init.body).data.path,"/notifications");
  return ++send===2?Response.json({data:{status:"error",details:{error:"MessageRateExceeded"}}}):Response.json({data:{status:"ok",id:ticket}});
 };
 assert.deepEqual(await runPrivateChatPushBatch({env,mode:"send",createClient,fetcher}),{outcome:"retry",processed:1});
 assert.equal(claims,2);assert.equal(send,2);assert.equal(calls.filter(x=>x==="finish_private_chat_push_ticket").length,1);
 claims=0;
 assert.deepEqual(await runPrivateChatPushBatch({env,mode:"send",createClient,fetcher:async()=>{throw Error("network");}}),{outcome:"uncertain",processed:0});assert.equal(claims,1);
 claims=0;ack=false;
 await assert.rejects(runPrivateChatPushBatch({env,mode:"send",createClient,fetcher}),/do not replay/);assert.equal(claims,1);
 for(const raw of ["0","21","1.5","01","true"," 2",""])await assert.rejects(runPrivateChatPushBatch({env:{...env,HOOPCHECK_PRIVATE_CHAT_PUSH_MAX_JOBS:raw},mode:"send",createClient:async()=>{throw Error("must not claim");}}),/configuration unavailable/);
});
test("receipt batches never send or retry a pending receipt immediately",async()=>{
 const ref="abcdefghijklmnopqrst";
 const env={HOOPCHECK_PRIVATE_CHAT_PUSH_WORKER_ENABLED:"true",HOOPCHECK_PRIVATE_CHAT_PUSH_PROJECT_REF:ref,NEXT_PUBLIC_SUPABASE_URL:"https://"+ref+".supabase.co",SUPABASE_SERVICE_ROLE_KEY:"e30."+Buffer.from(JSON.stringify({role:"service_role",ref})).toString("base64url")+".fixture",HOOPCHECK_EXPO_PUSH_ACCESS_TOKEN:"fixture-access",HOOPCHECK_PRIVATE_CHAT_PUSH_MAX_JOBS:"20"};
 let claims=0,requests=0;
 const createClient=async()=>({async rpc(name){
  if(name==="claim_private_chat_push_receipt"){claims++;return {data:{state:"leased",ticket_id:ticket,fence}};}
  assert.equal(name,"finish_private_chat_push_receipt");return {data:true};
 }});
 const fetcher=async(url)=>{requests++;assert.equal(url,"https://exp.host/--/api/v2/push/getReceipts");return Response.json({data:{}});};
 assert.deepEqual(await runPrivateChatPushBatch({env,mode:"receipt",createClient,fetcher}),{outcome:"pending",processed:0});
 assert.equal(claims,1);assert.equal(requests,1);
});

test("private group recipient cannot disclose group metadata to the Android Expo request",async()=>{
 const f=mock({platform:"android",token:"ExponentPushToken[fixture_device_123456789]",
  event_id:id,group_id:device,sender_name:"Private sender",body:"Private message"});
 const p=createExpoPushProvider({accessToken:"fixture-access",fetcher:async(_url,init)=>{
  assert.deepEqual(JSON.parse(init.body),{to:"ExponentPushToken[fixture_device_123456789]",
   title:"HoopCheck",body:"You have a new update.",data:{path:"/notifications"},ttl:300,channelId:"hoopchat"});
  return Response.json({data:{status:"ok",id:ticket}});
 }});
 assert.equal(await deliverPrivateChatPush(f.client,p),"sent");
 assert.deepEqual(f.calls[2],["finish_private_chat_push_ticket",{p_notice:id,p_device:device,p_fence:fence,p_ticket:ticket}]);
});

test("private push preflight emits only fixed redacted failure codes",async()=>{
 const ref="abcdefghijklmnopqrst";
 const key=(claims)=>"e30."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".fixture";
 const env={HOOPCHECK_PRIVATE_CHAT_PUSH_WORKER_ENABLED:"true",HOOPCHECK_PRIVATE_CHAT_PUSH_PROJECT_REF:ref,NEXT_PUBLIC_SUPABASE_URL:"https://"+ref+".supabase.co",SUPABASE_SERVICE_ROLE_KEY:key({role:"service_role",ref}),HOOPCHECK_EXPO_PUSH_ACCESS_TOKEN:"fixture-access"};
 const cases=[
  [{HOOPCHECK_PRIVATE_CHAT_PUSH_WORKER_ENABLED:"false"},"worker_held"],
  [{NEXT_PUBLIC_SUPABASE_URL:"https://wrong.invalid"},"project_url"],
  [{SUPABASE_SERVICE_ROLE_KEY:"invalid-sensitive-fixture"},"service_key_format"],
  [{SUPABASE_SERVICE_ROLE_KEY:key({role:"anon",ref})},"service_key_role"],
  [{SUPABASE_SERVICE_ROLE_KEY:key({role:"service_role",ref:"xxxxxxxxxxxxxxxxxxxx"})},"service_key_project"],
  [{HOOPCHECK_EXPO_PUSH_ACCESS_TOKEN:"invalid token"},"expo_token_format"],
 ];
 for(const [override,code] of cases){
  await assert.rejects(runPrivateChatPush({env:{...env,...override},mode:"receipt",createClient:()=>{assert.fail("must not open database")}}),error=>pushDiagnosticCode(error)===code);
 }
 assert.equal(pushDiagnosticCode(Object.assign(Error("secret fixture"),{code:"service_key_format"})),"worker_failed");
});

test("hosted worker diagnostics distinguish database initialization, sender gate and invalid batch limit without exposing secrets",async()=>{
 const ref="abcdefghijklmnopqrst";
 const env={HOOPCHECK_PRIVATE_CHAT_PUSH_WORKER_ENABLED:"true",HOOPCHECK_PRIVATE_CHAT_PUSH_PROJECT_REF:ref,NEXT_PUBLIC_SUPABASE_URL:"https://"+ref+".supabase.co",SUPABASE_SERVICE_ROLE_KEY:"e30."+Buffer.from(JSON.stringify({role:"service_role",ref})).toString("base64url")+".fixture",HOOPCHECK_EXPO_PUSH_ACCESS_TOKEN:"fixture-access"};
 const fetcher=async()=>{assert.fail("must not contact provider");};
 await assert.rejects(runPrivateChatPush({env,mode:"send",fetcher,createClient:()=>{throw Error("sensitive configuration");}}),e=>pushDiagnosticCode(e)==="database_client");
 await assert.rejects(runPrivateChatPush({env,mode:"send",fetcher,createClient:()=>({})}),e=>pushDiagnosticCode(e)==="database_client");
 for(const rpc of [async()=>({data:false}),async()=>({error:Error("sensitive database error")}),async()=>{throw Error("sensitive network error");}]){
  await assert.rejects(runPrivateChatPush({env,mode:"send",fetcher,createClient:()=>({rpc})}),e=>pushDiagnosticCode(e)==="sender_gate");
 }
 await assert.rejects(runPrivateChatPushBatch({env:{...env,HOOPCHECK_PRIVATE_CHAT_PUSH_MAX_JOBS:"21"},mode:"send",fetcher}),e=>pushDiagnosticCode(e)==="batch_limit");
});

test("each project preflight is local even with delivery held and no registered devices", async () => {
 const isolatedRef="oibsppyngtbfaitlxlvl", productionRef="ucbdceaieyenljcwlhnj";
 for (const [ref, otherRef] of [[isolatedRef, productionRef], [productionRef, isolatedRef]]) {
  const key=claims=>"e30."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".fixture";
  const env={HOOPCHECK_PRIVATE_CHAT_PUSH_PROJECT_REF:ref,NEXT_PUBLIC_SUPABASE_URL:"https://"+ref+".supabase.co",
   SUPABASE_SERVICE_ROLE_KEY:key({role:"service_role",ref}),HOOPCHECK_EXPO_PUSH_ACCESS_TOKEN:"fixture-access"};
  let calls=0;
  const forbidden=()=>{calls++;throw Error("preflight crossed transport boundary");};
  assert.equal(await runPrivateChatPush({env,mode:"preflight",createClient:forbidden,fetcher:forbidden}),"configuration_validated_only");
  for(const [override,code] of [
   [{NEXT_PUBLIC_SUPABASE_URL:"https://wrong.example"},"project_url"],
   [{SUPABASE_SERVICE_ROLE_KEY:key({role:"anon",ref})},"service_key_role"],
   [{SUPABASE_SERVICE_ROLE_KEY:key({role:"service_role",ref:otherRef})},"service_key_project"],
   [{HOOPCHECK_EXPO_PUSH_ACCESS_TOKEN:undefined},"expo_token_format"],
  ])await assert.rejects(runPrivateChatPush({env:{...env,...override},mode:"preflight",createClient:forbidden,fetcher:forbidden}),error=>pushDiagnosticCode(error)===code);
  await assert.rejects(runPrivateChatPush({env,mode:"send",createClient:forbidden,fetcher:forbidden}),error=>pushDiagnosticCode(error)==="worker_held");
  assert.equal(calls,0);
 }
});

// Run the scheduler adapter through the existing private-chat offline acceptance workflow.
import "./test-private-chat-push-scheduler.mjs";
// Composed DM2 source/queue/retirement fixture (targeted local CI only).
import "../supabase/candidates/tests/dm2_os_push_isolated.mjs";
// Single combined launch fixture; executes only in the existing disposable PG17 workflow.
import "../supabase/candidates/tests/notification_launch_composition.test.mjs";
// Structural worker-hook checks run beside the existing disposable PG17 fixture.
import "./notification-worker-hooks-review.test.mjs";

// Exact legacy/default-dark Follow origin parity and deliberate drift refusal.
import "../supabase/candidates/tests/notification_follow_origin.test.mjs";
