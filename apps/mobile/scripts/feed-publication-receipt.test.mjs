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

import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {stripTypeScriptTypes} from "node:module";
const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
const publishSource=feed.slice(feed.indexOf("  async function publish()"),feed.indexOf("  async function recoverPublication("));
function feedComposerFixture({sessionError,focusLost,pollEnabled=false,transportError}={}){
 const journal=publicationStorageKey(owner),entries=new Map(),calls=[];
 const viewer={current:{uid:owner,scope:"feed",canRead:true,focused:true}};
 const storage={getItem:async k=>entries.get(k)??null,setItem:async(k,v)=>{calls.push("reserve");entries.set(k,v);},removeItem:async k=>{entries.delete(k);}};
 const submit=async(_origin,authorization,...args)=>{assert.equal(authorization,"sample authorization");assert.equal(args.at(-1),key);assert.equal(entries.get(journal),key);calls.push(pollEnabled?"poll":"discussion");if(transportError)throw transportError;};
 const publish=runInNewContext(stripTypeScriptTypes(publishSource)+"\npublish",{
  canWrite:true,publicationBlocked:false,pending:{},reservedText:{current:null},draft:"Pro Hooper",pollValid:true,pollEnabled,pollOptions:["One","Two"],
  uid:owner,scope:"feed",origin:"https://example.invalid",location:"",firstPartyTextFormFetch:()=>{},
  viewer,action:async(_key,task)=>task(),
  token:async()=>{calls.push("session");if(sessionError)throw sessionError;if(focusLost)viewer.current.focused=false;return "sample authorization";},
  sendWithPublicationReceipt:(id,send,onReserved)=>sendJournaledPublication(storage,publicationStorageKey(id),()=>key,send,onReserved),
  publishFeedPoll:submit,moderateFeedText:submit,closePublishedComposer:()=>calls.push("confirmed"),
  setDraft:()=>{},setPoll:()=>{},setLocationDraft:()=>{},haptic:()=>{},setMessage:()=>{},reelEditorText:()=>"",language:"en",load:async()=>{},
 });
 return {publish,calls,entries,journal};
}
test("offline or unavailable session cannot strand a discussion or poll in publication recovery",async()=>{
 for(const pollEnabled of [false,true]){
  const f=feedComposerFixture({sessionError:Error("Sign in again before continuing."),pollEnabled});
  await assert.rejects(f.publish(),/Sign in again/);
  assert.deepEqual(f.calls,["session"]);
  assert.equal(f.entries.size,0);
 }
});
test("leaving Feed while session is verified does not reserve or send a post",async()=>{
 const f=feedComposerFixture({focusLost:true});await f.publish();
 assert.deepEqual(f.calls,["session"]);
 assert.equal(f.entries.size,0);
});
test("confirmed discussion and poll still reserve before sending and clear only on confirmation",async()=>{
 for(const pollEnabled of [false,true]){
  const f=feedComposerFixture({pollEnabled});await f.publish();
  assert.deepEqual(f.calls,["session","reserve",pollEnabled?"poll":"discussion","confirmed"]);
  assert.equal(f.entries.size,0);
 }
 const f=feedComposerFixture({transportError:Error("response lost")});
 await assert.rejects(f.publish(),PublicationRecoveryRequired);
 assert.equal(f.entries.get(f.journal),key);
 assert.deepEqual(f.calls,["session","reserve","discussion"]);
});

import {matchesRecoveredTextDraft} from "../src/native/publicationReceiptCore.ts";
const reserved={id:key,owner,text:"Pro Hooper",location:"Baku",pollEnabled:true,pollOptions:["One","Two"],mediaMode:false};
test("recovery clears only the same confirmed text/poll reservation",()=>{
 for(const state of ["published","removed"])assert.equal(matchesRecoveredTextDraft(reserved,{...reserved},{state,publicationId:key,postId:post}),true);
 for(const state of ["missing","cancelled"])assert.equal(matchesRecoveredTextDraft(reserved,{...reserved},{state,publicationId:key,postId:null}),false);
 for(const changed of [{owner:post},{text:"New draft"},{location:"New location"},{pollEnabled:false},{pollOptions:["Two","One"]},{mediaMode:true}]){
  assert.equal(matchesRecoveredTextDraft(reserved,{...reserved,...changed},{state:"published",publicationId:key,postId:post}),false);
 }
 assert.equal(matchesRecoveredTextDraft(reserved,{...reserved},{state:"published",publicationId:post,postId:post}),false);
});
test("text recovery clears the exact confirmed draft and retains edited or unrelated content",async()=>{
 const recoverySource=feed.slice(feed.indexOf("  async function recoverPublication("),feed.indexOf("  // Reconcile a known pending receipt"));
 for(const [receipt,current,expectClear] of [
  [{state:"published",publicationId:key,postId:post},{...reserved},true],
  [{state:"removed",publicationId:key,postId:null},{...reserved},true],
  [{state:"cancelled",publicationId:key,postId:null},{...reserved},false],
  [{state:"missing",publicationId:key,postId:null},{...reserved},false],
  [{state:"published",publicationId:post,postId:post},{...reserved},false],
  [{state:"published",publicationId:key,postId:post},{...reserved,text:"Different draft"},false],
 ]){
  const events=[],reservedText={current:reserved};
  const recover=runInNewContext(stripTypeScriptTypes(recoverySource)+"\nrecoverPublication",{
   uid:owner,canWrite:true,scope:"feed",origin:"https://example.invalid",language:"en",
   token:async()=>"fixture",action:async(_key,task)=>task(),recoverNativePublicationDetails:async()=>receipt,
   viewer:{current:{uid:owner,scope:"feed",canRead:true}},reservedText,textSnapshot:{current},matchesRecoveredTextDraft,
   closePublishedComposer:()=>events.push("close"),setDraft:()=>events.push("clear"),setLocationDraft:()=>{},setPoll:()=>{},
   setMessage:()=>{},feedRecoveryStatus:()=>"",load:async()=>{},
  });
  await recover();
  assert.equal(events.includes("clear"),expectClear);
  assert.equal(reservedText.current===null,receipt.publicationId===key&&receipt.state!=="missing");
 }
});
