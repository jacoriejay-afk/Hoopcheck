import assert from "node:assert/strict";
import {test} from "node:test";
import {createDraftStore} from "../src/native/draftStore.ts";

const uid="11111111-1111-4111-8111-111111111111", other="22222222-2222-4222-8222-222222222222";
const key=`contact:chat:${uid}`;

function fakeStorage(){
  const map=new Map();
  return {map,
    read:async k=>map.has(k)?map.get(k):null,
    write:async (k,v)=>{map.set(k,v);},
    remove:async k=>{map.delete(k);}};
}
function manualScheduler(){
  let pending=null;
  return {schedule:fn=>{pending=fn;return 1;},
    fire(){const fn=pending;pending=null;if(fn)fn();},
    get waiting(){return pending!==null;}};
}
const settle=async()=>{for(let i=0;i<5;i++)await new Promise(r=>setTimeout(r,0));};

test("drafts write through after the debounce and hydrate on the next sign-in",async()=>{
  const storage=fakeStorage(), timer=manualScheduler();
  const store=createDraftStore(storage,timer.schedule);
  store.switchUser(uid);
  store.write(uid,key,"Unsent message");
  assert.equal(storage.map.size,0);
  timer.fire(); await settle();
  assert.ok([...storage.map.keys()].some(k=>k.includes(uid.toLowerCase())));
  store.switchUser(null);
  assert.equal(store.read(uid,key),"");
  store.switchUser(uid); await settle();
  assert.equal(store.read(uid,key),"Unsent message");
});

test("sign-out flushes pending drafts before memory clears",async()=>{
  const storage=fakeStorage(), timer=manualScheduler();
  const store=createDraftStore(storage,timer.schedule);
  store.switchUser(uid);
  store.write(uid,key,"Last keystrokes");
  store.switchUser(null); // debounce never fired; the switch flushes instead
  await settle();
  store.switchUser(uid); await settle();
  assert.equal(store.read(uid,key),"Last keystrokes");
});

test("persisted drafts stay partitioned per owner",async()=>{
  const storage=fakeStorage(), timer=manualScheduler();
  const store=createDraftStore(storage,timer.schedule);
  store.switchUser(uid);
  store.write(uid,key,"Private to first owner");
  timer.fire(); await settle();
  store.switchUser(other); await settle();
  assert.equal(store.read(other,key),"");
  assert.equal(store.read(uid,key),"");
  store.switchUser(uid); await settle();
  assert.equal(store.read(uid,key),"Private to first owner");
});

test("long drafts page through storage and return intact; cleared drafts are removed",async()=>{
  const storage=fakeStorage(), timer=manualScheduler();
  const store=createDraftStore(storage,timer.schedule);
  store.switchUser(uid);
  const long="x".repeat(2000);
  store.write(uid,key,long);
  timer.fire(); await settle();
  const pageCountKey=[...storage.map.keys()].find(k=>k.endsWith(".count")&&k.includes("contact.chat"));
  assert.ok(Number(storage.map.get(pageCountKey))>1);
  store.switchUser(null); store.switchUser(uid); await settle();
  assert.equal(store.read(uid,key),long);
  store.write(uid,key,"");
  timer.fire(); await settle();
  store.switchUser(null); store.switchUser(uid); await settle();
  assert.equal(store.read(uid,key),"");
});

test("memory written during hydration wins over the stored copy",async()=>{
  const storage=fakeStorage(), timer=manualScheduler();
  const store=createDraftStore(storage,timer.schedule);
  store.switchUser(uid);
  store.write(uid,key,"Stored version");
  timer.fire(); await settle();
  store.switchUser(null);
  store.switchUser(uid);
  // Type before hydration resolves; the fresh text must not be overwritten.
  store.write(uid,key,"Fresh version");
  await settle();
  assert.equal(store.read(uid,key),"Fresh version");
});

test("corrupt persisted state is ignored, never fatal",async()=>{
  const storage=fakeStorage(), timer=manualScheduler();
  storage.map.set(`hoopcheck.drafts.v1.${uid}.index.count`,"1");
  storage.map.set(`hoopcheck.drafts.v1.${uid}.index.0`,"{broken json");
  const store=createDraftStore(storage,timer.schedule);
  store.switchUser(uid); await settle();
  assert.equal(store.read(uid,key),"");
  store.write(uid,key,"Recovered");
  timer.fire(); await settle();
  store.switchUser(null); store.switchUser(uid); await settle();
  assert.equal(store.read(uid,key),"Recovered");
});
