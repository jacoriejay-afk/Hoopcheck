import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {contentDeletionLanguages,contentDeletionText} from "../lib/mobile-copy/content-deletion-copy.ts";
const source=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("new delete feedback is available in all supported languages",()=>{
 assert.equal(contentDeletionLanguages.length,19);
 for(const lang of contentDeletionLanguages)for(const key of ["deleteComment","deleteReply","commentBody","working","deleted","unconfirmed"])
  assert.ok(contentDeletionText(lang,key)?.length,lang+" "+key);
});

test("HoopFeed uses branded confirmations on both surfaces and only shows comment delete to the author",()=>{
 const web=source("app/feed/page.tsx"), native=source("apps/mobile/app/feed.tsx");
 assert.match(web,/c\.author_id===user\.id&&<button/);
 assert.match(native,/comment\.author_id===uid\?<Pressable/);
 assert.match(web,/<DestructiveActionDialog/);
 assert.match(native,/<DestructiveActionSheet/);
 assert.doesNotMatch(web,/confirm\("Delete this HoopFeed post/);
 assert.doesNotMatch(native,/Alert\.alert\(feedback\("deleteTitle/);
 const thread=source("supabase/migrations/20261112180000_hoopfeed_threaded_comments.sql");
 assert.match(thread,/ON DELETE SET NULL \(parent_id\)/);
});
