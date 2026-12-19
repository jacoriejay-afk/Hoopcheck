import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { allowReplyIntent, orderCommentThreads } from "../src/native/commentThreads.ts";
import { isLegacyGifOnlyReply } from "../src/native/replyGifs.ts";

const row = (id, day, parent_id = null) => ({ id, parent_id, created_at: `2026-12-${day}T12:00:00Z` });
test("thread starts sort newest first, and replies stay chronological under their parent", () => {
  const rows = [row("a2", 16, "a"), row("b", 14), row("a", 13), row("a1", 15, "a"), row("a1a", 17, "a1")];
  assert.deepEqual(orderCommentThreads(rows).map(x => [x.id, x.depth]), [["b", 0], ["a", 0], ["a1", 1], ["a2", 1], ["a1a", 1]]);
  assert.equal(rows[0].id, "a2");
});
test("absence of a visible parent does not hide the reply or recreate the parent", () => {
  const rows = [row("child", 14, "hidden"), row("loop", 13, "cycle"), row("cycle", 12, "loop"), row("child", 14, "hidden")];
  assert.deepEqual(orderCommentThreads(rows).map(x => [x.id, x.depth]), [["child", 0], ["loop", 0], ["cycle", 1]]);
});
test("new GIF-only markers cannot be sent; ordinary text is unaffected", () => {
  assert.equal(isLegacyGifOnlyReply(" [HoopCheck GIF: Swish] "), true);
  assert.equal(isLegacyGifOnlyReply("[HoopCheck GIF: Check]"), true);
  assert.equal(isLegacyGifOnlyReply("Nice shot!"), false);
  assert.equal(isLegacyGifOnlyReply("[HoopCheck GIF: Other]"), false);
  for (const file of ["../app/feed.tsx", "../components/HoopGroupsChannels.tsx", "../../../app/feed/page.tsx", "../../../app/hoopgroups/page.tsx"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /<ReplyGifPicker/);
    assert.match(source, /<ReplyGif body=/);
    assert.match(source, /isLegacyGifOnlyReply\(/);
  }
});

test("nested legacy replies keep exact parent IDs with no second indent",()=>{
 const rows=[row("outer",10),row("child",11,"outer"),row("grandchild",12,"child"),row("last",13,"grandchild")];
 assert.deepEqual(orderCommentThreads(rows).map(r=>[r.depth,r.parent_id]),[[0,null],[1,"outer"],[1,"child"],[1,"grandchild"]]);
});
test("all native reply affordances share a current owner, thread and visibility check",()=>{
 const current={owner:"actor",scope:"scope",postId:"post",canWrite:true,visible:[{id:"comment"}]};
 const viewer={uid:"actor",scope:"scope",focused:true,canRead:true};
 const sel={owner:"actor",scope:"scope",postId:"post",id:"comment"};
 assert.equal(allowReplyIntent(current,viewer,sel),true);
 for(const v of [{owner:"new"},{scope:"changed"},{postId:undefined},{canWrite:false},{visible:[]}])assert.equal(allowReplyIntent({...current,...v},viewer,sel),false);
 for(const v of [{uid:"new"},{scope:"changed"},{focused:false},{canRead:false}])assert.equal(allowReplyIntent(current,{...viewer,...v},sel),false);
 const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
 assert.equal((feed.match(/=>selectCommentReply\(comment\)/g)||[]).length,3);
 assert.match(feed,/allowReplyIntent\(replyContext.current,viewer.current/);
});
