import assert from "node:assert/strict";
import test from "node:test";
import { changeCommentDraft, clearConfirmedCommentDraft, emptyCommentDrafts, pruneCommentDrafts, commentDraftExpiryDelay, COMMENT_DRAFT_TTL_MS } from "../src/native/commentDraftMemory.ts";
test("comment drafts are isolated by owner and thread; stale writes cannot switch owner",()=>{
 const a=changeCommentDraft(emptyCommentDrafts("a"),"a","first",0,()=>"only for first");
 assert.equal(a.entries.get("first")?.text,"only for first");
 assert.equal(a.entries.get("second"),undefined);
 assert.equal(changeCommentDraft(a,"b","first",0,()=>"stale"),a);
 const b=pruneCommentDrafts(a,"b",0);
 assert.equal(b.owner,"b");
 assert.equal(pruneCommentDrafts(b,"a",0).entries.size,0);
});
test("a captured receipt clears only the exact submitted revision and failure leaves a retry",()=>{
 const first=changeCommentDraft(emptyCommentDrafts("a"),"a","p",0,()=>"same text");
 const submitted=first.entries.get("p");
 assert.ok(submitted);
 assert.equal(first.entries.get("p"),submitted);
 const edited=changeCommentDraft(changeCommentDraft(first,"a","p",1,()=>""),"a","p",2,()=>"same text");
 assert.equal(clearConfirmedCommentDraft(edited,"a","p",submitted),edited);
 assert.equal(clearConfirmedCommentDraft(first,"a","other",submitted),first);
 assert.equal(clearConfirmedCommentDraft(first,"a","p",submitted).entries.size,0);
});
test("draft retention expires, bounds storage and rejects oversized edits",()=>{
 let state=emptyCommentDrafts("a");
 for(let i=0;i<14;i++)state=changeCommentDraft(state,"a",String(i),i,()=>"draft");
 assert.equal(state.entries.size,12);
 assert.equal(state.entries.get("0")?.text,"draft");
 assert.equal(state.entries.get("12"),undefined);
 assert.equal(changeCommentDraft(state,"a","11",14,()=>"x".repeat(1001)),state);
 assert.equal(pruneCommentDrafts(state,"a",COMMENT_DRAFT_TTL_MS+13).entries.size,0);
});

test("long draft TTL never overflows native timers and uses the exact final deadline",()=>{
 const day=24*60*60*1000;
 assert.equal(commentDraftExpiryDelay(COMMENT_DRAFT_TTL_MS,0),day);
 assert.equal(commentDraftExpiryDelay(COMMENT_DRAFT_TTL_MS,COMMENT_DRAFT_TTL_MS-250),250);
 assert.equal(commentDraftExpiryDelay(COMMENT_DRAFT_TTL_MS,COMMENT_DRAFT_TTL_MS),1);
 assert.equal(commentDraftExpiryDelay(COMMENT_DRAFT_TTL_MS,COMMENT_DRAFT_TTL_MS+1),1);
});
