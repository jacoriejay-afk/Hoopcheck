import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");
const original = await read("supabase/candidates/story_production_provider_cycle_guard_review_only.sql");
const isolated = await read("supabase/candidates/story_isolated_provider_cycle_guard_review_only.sql");
const edits = [
  [
    "-- Review-only successor to installed #1917 claim routing.\n-- Existing postgres-only tables and hard CHECK (NOT enabled) stay dark.",
    "-- Review-only isolated Test counterpart to the production provider-cycle guard.\n-- The existing postgres-only budget stays disabled. Never install as a migration."
  ],
  [
    "IF EXISTS(SELECT FROM pg_attribute WHERE attrelid='hoopcheck_story_inspection.technical_budget_config'::regclass",
    "IF EXISTS(SELECT FROM pg_constraint WHERE conrelid='hoopcheck_story_inspection.technical_budget_config'::regclass\n AND conname='story_production_credential_only_hold')\n OR EXISTS(SELECT FROM pg_attribute WHERE attrelid='hoopcheck_story_inspection.technical_budget_config'::regclass"
  ],
  [
    "806fc788801740efdcf12b3b06caf2af",
    "99bbfd6ec52263768a2ac8d90e1ef6a5"
  ],
  [
    "IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='hoopcheck_story_inspection.technical_budget_config'::regclass\n AND conname='story_production_credential_only_hold' AND convalidated AND pg_get_constraintdef(oid)='CHECK ((NOT enabled))')",
    "IF EXISTS(SELECT FROM pg_constraint WHERE conrelid='hoopcheck_story_inspection.technical_budget_config'::regclass\n AND conname='story_production_credential_only_hold')"
  ],
  [
    "LOCK TABLE hoopcheck_story_inspection.technical_budget_config,\n hoopcheck_story_inspection.technical_budget_months IN ACCESS EXCLUSIVE MODE;",
    "-- Refuse every target except the exact isolated Test cluster before taking locks.\nDO $target$\nBEGIN\n IF current_user<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'\n OR EXISTS(SELECT FROM pg_constraint WHERE conrelid='hoopcheck_story_inspection.technical_budget_config'::regclass\n AND conname='story_production_credential_only_hold')\n THEN RAISE EXCEPTION 'Non-Test or production target refused'; END IF;\nEND $target$;\nLOCK TABLE hoopcheck_story_inspection.technical_budget_config,\n hoopcheck_story_inspection.technical_budget_months IN ACCESS EXCLUSIVE MODE;"
  ]
];

test("isolated candidate retains the reviewed provider-cycle implementation", () => {
  let expected = original;
  for (const [before, after] of edits) {
    assert.equal(expected.split(before).length, 2, "source changed or replacement is ambiguous");
    expected = expected.replace(before, after);
  }
  assert.equal(isolated, expected);
});

test("candidate remains rollback-only and rejects production and nonempty ledgers", () => {
  assert.ok(isolated.indexOf("DO $target$") >= 0 && isolated.indexOf("DO $target$") < isolated.indexOf("LOCK TABLE"));
  assert.match(isolated, /system_identifier::text FROM pg_control_system\(\)/);
  assert.match(isolated, /7720368535670470033/);
  assert.match(isolated, /current_user<>'postgres'/);
  assert.match(isolated, /\bROLLBACK;\s*$/);
  assert.doesNotMatch(isolated, /^\s*COMMIT\s*;/im);
  assert.match(isolated, /IF EXISTS\(SELECT FROM pg_constraint WHERE conrelid=/);
  assert.match(isolated, /AND NOT enabled AND approved_month IS NULL/);
  assert.match(isolated, /OR EXISTS\s*\(SELECT 1 FROM hoopcheck_story_inspection\.technical_budget_months\)/);
  assert.match(isolated, /SELECT coalesce\(sum\(reserved_egress_bytes\),0\) INTO used/);
  assert.doesNotMatch(isolated, /\bGRANT\s+EXECUTE\b/i);
});
