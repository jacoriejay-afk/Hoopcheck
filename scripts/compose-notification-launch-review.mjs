// Source-only generator: never runs SQL, connects to a database, or enables a gate.
// The output is a rollback-only review candidate for a disposable PG17 fixture.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { reconcileExactFollowOrigin } from "./notification-follow-origin-review.mjs";

const inputs = [
  {
    "p": "supabase/candidates/dm2_in_app_notice_dark_review_only.sql",
    "sha": "e7cd06efb007786ba523bf54d3e16c322eacb6dbec994757db38607defd857a9"
  },
  {
    "p": "supabase/candidates/dm2_notice_source_retirement_review_only.sql",
    "sha": "50fd77d045f90bbe6de7dce802590492affb4d4157ed143574da91b2fd9927f3"
  },
  {
    "p": "supabase/candidates/dm2_os_push_dark_review_only.sql",
    "sha": "373ac2b6569662986c77bd17567ec47ba26ff382ae409647126cb8561b62cf01"
  },
  {
    "p": "supabase/candidates/hoopfeed_text_comment_receipt_dark_review_only.sql",
    "sha": "daa268cbd7a0695accf43210f85885efde465b7cbe022cb8ec189d6891a199aa"
  },
  {
    "p": "supabase/candidates/hoopfeed_check_alert_dark_review_only.sql",
    "sha": "47caafbbdc0d2443d0019045a19c95264347268c741adccb2df10e88b19a99c5"
  },
  {
    "p": "supabase/candidates/hoopfeed_comment_reply_alert_dark_review_only.sql",
    "sha": "1762af243775d06877f76ab2060b9638fca0f92899a7b74a2732dd861b243816"
  }
];
const root = new URL("../", import.meta.url);
const baseTypes = ["review","rating","update","game_reminder","group_request","group_approved","group_report","chat_message","trust_score","group_invitation","group_channel_message","private_group_message","new_follower"];
const baseTargets = ["team","coach","league","game","conversation","group_invite","group_discussion","private_group_event","follow_event"];
const dmTypes = [...baseTypes,"dm2_message","dm2_request"];
const dmTargets = [...baseTargets,"dm2_conversation"];
const checkTypes = [...dmTypes,"feed_post_check"];
const feedTargets = [...dmTargets,"feed_post"];
const allTypes = [...checkTypes,"feed_post_comment","feed_post_reply"];
const literals = values => values.map(v => "'" + v + "'").join(",");
const exactlyOne = (text, pattern, replacement) => {
  assert.equal([...text.matchAll(pattern)].length,1,"source rewrite no longer uniquely matches");
  return text.replace(pattern,replacement);
};

function readCandidate(spec) {
  const bytes = readFileSync(new URL(spec.p,root));
  assert.equal(createHash("sha256").update(bytes).digest("hex"),spec.sha,"exact reviewed candidate changed: "+spec.p);
  const sql = bytes.toString("utf8");
  assert.equal((sql.match(/^BEGIN;$/gm)||[]).length,1);
  assert.equal((sql.match(/^ROLLBACK;$/gm)||[]).length,1);
  assert.doesNotMatch(sql,/^COMMIT;$/m);
  assert.match(sql,/ROLLBACK;\s*$/);
  return sql.replace(/^BEGIN;\n/m,"").replace(/ROLLBACK;\s*$/,"");
}

// PostgreSQL itself renders the expected expression from an independently
// constructed typed CHECK in the same transaction; no guessed catalog hash or
// name-only comparison. Previous exact helper/ACL/pair/policy guards remain.
function expected(table,types,targets) {
  return "CREATE TEMP TABLE "+table+" (notification_type text,target_type text,\n"+
    "  CONSTRAINT expected_type CHECK(notification_type IN ("+literals(types)+")),\n"+
    "  CONSTRAINT expected_target CHECK(target_type IN ("+literals(targets)+"))) ON COMMIT DROP;\n";
}
function parity(table,kind) {
  const name = kind==="type" ? "notifications_notification_type_check" : "notifications_target_type_check";
  return " OR NOT EXISTS(SELECT FROM pg_constraint actual JOIN pg_constraint expected ON expected.conrelid='pg_temp."+table+"'::regclass\n"+
    "  AND expected.conname='expected_"+kind+"' AND expected.contype='c' AND expected.convalidated\n"+
    "  WHERE actual.conrelid='public.notifications'::regclass AND actual.conname='"+name+"'\n"+
    "  AND actual.contype='c' AND actual.convalidated AND pg_get_constraintdef(actual.oid)=pg_get_constraintdef(expected.oid))";
}
function allowlist(sql,kind,values) {
  const name = kind==="type" ? "notifications_notification_type_check" : "notifications_target_type_check";
  const column = kind==="type" ? "notification_type" : "target_type";
  return exactlyOne(sql,new RegExp("^ALTER TABLE public\\.notifications ADD CONSTRAINT "+name+" CHECK\\("+column+" IN \\([^\\r\\n]+\\)\\);$","gm"),
    "ALTER TABLE public.notifications ADD CONSTRAINT "+name+" CHECK("+column+" IN ("+literals(values)+"));");
}

export function composeNotificationReview() {
  const [dm,retire,push,receiptRaw,checkRaw,commentOriginal] = inputs.map(readCandidate);
  const receipt = reconcileExactFollowOrigin(receiptRaw);
  const checkOriginal = reconcileExactFollowOrigin(checkRaw);
  let check = exactlyOne(checkOriginal,/^ OR NOT EXISTS \(SELECT FROM pg_constraint WHERE conrelid='public\.notifications'::regclass AND conname='notifications_notification_type_check' AND pg_get_constraintdef\(oid\)=.*$/gm,parity("hc_expected_dm2_notice","type"));
  check = exactlyOne(check,/^ OR NOT EXISTS \(SELECT FROM pg_constraint WHERE conrelid='public\.notifications'::regclass AND conname='notifications_target_type_check' AND pg_get_constraintdef\(oid\)=.*$/gm,parity("hc_expected_dm2_notice","target"));
  check = allowlist(allowlist(check,"type",checkTypes),"target",feedTargets);
  let comment = exactlyOne(commentOriginal,/^ OR \(SELECT md5\(pg_get_constraintdef\(oid\)\) FROM pg_constraint WHERE conrelid='public\.notifications'::regclass AND conname='notifications_notification_type_check'\) IS DISTINCT FROM 'ddf8849be71cc0961c98bcbbee0089d1'$/gm,parity("hc_expected_dm2_check_notice","type"));
  comment = exactlyOne(comment,/^ OR \(SELECT md5\(pg_get_constraintdef\(oid\)\) FROM pg_constraint WHERE conrelid='public\.notifications'::regclass AND conname='notifications_target_type_check'\) IS DISTINCT FROM 'ba7d43310ad684c0f0eae3d4346550b5'$/gm,parity("hc_expected_dm2_check_notice","target"));
  comment = allowlist(comment,"type",allTypes);
  const sql = "-- REVIEW ONLY: composed default-dark candidates; disposable PG17 only.\n"+
    "-- Not a migration. Do not install or activate on a shared/production database.\nBEGIN;\n"+
    dm+"\n"+retire+"\n"+push+"\n"+receipt+"\n"+
    expected("hc_expected_dm2_notice",dmTypes,dmTargets)+check+"\n"+
    expected("hc_expected_dm2_check_notice",checkTypes,feedTargets)+comment+"\n"+
    expected("hc_expected_final_notice",allTypes,feedTargets)+
    "DO $composition_guard$\nBEGIN\n IF false\n"+parity("hc_expected_final_notice","type")+"\n"+parity("hc_expected_final_notice","target")+"\n"+
    " OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled IS FALSE)\n"+
    " OR NOT EXISTS(SELECT FROM hoopcheck_push_private.dm2_config WHERE singleton AND enabled IS FALSE)\n"+
    " OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)\n"+
    " OR NOT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled IS FALSE)\n"+
    " OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled IS FALSE)\n"+
    " OR NOT EXISTS(SELECT FROM hoopfeed_comment_alert_private.config WHERE singleton AND comment_enabled IS FALSE AND reply_enabled IS FALSE)\n"+
    " THEN RAISE EXCEPTION 'Composed notification constraint or default-dark parity failed'; END IF;\nEND $composition_guard$;\nROLLBACK;\n";
  assert.equal((sql.match(/^BEGIN;$/gm)||[]).length,1);
  assert.equal((sql.match(/^ROLLBACK;$/gm)||[]).length,1);
  assert.doesNotMatch(sql,/^COMMIT;$/m);
  return sql;
}

const mode = process.argv[2];
if (mode === "--check") {
  assert.equal(composeNotificationReview(),composeNotificationReview());
  console.log("PASS: pinned sources, deterministic exact allowlist rewrites, single rollback transaction (structural only; no PostgreSQL execution).");
} else if (mode === "--print-review-only") {
  process.stdout.write(composeNotificationReview());
} else {
  throw new Error("Choose --check or --print-review-only. This generator never executes SQL.");
}
