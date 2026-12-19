import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { attachmentReceiptOutcome, createCommentAttachmentReceiptStore } from "../lib/social/comment-attachment-receipts.ts";

const owner="aaaabbbb-1111-2222-3333-012345789abc";
const session="aaaabbbb-1111-2222-3333-012345789abd";
const postId="aaaabbbb-1111-2222-3333-012345789abe";
const parentId="aaaabbbb-1111-2222-3333-012345789abf";
const id="aaaabbbb-1111-2222-3333-012345789ac0";
const alternative="aaaabbbb-1111-2222-3333-012345789ac1";
const identity={owner,session};
const receipt={postId,parentId,id};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test("restart marker persists no private payload or raw identity; session change erases it",async()=>{
  let persisted=null;
  const storage={read:async()=>persisted,write:async value=>{persisted=value;},remove:async()=>{persisted=null;},
    digest: async value=>createHash("sha256").update(value).digest("hex")};
  const initial=createCommentAttachmentReceiptStore(storage);
  const restart=createCommentAttachmentReceiptStore(storage);
  try {
    initial.observe(identity);
    assert.equal(await initial.remember(identity,{...receipt,text:"private caption",uri:"file:///private.png"}),true);
    const envelope=JSON.parse(persisted);
    assert.match(envelope.scope,/^[a-f0-9]{64}$/);
    assert.deepEqual(Object.keys(envelope.entries[0]).sort(),["expiresAt","id","parentId","postId"]);
    assert.ok(!persisted.includes(owner)&&!persisted.includes(session)&&!persisted.includes("private"));
    assert.equal(await initial.remember(identity,{...receipt,id:alternative}),false);
    assert.equal(await initial.remember(identity,{...receipt,parentId:null}),false);
    restart.observe(identity);
    await tick();
    assert.equal(restart.peek(identity,postId).id,id);
    assert.equal(restart.peek({...identity,session:alternative},postId),null);
    restart.observe({...identity,session:alternative});
    await tick();
    assert.equal(restart.peek(identity,postId),null);
    assert.equal(persisted,null);
  } finally {
    initial.observe(null);restart.observe(null);await tick();
  }
});

test("only an exact committed response with a valid UUID is success",async()=>{
  assert.equal(await attachmentReceiptOutcome(Response.json({status:"committed",commentId:id})),"committed");
  assert.equal(await attachmentReceiptOutcome(Response.json({status:"pending"})),"pending");
  assert.equal(await attachmentReceiptOutcome(Response.json({status:"denied"},{status:404})),"unavailable");
  assert.equal(await attachmentReceiptOutcome(Response.json({status:"committed",commentId:"malformed"})),"unavailable");
  assert.equal(await attachmentReceiptOutcome(Response.json({status:"committed",commentId:id},{status:503})),"unavailable");
});
