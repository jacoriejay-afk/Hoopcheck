import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {checkDurableFeedCommentStep} from "../lib/server/account-deletion-feed-comments.ts";
const lease={requestId:"11111111-1111-4111-8111-111111111111",ownerId:"22222222-2222-4222-8222-222222222222",fence:"33333333-3333-4333-8333-333333333333",policyVersion:"fixture-v1"};

test("durable feed comment step uses exact deletion fence and separate erase/absence calls",async()=>{
 const calls=[];
 const admin={rpc:async(name,args)=>{calls.push(name);assert.deepEqual(args,{p_request:lease.requestId,p_owner:lease.ownerId,p_fence:lease.fence,p_policy:lease.policyVersion});return{data:true,error:null};}};
 const current=async()=>{calls.push("proof");};
 assert.deepEqual(await checkDurableFeedCommentStep(admin,lease,"erase",current),{confirmed:true,receipt:"approved_feed_comments_absent"});
 await checkDurableFeedCommentStep(admin,lease,"verify",current);
 assert.deepEqual(calls,["proof","erase_approved_deletion_feed_comments","proof","proof","verify_approved_deletion_feed_comments_absent","proof"]);
 await assert.rejects(checkDurableFeedCommentStep({rpc:async()=>({data:false,error:null})},lease,"verify",current),/not confirmed/);
 await assert.rejects(checkDurableFeedCommentStep({rpc:async()=>({data:null,error:{message:"denied"}})},lease,"erase",current),/not confirmed/);
 await assert.rejects(checkDurableFeedCommentStep({rpc:async()=>assert.fail("not allowed")},lease,"erase",async()=>{throw Error("paused");}),/paused/);
});

test("invalid lease never dispatches the feed comment RPC",async()=>{
 let dispatched=0;
 const admin={rpc:async()=>{dispatched++;return{data:true,error:null};}};
 for(const bad of [{...lease,requestId:"not-a-uuid"},{...lease,ownerId:""},{...lease,fence:"3333"},{...lease,policyVersion:"  "},{...lease,policyVersion:"x".repeat(101)}])
  await assert.rejects(checkDurableFeedCommentStep(admin,bad,"erase",async()=>{}),/scope invalid/);
 assert.equal(dispatched,0);
});

// Source contracts complement the PGlite rehearsal; they pin the wiring
// order the deletion chain relies on, not an end-to-end destructive run.
test("composer runs feed comment erasure after shared groups and before the residual sweep",()=>{
 const src=readFileSync(new URL("../lib/server/account-deletion-public-launch.ts",import.meta.url),"utf8");
 const shared=src.indexOf('ownerResidualProof(l,"erase_approved_deletion_shared_groups")');
 const comments=src.indexOf('checkDurableFeedCommentStep(admin,l,"erase"');
 const sweep=src.indexOf("await scope.removeRemainingRows(l,k)");
 assert.ok(shared!==-1&&comments>shared&&sweep>comments,"erase order: shared groups -> feed comments -> remaining rows");
 assert.match(src,/valid\(await checkDurableFeedCommentStep\(admin,l,"erase",\(\)=>boundary\(l,true\)\),"approved_feed_comments_absent"\);/);
 const verifyAt=src.indexOf('checkDurableFeedCommentStep(admin,l,"verify"');
 const privateVerify=src.indexOf('checkDurablePrivateRowsStep(admin,l,"verify"');
 assert.ok(privateVerify!==-1&&verifyAt>privateVerify,"verify runs after the private-rows verify, unconditionally");
});

test("scope readback counts both comment surfaces in full-erasure verification",()=>{
 const src=readFileSync(new URL("../lib/server/account-deletion-production-scope.ts",import.meta.url),"utf8");
 assert.match(src,/countRows\(admin, "feed_post_comments", "author_id", lease\.ownerId\)/);
 assert.match(src,/countRows\(admin, "fan_feed_comments", "author_id", lease\.ownerId\)/);
});

test("storage adapter admits journal-bound comment media only under the owner prefix",()=>{
 const src=readFileSync(new URL("../lib/server/account-deletion-cleanup.ts",import.meta.url),"utf8");
 assert.match(src,/"hoopfeed-private-comment-media"/);
 assert.match(src,/o\.bucket!=="hoopfeed-private-comment-media"\|\|o\.path\.startsWith\(owner\+"\/"/);
});
