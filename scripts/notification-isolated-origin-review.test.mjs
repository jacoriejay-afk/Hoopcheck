import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {adaptReviewedSql,composeIsolatedReview,isolatedBefore,prerequisiteSlices} from "./compose-notification-isolated-review.mjs";
const source=execFileSync(process.execPath,[fileURLToPath(new URL("./compose-notification-worker-hooks-review.mjs",import.meta.url)),"--print-review-only"],{encoding:"utf8",maxBuffer:4*1024*1024});
test("isolated origin keeps the complete reviewed privacy-hook body and production generator unchanged",()=>{
 const adapted=adaptReviewedSql(source);assert.equal(adapted.slice(adapted.indexOf("DO $notification_hook_before$")),source.slice(source.indexOf("DO $notification_hook_before$")).replace(/ROLLBACK;\s*$/,""));
 const composed=composeIsolatedReview();assert.equal(composed,composeIsolatedReview());assert.equal((composed.match(/^BEGIN;$/gm)||[]).length,1);assert.equal((composed.match(/^ROLLBACK;$/gm)||[]).length,1);assert.doesNotMatch(composed,/^COMMIT;$/m);
 assert.match(isolatedBefore(),/Exact isolated privacy worker hold required/);assert.match(isolatedBefore(),/Exact isolated Feed grant boundary drift/);assert.match(isolatedBefore(),/isolated_conversation_only/);
 assert.match(prerequisiteSlices(),/ps\.muted/);assert.match(prerequisiteSlices(),/private\.hoopfeed_can_read_post_author\(author_id, community_visible\)/);assert.match(prerequisiteSlices(),/notification_type = 'new_follower'::text/);
 assert.doesNotMatch(prerequisiteSlices(),/GRANT (?:SELECT|INSERT|UPDATE|DELETE) ON (?:TABLE )?public\./i);
});
test("isolated rewrite refuses missing, duplicate, mixed-origin and commit input",()=>{
 for(const modified of [source.replace("87f93b2213e75504f5ddbe3924f56586","unexpected"),source.replace("ROLLBACK;"," IS DISTINCT FROM '87f93b2213e75504f5ddbe3924f56586'\nROLLBACK;"),source.replace("IF a='92f7b69a06a0342dc8d023e84f37e399'","IF a='unexpected'"),source.replace(/ROLLBACK;\s*$/,"COMMIT;")])assert.throws(()=>adaptReviewedSql(modified));
});
