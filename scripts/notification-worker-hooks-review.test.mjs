import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { allowExactIsolatedStep10, composeWorkerHooksReview, unwrapRollback } from "./compose-notification-worker-hooks-review.mjs";

const root = new URL("../", import.meta.url);
const bridge = readFileSync(new URL("supabase/candidates/notification_activity_retention_review_only.sql", root), "utf8");
const hooks = readFileSync(new URL("supabase/candidates/notification_activity_worker_hooks_review_only.sql", root), "utf8");
const bodyHashes = [
  "de2d51ce0e5377959905197d131310a8",
  "d31a93edd49ed3bfa8a8f882b5dee5b0",
  "bb194bb2ffdd737cee2ff704e9e0efab",
  "fa8ab8c6727feb5c134a58c11b08f092",
  "10995aee34cf78b7f7f7628e61d7ccd6",
  "7e2ab9ba705f5a5fc794cf2e375b7e6f",
];
test("both exact Step 10 definitions retained, isolated comment checks preserved", () => {
  const bodies = [...hooks.matchAll(/AS \$function\$([\s\S]*?)\$function\$/g)].map(m => m[1]);
  assert.deepEqual(bodies.map(b => createHash("md5").update(b).digest("hex")), bodyHashes);
  assert.match(bodies[2], /notification_activity_absent\(p_owner\)/);
  assert.match(bodies[3], /notification_activity_absent\(p_owner\)/);
  assert.match(bodies[3], /feed_comment_receipts/);
  assert.match(bodies[3], /public\.feed_post_comments WHERE author_id=p_owner/);
  assert.match(bodies[3], /public\.fan_feed_comments WHERE author_id=p_owner/);
  assert.doesNotMatch(bodies[2], /feed_comment_receipts/);
});
test("Step 8 retirement before receipt and V5/V9 owner-only projection", () => {
  assert.ok(hooks.indexOf("activity_counts:=hoopcheck_deletion_private.retire_notification_activity") < hooks.indexOf("INSERT INTO hoopcheck_deletion_private.private_rows_receipts"));
  assert.match(hooks, /activity_counts IS NULL THEN RAISE EXCEPTION/);
  assert.match(hooks, /notification_activity_counts jsonb/);
  assert.match(hooks, /notification_activity_counts IS NULL OR/);
  assert.match(hooks, /notification_activity_owned\(j.owner_id\) x WHERE j.scope_version='owned-records-v5-comment-checks'/);
  assert.equal((hooks.match(/notification_activity_owned\(j.owner_id\) x/g) || []).length, 2);
  assert.doesNotMatch(hooks, /^GRANT\s/im);
});
test("exact isolated hash exception only; stale exports still fail closed", () => {
  const adapted = allowExactIsolatedStep10(bridge);
  assert.match(adapted, /IS DISTINCT FROM 'a9be3c0bccad82768aa76e00b3f03cc4'/);
  assert.match(adapted, /IS DISTINCT FROM '253468c3fe889dc23b06f3e03936e3c6'/);
  assert.match(adapted, /IS DISTINCT FROM '8bdec4de45461dfae6fcab5ec6f3455a'/);
  assert.doesNotMatch(adapted, /85bfd192b00f649ab02b9d24479fa869/);
  assert.throws(() => allowExactIsolatedStep10(bridge.replace("61b4b208c031433e936df39b131c3ab8", "deadbeef")));
});
test("rollback-only bundle stays deterministic with group and producer holds", () => {
  const sql = composeWorkerHooksReview();
  assert.equal(sql, composeWorkerHooksReview());
  unwrapRollback(sql);
  assert.match(sql, /group_config WHERE singleton AND enabled IS FALSE/);
  assert.match(sql, /Notification privacy hooks require dark gates/);
  assert.equal((sql.match(/IS DISTINCT FROM 'a9be3c0bccad82768aa76e00b3f03cc4'/g) || []).length, 2, 'both retirement preflights admit only the exact isolated Step 10 variant');
  assert.throws(() => unwrapRollback("BEGIN;\nCOMMIT;\nROLLBACK;\n"));
});
