import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import { createChatPushReceipts, createChatPushRefreshQueue, reconcileChatPush } from "../src/native/chatPushLifecycle.ts";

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


test("revoked consent during permission lookup cannot trigger an OS prompt", async () => {
  let enabled = true;
  let prompts = 0;
  const writes = [];
  const { adapter } = port({
    preference: async () => enabled,
    permission: async () => { enabled = false; return denied; },
    requestPermission: async () => { prompts++; return granted; },
    sync: async value => { writes.push(value); },
  });
  await reconcileChatPush(adapter, true, new AbortController().signal);
  assert.equal(prompts, 0);
  assert.deepEqual(writes, [null]);
});

const turn = () => new Promise(resolve => setImmediate(resolve));
test("refresh bursts are coalesced and preserve explicit queued consent prompts", async () => {
  const calls = [];
  let release;
  const request = createChatPushRefreshQueue(async prompt => {
    calls.push(prompt);
    if (calls.length === 1) await new Promise(resolve => { release = resolve; });
  }, new AbortController().signal);
  for (let i = 0; i < 50; i++) request();
  await turn();
  assert.deepEqual(calls, [false]);
  for (let i = 0; i < 50; i++) request();
  request(true);
  request();
  await turn();
  assert.deepEqual(calls, [false]);
  release();
  await turn();
  assert.deepEqual(calls, [false, true]);
});

test("account disposal drops pending refreshes and ignores further events", async () => {
  const controller = new AbortController();
  const calls = [];
  let release;
  const request = createChatPushRefreshQueue(async prompt => {
    calls.push(prompt);
    await new Promise(resolve => { release = resolve; });
  }, controller.signal);
  request();
  await turn();
  request(true);
  controller.abort();
  release();
  request();
  await turn();
  assert.deepEqual(calls, [false]);
});

test("failed refresh leaves queue usable without escalating permission", async () => {
  const calls = [];
  const request = createChatPushRefreshQueue(async prompt => {
    calls.push(prompt);
    if (calls.length === 1) throw Error("network unavailable");
  }, new AbortController().signal);
  request();
  await turn();
  request();
  await turn();
  assert.deepEqual(calls, [false, false]);
});

test("native push component uses the scope-bound coalescing queue", () => {
  const source = readFileSync(new URL("../src/native/nativeChatPush.tsx", import.meta.url), "utf8");
  assert.match(source, /const syncChat = createChatPushRefreshQueue\(prompt => bounded/);
  assert.match(source, /\}, prompt, signal\);\s*\}\), scope\);/);
  assert.match(source, /if \(accepted\) syncChat\(prompt\)/);
  assert.doesNotMatch(source, /tail = tail\.catch/);
});
