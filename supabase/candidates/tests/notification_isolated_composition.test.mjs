import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { composeIsolatedNotificationReview } from "../../../scripts/compose-notification-isolated-review.mjs";

const follower = readFileSync(new URL("../notification_test_follower_partial_review_only.sql", import.meta.url),"utf8");
const hash = s => createHash("md5").update(s).digest("hex");
const sql = composeIsolatedNotificationReview();
test("exact four existing follower producer bodies; no duplicate pair or index", () => {
  const actual = [...follower.matchAll(/CREATE FUNCTION\s+([\w.]+)\([^\n]*\)[\s\S]*?\bAS\s+(\$\w*\$)([\s\S]*?)\2;/gi)].map(m=>[m[1],hash(m[3])]);
  assert.deepEqual(actual,[
    ["hoopcheck_follow_alert_private.eligible","2024e058b0cf189df0a90180b47e8833"],
    ["hoopcheck_follow_alert_private.follow_alert_visible","a9a6118546a4b01557610f200ddc741a"],
    ["hoopcheck_follow_alert_private.guard_follow_alert_update","5a0592b1cee541e6158bdd87c6c75a0f"],
    ["hoopcheck_follow_alert_private.create_follow_alert","e26a00e346f414c28d934e9c2d8ea2d8"],
  ]);
  assert.match(follower,/f6e32b028cbed223948c570b318062d1/);
  assert.match(follower,/40201b873b8362412dc0c227bea1f984/);
  assert.doesNotMatch(follower,/ADD CONSTRAINT hoopcheck_follow_alert_pair/);
  assert.doesNotMatch(follower,/CREATE UNIQUE INDEX hoopcheck_follow_alert_once/);
});
test("empty-only follow identity repair retains owner policy and grants", () => {
  assert.match(follower,/OR EXISTS\(SELECT FROM public\.follow_relationships\)/);
  assert.match(follower,/ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid\(\)/);
  assert.match(follower,/UNIQUE \(follower_id,target_type,target_id\)/);
  assert.match(follower,/FOREIGN KEY \(follower_id\) REFERENCES auth\.users\(id\) ON DELETE CASCADE/);
  assert.match(follower,/REFERENCES public\.profiles\(id\) ON DELETE CASCADE/);
  assert.match(follower,/followers manage own/);
  assert.match(follower,/hoopcheck_deletion_freeze/);
  assert.doesNotMatch(follower,/GRANT [^;]+ ON (?:TABLE )?public\.follow_relationships/i);
});
test("isolated composition uses scoped, exact allowlists; production source remains pinned", () => {
  const lines=sql.split("\n");
  const added=lines.filter(l=>/notification_type IN \('review'|target_type IN \('team'/.test(l) && /'dm2_/.test(l));
  assert.ok(added.length>=10);
  for(const l of added) assert.doesNotMatch(l,/'trust_score'|'group_invitation'|'group_channel_message'|'private_group_message'|'group_invite'|'group_discussion'|'private_group_event'/);
  assert.match(sql,/hc_expected_isolated_follower/);
  assert.match(sql,/notification_activity_census/);
  assert.match(sql,/work_one_comment_v9/);
});
test("single rollback; gates dark; temporary actor fence retained", () => {
  assert.equal((sql.match(/^BEGIN;$/gm)||[]).length,1);
  assert.equal((sql.match(/^ROLLBACK;$/gm)||[]).length,1);
  assert.doesNotMatch(sql,/^COMMIT;$/m);
  assert.match(sql,/ROLLBACK;\s*$/);
  assert.match(sql,/isolated_conversation_only/);
  assert.doesNotMatch(sql,/(?:DROP|ALTER) POLICY isolated_conversation_only/i);
  assert.match(sql,/hoopcheck_follow_alert_private.config WHERE singleton AND enabled IS FALSE/);
  assert.match(sql,/hoopcheck_private_group.notification_config WHERE singleton AND enabled IS FALSE/);
  assert.match(sql,/hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE/);
});
