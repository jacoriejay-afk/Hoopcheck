// Review-only exact isolated composition. Never connects to a database.
// Does not modify the production composer or the isolated signed-actor fence.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const pin = (bytes, hash) => {
  assert.equal(createHash("sha256").update(bytes).digest("hex"), hash);
  return bytes.toString("utf8");
};
const unwrap = sql => {
  assert.equal((sql.match(/^BEGIN;$/gm)||[]).length,1);
  assert.equal((sql.match(/^ROLLBACK;$/gm)||[]).length,1);
  assert.doesNotMatch(sql,/^COMMIT;$/m);
  assert.match(sql,/ROLLBACK;\s*$/);
  return sql.replace(/^BEGIN;\n/m,"").replace(/ROLLBACK;\s*$/,"");
};
const replaceCount = (sql, marker, replacement, count) => {
  assert.equal(sql.split(marker).length-1,count,"unexpected isolated rewrite input");
  return sql.split(marker).join(replacement);
};

export function composeIsolatedNotificationReview() {
  const repair = pin(readFileSync(new URL("supabase/candidates/notification_test_baseline_repair_review_only.sql",root)),
    "5b29137502b73d74d630da46ac2d0b0707d2b86cbc27fc223a7cd3d257b92840");
  const follower = pin(readFileSync(new URL("supabase/candidates/notification_test_follower_partial_review_only.sql",root)),
    "84199b25aec533f308f93d30d83ac435d5d9af4ccff8a8e4a275b4614f3aa07e");
  const original = pin(execFileSync(process.execPath,[fileURLToPath(new URL("scripts/compose-notification-worker-hooks-review.mjs",root)),"--print-review-only"],{maxBuffer:4*1024*1024}),
    "1c2a89916d820955bf8e01cb2b40dbca0bc47583c03615f12b6a32ebc25c03ea");
  let scoped = unwrap(original);
  // Only the two initial CHECK fingerprints and complete allowlist literals
  // differ. The current isolated ledger is empty and those unrelated producers
  // are absent/held; do not invent or activate them.
  const typeGuard = "AND pg_get_constraintdef(oid)='CHECK (((notification_type = ANY (ARRAY[''review''::text, ''rating''::text, ''update''::text, ''game_reminder''::text, ''group_request''::text, ''group_approved''::text, ''group_report''::text])) OR (notification_type = ''chat_message''::text) OR (notification_type = ''trust_score''::text) OR (notification_type = ANY (ARRAY[''group_invitation''::text, ''group_channel_message''::text])) OR (notification_type = ''private_group_message''::text) OR (notification_type = ''new_follower''::text)))'";
  const targetGuard = "AND pg_get_constraintdef(oid)='CHECK (((target_type = ANY (ARRAY[''team''::text, ''coach''::text, ''league''::text, ''game''::text])) OR (target_type = ''conversation''::text) OR (target_type = ANY (ARRAY[''group_invite''::text, ''group_discussion''::text])) OR (target_type = ''private_group_event''::text) OR (target_type = ''follow_event''::text)))'";
  const guard = kind => "AND pg_get_constraintdef(oid)=(SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='pg_temp.hc_expected_isolated_follower'::regclass AND conname='expected_"+kind+"' AND contype='c' AND convalidated)";
  scoped = replaceCount(scoped,typeGuard,guard("type"),1);
  scoped = replaceCount(scoped,targetGuard,guard("target"),1);
  const baseTypes = "'review','rating','update','game_reminder','group_request','group_approved','group_report','chat_message'";
  const baseTargets = "'team','coach','league','game','conversation'";
  scoped = replaceCount(scoped,baseTypes+",'trust_score','group_invitation','group_channel_message','private_group_message','new_follower'",baseTypes+",'new_follower'",6);
  scoped = replaceCount(scoped,baseTargets+",'group_invite','group_discussion','private_group_event','follow_event'",baseTargets+",'follow_event'",5);
  const expected = "CREATE TEMP TABLE hc_expected_isolated_follower (notification_type text,target_type text,\n"+
    " CONSTRAINT expected_type CHECK (((notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report')) OR notification_type='chat_message') OR notification_type='new_follower'),\n"+
    " CONSTRAINT expected_target CHECK (((target_type IN ('team','coach','league','game')) OR target_type='conversation') OR target_type='follow_event')) ON COMMIT DROP;\n";
  const post = `DO $isolated_scope_end$
BEGIN
 IF EXISTS(SELECT FROM public.notifications)
 OR EXISTS(SELECT FROM public.follow_relationships)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>now())
 OR NOT EXISTS(SELECT FROM hoopcheck_follow_alert_private.config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.follow_relationships'::regclass AND relacl::text='{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}')
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='isolated_conversation_only'
  AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name]
  AND md5(coalesce(qual,'')||coalesce(with_check,''))='fc86d64050e8ec5c2064d84aaea03d1e')
 THEN RAISE EXCEPTION 'Isolated notification scope changed'; END IF;
END $isolated_scope_end$;
`;
  const sql = "-- REVIEW ONLY: exact isolated repair, dormant follower, and notification composition.\nBEGIN;\n"+
    unwrap(repair)+"\n"+unwrap(follower)+"\n"+expected+scoped+"\n"+post+"ROLLBACK;\n";
  unwrap(sql);
  return sql;
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  if (process.argv[2]==="--check") {
    assert.equal(composeIsolatedNotificationReview(),composeIsolatedNotificationReview());
    console.log("PASS: exact source pins, scoped allowlists, one rollback. Structural only.");
  } else if (process.argv[2]==="--print-review-only") process.stdout.write(composeIsolatedNotificationReview());
  else throw Error("Choose --check or --print-review-only. No execution mode.");
}
