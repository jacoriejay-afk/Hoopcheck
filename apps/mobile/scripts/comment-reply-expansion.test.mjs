import {orderCommentThreads,commentReplySections} from "../src/native/commentThreads.ts";
import assert from 'node:assert/strict';
import { test } from 'node:test';
const row=(id,parent_id)=>({id,parent_id,created_at:"2026-12-21T00:00:00Z"});
test("roots group flattened descendants and exact focus",()=>{
 const rows=orderCommentThreads([row("a",null),row("b","a"),row("c","b"),row("d",null)]);
 const s=commentReplySections(rows,"c");
 assert.deepEqual(s.map(x=>[x.root.id,x.replies.map(r=>r.id),x.focused]),[["d",[],false],["a",["b","c"],true]]);
});
test("orphans and descendants not silently collapsed as a verified thread",()=>{
 const rows=orderCommentThreads([row("b","a"),row("c","b")]);
 assert.deepEqual(commentReplySections(rows,"c").map(x=>[x.root.id,x.replies.length,x.focused]),[["b",0,false],["c",0,true]]);
});
test("malformed cycles remain visible, never sections of reply counts",()=>{
 const rows=orderCommentThreads([row("a","b"),row("b","a")]);
 assert.deepEqual(commentReplySections(rows).map(x=>[x.root.id,x.replies.length]),[["b",0],["a",0]]);
});
test("blocked rows removed before grouping cannot enter labels or visible sections",()=>{
 const rows=orderCommentThreads([row("a",null),row("c","b")]);
 const s=commentReplySections(rows,"b");
 assert.equal(s.flatMap(x=>[x.root,...x.replies]).some(x=>x.id==="b"),false);
 assert.equal(s.some(x=>x.focused),false);
 assert.equal(s.every(x=>x.replies.length===0),true);
});
