// Optional disposable PostgreSQL fixture; requires @electric-sql/pglite@0.4.2 installed in scratch.
// Pass REVIEW_REPORT_ATOMIC_SQL if this is run separately from the prior #1398 SQL candidate checkout.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const base = "supabase/candidates/review_report_finalize_retire_direct_update";
const forward = read(base + "_review_only.sql");
const backward = read(base + "_rollback_review_only.sql");
const atomic = process.env.REVIEW_REPORT_ATOMIC_SQL ? readFileSync(process.env.REVIEW_REPORT_ATOMIC_SQL,"utf8") :
  read("supabase/candidates/review_report_atomic_decision_review_only.sql");
const report = "00000000-0000-4000-8000-000000000301";
const actor = "00000000-0000-4000-8000-000000000302";
const seed = `
  create role postgres superuser;
  set session authorization postgres;
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema private;
  create function private.is_admin_or_moderator() returns boolean language sql as 'select true';
  grant usage on schema private to authenticated;
  create table public.review_reports (id uuid primary key, status text default 'open' not null);
  create table public.review_moderation_events (id uuid primary key default gen_random_uuid(),
    report_id uuid not null references public.review_reports, actor_id uuid not null, entity_type text not null,
    from_status text not null, to_status text not null);
  alter table public.review_reports enable row level security;
  alter table public.review_moderation_events enable row level security;
  grant select, insert, update on public.review_reports to authenticated;
  grant select, update on public.review_reports to service_role;
  grant select, insert on public.review_moderation_events to service_role;
  create policy reports_owner_or_admin_read on public.review_reports for select to authenticated using (true);
  create policy reports_own_insert on public.review_reports for insert to authenticated with check (status = 'open');
  create policy reports_admin_update on public.review_reports as permissive for update to authenticated
    using (private.is_admin_or_moderator()) with check (private.is_admin_or_moderator());`;

test("retire only the authenticated direct report UPDATE, preserving intake, reads, RLS, and trusted atomic decisions, then restore exact legacy grants", async () => {
  const db = new PGlite();
  const get = (stmt,args) => db.query(stmt,args).then(r=>r.rows[0]);
  const grant = () => get("select has_column_privilege('authenticated','public.review_reports','status','UPDATE') as allowed");
  try {
    await db.exec(seed);
    await db.exec(atomic);
    assert.equal((await grant()).allowed,true);
    await db.exec(forward);
    assert.equal((await grant()).allowed,false);
    await db.exec("set role authenticated");
    await db.query("insert into public.review_reports(id) values ($1)",[report]);
    assert.equal((await get("select status from public.review_reports where id=$1",[report])).status,"open");
    const direct = "update public.review_reports set status='dismissed' where id=$1";
    await assert.rejects(() => db.query(direct,[report]), error=>error.code==="42501");
    await db.exec("set role service_role");
    assert.equal((await get("select public.decide_review_report_with_audit($1,$2,'resolved') as result",[report,actor])).result,"decided");
    assert.deepEqual(await get("select status from public.review_reports where id=$1",[report]),{status:"resolved"});
    assert.deepEqual(await get("select from_status,to_status from public.review_moderation_events where report_id=$1",[report]),{from_status:"open",to_status:"resolved"});
    await db.exec("reset role");
    await db.exec(backward);
    // Verify the restored exact legacy capability at catalog level only.
    assert.equal((await grant()).allowed,true);
    const policy = await get("select pg_get_expr(polqual,polrelid) as using, pg_get_expr(polwithcheck,polrelid) as check from pg_policy where polname='reports_admin_update'");
    assert.deepEqual(policy,{using:"private.is_admin_or_moderator()",check:"private.is_admin_or_moderator()"});
  } finally { await db.close(); }
});

test("without the additive RPC or with policy drift, finalization fails before removing the legacy path", async () => {
  const db = new PGlite();
  try {
    await db.exec(seed);
    await assert.rejects(()=>db.exec(forward), /does not exist/);
    await db.exec("rollback");
    await db.exec(atomic);
    await db.exec("alter policy reports_admin_update on public.review_reports using (true)");
    await assert.rejects(()=>db.exec(forward), /Legacy report policy/);
    await db.exec("rollback");
    const { rows } = await db.query("select has_column_privilege('authenticated','public.review_reports','status','UPDATE') as allowed");
    assert.equal(rows[0].allowed,true);
  } finally { await db.close(); }
});
