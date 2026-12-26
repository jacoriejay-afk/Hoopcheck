import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import { createChatPushReceipts, createChatPushRefreshQueue, createChatPushTapHandler, reconcileChatPush, runChatPushRegistration } from "../src/native/chatPushLifecycle.ts";

const denied = { granted: false, canAskAgain: true };
const granted = { granted: true, canAskAgain: true };
function port(options = {}) {
  const calls = [];
  const adapter = {
    preference: async () => { calls.push("preference"); return true; },
    permission: async () => { calls.push("permission"); return denied; },
    requestPermission: async () => { calls.push("prompt"); return granted; },
    token: async () => { calls.push("token"); return "synthetic"; },
    sync: async value => { calls.push(value); },
    ...options,
  };
  return { adapter, calls };
}

test("only explicit opt-in prompts; existing permission registers and refreshes the token", async () => {
  const signal = new AbortController().signal;
  const { adapter, calls } = port();
  await reconcileChatPush(adapter, false, signal);
  assert.deepEqual(calls, ["preference", "permission", null]);
  await reconcileChatPush(adapter, true, signal);
  await reconcileChatPush({ ...adapter, permission: async () => granted }, false, signal);
  assert.deepEqual(calls.slice(3), ["preference", "permission", "preference", "prompt", "preference", "token", "preference", "synthetic", "preference", "preference", "token", "preference", "synthetic"]);
});

test("opt-out and revoked permissions never obtain a provider token", async () => {
  const { adapter, calls } = port({ preference: async () => false });
  await reconcileChatPush(adapter, true, new AbortController().signal);
  assert.deepEqual(calls, [null]);
  const permanentlyDenied = port({ permission: async () => ({ ...denied, canAskAgain: false }) });
  await reconcileChatPush(permanentlyDenied.adapter, true, new AbortController().signal);
  assert.deepEqual(permanentlyDenied.calls, ["preference", null]);
});

test("account switch or timeout discards a token obtained after cancellation", async () => {
  const controller = new AbortController();
  const { adapter, calls } = port({ permission: async () => granted, token: async () => {
    controller.abort();
    return "stale";
  } });
  await reconcileChatPush(adapter, false, controller.signal);
  assert.deepEqual(calls, ["preference", "preference"]);
});

test("foreground and tap receipts accept only the generic notification hint", () => {
  const receive = createChatPushReceipts();
  assert.equal(receive("id", { path: "https://example.com" }), false);
  assert.equal(receive("id", { path: "/notifications", message: "private" }), false);
  assert.equal(receive("id", { path: "/notifications" }), true);
  assert.equal(receive("id", { path: "/notifications" }), false);
});

test("native push build includes the notification plugin without background activation",()=>{
 const app=JSON.parse(readFileSync(new URL("../app.json",import.meta.url),"utf8"));
 const plugin=app.expo.plugins.find(entry=>Array.isArray(entry)&&entry[0]==="expo-notifications");
 assert.deepEqual(plugin,["expo-notifications",{defaultChannel:"hoopchat",enableBackgroundRemoteNotifications:false}]);
 const source=readFileSync(new URL("../src/native/nativeChatPush.tsx",import.meta.url),"utf8");
 assert.match(source,/Constants\.easConfig\?\.projectId \?\? Constants\.expoConfig\?\.extra\?\.eas\?\.projectId/);
 const permission=source.slice(source.indexOf("async permission()"),source.indexOf("async requestPermission()"));
 assert.ok(permission.indexOf('setNotificationChannelAsync("hoopchat"')>=0);
 assert.ok(permission.indexOf('setNotificationChannelAsync("hoopchat"')<permission.indexOf("getPermissionsAsync()"));
 assert.match(source,/EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_NATIVE_ENABLED === "true" &&\s*process\.env\.EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_PROVIDER_ACCEPTED === "true"/);
});

test("opt-out while permission or token is being obtained revokes rather than registers", async () => {
  for (const stage of ["permission", "prompt", "token"]) {
    let enabled = true;
    const writes = [];
    let tokenReads = 0;
    const adapter = {
      preference: async () => enabled,
      permission: async () => { if(stage==="permission")enabled=false; return stage==="prompt"?denied:granted; },
      requestPermission: async () => { enabled=false; return granted; },
      token: async () => { tokenReads++; if(stage==="token")enabled=false; return "synthetic"; },
      sync: async value => { writes.push(value); },
    };
    await reconcileChatPush(adapter, true, new AbortController().signal);
    assert.deepEqual(writes,[null],stage);
    assert.equal(tokenReads,stage==="token"?1:0,stage);
  }
});
test("failed final consent read or cancellation cannot register a token",async()=>{
  for(const aborted of [false,true]){
    let reads=0; const writes=[];const controller=new AbortController();
    const adapter={preference:async()=>{if(++reads===3){if(aborted){controller.abort();return true;}throw Error("unavailable");}return true;},permission:async()=>granted,requestPermission:async()=>granted,token:async()=>"synthetic",sync:async value=>{writes.push(value);}};
    if(aborted)await reconcileChatPush(adapter,false,controller.signal);
    else await assert.rejects(reconcileChatPush(adapter,false,controller.signal),/unavailable/);
    assert.deepEqual(writes,[]);
  }
});

test("native registration coalesces burst events and only an explicit request can prompt",async()=>{
 const ticks=()=>new Promise(resolve=>setImmediate(resolve));
 const controller=new AbortController(),runs=[];
 let finish;
 const queue=createChatPushRefreshQueue(async prompt=>{
  runs.push(prompt);
  if(runs.length===1)await new Promise(resolve=>{finish=resolve;});
 },controller.signal);
 queue();await ticks();
 for(let i=0;i<50;i++)queue();
 queue(true);queue();queue();
 assert.deepEqual(runs,[false]);
 finish();await ticks();
 assert.deepEqual(runs,[false,true]);
 controller.abort();queue(true);await ticks();
 assert.deepEqual(runs,[false,true]);
 const source=readFileSync(new URL("../src/native/nativeChatPush.tsx",import.meta.url),"utf8");
 assert.match(source,/const sync = createChatPushRefreshQueue\(/);
 assert.doesNotMatch(source,/let tail = Promise.resolve/);
});

test("an offline cold tap is retryable and acknowledged only after a scoped result",async()=>{
 const calls=[],controller=new AbortController();
 let unreachable=true,allowed=true;
 const tap=createChatPushTapHandler({
  async check(){calls.push("verify");if(unreachable)throw Error("network unavailable");return allowed;},
  navigate(){calls.push("inbox");},
  async acknowledge(id){calls.push("ack:"+id);},
 },controller.signal);
 await tap("provider-1",{path:"/account"});
 await tap("provider-1",{path:"/notifications",message:"unsafe"});
 assert.deepEqual(calls,[]);
 await tap("provider-1",{path:"/notifications"});
 assert.deepEqual(calls,["verify"]);
 unreachable=false;
 await Promise.all([tap("provider-1",{path:"/notifications"}),tap("provider-1",{path:"/notifications"})]);
 await tap("provider-1",{path:"/notifications"});
 assert.deepEqual(calls,["verify","verify","inbox","ack:provider-1"]);
 allowed=false;
 await tap("provider-2",{path:"/notifications"});
 assert.deepEqual(calls.slice(-2),["verify","ack:provider-2"]);
 controller.abort();
 await tap("provider-3",{path:"/notifications"});
 assert.deepEqual(calls.slice(-2),["verify","ack:provider-2"]);
});
test("identity change while verifying a notification cannot route or clear the OS response",async()=>{
 const controller=new AbortController(),calls=[];
 const tap=createChatPushTapHandler({
  async check(){controller.abort();return true;},
  navigate(){calls.push("inbox");},
  async acknowledge(){calls.push("clear");},
 },controller.signal);
 await tap("provider-1",{path:"/notifications"});
 assert.deepEqual(calls,[]);
});

test("first-value push offer and system request are independent one-time device decisions", async () => {
 const {createFirstValuePushGate}=await import("../src/native/firstValueChatPush.ts");
 let stage=null;const writes=[];
 const store={read:async()=>stage,write:async value=>{writes.push(value);stage=value;}};
 const gate=createFirstValuePushGate(store);
 const allowed=()=>true;
 assert.equal(await gate.hasFirstValue(),false,"Cached OS permission does not establish first value");
 assert.equal(await gate.reserveRequest(allowed),false,"Settings opt-in alone must not trigger on launch");
 assert.deepEqual(await Promise.all([gate.reserveOffer(allowed),gate.reserveOffer(allowed)]),[true,false]);
 assert.equal(await createFirstValuePushGate(store).reserveOffer(allowed),false,"No re-offer after relaunch or owner change");
 assert.equal(await gate.reserveRequest(()=>false),false,"An inactive or stale owner cannot ask");
 assert.deepEqual(await Promise.all([gate.reserveRequest(allowed),gate.reserveRequest(allowed)]),[true,false]);
 assert.deepEqual(writes,["offered","requested"]);
 assert.equal(await gate.hasFirstValue(),true);
});

test("push offer is available only after confirmed native value actions", () => {
 const push=readFileSync(new URL("../src/native/nativeChatPush.tsx",import.meta.url),"utf8");
 const follow=readFileSync(new URL("../components/NativePlayerFollow.tsx",import.meta.url),"utf8");
 const legacy=readFileSync(new URL("../app/messages.tsx",import.meta.url),"utf8");
 const dm=readFileSync(new URL("../components/NativeDirectMessages.tsx",import.meta.url),"utf8");
 const controller=readFileSync(new URL("../../../lib/hoopchat/use-direct-messages.ts",import.meta.url),"utf8");
 assert.match(push,/actionOwner !== ownerId \|\| scope\.aborted \|\| AppState\.currentState !== "active"/);
 assert.match(push,/reserveOffer\(allowed\)[\s\S]*Alert\.alert\("HoopChat notifications"/);
 assert.match(push,/reserveRequest\(allowed\)[\s\S]*requestPermissionsAsync/);
 assert.match(push,/firstValueGate\.hasFirstValue\(\)[\s\S]*await runChatPushRegistration/);
 assert.match(follow,/if\(verified&&!existing\)offerChatPushAfterFirstValue\(viewer\.id\)/);
 assert.match(legacy,/await sendConversationMessage[\s\S]*pendingMessages\.current\.delete\(selected\.id\);\s*offerChatPushAfterFirstValue\(userId\)/);
 assert.match(dm,/if\(await dm\.send\(retry\)\)offerChatPushAfterFirstValue\(owner\)/);
 const send=controller.slice(controller.indexOf("async function send("),controller.indexOf("async function safety("));
 assert.match(send,/message\.sender_id!==owner[\s\S]*return true;[\s\S]*}catch/);
});

test("registration status requires the signed registration receipt and never reveals raw errors",async()=>{
  const signal=new AbortController().signal;
  for(const [stage,options,wanted] of [
    ["preference",{preference:async()=>{throw Error("private fixture");}},"preference_unverified"],
    ["permission",{permission:async()=>{throw Error("private fixture");}},"permission_unavailable"],
    ["provider",{token:async()=>{throw Error("private fixture");}},"token_unavailable"],
    ["empty",{token:async()=>""},"token_unavailable"],
    ["receipt",{sync:async()=>{throw Error("private fixture");}},"registration_unconfirmed"],
    ["success",{},"registered"],
  ]){
    const {adapter}=port({permission:async()=>granted,...options});
    assert.equal(await runChatPushRegistration(adapter,false,signal),wanted,stage);
  }
  const deniedRetry=port();
  assert.equal(await runChatPushRegistration(deniedRetry.adapter,false,signal),"permission_required");
  assert.deepEqual(deniedRetry.calls,["preference","permission",null]);
});

test("explicit retry coalesces with a foreground run but never invents a prompt, and abort settles the waiting UI",async()=>{
  const ticks=()=>new Promise(resolve=>setImmediate(resolve));
  const controller=new AbortController(),runs=[];
  let finish;
  const queue=createChatPushRefreshQueue(async(prompt,explicit)=>{
    runs.push([prompt,explicit]);
    if(runs.length===1) return new Promise(resolve=>{finish=resolve;});
    return "registered";
  },controller.signal);
  const initial=queue();await ticks();
  const retry=queue(false,true);
  assert.equal(queue(),retry,"bounded shared queued promise");
  finish("deferred");
  assert.equal(await initial,"deferred");
  assert.equal(await retry,"registered");
  assert.deepEqual(runs,[[false,false],[false,true]]);
  let late;
  const aborted=createChatPushRefreshQueue(async()=>new Promise(resolve=>{late=resolve;}),controller.signal);
  const started=aborted(false,true);await ticks();
  const pending=aborted(false,true);
  controller.abort();
  assert.equal(await started,"interrupted");
  assert.equal(await pending,"interrupted");
  late("registered");
  assert.equal(await aborted(false,true),"interrupted");
});

test("settings retry rechecks saved consent without prompting or falsely marking delivery",()=>{
  const settings=readFileSync(new URL("../app/notifications.tsx",import.meta.url),"utf8");
  assert.match(settings,/updatePush\(null,true\)/);
  assert.match(settings,/refreshNativeChatPush\(uid,enabled===true,true\)/);
  assert.match(settings,/Device registration confirmed\. Actual notification delivery is not yet verified\./);
  const push=readFileSync(new URL("../src/native/nativeChatPush.tsx",import.meta.url),"utf8");
  assert.match(push,/registration\?\.owner===owner \? registration\.sync\(prompt, explicit\) : Promise\.resolve\("deferred"\)/);
});
