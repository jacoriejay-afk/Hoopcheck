import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {oneLevelReplyRoot} from "../src/native/commentThreads.ts";
const root={id:"root",parent_id:null},child={id:"child",parent_id:"root"},old={id:"legacy",parent_id:"child"};
test("root is its own parent target",()=>assert.equal(oneLevelReplyRoot([root],"root"),root));
test("reply and legacy descendants target only the root",()=>{assert.equal(oneLevelReplyRoot([child,root,old],"child"),root);assert.equal(oneLevelReplyRoot([old,root,child],"legacy"),root);});
test("a partial or blocked ancestor chain is not a new root",()=>{assert.equal(oneLevelReplyRoot([old,child],"legacy"),null);assert.equal(oneLevelReplyRoot([old,root],"legacy"),null);});
test("duplicate IDs, cycles and malformed parents fail closed",()=>{assert.equal(oneLevelReplyRoot([root,root,child],"child"),null);assert.equal(oneLevelReplyRoot([{id:"a",parent_id:"a"}],"a"),null);assert.equal(oneLevelReplyRoot([{id:"a",parent_id:"b"},{id:"b",parent_id:"a"}],"a"),null);assert.equal(oneLevelReplyRoot([{id:"a"}],"a"),null);});
test("root membership is rechecked before sending and text moderation rejects nested targets",()=>{
 const source=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
 const server=readFileSync(new URL("../../../app/api/hoopfeed/moderate/route.ts",import.meta.url),"utf8");
 assert.match(source,/oneLevelReplyRoot\(replyContext.current.visible,replyTarget.selectedId\)\?\.id!==replyTarget.id/);
 assert.match(source,/activeReply&&oneLevelReplyRoot\(checkRows,activeReply.selectedId\)\?\.id===activeReply.id/);
 assert.match(server,/\.eq\("id", parentId\)\.eq\("post_id", actionPostId\)\.is\("parent_id", null\)\.maybeSingle\(\)/);
});
