import {test} from "node:test";
import assert from "node:assert/strict";
import {resolvePublication,resolvePublicationDetails,recoveryMessage} from "../src/native/publicationReceiptCore.ts";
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
