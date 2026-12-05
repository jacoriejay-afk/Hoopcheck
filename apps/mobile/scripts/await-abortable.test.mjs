import assert from "node:assert/strict";
import {test} from "node:test";
import {awaitAbortable} from "../src/native/awaitAbortable.ts";
test("normal resolution and rejection are preserved",async()=>{
 const signal=new AbortController().signal;
 assert.equal(await awaitAbortable(async()=>42,signal,"cancel"),42);
 await assert.rejects(awaitAbortable(async()=>{throw Error("transport");},signal,"cancel"),/transport/);
});
test("already canceled and canceled before dispatch never start the task",async()=>{
 for(const before of [true,false]){
  const c=new AbortController();let calls=0;
  if(before)c.abort();
  const p=awaitAbortable(async()=>{calls++;},c.signal,"cancel");
  if(!before)c.abort();
  await assert.rejects(p,/cancel/);assert.equal(calls,0);
 }
});
test("late resolution or rejection cannot change cancellation",{timeout:1000},async()=>{
 for(const fail of [false,true]){
  const c=new AbortController();let entered,settle;
  const started=new Promise(resolve=>{entered=resolve;});
  const p=awaitAbortable(()=>{entered();return new Promise((resolve,reject)=>{settle=fail?reject:resolve;});},c.signal,"cancel");
  await started;c.abort();await assert.rejects(p,/cancel/);
  settle(fail?Error("late error"):42);await new Promise(resolve=>setImmediate(resolve));
 }
});
