import {test} from "node:test";
import assert from "node:assert/strict";
import {createChatRefreshCoordinator} from "../src/native/hoopChatRefresh.ts";
const delay=()=>new Promise(r=>setTimeout(r,20));
test("reconnection and event bursts do not refresh during a mutation; next tick recovers",async()=>{
 let active=true,busy=true,calls=0;const q=createChatRefreshCoordinator(()=>active,()=>busy,()=>calls++,2);
 q.request();q.request();await delay();assert.equal(calls,0);
 busy=false;q.request();q.request();q.request();await delay();assert.equal(calls,1);
 q.request();active=false;q.suspend();await delay();assert.equal(calls,1);
 active=true;q.request();await delay();assert.equal(calls,2);
 q.request();q.dispose();await delay();assert.equal(calls,2);
 q.request();await delay();assert.equal(calls,2);
});

import {readFileSync} from "node:fs";
test("foreground push refresh uses the existing scoped coordinator and tears down with transport",()=>{
 const screen=readFileSync(new URL("../app/messages.tsx",import.meta.url),"utf8");
 assert.match(screen,/subscribeChatPushRefresh\(owner=>\{if\(owner===userId&&active\(\)\)queue\.request\(\);\}\)/);
 assert.match(screen,/alive=false;unsubscribePush\(\);queue\.dispose\(\)/);
});
test("both native Direct Messages views refresh only the visible signed-in recipient",()=>{
 for(const path of ["../components/NativeDirectMessages.tsx","../components/NativeDirectMessagesV2.tsx"]){
  const screen=readFileSync(new URL(path,import.meta.url),"utf8");
  assert.match(screen,/if\(!active\|\|!online\)return;\s*return subscribeChatPushRefresh\(recipient=>\{if\(recipient===owner\)void dm\.refreshActivity\(\);\}\);/);
 }
});
