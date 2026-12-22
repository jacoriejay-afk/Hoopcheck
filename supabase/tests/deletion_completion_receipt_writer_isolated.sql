\set ON_ERROR_STOP on
-- Disposable local PostgreSQL, never hosted. Rehearses migration
-- 20261222110200 (completion-receipt writer) on top of the real fence body
-- (20261222100000) and receipt store (20261222100100), following the
-- account_deletion_finalization_fence_isolated.sql fixture shape.
begin;
create schema auth;
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create table public.admin_roles(user_id uuid, role text);
grant usage on schema auth to authenticated;
grant select on public.admin_roles to authenticated;
\i supabase/migrations/20261106190000_add_account_deletion_requests.sql
create schema hoopcheck_deletion_private;
\i supabase/candidates/appstore_deletion_worker_state.sql
create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
create table auth.sessions(user_id uuid not null);
create table auth.refresh_tokens(user_id text not null);
\i supabase/candidates/appstore_deletion_completion_delivery.sql
\i supabase/migrations/20261222100000_deletion_finalization_fence.sql
\i supabase/migrations/20261222100100_deletion_completion_receipt_retention.sql
\i supabase/migrations/20261222110200_deletion_completion_receipt_writer.sql

insert into public.account_deletion_requests(id, user_id, scheduled_for, status) values
('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', now() - interval '1 hour', 'processing');
update hoopcheck_deletion_private.worker_config set worker_enabled = true, policy_version = 'fixture-v1';
insert into hoopcheck_deletion_private.worker_state(request_id, policy_version, fence, lease_until, next_step)
values('11111111-1111-4111-8111-111111111111', 'fixture-v1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', now() + interval '1 hour', 13);
insert into hoopcheck_deletion_private.worker_receipts(request_id, step_number, receipt)
select '11111111-1111-4111-8111-111111111111', n, 'fixture-' || n from generate_series(1, 12) n;

do $$
declare
  req uuid := '11111111-1111-4111-8111-111111111111';
  owner_id uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  lease uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  receipts integer;
begin
  -- Writer access posture: the helper is callable by no API role, and the
  -- receipt store is unreadable by all of them (a deleted account, or any
  -- client, can never reach a receipt).
  if has_function_privilege('service_role', 'hoopcheck_deletion_private.write_minimized_completion_receipt(timestamptz,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'hoopcheck_deletion_private.write_minimized_completion_receipt(timestamptz,text)', 'EXECUTE')
    or has_function_privilege('anon', 'hoopcheck_deletion_private.write_minimized_completion_receipt(timestamptz,text)', 'EXECUTE')
    or has_table_privilege('service_role', 'hoopcheck_deletion_private.minimized_completion_receipts', 'SELECT')
    or has_table_privilege('authenticated', 'hoopcheck_deletion_private.minimized_completion_receipts', 'SELECT')
    or has_table_privilege('anon', 'hoopcheck_deletion_private.minimized_completion_receipts', 'SELECT')
  then raise exception 'Receipt writer privileges unexpectedly widened'; end if;

  select count(*) into receipts from hoopcheck_deletion_private.minimized_completion_receipts;
  if receipts <> 0 then raise exception 'Receipt store not empty at start'; end if;

  -- Unverifiable: no completion delivery record at all.
  if public.complete_account_deletion_worker(req, owner_id, lease) then raise exception 'Delivery proof missing'; end if;
  -- Unverifiable: delivery payload still live (unscrubbed).
  insert into hoopcheck_deletion_private.completion_delivery(request_id, envelope, first_attempt_at, provider_id, delivered_at)
    values(req, 'v1.fixture.fixture.fixture', now(), 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', now());
  if public.complete_account_deletion_worker(req, owner_id, lease) then raise exception 'Live completion payload'; end if;
  update hoopcheck_deletion_private.completion_delivery
    set envelope = null, provider_id = null, first_attempt_at = null, scrubbed_at = now() where request_id = req;

  -- Unverifiable: Auth identity still present.
  insert into auth.users(id) values(owner_id);
  if public.complete_account_deletion_worker(req, owner_id, lease) then raise exception 'Auth identity survives'; end if;
  delete from auth.users where id = owner_id;

  -- Incomplete: only 11 of 12 step receipts.
  delete from hoopcheck_deletion_private.worker_receipts where request_id = req and step_number = 12;
  if public.complete_account_deletion_worker(req, owner_id, lease) then raise exception 'Incomplete erasure accepted'; end if;
  insert into hoopcheck_deletion_private.worker_receipts(request_id, step_number, receipt) values(req, 12, 'fixture-12');

  -- Premature: next_step not yet 13.
  update hoopcheck_deletion_private.worker_state set next_step = 12 where request_id = req;
  if public.complete_account_deletion_worker(req, owner_id, lease) then raise exception 'Premature completion accepted'; end if;
  update hoopcheck_deletion_private.worker_state set next_step = 13 where request_id = req;

  -- No rejection above may have written a receipt or changed state.
  select count(*) into receipts from hoopcheck_deletion_private.minimized_completion_receipts;
  if receipts <> 0 then raise exception 'A rejected completion wrote a receipt'; end if;
  if not exists (select 1 from public.account_deletion_requests where id = req and status = 'processing' and completed_at is null)
  then raise exception 'Premature state change'; end if;
end $$;

-- Happy path, executed as the service role exactly as the worker calls it.
set local role service_role;
do $$ begin
  if not public.complete_account_deletion_worker('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
  then raise exception 'Valid finalization denied'; end if;
  -- Idempotent replay: a second completion attempt is refused and writes
  -- no second receipt.
  if public.complete_account_deletion_worker('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
  then raise exception 'Completion replay changed state'; end if;
end $$;
reset role;

do $$
declare
  req uuid := '11111111-1111-4111-8111-111111111111';
  r record;
begin
  select * into r from hoopcheck_deletion_private.minimized_completion_receipts;
  if not found then raise exception 'Completion wrote no receipt'; end if;
  if (select count(*) from hoopcheck_deletion_private.minimized_completion_receipts) <> 1
  then raise exception 'Completion wrote more than one receipt'; end if;
  if r.policy_version <> 'fixture-v1' then raise exception 'Receipt policy version wrong'; end if;
  if r.completed_at <> (select completed_at from public.account_deletion_requests where id = req)
  then raise exception 'Receipt timestamp disagrees with the request'; end if;
  if not exists (select 1 from public.account_deletion_requests where id = req and status = 'completed')
  then raise exception 'Request not completed'; end if;

  -- The receipt purge still ships held: the writer does not enable expiry.
  begin
    perform hoopcheck_deletion_private.purge_due_completion_receipts(1);
    raise exception 'Receipt purge ran with gate off';
  exception when sqlstate '42501' then null; end;
end $$;
rollback;
