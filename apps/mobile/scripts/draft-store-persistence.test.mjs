import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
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
  storage.map.set(`hoopcheck.drafts.v2.${uid}.index.current`,"a:1");
  storage.map.set(`hoopcheck.drafts.v2.${uid}.index.a.count`,"1");
  storage.map.set(`hoopcheck.drafts.v2.${uid}.index.a.0`,"{broken json");
  const store=createDraftStore(storage,timer.schedule);
  store.switchUser(uid); await settle();
  assert.equal(store.read(uid,key),"");
  store.write(uid,key,"Recovered");
  timer.fire(); await settle();
  store.switchUser(null); store.switchUser(uid); await settle();
  assert.equal(store.read(uid,key),"Recovered");
});

test("rapid owner A-B-A waits for pending writes and explicit clear during hydration never resurrects",async()=>{
 const storage=fakeStorage(), store=createDraftStore(storage);
 store.switchUser(uid);store.write(uid,key,"Persisted");await store.flush();
 store.switchUser(other);store.switchUser(uid);store.write(uid,key,"");await store.flush();await settle();
 assert.equal(store.read(uid,key),"");assert.equal(store.read(other,key),"");
 store.switchUser(other);store.switchUser(uid);await settle();assert.equal(store.read(uid,key),"");
});
test("targeted flush before hydration preserves unrelated drafts and evicts oldest exact key",async()=>{
 const storage=fakeStorage(),store=createDraftStore(storage);
 const more=i=>"private:dm:00000000-0000-4000-8000-"+String(i).padStart(12,"0");
 store.switchUser(uid);
 for(let i=1;i<=64;i++)store.write(uid,more(i),"draft"+i);
 await store.flush();store.switchUser(null);store.switchUser(uid);
 store.write(uid,more(65),"new draft");await store.flush();await settle();
 assert.equal(store.read(uid,more(65)),"new draft");
 assert.equal(store.read(uid,more(1)),"");
 assert.equal(store.read(uid,more(2)),"draft2");
 store.switchUser(null);store.switchUser(uid);await settle();
 assert.equal(store.read(uid,more(1)),"");assert.equal(store.read(uid,more(2)),"draft2");
});
test("native private conversation/group text partitions and explicit background flush",async()=>{
 const storage=fakeStorage(),store=createDraftStore(storage);
 const dm="private:dm:"+uid,group="private:group:"+uid;
 store.switchUser(uid);store.write(uid,dm,"unsent DM");store.write(uid,group,"unsent group");await store.flush();
 store.switchUser(other);await settle();assert.equal(store.read(other,dm),"");assert.equal(store.read(other,group),"");
 store.switchUser(uid);await settle();assert.equal(store.read(uid,dm),"unsent DM");assert.equal(store.read(uid,group),"unsent group");
});
test("torn replacement preserves old committed text and retries safely",async()=>{
 const storage=fakeStorage(),store=createDraftStore(storage);
 store.switchUser(uid);store.write(uid,key,"old text");await store.flush();
 const orig=storage.write;let fail=true;
 storage.write=async(k,v)=>{if(fail&&k.includes("contact.chat")&&k.endsWith(".0"))throw Error("locked");await orig(k,v);};
 store.write(uid,key,"new text");await store.flush();
 const restored=createDraftStore(storage);restored.switchUser(uid);await settle();assert.equal(restored.read(uid,key),"old text");
 fail=false;await store.flush();restored.switchUser(null);restored.switchUser(uid);await settle();assert.equal(restored.read(uid,key),"new text");
});

test("native DM and private group use exact owner text adapter, no web persistence or media outbox change",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 const provider=read("../src/native/drafts.tsx");
 assert.match(provider,/WHEN_UNLOCKED_THIS_DEVICE_ONLY/);
 assert.match(provider,/state==="inactive"\|\|state==="background"\)void store.flush\(\)/);
 assert.match(provider,/store.read\(owner,"private:dm:"\+id\)/);
 assert.match(provider,/store.write\(owner,"private:dm:"\+id,body\)/);
 const controller=read("../../../lib/hoopchat/use-direct-messages.ts");
 assert.match(controller,/nativeTextDrafts\?nativeTextDrafts.read\(id\):drafts\[id\]\?\?""/);
 assert.match(controller,/nativeTextDrafts&&nativeTextDrafts.read\(id\).trim\(\)===body\)nativeTextDrafts.write\(id,""\)/);
 assert.match(controller,/await box.enqueue[\s\S]*?if\(outboxRef.current!==box\)return;[\s\S]*?if\(!nativeTextDrafts\)clearDraftFor\(id,body\)/);
 assert.match(controller,/message.body!==entry.body\)throw Error\("Delivery couldn’t be confirmed."\);clearNativeAfterReceipt\(entry.threadId,entry.body\)/);
 assert.match(controller,/nativeTextDrafts&&box.list\(id\).some\(entry=>entry.body===body\)\)return/);
 assert.match(controller,/message.id!==current.id\|\|message.sender_id!==owner\|\|message.body!==body/);
 const native=read("../components/NativeDirectMessagesV2.tsx"),group=read("../components/chat/PrivateGroupChat.tsx"),web=read("../../../components/HoopChatDirectMessages.tsx");
 assert.match(native,/useNativeThreadDraftAccess\(owner\)/);
 assert.match(group,/useNativeDraft\("private:group:"\+\(chat.selected\?\?""\),chat.selected\?owner:undefined\)/);
 assert.match(group,/if\(ok\)setBody\(current=>current===body\?"":current\)/);
 assert.doesNotMatch(web,/nativeTextDrafts|useNativeThreadDraftAccess/);
});
