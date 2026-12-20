import assert from "node:assert/strict";
import test from "node:test";
import {changeCommentDraft,clearConfirmedCommentDraft,COMMENT_DRAFT_TTL_MS} from "../src/native/commentDraftMemory.ts";
import {createNativeCommentDraftStore,COMMENT_DRAFT_SAVE_INTERVAL_MS} from "../src/native/commentDraftStorage.ts";

const owner="ffffffff-ffff-4fff-8fff-ffffffffffff";
const other="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const post="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const make=(storage=new Map(),faults={})=>{
 const jobs=[];
 const store=createNativeCommentDraftStore({
  async read(k){return storage.get(k)??null;},
  async write(k,v){assert.ok(Buffer.byteLength(v)<=1400);if(faults.write?.(k))throw Error("simulated write failure");storage.set(k,v);},
  async remove(k){storage.delete(k);},
 },()=>faults.now??1000,(callback,ms)=>{jobs.push({callback,ms});return jobs.length;});
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const subscribe=async w=>{const unsub=store.subscribe(w,()=>{});await settle();return unsub;};
 const edit=(w,text)=>store.change(w,d=>changeCommentDraft(d,w,post,1000,()=>text));
 const tick=async()=>{const job=jobs.shift();assert.ok(job);assert.equal(job.ms,COMMENT_DRAFT_SAVE_INTERVAL_MS);job.callback();await settle();};
 return {store,jobs,subscribe,storage,edit,tick};
};
test("continuous edits share the first deadline, then restore exact text after reopening",async()=>{
 const a=make();
 const off=await a.subscribe(owner);
 a.edit(owner,"Pro Hooper");
 for(let i=0;i<100;i++)a.edit(owner,"🏀".repeat(450)+" Club Insider "+i);
 assert.equal(a.jobs.length,1);
 assert.ok(COMMENT_DRAFT_SAVE_INTERVAL_MS<=2000);
 await a.tick();
 off();
 const b=make(a.storage);
 await b.subscribe(other);
 assert.equal(b.store.snapshot(other).drafts.entries.size,0);
 await b.subscribe(owner);
 assert.equal(b.store.snapshot(owner).drafts.entries.get(post)?.text,"🏀".repeat(450)+" Club Insider 99");
});
test("write interruption preserves last durable snapshot and only exact send clears",async()=>{
 const faults={};
 const a=make(undefined,faults);
 await a.subscribe(owner);
 a.edit(owner,"Pro Hooper");
 await a.tick();
 const submitted=a.store.snapshot(owner).drafts.entries.get(post);
 a.edit(owner,"Club Insider");
 faults.write=k=>/\.a\.|\.b\./.test(k)&&!k.endsWith(".count");
 await a.tick();
 assert.equal(a.store.snapshot(owner).status,"write-error");
 const b=make(a.storage);
 await b.subscribe(owner);
 assert.equal(b.store.snapshot(owner).drafts.entries.get(post)?.text,"Pro Hooper");
 delete faults.write;
 a.store.change(owner,current=>clearConfirmedCommentDraft(current,owner,post,submitted));
 assert.equal(a.store.snapshot(owner).drafts.entries.get(post)?.text,"Club Insider");
 a.store.retry(owner);
 await a.tick();
 const confirmed=a.store.snapshot(owner).drafts.entries.get(post);
 a.store.change(owner,current=>clearConfirmedCommentDraft(current,owner,post,confirmed));
 await a.tick();
 const c=make(a.storage);
 await c.subscribe(owner);
 assert.equal(c.store.snapshot(owner).drafts.entries.size,0);
});
test("expired text is cleaned on read; hydration prevents writes replacing unseen storage",async()=>{
 const a=make();
 a.edit(owner,"not loaded");
 assert.equal(a.jobs.length,0);
 await a.subscribe(owner);
 a.edit(owner,"Club Insider");
 await a.tick();
 const b=make(a.storage,{now:1000+COMMENT_DRAFT_TTL_MS});
 await b.subscribe(owner);
 assert.equal(b.store.snapshot(owner).drafts.entries.size,0);
 await b.tick();
 assert.ok(![...a.storage.values()].some(v=>v.includes("Club Insider")));
});
