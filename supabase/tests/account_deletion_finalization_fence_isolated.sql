\set ON_ERROR_STOP on
-- Disposable local PostgreSQL, never hosted.
begin;
create schema auth;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create table public.admin_roles(user_id uuid,role text);
grant usage on schema auth to authenticated;
grant select on public.admin_roles to authenticated;
\i supabase/migrations/20261106190000_add_account_deletion_requests.sql
create schema hoopcheck_deletion_private;
\i supabase/candidates/appstore_deletion_worker_state.sql
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create table auth.sessions(user_id uuid not null);
create table auth.refresh_tokens(user_id text not null);
\i supabase/candidates/appstore_deletion_completion_delivery.sql
\i supabase/candidates/appstore_deletion_finalization_fence_review_only.sql
insert into public.account_deletion_requests(id,user_id,scheduled_for,status) values
('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',now()-interval '1 hour','processing');
update hoopcheck_deletion_private.worker_config set worker_enabled=true,policy_version='fixture-v1';
insert into hoopcheck_deletion_private.worker_state(request_id,policy_version,fence,lease_until,next_step)
values('11111111-1111-4111-8111-111111111111','fixture-v1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',now()+interval '1 hour',13);
insert into hoopcheck_deletion_private.worker_receipts(request_id,step_number,receipt)
select '11111111-1111-4111-8111-111111111111',n,'fixture-'||n from generate_series(1,12) n;
do $$
declare
  req uuid:='11111111-1111-4111-8111-111111111111';
  owner_id uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  lease uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  wrong uuid:='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
begin
  if has_function_privilege('authenticated','public.complete_account_deletion_worker(uuid,uuid,uuid)','EXECUTE')
    or has_function_privilege('anon','public.complete_account_deletion_worker(uuid,uuid,uuid)','EXECUTE')
    or has_table_privilege('service_role','hoopcheck_deletion_private.completion_delivery','UPDATE')
  then raise exception 'Completion privileges unexpectedly widened'; end if;

  if public.complete_account_deletion_worker(req,owner_id,lease) then raise exception 'Delivery proof missing'; end if;
  insert into hoopcheck_deletion_private.completion_delivery(request_id,envelope,first_attempt_at,provider_id,delivered_at)
    values(req,'v1.fixture.fixture.fixture',now(),wrong,now());
  if public.complete_account_deletion_worker(req,owner_id,lease) then raise exception 'Live completion payload'; end if;
  update hoopcheck_deletion_private.completion_delivery set envelope=null,provider_id=null,first_attempt_at=null,scrubbed_at=now()-interval '1 second'
    where request_id=req;
  if public.complete_account_deletion_worker(req,owner_id,lease) then raise exception 'Scrub precedes delivery'; end if;
  update hoopcheck_deletion_private.completion_delivery set scrubbed_at=now() where request_id=req;

  insert into auth.users(id) values(owner_id);
  if public.complete_account_deletion_worker(req,owner_id,lease) then raise exception 'Auth identity survives'; end if;
  delete from auth.users where id=owner_id;
  insert into auth.sessions(user_id) values(owner_id);
  if public.complete_account_deletion_worker(req,owner_id,lease) then raise exception 'Auth session survives'; end if;
  delete from auth.sessions where user_id=owner_id;
  insert into auth.refresh_tokens(user_id) values(owner_id::text);
  if public.complete_account_deletion_worker(req,owner_id,lease) then raise exception 'Refresh token survives'; end if;
  delete from auth.refresh_tokens where user_id=owner_id::text;
  insert into auth.sessions(user_id) values(wrong);
  insert into auth.refresh_tokens(user_id) values(wrong::text);

  if public.complete_account_deletion_worker(req,wrong,lease) or public.complete_account_deletion_worker(req,owner_id,wrong)
  then raise exception 'Cross-owner or stale lease accepted'; end if;
  update hoopcheck_deletion_private.worker_state set lease_until=now()-interval '1 second' where request_id=req;
  if public.complete_account_deletion_worker(req,owner_id,lease) then raise exception 'Expired lease accepted'; end if;
  update hoopcheck_deletion_private.worker_state set lease_until=now()+interval '1 hour' where request_id=req;
  if not exists(select 1 from public.account_deletion_requests where id=req and status='processing' and completed_at is null)
  then raise exception 'Premature state change'; end if;
end $$;
set local role service_role;
do $$ begin
  if not public.complete_account_deletion_worker('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
  then raise exception 'Valid finalization denied'; end if;
  if public.complete_account_deletion_worker('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
  then raise exception 'Completion replay changed state'; end if;
end $$;
reset role;
do $$ begin
  if not exists(select 1 from auth.sessions where user_id='cccccccc-cccc-4ccc-8ccc-cccccccccccc')
    or not exists(select 1 from auth.refresh_tokens where user_id='cccccccc-cccc-4ccc-8ccc-cccccccccccc')
    or not exists(select 1 from public.account_deletion_requests where status='completed' and completed_at is not null)
    or exists(select 1 from hoopcheck_deletion_private.worker_state where fence is not null or lease_until is not null)
  then raise exception 'Completion or unrelated owner state differs'; end if;
end $$;
rollback;
