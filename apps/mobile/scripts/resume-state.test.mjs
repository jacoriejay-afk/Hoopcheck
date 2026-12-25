import {test} from "node:test";
import assert from "node:assert/strict";
import {clearResumeRecord, decodeResumeRecord, encodeResumeRecord, resumeRecordKey, takeResumeRecord, writeResumeRecord} from "../src/native/resumeState.ts";

const owner="11111111-1111-4111-8111-111111111111";
const other="22222222-2222-4222-8222-222222222222";
const routeNames=["index","dashboard","feed","messages","players/[id]","account"];
const stack={index:1,routes:[{name:"dashboard"},{name:"feed"}]};
const t0=1_800_000_000_000;

function fakeStorage(){
  const map=new Map();
  return {map,
    getItem:async key=>map.has(key)?map.get(key):null,
    setItem:async (key,value)=>{map.set(key,value);},
    removeItem:async key=>{map.delete(key);}};
}

test("resume record round-trips inside the window and is one-shot",async()=>{
  const storage=fakeStorage();
  assert.equal(await writeResumeRecord(storage,owner,t0,stack),true);
  assert.ok(storage.map.has(resumeRecordKey(owner)));
  assert.deepEqual(await takeResumeRecord(storage,owner,t0+60_000,routeNames),stack);
  assert.equal(await takeResumeRecord(storage,owner,t0+60_000,routeNames),null);
});

test("resume window boundary: 119,999ms restores, 120,000ms is a fresh start",async()=>{
  const storage=fakeStorage();
  await writeResumeRecord(storage,owner,t0,stack);
  assert.deepEqual(await takeResumeRecord(storage,owner,t0+119_999,routeNames),stack);
  await writeResumeRecord(storage,owner,t0,stack);
  assert.equal(await takeResumeRecord(storage,owner,t0+120_000,routeNames),null);
  // The expired record was still consumed, so it can never surface later.
  assert.equal(await takeResumeRecord(storage,owner,t0+120_001,routeNames),null);
});

test("a record never restores for a different owner or from a forged payload",async()=>{
  const storage=fakeStorage();
  await writeResumeRecord(storage,owner,t0,stack);
  assert.equal(await takeResumeRecord(storage,other,t0+1_000,routeNames),null);
  const raw=encodeResumeRecord(owner,t0,stack);
  const forged=JSON.parse(raw); forged.owner=other;
  assert.equal(decodeResumeRecord(JSON.stringify(forged),owner,t0+1_000,routeNames),null);
  assert.equal(decodeResumeRecord(raw,"not-a-uuid",t0+1_000,routeNames),null);
});

test("route validation rejects unregistered screens and corrupt records",async()=>{
  assert.equal(decodeResumeRecord(encodeResumeRecord(owner,t0,{index:0,routes:[{name:"dashboard"},{name:"missing-screen"}]}),owner,t0+1_000,routeNames),null);
  assert.equal(decodeResumeRecord("{not json",owner,t0,routeNames),null);
  assert.equal(decodeResumeRecord(null,owner,t0,routeNames),null);
  const wrongVersion=JSON.parse(encodeResumeRecord(owner,t0,stack)); wrongVersion.version=2;
  assert.equal(decodeResumeRecord(JSON.stringify(wrongVersion),owner,t0+1_000,routeNames),null);
  assert.equal(decodeResumeRecord(encodeResumeRecord(owner,t0+60_000,stack),owner,t0,routeNames),null);
  assert.equal(decodeResumeRecord(encodeResumeRecord(owner,t0,{index:5,routes:[{name:"dashboard"}]}),owner,t0+1_000,routeNames),null);
  assert.equal(encodeResumeRecord("not-a-uuid",t0,stack),null);
  assert.equal(encodeResumeRecord(owner,t0,null),null);
});

test("Home sits beneath the restored target",async()=>{
  const storage=fakeStorage();
  await writeResumeRecord(storage,owner,t0,{index:0,routes:[{name:"feed"}]});
  assert.deepEqual(await takeResumeRecord(storage,owner,t0+5_000,routeNames),
    {index:1,routes:[{name:"dashboard"},{name:"feed"}]});
  await writeResumeRecord(storage,owner,t0,{index:1,routes:[{name:"index"},{name:"messages"}]});
  assert.deepEqual(await takeResumeRecord(storage,owner,t0+5_000,routeNames),
    {index:1,routes:[{name:"dashboard"},{name:"messages"}]});
});

test("clearing removes the record (sign-out and account switch)",async()=>{
  const storage=fakeStorage();
  await writeResumeRecord(storage,owner,t0,stack);
  await clearResumeRecord(storage,owner);
  assert.equal(await takeResumeRecord(storage,owner,t0+1_000,routeNames),null);
  await clearResumeRecord(storage,"not-a-uuid");
});
