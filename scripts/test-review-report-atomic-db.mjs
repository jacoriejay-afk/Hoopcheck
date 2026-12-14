// Run only with an explicitly installed disposable test dependency:
// npm install --no-save --no-package-lock @electric-sql/pglite@0.4.2
// node --test scripts/test-review-report-atomic-db.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const candidate = read("supabase/candidates/review_report_atomic_decision_review_only.sql");
const schema = read("supabase/migrations/20261005120000_add_review_moderation_audit.sql");
const id = suffix => "00000000-0000-4000-8000-" + String(suffix).padStart(12, "0");
const actor = id(101), rejectedActor = id(102);
const resolved = id(1), failure = id(2), suppressed = id(3), missing = id(4);
test("service-only report decisions and audit rows commit or roll back together in PostgreSQL", async () => {
  const db = new PGlite();
  const readReport = async report => (await db.query("select status from public.review_reports where id=$1", [report])).rows[0]?.status;
  const audit = async report => (await db.query("select actor_id, from_status, to_status from public.review_moderation_events where report_id=$1", [report])).rows;
  const decide = async (report, who, status) => (await db.query(
    "select public.decide_review_report_with_audit($1::uuid,$2::uuid,$3::text) as outcome",
    [report, who, status]
  )).rows[0].outcome;
  try {
    await db.exec(`create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      create table public.reviews (id uuid primary key);
      create table public.review_reports (id uuid primary key, status text not null check(status in ('open','resolved','dismissed')));
      alter table public.review_reports enable row level security;
      create function public.is_current_user_admin_or_moderator() returns boolean language sql as 'select false';`);
    await db.exec(schema);
    await db.exec(`drop policy "moderators can insert moderation events" on public.review_moderation_events;
      grant select, update on public.review_reports to service_role;
      grant select, insert on public.review_moderation_events to service_role;
      alter table public.review_moderation_events add constraint fixture_force_audit_failure check(actor_id <> '${rejectedActor}');
      create function public.fixture_suppress_audit() returns trigger language plpgsql as $$
      begin if new.report_id = '${suppressed}' then return null; end if; return new; end; $$;
      create trigger fixture_suppress_audit before insert on public.review_moderation_events for each row execute function public.fixture_suppress_audit();`);
    await db.exec(candidate);
    await db.query("insert into auth.users values ($1), ($2)", [actor, rejectedActor]);
    for (const report of [resolved, failure, suppressed]) await db.query("insert into public.review_reports values ($1, 'open')", [report]);

    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await assert.rejects(() => decide(resolved, actor, "resolved"), error => error.code === "42501");
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    assert.equal(await decide(resolved, actor, "resolved"), "decided");
    assert.equal(await decide(resolved, actor, "dismissed"), "conflict");
    assert.equal(await readReport(resolved), "resolved");
    assert.deepEqual(await audit(resolved), [{ actor_id: actor, from_status: "open", to_status: "resolved" }]);
    assert.equal(await decide(missing, actor, "resolved"), "missing");
    await assert.rejects(() => decide(failure, actor, "open"), error => error.code === "22023");

    await assert.rejects(() => decide(failure, rejectedActor, "resolved"), error => error.code === "23514");
    assert.equal(await readReport(failure), "open", "forced audit constraint must revert the prior status update");
    assert.deepEqual(await audit(failure), []);
    assert.equal(await decide(failure, actor, "dismissed"), "decided");
    assert.equal(await readReport(failure), "dismissed");
    assert.deepEqual(await audit(failure), [{ actor_id: actor, from_status: "open", to_status: "dismissed" }]);

    await assert.rejects(() => decide(suppressed, actor, "resolved"), /audit was not stored/);
    assert.equal(await readReport(suppressed), "open", "an audit trigger returning null must also revert the decision");
    assert.deepEqual(await audit(suppressed), []);
  } finally { await db.close(); }
});
