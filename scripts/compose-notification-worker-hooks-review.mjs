// Builds a review-only rollback bundle. Never executes SQL or connects to a DB.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const pinned = {
  "supabase/candidates/notification_activity_retention_review_only.sql": "1a4b9e2e981555a972a42d7f5b7f6e4d307ce25c3b670047d64faea9d30fad61",
  "supabase/candidates/notification_activity_worker_hooks_review_only.sql": "443553a2329e537ce534af19d01228819a82073a7f3d0a8503be743eee13ae63",
};

export function unwrapRollback(sql) {
  assert.equal((sql.match(/^BEGIN;$/gm) || []).length, 1);
  assert.equal((sql.match(/^ROLLBACK;$/gm) || []).length, 1);
  assert.doesNotMatch(sql, /^COMMIT;$/m);
  assert.match(sql, /ROLLBACK;\s*$/);
  return sql.replace(/^BEGIN;\n/m, "").replace(/ROLLBACK;\s*$/, "");
}

function readPinned(path) {
  const bytes = readFileSync(new URL(path, root));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), pinned[path], "reviewed artifact changed: " + path);
  return unwrapRollback(bytes.toString("utf8"));
}

export function allowExactIsolatedStep10(bridge) {
  const expression = "(SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)'))";
  const original = " OR " + expression + " IS DISTINCT FROM '61b4b208c031433e936df39b131c3ab8'";
  assert.equal(bridge.split(original).length, 2, "exact bridge guard changed");
  // Null must fail as well. No export worker fingerprint is relaxed.
  return bridge.replace(original, " OR (" + expression + " IS DISTINCT FROM '61b4b208c031433e936df39b131c3ab8'\n AND " + expression + " IS DISTINCT FROM 'a9be3c0bccad82768aa76e00b3f03cc4')");
}

export function composeWorkerHooksReview() {
  const producers = execFileSync(process.execPath, [
    fileURLToPath(new URL("scripts/compose-notification-launch-review.mjs", root)),
    "--print-review-only",
  ], { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });
  const [bridge, hooks] = Object.keys(pinned).map(readPinned);
  const sql = "-- REVIEW ONLY: disposable PG17 notification producers, retention and worker hooks.\nBEGIN;\n"
    + allowExactIsolatedStep10(unwrapRollback(producers)) + "\n"
    + allowExactIsolatedStep10(bridge) + "\n"
    + hooks + "\nROLLBACK;\n";
  unwrapRollback(sql);
  return sql;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--check") {
    assert.equal(composeWorkerHooksReview(), composeWorkerHooksReview());
    console.log("PASS: exact pinned producers, bridge and worker hooks; single rollback, deterministic output. Structural check only.");
  } else if (process.argv[2] === "--print-review-only") {
    process.stdout.write(composeWorkerHooksReview());
  } else throw new Error("Choose --check or --print-review-only. No SQL execution mode.");
}
