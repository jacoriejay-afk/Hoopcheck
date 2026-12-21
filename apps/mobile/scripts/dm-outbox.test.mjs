import assert from "node:assert/strict";
import {test} from "node:test";
import {createDmOutbox,createKvOutboxStorage,createMemoryOutboxStorage} from "../../../lib/hoopchat/dm-outbox.ts";

const owner="00000000-0000-4000-8000-000000000010";
const t1="00000000-0000-4000-8000-000000000030",t2="00000000-0000-4000-8000-000000000031";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");

test("flush is FIFO per thread and sequential across the queue",async()=>{
 const box=createDmOutbox(createMemoryOutboxStorage(),owner);
 await box.enqueue({threadId:t1,id:id(1),body:"one",replyToId:null});
 await box.enqueue({threadId:t1,id:id(2),body:"two",replyToId:null});
 await box.enqueue({threadId:t2,id:id(3),body:"three",replyToId:null});
 const sent=[];
 await box.flush(async entry=>{sent.push(entry.id);});
 assert.deepEqual(sent,[id(1),id(2),id(3)]);
 assert.deepEqual(box.list(),[]);
});

test("a failure stops that thread's queue but other threads continue",async()=>{
 const box=createDmOutbox(createMemoryOutboxStorage(),owner);
 await box.enqueue({threadId:t1,id:id(1),body:"one",replyToId:null});
 await box.enqueue({threadId:t1,id:id(2),body:"two",replyToId:null});
 await box.enqueue({threadId:t2,id:id(3),body:"three",replyToId:null});
 const sent=[];
 await box.flush(async entry=>{if(entry.id===id(1))throw Error("offline");sent.push(entry.id);});
 assert.deepEqual(sent,[id(3)]);
 const remaining=box.list();
 assert.deepEqual(remaining.map(e=>[e.id,e.state]),[[id(1),"failed"],[id(2),"queued"]]);
});

test("retry reuses the same message id and preserves order",async()=>{
 const box=createDmOutbox(createMemoryOutboxStorage(),owner);
 await box.enqueue({threadId:t1,id:id(1),body:"one",replyToId:null});
 await box.enqueue({threadId:t1,id:id(2),body:"two",replyToId:null});
 await box.flush(async()=>{throw Error("offline");});
 const sent=[];
 await box.retry(t1,async entry=>{sent.push(entry.id);});
 assert.deepEqual(sent,[id(1),id(2)]);
 assert.deepEqual(box.list(),[]);
});

test("enqueue dedupes by id and persistence round-trips through a KV store",async()=>{
 const store=new Map();
 const kv={getItem:async k=>store.get(k)??null,setItem:async(k,v)=>{store.set(k,v);},removeItem:async k=>{store.delete(k);}};
 const storage=createKvOutboxStorage(kv);
 const box=createDmOutbox(storage,owner);
 await box.enqueue({threadId:t1,id:id(1),body:"one",replyToId:null});
 await box.enqueue({threadId:t1,id:id(1),body:"one",replyToId:null});
 assert.equal(box.list().length,1);
 const reloaded=createDmOutbox(storage,owner);
 const entries=await reloaded.load();
 assert.equal(entries.length,1);
 assert.equal(entries[0].id,id(1));
 assert.equal(entries[0].state,"queued");
});

test("an empty flush does not permanently lock the outbox",async()=>{
 const box=createDmOutbox(createMemoryOutboxStorage(),owner);
 await box.flush(async()=>{throw Error("unexpected send");});
 await box.enqueue({threadId:t1,id:id(1),body:"later",replyToId:null});
 const sent=[];
 await box.flush(async entry=>{sent.push(entry.id);});
 assert.deepEqual(sent,[id(1)]);
});

test("a failed thread cannot leapfrog its failed entry on a later automatic flush",async()=>{
 const box=createDmOutbox(createMemoryOutboxStorage(),owner);
 await box.enqueue({threadId:t1,id:id(1),body:"first",replyToId:null});
 await box.enqueue({threadId:t1,id:id(2),body:"second",replyToId:null});
 await box.flush(async()=>{throw Error("delivery uncertain");});
 const sent=[];
 await box.flush(async entry=>{sent.push(entry.id);});
 assert.deepEqual(sent,[]);
 await box.retry(t1,async entry=>{sent.push(entry.id);});
 assert.deepEqual(sent,[id(1),id(2)]);
});
