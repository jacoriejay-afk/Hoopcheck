import {test} from "node:test";
import assert from "node:assert/strict";
import {createPublicationJournalObserver,createPublicationRecoveryGate,resolvePublication,resolvePublicationDetails,recoveryMessage} from "../src/native/publicationReceiptCore.ts";
const key="10000000-0000-4000-8000-000000000001",origin="https://example.invalid";
test("checking a missing receipt does not request cancellation",async()=>{
 const result=await resolvePublication(origin,"fixture",key,false,async(_url,options)=>{
  assert.deepEqual(JSON.parse(options.body),{publication_id:key,cancel_missing:false});
  return new Response(JSON.stringify({publication_id:key,state:"missing"}),{status:200});
 });
 assert.equal(result,"missing");
 assert.match(recoveryMessage(result),/cancel the pending request safely/);
});
test("unavailable receipt is not interpreted as cancellation or success",async()=>{
 for(const status of [403,503])await assert.rejects(resolvePublication(origin,"fixture",key,false,async()=>new Response(JSON.stringify({error:"Unavailable"}),{status})));
});

test("recovered publication identifies the exact post and rejects an absent post ID",async()=>{
 const postId="20000000-0000-4000-8000-000000000001";
 const request=async()=>new Response(JSON.stringify({publication_id:key,state:"published",post_id:postId}),{status:200});
 assert.deepEqual(await resolvePublicationDetails(origin,"fixture",key,false,request),{state:"published",postId});
 await assert.rejects(resolvePublicationDetails(origin,"fixture",key,false,async()=>new Response(JSON.stringify({publication_id:key,state:"published"}),{status:200})));
});

test("publication journal distinguishes pending, unavailable, working and cleared without accepting stale reads",async()=>{
 const states=[];let working=false,read=async()=>null;
 const view=createPublicationJournalObserver(()=>read(),()=>working,value=>states.push(value));
 await view.refresh();assert.equal(states.at(-1),"ready");
 read=async()=>key;await view.refresh();assert.equal(states.at(-1),"pending");
 read=async()=>{throw Error("storage unavailable");};await view.refresh();assert.equal(states.at(-1),"unknown");
 let resolve;
 read=()=>new Promise(done=>{resolve=done;});
 const old=view.refresh();
 working=true;await view.refresh();resolve(null);await old;assert.equal(states.at(-1),"working");
 working=false;read=async()=>key;await view.refresh();assert.equal(states.at(-1),"pending");
 read=()=>new Promise(done=>{resolve=done;});
 const afterBlur=view.refresh();view.close();resolve(null);await afterBlur;
 assert.equal(states.at(-1),"working");
});

test("a previously removed publication can be checked once without cancelling or retrying a missing receipt",async()=>{
 const check=createPublicationRecoveryGate(),owner="11111111-1111-4111-8111-111111111111";
 assert.equal(check(owner,true,"working",false),false);
 assert.equal(check(owner,true,"pending",false),true);
 assert.equal(check(owner,true,"working",true),false);
 assert.equal(check(owner,true,"pending",false),false);
 const state=await resolvePublication(origin,"fixture",key,false,async(_,options)=>{
  assert.equal(JSON.parse(options.body).cancel_missing,false); return Response.json({publication_id:key,state:"removed"});
 });
 assert.equal(state,"removed");
 assert.equal(check(owner,true,"ready",false),false);
 assert.equal(check(owner,true,"pending",true),false);
 assert.equal(check(owner,true,"pending",false),true);
 assert.equal(check(owner,false,"pending",false),false);
 assert.equal(check(owner,true,"pending",false),true);
});
