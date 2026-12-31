import assert from "node:assert/strict";
import { test } from "node:test";
import { allowedDockLayout, createDockPreferenceStore, effectiveDockLayout } from "../src/native/main-dock-preference.ts";
import { mainDockSelection, visibleMainDock } from "../src/native/mainDock.ts";

test("all dock layouts keep Home, camera and Profile fixed and carry unread chat",()=>{
  assert.deepEqual(visibleMainDock("standard").map(t=>t.id),["home","explore","camera","messages","profile"]);
  for(const layout of ["standard","chat-first","feed","chat-feed"]){
    const order=visibleMainDock(layout).map(t=>t.id);
    assert.deepEqual([order[0],order[2],order[4]],["home","camera","profile"]);
    assert.equal(order.filter(t=>t==="messages").length,1);
  }
  assert.equal(mainDockSelection("/feed"),"home");
  assert.equal(mainDockSelection("/fan-feed",true),"feed");
  assert.equal(mainDockSelection("/teams/x",true),null);
  assert.equal(mainDockSelection("/search",true),null);
  assert.equal(mainDockSelection("/search",false),"explore");
  assert.equal(effectiveDockLayout("chat-feed",false),"chat-first");
  assert.equal(effectiveDockLayout("feed",false),"standard");
  assert.equal(allowedDockLayout('{"bad":"data"}'),"standard");
});

test("late reads and saved layouts are isolated to the same account and persist on reopen",async()=>{
  const values=new Map();
  let release;
  const disk=(key, value)=>Promise.resolve(values.set(key,value));
  const store=createDockPreferenceStore(key=>key.endsWith(":old")?new Promise(resolve=>{release=resolve;}):Promise.resolve(values.get(key)??null),disk);
  const pending=store.load("old");
  await store.load("new");
  await store.save("new","feed");
  release("chat-first");
  await pending;
  assert.equal(store.get("old").layout,"chat-first");
  assert.equal(store.get("new").layout,"feed");
  assert.equal(store.get(null).layout,"standard");
  const reopened=createDockPreferenceStore(async key=>values.get(key)??null,disk);
  await reopened.load("new");
  assert.equal(reopened.get("new").layout,"feed");
});

test("restore and write failures never overwrite a preference or switch the visible dock",async()=>{
  let reads=0,writes=0;
  const store=createDockPreferenceStore(async()=>{if(++reads===1)throw Error();return "chat-first";},async()=>{writes++;throw Error();});
  await store.load("account");
  assert.equal(store.get("account").state,"restore-error");
  await store.save("account","feed");
  assert.equal(writes,0);
  await store.load("account",true);
  await store.save("account","feed");
  assert.equal(writes,1);
  assert.deepEqual(store.get("account"),{layout:"chat-first",state:"save-error"});
});
