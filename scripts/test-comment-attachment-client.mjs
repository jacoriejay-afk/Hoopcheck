import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { commentAttachmentAllowed, commentAttachmentOutcome, approvedCommentAttachmentIds, privateCommentAttachmentImage, COMMENT_ATTACHMENT_LIMIT } from "../lib/social/comment-attachment.ts";

const id="aaaabbbb-1111-2222-3333-012345789abc";
const other="aaaabbbb-1111-2222-3333-012345789abd";
test("client refuses unsupported/oversize input and only treats a scoped commit as success", async()=>{
  assert.equal(commentAttachmentAllowed("photo","image/jpeg",100),true);
  assert.equal(commentAttachmentAllowed("gif","image/gif",COMMENT_ATTACHMENT_LIMIT),true);
  assert.equal(commentAttachmentAllowed("sticker","image/png",100),true);
  assert.equal(commentAttachmentAllowed("sticker","image/jpeg",100),false);
  assert.equal(commentAttachmentAllowed("gif","image/png",100),false);
  assert.equal(commentAttachmentAllowed("gif","image/gif",COMMENT_ATTACHMENT_LIMIT+1),false);
  assert.equal(await commentAttachmentOutcome(Response.json({status:"pending"},{status:409})),"pending");
  assert.equal(await commentAttachmentOutcome(Response.json({status:"rejected"},{status:422})),"rejected");
  assert.equal(await commentAttachmentOutcome(Response.json({status:"committed",commentId:id},{status:201})),"committed");
  assert.equal(await commentAttachmentOutcome(Response.json({status:"committed",commentId:id},{status:409})),"unavailable");
  assert.equal(await commentAttachmentOutcome(Response.json({status:"committed"})),"unavailable");
  assert.deepEqual(approvedCommentAttachmentIds({commentIds:[id,other]},[id,"unrequested"]),[id]);
});

test("private image reader enforces approved MIME, exact origin, length, and cancel",async()=>{
  const url="https://hoopcheck.online/api/hoopfeed/comment-attachment/read";
  const create=(mime,size,data=new Uint8Array([1,2,3]),target=url)=>{
    const response=new Response(data,{headers:{"Content-Type":mime,"Content-Length":String(size)}});
    Object.defineProperty(response,"url",{value:target});
    return response;
  };
  const signal=new AbortController().signal;
  assert.equal(await privateCommentAttachmentImage(create("image/gif",3),url,signal),"data:image/gif;base64,AQID");
  await assert.rejects(privateCommentAttachmentImage(create("text/html",3),url,signal));
  await assert.rejects(privateCommentAttachmentImage(create("image/jpeg",2),url,signal));
  await assert.rejects(privateCommentAttachmentImage(create("image/jpeg",4),url,signal));
  await assert.rejects(privateCommentAttachmentImage(create("image/jpeg",COMMENT_ATTACHMENT_LIMIT+1),url,signal));
  await assert.rejects(privateCommentAttachmentImage(create("image/jpeg",3,undefined,"https://other.invalid"),url,signal));
  await assert.rejects(privateCommentAttachmentImage(create("image/jpeg",3),url,AbortSignal.abort()));
});

test("both Feed entry points gate picker and exact attachment reader, with a single retry request ID",()=>{
  const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
  for(const [feedPath,componentPath,flag] of [
    ["app/feed/page.tsx","components/HoopFeedCommentAttachmentComposer.tsx","NEXT_PUBLIC"],
    ["apps/mobile/app/feed.tsx","apps/mobile/components/FeedCommentAttachmentComposer.tsx","EXPO_PUBLIC"],
  ]) {
    const feed=read(feedPath), composer=read(componentPath);
    assert.match(feed,new RegExp(flag+"_HOOPFEED_COMMENT_ATTACHMENTS_ENABLED\\s*===\\s*\"true\""));
    assert.match(feed,/useCommentAttachments\(/);
    assert.match(feed,/commentIds:ids/);
    assert.match(feed,/commentId:ids\[0\]/);
    assert.match(composer,/const payload = attempt \?\?/);
    assert.match(composer,/form\.(?:set|append)\("requestId", payload\.id\)/);
    assert.match(composer,/form\.(?:set|append)\("parentId", payload\.parentId\)/);
    assert.match(composer,/if \(outcome === "committed"\) onCommitted/);
  }
});
