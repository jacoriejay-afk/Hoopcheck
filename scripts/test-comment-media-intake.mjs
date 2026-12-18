import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import sharp from "sharp";
import {createCommentTextReviewer,prepareCommentAttachment} from "../lib/server/comment-media-intake.ts";

const owner="11111111-1111-4111-8111-111111111111";
const other="22222222-2222-4222-8222-222222222222";
const postId="33333333-3333-4333-8333-333333333333";
const parentId="44444444-4444-4444-8444-444444444444";
const requestId="55555555-5555-4555-8555-555555555555";
const command=async()=>({postId,parentId,requestId,text:"Great pass.",kind:"photo",bytes:
 await sharp({create:{width:24,height:24,channels:3,background:"#e76229"}}).jpeg().toBuffer()});
const deps=(override={})=>({authorize:async()=>owner,admit:async()=>"admitted",reviewText:async()=>"clear",reviewFrame:async()=>"clear",...override});
const signal=()=>new AbortController().signal;
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");

test("only exact caller scope and successful admission can reach moderation",async()=>{
 const input=await command();
 const never=async()=>assert.fail("blocked request reached review");
 assert.deepEqual(await prepareCommentAttachment(input,deps({authorize:async scope=>{assert.equal(scope.postId,postId);assert.equal(scope.parentId,parentId);return null;},reviewText:never}),signal()),{status:"denied"});
 assert.deepEqual(await prepareCommentAttachment(input,deps({admit:async()=>"limited",reviewText:never}),signal()),{status:"rate-limited"});
 assert.deepEqual(await prepareCommentAttachment({...input,owner:other},deps({authorize:never}),signal()),{status:"invalid"});
});
test("legacy GIF-only text, oversized input and invalid replies never invoke providers",async()=>{
 const input=await command(),never=async()=>assert.fail("bad input must short circuit");
 for(const bad of [{text:"[HoopCheck GIF: Swish]"},{text:" "},{text:"a".repeat(1001)},{parentId:"not-a-uuid"},{bytes:new Uint8Array(2*1024*1024+1)}]){
  assert.deepEqual(await prepareCommentAttachment({...input,...bad},deps({authorize:never}),signal()),{status:"invalid"});
 }
 assert.deepEqual(await prepareCommentAttachment({...input,text:"Please send me your password."},deps({reviewText:never}),signal()),{status:"rejected"});
});
test("binds exact returned bytes, text, parent and fixed request key; snapshots before async work",async()=>{
 const input=await command(),baseline=Buffer.from(input.bytes),seen=[];
 const result=await prepareCommentAttachment(input,deps({
  authorize:async scope=>{seen.push(scope);if(seen.length===1)input.bytes.fill(0);return owner;},
  admit:async(who,scope)=>{assert.equal(who,owner);assert.strictEqual(scope,seen[0]);return "admitted";},
 }),signal());
 assert.equal(result.status,"prepared");
 assert.equal(seen.length,2);
 assert.strictEqual(seen[0],seen[1]);
 assert.equal(result.value.owner,owner);
 assert.equal(result.value.mediaDigest,sha(result.value.bytes));
 assert.equal(result.value.scope.submissionDigest,sha(JSON.stringify([postId,parentId,input.text,input.kind,sha(baseline)])));
 assert.equal(result.value.scope.requestId,requestId);
 assert.equal((await sharp(result.value.bytes).metadata()).format,"jpeg");
});
test("loss of exact access or changed identity during moderation releases no bytes",async()=>{
 const input=await command();
 for(const after of [null,other]){
  let checks=0;
  assert.deepEqual(await prepareCommentAttachment(input,deps({authorize:async()=>++checks===1?owner:after}),signal()),{status:"denied"});
  assert.equal(checks,2);
 }
});
test("failed text/media decisions and disconnect always fail closed",async()=>{
 const input=await command();
 assert.deepEqual(await prepareCommentAttachment(input,deps({reviewText:async()=>"flagged",reviewFrame:async()=>assert.fail("flagged text")}),signal()),{status:"rejected"});
 assert.deepEqual(await prepareCommentAttachment(input,deps({reviewFrame:async()=>"flagged"}),signal()),{status:"rejected"});
 assert.deepEqual(await prepareCommentAttachment(input,deps({reviewFrame:async()=>{throw Error("timeout");}}),signal()),{status:"unavailable"});
 const cancellation=new AbortController();
 assert.deepEqual(await prepareCommentAttachment(input,deps({reviewFrame:async()=>{cancellation.abort();return "clear";}}),cancellation.signal),{status:"unavailable"});
});
test("review text requires one unambiguous provider verdict",async()=>{
 const okay=createCommentTextReviewer("fixture-key",async(url,options)=>{
  assert.equal(url,"https://api.openai.com/v1/moderations");
  assert.equal(options.redirect,"error");
  assert.deepEqual(JSON.parse(options.body),{model:"omni-moderation-latest",input:[{type:"text",text:"Great pass."}]});
  return Response.json({results:[{flagged:false}]});
 });
 assert.equal(await okay("Great pass.",signal()),"clear");
 for(const results of [[],[{flagged:"false"}],[{flagged:false},{flagged:false}]]){
  const review=createCommentTextReviewer("fixture-key",async()=>Response.json({results}));
  assert.equal(await review("Great pass.",signal()),"unavailable");
 }
});
