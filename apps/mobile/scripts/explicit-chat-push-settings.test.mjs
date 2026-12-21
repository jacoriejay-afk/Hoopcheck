import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {createFirstValuePushGate,devicePushPreference} from "../src/native/firstValueChatPush.ts";
import {reconcileChatPush} from "../src/native/chatPushLifecycle.ts";
const granted={granted:true,canAskAgain:true},denied={granted:false,canAskAgain:true};
function fixture({enabled=true,explicit=true,permission=denied,active=()=>true,read}={}){
 let stage=null,requests=0;
 const writes=[],synced=[];
 const gate=createFirstValuePushGate({read:async()=>stage,write:async value=>{stage=value;writes.push(value);}});
 const controller=new AbortController();
 const adapter={preference:devicePushPreference(read??(async()=>enabled),gate,explicit,active),permission:async()=>permission,
  requestPermission:async()=>{if(!await gate.reserveRequest(()=>!controller.signal.aborted&&active()))return denied;requests++;return granted;},
  token:async()=>"fixture-token",sync:async value=>{synced.push(value);}};
 return {gate,controller,writes,synced,requests:()=>requests,run:()=>reconcileChatPush(adapter,explicit,controller.signal)};
}
test("explicit Settings opt-in works before any first-value action",async()=>{
 const f=fixture();assert.equal(await f.gate.hasFirstValue(),false);
 await f.run();assert.deepEqual(f.writes,["offered","requested"]);assert.equal(f.requests(),1);assert.deepEqual(f.synced,["fixture-token"]);
});
test("already granted OS permission registers and persists manual consent gate without asking",async()=>{
 const f=fixture({permission:granted});
 await f.run();assert.deepEqual(f.writes,["offered"]);assert.equal(f.requests(),0);assert.equal(await f.gate.hasFirstValue(),true);assert.deepEqual(f.synced,["fixture-token"]);
});
test("passive sync or denied server preference cannot prime the gate or request permission",async()=>{
 for(const f of [fixture({explicit:false}),fixture({enabled:false})]){
  await f.run();assert.deepEqual(f.writes,[]);assert.equal(f.requests(),0);assert.deepEqual(f.synced,[null]);
 }
});
test("an inactive or cancelled explicit read cannot create permission stage",async()=>{
 const inactive=fixture({active:()=>false});await inactive.run();assert.deepEqual(inactive.writes,[]);assert.equal(inactive.requests(),0);
 let f;f=fixture({read:async()=>{f.controller.abort();return true;}});
 await f.run();assert.deepEqual(f.writes,[]);assert.deepEqual(f.synced,[]);
});
test("explicit request remains single and scoped to the current owner",async()=>{
 const f=fixture();await f.run();await f.run();assert.equal(f.requests(),1);assert.deepEqual(f.writes,["offered","requested"]);
 const native=readFileSync(new URL("../src/native/nativeChatPush.tsx",import.meta.url),"utf8");
 const screen=readFileSync(new URL("../app/notifications.tsx",import.meta.url),"utf8");
 assert.match(native,/if\(registration\?\.owner===owner\)registration\.sync\(prompt\)/);
 assert.match(screen,/if \(enabled !== null\) refreshNativeChatPush\(uid,value\)/);
 assert.match(native,/\(!prompt && !await firstValueGate\.hasFirstValue\(\)\)/);
 assert.match(native,/preference: devicePushPreference\([\s\S]*?firstValueGate,prompt/);
 assert.match(native,/reserveRequest\(allowed\)[\s\S]*requestPermissionsAsync/);
});
