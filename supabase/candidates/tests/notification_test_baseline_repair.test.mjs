import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Structural review only: this never opens a DB connection.
const sql = readFileSync(new URL("../notification_test_baseline_repair_review_only.sql", import.meta.url), "utf8");
const expected = new Map([
  ["hoop_dm_private.actor", "87f93b2213e75504f5ddbe3924f56586"],
  ["hoop_dm_private.member_ok", "ee511a0b29c4a1f678aa56677bff4b78"],
  ["hoop_dm_private.blocked", "2050d01d2cabebef904e0aa850b5c2dd"],
  ["hoop_dm_private.peer", "5687b78b297d93f10196c25e33db36c5"],
  ["hoop_dm_private.pair_lock", "bf68707b0e8e961e48bc8f186a3e65b9"],
  ["private.post16_account_interaction_allowed", "f6ea37f5ba2f8ab667c2223119d64e6a"],
  ["hoopcheck_push_private.eligible", "26a0e696158c4cff9e387a911e21f226"],
  ["private.hoopfeed_can_read_author", "92f7b69a06a0342dc8d023e84f37e399"],
  ["private.hoopfeed_can_read_post_author", "7d34263290816772c2bb32a89aedd139"],
  ["private.hoopfeed_can_read_reshare_source", "5876c74a3e8e844e5201b81bca1eb738"],
]);
const definitions = new Map();
for (const m of sql.matchAll(/CREATE OR REPLACE FUNCTION\s+([\w.]+)\([^\n]*\)[\s\S]*?\bAS\s+(\$\w*\$)([\s\S]*?)\2;/gi)) {
  assert.equal(definitions.has(m[1]), false, m[1]);
  definitions.set(m[1], m[3]);
}
test("only exact reviewed function bodies are staged", () => {
  assert.equal(definitions.size, expected.size);
  for (const [name, hash] of expected) {
    assert.equal(createHash("md5").update(definitions.get(name)).digest("hex"), hash, name);
    assert.ok(sql.includes(hash), name + " must be post-pinned");
  }
});
test("mute veto and frozen/block guards are retained", () => {
  const push = definitions.get("hoopcheck_push_private.eligible");
  assert.match(push, /ps\.member_id=n\.user_id AND ps\.muted/);
  assert.match(push, /hoopcheck_deletion_private\.frozen_accounts/);
  assert.match(push, /public\.user_blocks/);
  assert.match(push, /group_config WHERE singleton AND enabled/);
  assert.match(sql, /e06a6a425ad2c117f066443776aedb16/);
  assert.match(sql, /fb50c86156ed2e12e7c6cec9adbe0801/);
});
test("only known legacy Feed policies are retired; other protection stays", () => {
  const drops = [...sql.matchAll(/^DROP POLICY "([^"]+)" ON ([\w.]+);/gm)].map(m=>[m[1],m[2]]);
  assert.deepEqual(drops, [
    ["player experience feed read","public.feed_posts"],
    ["player feed comments read","public.feed_post_comments"],
  ]);
  assert.match(sql, /private\.hoopfeed_can_read_post_author\(author_id, community_visible\)/);
  assert.match(sql, /post16_feed_comment_block_guard[\s\S]*?as restrictive for select/);
  assert.match(sql, /reviewed_story_video_read_guard/);
  assert.match(sql, /hoopcheck_deletion_freeze/);
  assert.doesNotMatch(sql, /DROP POLICY.*(?:freeze|story|isolated_conversation_only)/i);
});
test("ledger repair extends only the existing chat category", () => {
  const add = [...sql.matchAll(/^ALTER TABLE public\.notifications ADD CONSTRAINT ([\w_]+)\s+([^;]+);/gm)];
  assert.equal(add.length, 2);
  assert.match(add[0][2], /OR notification_type='chat_message'/);
  assert.match(add[1][2], /OR target_type='conversation'/);
  for (const m of add) assert.doesNotMatch(m[2], /new_follower|private_group|group_invitation|trust_score|dm2_|feed_post_/);
  assert.match(sql, /666da2555ab131b9686dcbe73aeb8d12/);
  assert.match(sql, /2bceefd23a81c75f930e3de6cc6c91a4/);
  assert.match(sql, /NOT has_table_privilege\('authenticated',oid,'INSERT'\)/);
  assert.doesNotMatch(sql, /(?:DROP|ALTER) POLICY isolated_conversation_only/i);
});
test("rollback-only and both group gates held; no activation or user writes", () => {
  assert.equal((sql.match(/^BEGIN;$/gm)||[]).length,1);
  assert.equal((sql.match(/^ROLLBACK;$/gm)||[]).length,1);
  assert.match(sql,/ROLLBACK;\s*$/);
  assert.doesNotMatch(sql,/^\s*(COMMIT|INSERT INTO|UPDATE|DELETE FROM|TRUNCATE)\b/im);
  assert.match(sql,/hoopcheck_push_private\.group_config WHERE singleton AND enabled IS FALSE/);
  assert.match(sql,/hoopcheck_private_group\.notification_config WHERE singleton AND enabled IS FALSE/);
  assert.match(sql,/lease_until>now\(\)/);
});
