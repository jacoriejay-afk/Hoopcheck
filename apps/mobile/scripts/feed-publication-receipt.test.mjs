import {test} from "node:test";
import assert from "node:assert/strict";
import {publicationStorageKey,resolvePublication,requirePublicationAck} from "../src/native/publicationReceiptCore.ts";
const owner="00000000-0000-4000-8000-000000000001",key="10000000-0000-4000-8000-000000000001",post="20000000-0000-4000-8000-000000000001";
test("owner-scoped journal and verified receipt",async()=>{
 assert.notEqual(publicationStorageKey(owner),publicationStorageKey(post));
 assert.throws(()=>publicationStorageKey("other"));
 assert.throws(()=>requirePublicationAck(key,{allowed:true}));
 assert.throws(()=>requirePublicationAck(key,{publication_id:post,post_id:post}));
 requirePublicationAck(key,{publication_id:key,post_id:post});
 const request=async(url,options)=>{
  assert.equal(url,"https://example.invalid/api/hoopfeed/publication");
  assert.equal(options.headers.Authorization,"Bearer fixture");
  assert.deepEqual(JSON.parse(options.body),{publication_id:key,cancel_missing:true});
  return new Response(JSON.stringify({publication_id:key,state:"cancelled"}),{status:200});
 };
 assert.equal(await resolvePublication("https://example.invalid","fixture",key,true,request),"cancelled");
 await assert.rejects(resolvePublication("https://example.invalid","fixture",key,true,async()=>new Response(JSON.stringify({publication_id:key,state:"missing"}),{status:200})));
 await assert.rejects(resolvePublication("https://example.invalid","fixture",key,true,async()=>new Response(JSON.stringify({publication_id:post,state:"published"}),{status:200})));
});

import {sendJournaledPublication,PublicationRecoveryRequired} from "../src/native/publicationReceiptCore.ts";
test("interrupted journaled send blocks duplicate until explicit receipt recovery",async()=>{
 const entries=new Map();const storage={getItem:async k=>entries.get(k)??null,setItem:async(k,v)=>{entries.set(k,v);},removeItem:async k=>{entries.delete(k);}};const journal=publicationStorageKey(owner);let sends=0;
 await assert.rejects(sendJournaledPublication(storage,journal,()=>key,async id=>{assert.equal(entries.get(journal),id);sends++;throw Error("interrupted");}),PublicationRecoveryRequired);
 assert.equal(entries.get(journal),key);await assert.rejects(sendJournaledPublication(storage,journal,()=>post,async()=>{sends++;}),PublicationRecoveryRequired);assert.equal(sends,1);
 const state=await resolvePublication("https://example.invalid","fixture",key,true,async()=>Response.json({publication_id:key,state:"cancelled"}));assert.equal(state,"cancelled");await storage.removeItem(journal);
 assert.equal(await sendJournaledPublication(storage,journal,()=>post,async id=>{sends++;return id;}),post);assert.equal(entries.has(journal),false);assert.equal(sends,2);
});
test("journal write and cleanup errors never report a confirmed new send",async()=>{let sends=0;const storage={getItem:async()=>null,setItem:async()=>{throw Error("disk");},removeItem:async()=>{}};await assert.rejects(sendJournaledPublication(storage,publicationStorageKey(owner),()=>key,async()=>{sends++;}),PublicationRecoveryRequired);assert.equal(sends,0);let saved=null;const broken={getItem:async()=>saved,setItem:async(k,v)=>{saved=v;},removeItem:async()=>{throw Error("disk");}};await assert.rejects(sendJournaledPublication(broken,publicationStorageKey(owner),()=>key,async()=>{sends++;return post;}),PublicationRecoveryRequired);assert.equal(saved,key);assert.equal(sends,1);});
