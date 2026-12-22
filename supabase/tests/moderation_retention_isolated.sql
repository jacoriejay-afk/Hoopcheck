\set ON_ERROR_STOP on
-- Disposable local PostgreSQL, never hosted. Rehearses migrations
-- 20261222110000 (moderation dispositions, Category A) and
-- 20261222110100 (security log retention, Category B) against table stubs
-- extracted verbatim (columns + status vocabularies) from the 2026-12-14
-- production schema export. Auth/MFA/moderator helpers are GUC-driven stubs
-- with the same names and signatures as production.
begin;
create schema auth;
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create schema hoopcheck_security;
create function hoopcheck_security.mfa_satisfied() returns boolean language sql stable as
  $$ select coalesce(nullif(current_setting('test.mfa', true), '')::boolean, true) $$;
create schema hoopcheck_deletion_private;
create table hoopcheck_deletion_private.frozen_accounts (owner_id uuid primary key);
create function public.confirm_active_account_session() returns boolean language sql stable as
  $$ select coalesce(nullif(current_setting('test.session', true), '')::boolean, true) $$;
create function public.is_current_user_admin_or_moderator() returns boolean language sql stable as
  $$ select coalesce(nullif(current_setting('test.mod', true), '')::boolean, true) $$;

-- Source-table stubs (2026-12-14 export shapes).
create table public.review_reports (id uuid not null default gen_random_uuid(), review_id uuid not null, reporter_id uuid not null, reason text not null, status text not null default 'open', created_at timestamptz not null default now(),
  constraint review_reports_status_check check (status in ('open','resolved','dismissed')));
create table public.fan_live_chat_reports (id uuid not null default gen_random_uuid(), game_id uuid not null, message_id uuid not null, reporter_id uuid not null, reported_user_id uuid not null, reason text not null, details text, status text not null default 'open', created_at timestamptz not null default now(),
  constraint fan_live_chat_reports_status_check check (status in ('open','reviewed','dismissed','actioned')));
create table public.team_fan_group_reports (id uuid not null default gen_random_uuid(), team_id uuid not null, post_id uuid not null, reporter_id uuid not null, reason text not null, status text not null default 'open', created_at timestamptz not null default now(),
  constraint team_fan_group_reports_status_check check (status in ('open','reviewed','dismissed')));
create table public.hoop_group_reports (id uuid not null default gen_random_uuid(), post_id uuid not null, reporter_id uuid not null, reason text not null, created_at timestamptz not null default now());
create table public.review_moderation_events (id uuid not null default gen_random_uuid(), review_id uuid, report_id uuid, actor_id uuid, entity_type text not null, from_status text, to_status text not null, created_at timestamptz not null default now());
create table public.hoop_group_moderation_events (id uuid not null default gen_random_uuid(), post_id uuid not null, actor_id uuid not null, from_status text not null, to_status text not null, created_at timestamptz not null default now());
create table public.moderation_risk_flags (id uuid not null default gen_random_uuid(), content_type text not null, content_id uuid not null, risk_type text not null, matched_term text, status text not null default 'open', reviewer_id uuid, reviewer_note text, created_at timestamptz not null default now(), reviewed_at timestamptz,
  constraint moderation_risk_flags_status_check check (status in ('open','cleared','actioned')));
create table public.reel_moderation_actions (id uuid not null default gen_random_uuid(), reel_id uuid, support_ticket_id uuid, moderator_id uuid, action text not null, from_status text not null, reason text not null, created_at timestamptz not null default now());
create table public.copyright_reports (id uuid not null default gen_random_uuid(), status text not null default 'received', reviewed_by uuid, reviewed_at timestamptz, created_at timestamptz not null default now());
create table public.reviews (id uuid not null default gen_random_uuid(), author_id uuid, created_at timestamptz not null default now());
create table public.native2_verification_review_access_events (id uuid not null default gen_random_uuid(), reviewer_id uuid, request_id uuid not null, asset_id uuid not null, created_at timestamptz not null default now());
create table public.ambassador_owner_audit (id bigint generated always as identity not null, actor_id uuid not null, ambassador_id uuid not null, action text not null, details jsonb not null, created_at timestamptz not null default now());
create schema hoopcheck_story_inspection;
create table hoopcheck_story_inspection.reviews (job_id uuid not null, fence uuid not null, video_sha256 text not null, thumbnail_sha256 text not null, reviewer_id uuid, visual_decision text not null, audio_decision text not null, decided_at timestamptz not null default clock_timestamp(), revoked_at timestamptz);
create schema hoopcheck_reel_submission_private;
create table hoopcheck_reel_submission_private.reviews (post_id uuid not null, fence uuid not null, source_sha256 text not null, asset_id text not null, playback_id text not null, moderation_id text not null, reviewer_id uuid, decision text not null, decided_at timestamptz not null default clock_timestamp(), revoked_at timestamptz, revoked_by uuid);

\i supabase/migrations/20261222110000_moderation_retention_dispositions.sql
\i supabase/migrations/20261222110100_security_log_retention.sql

-- Actors: moderator M, reporter R, reported user U.
select set_config('test.uid', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', false);
insert into auth.users values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'), ('ffffffff-ffff-4fff-8fff-ffffffffffff');

-- Fixture cases.
insert into public.review_reports (id, review_id, reporter_id, reason, status) values
  ('a1111111-1111-4111-8111-111111111111', gen_random_uuid(), 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'spam review', 'open'),
  ('a2222222-2222-4222-8222-222222222222', gen_random_uuid(), 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'abuse', 'resolved'),
  ('a3333333-3333-4333-8333-333333333333', gen_random_uuid(), 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'threats', 'dismissed');
insert into public.fan_live_chat_reports (id, game_id, message_id, reporter_id, reported_user_id, reason, status) values
  ('b1111111-1111-4111-8111-111111111111', gen_random_uuid(), gen_random_uuid(), 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'harassment', 'reviewed'),
  ('b2222222-2222-4222-8222-222222222222', gen_random_uuid(), gen_random_uuid(), 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'spam', 'actioned');
insert into public.team_fan_group_reports (id, team_id, post_id, reporter_id, reason, status) values
  ('c1111111-1111-4111-8111-111111111111', gen_random_uuid(), gen_random_uuid(), 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'hate', 'reviewed');

do $$
declare
  m uuid := 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  cid uuid;
  role_name text;
begin
  -- Gates ship disabled.
  if (select moderation_purge_enabled from hoopcheck_moderation_private.retention_config) is distinct from false
    or (select security_purge_enabled from hoopcheck_moderation_private.retention_config) is distinct from false
  then raise exception 'Retention gates do not ship disabled'; end if;

  -- Access posture: private tables unreachable, purge functions ungranted.
  for role_name in select unnest(array['anon','authenticated','service_role']) loop
    if has_table_privilege(role_name, 'hoopcheck_moderation_private.case_dispositions', 'SELECT')
      or has_table_privilege(role_name, 'hoopcheck_moderation_private.retention_holds', 'SELECT')
      or has_table_privilege(role_name, 'hoopcheck_moderation_private.retention_config', 'SELECT')
      or has_function_privilege(role_name, 'hoopcheck_moderation_private.purge_moderation_retention(integer)', 'EXECUTE')
      or has_function_privilege(role_name, 'hoopcheck_moderation_private.purge_verification_access_events(integer)', 'EXECUTE')
      or has_function_privilege(role_name, 'hoopcheck_moderation_private.purge_ambassador_owner_audit(integer)', 'EXECUTE')
    then raise exception 'Retention privileges unexpectedly widened for %', role_name; end if;
  end loop;
  if not has_function_privilege('authenticated', 'public.hoop_moderation_review_retention(text,uuid,text,text,boolean,text,timestamptz,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.hoop_moderation_review_retention(text,uuid,text,text,boolean,text,timestamptz,text)', 'EXECUTE')
    or has_function_privilege('service_role', 'public.hoop_moderation_review_retention(text,uuid,text,text,boolean,text,timestamptz,text)', 'EXECUTE')
  then raise exception 'Disposition RPC grant posture wrong'; end if;

  -- Open case cannot be dispositioned (expiry before closure is impossible).
  begin
    perform public.hoop_moderation_review_retention('review_report', 'a1111111-1111-4111-8111-111111111111', 'spam', 'redacted', true);
    raise exception 'Open case disposition accepted';
  exception when sqlstate '55000' then null; end;

  -- 'reviewed' is not closure for fan_live_chat_reports.
  begin
    perform public.hoop_moderation_review_retention('fan_live_chat_report', 'b1111111-1111-4111-8111-111111111111', 'harassment', 'redacted', true);
    raise exception 'Reviewed-only chat report disposition accepted';
  exception when sqlstate '55000' then null; end;

  -- A4 stream is not dispositionable (no lifecycle to confirm closure).
  begin
    perform public.hoop_moderation_review_retention('group_report', 'a1111111-1111-4111-8111-111111111111', 'spam', 'redacted', true);
    raise exception 'Group report disposition accepted';
  exception when sqlstate '22023' then null; end;

  -- Unattested disposition rejected.
  begin
    perform public.hoop_moderation_review_retention('review_report', 'a2222222-2222-4222-8222-222222222222', 'spam', 'redacted', false);
    raise exception 'Unattested disposition accepted';
  exception when sqlstate '22023' then null; end;

  -- Hold without original evidence rejected.
  begin
    perform public.hoop_moderation_review_retention('review_report', 'a2222222-2222-4222-8222-222222222222', 'spam', 'redacted', true, 'legal_hold', now() + interval '30 days', null);
    raise exception 'Hold without evidence accepted';
  exception when sqlstate '22023' then null; end;

  -- Happy path, no hold: original erased in the same transaction, minimized
  -- case is the only survivor, retain_until = closed_at + 90 days exactly.
  cid := public.hoop_moderation_review_retention('review_report', 'a2222222-2222-4222-8222-222222222222', 'spam', 'redacted summary', true);
  if exists (select from public.review_reports where id = 'a2222222-2222-4222-8222-222222222222')
  then raise exception 'Original survived a no-hold disposition'; end if;
  if not exists (select from hoopcheck_moderation_private.case_dispositions
      where case_id = cid and stream = 'review_report' and original_present = false
        and retain_until - closed_at = interval '90 days' and reviewed_by = m and hold_reason is null)
  then raise exception 'Minimized case record wrong after disposition'; end if;

  -- Happy path with hold: original and evidence preserved under the hold.
  cid := public.hoop_moderation_review_retention('review_report', 'a3333333-3333-4333-8333-333333333333', 'safety', 'redacted summary', true,
    'active_safety_case', now() + interval '30 days', 'original evidence text');
  if not exists (select from public.review_reports where id = 'a3333333-3333-4333-8333-333333333333')
    or not exists (select from hoopcheck_moderation_private.case_dispositions
      where case_id = cid and original_present = true and hold_reason = 'active_safety_case' and original_evidence = 'original evidence text')
  then raise exception 'Held case not preserved at disposition'; end if;

  -- team_fan_group 'reviewed' IS closure for that stream.
  cid := public.hoop_moderation_review_retention('team_fan_group_report', 'c1111111-1111-4111-8111-111111111111', 'harassment', null, true);
  if exists (select from public.team_fan_group_reports where id = 'c1111111-1111-4111-8111-111111111111')
  then raise exception 'Team fan group original survived disposition'; end if;

  -- fan_live_chat 'actioned' closes.
  cid := public.hoop_moderation_review_retention('fan_live_chat_report', 'b2222222-2222-4222-8222-222222222222', 'spam', null, true);
  if exists (select from public.fan_live_chat_reports where id = 'b2222222-2222-4222-8222-222222222222')
  then raise exception 'Chat report original survived disposition'; end if;

  -- Actor who is the reporter cannot disposition their own report.
  insert into public.review_reports (id, review_id, reporter_id, reason, status)
    values ('a4444444-4444-4444-8444-444444444444', gen_random_uuid(), m, 'self', 'resolved');
  begin
    perform public.hoop_moderation_review_retention('review_report', 'a4444444-4444-4444-8444-444444444444', 'spam', null, true);
    raise exception 'Reporter self-disposition accepted';
  exception when sqlstate '42501' then null; end;
  delete from public.review_reports where id = 'a4444444-4444-4444-8444-444444444444';

  -- MFA off, non-moderator, and frozen actor are all refused.
  perform set_config('test.mfa', 'false', false);
  begin
    perform public.hoop_moderation_review_retention('review_report', 'a1111111-1111-4111-8111-111111111111', 'spam', null, true);
    raise exception 'Disposition accepted without MFA';
  exception when sqlstate '42501' then null; end;
  perform set_config('test.mfa', 'true', false);
  perform set_config('test.mod', 'false', false);
  begin
    perform public.hoop_moderation_review_retention('review_report', 'a1111111-1111-4111-8111-111111111111', 'spam', null, true);
    raise exception 'Disposition accepted for non-moderator';
  exception when sqlstate '42501' then null; end;
  perform set_config('test.mod', 'true', false);
  insert into hoopcheck_deletion_private.frozen_accounts values (m);
  begin
    perform public.hoop_moderation_review_retention('review_report', 'a1111111-1111-4111-8111-111111111111', 'spam', null, true);
    raise exception 'Disposition accepted for frozen actor';
  exception when sqlstate '42501' then null; end;
  delete from hoopcheck_deletion_private.frozen_accounts where owner_id = m;
end $$;

-- Purge fixtures: decision/event rows at controlled ages.
insert into public.moderation_risk_flags (id, content_type, content_id, risk_type, status, reviewed_at) values
  ('d1111111-1111-4111-8111-111111111111', 'review', gen_random_uuid(), 'harassment', 'cleared', now() - interval '100 days'),
  ('d2222222-2222-4222-8222-222222222222', 'review', gen_random_uuid(), 'harassment', 'cleared', now() - interval '10 days'),
  ('d3333333-3333-4333-8333-333333333333', 'review', gen_random_uuid(), 'threat', 'open', null),
  ('d4444444-4444-4444-8444-444444444444', 'profile', gen_random_uuid(), 'privacy', 'actioned', now() - interval '100 days');
insert into hoopcheck_story_inspection.reviews (job_id, fence, video_sha256, thumbnail_sha256, visual_decision, audio_decision, decided_at) values
  ('e1111111-1111-4111-8111-111111111111', gen_random_uuid(), 'a', 'b', 'allow', 'allow', now() - interval '100 days'),
  ('e2222222-2222-4222-8222-222222222222', gen_random_uuid(), 'a', 'b', 'allow', 'allow', now() - interval '10 days');
insert into hoopcheck_reel_submission_private.reviews (post_id, fence, source_sha256, asset_id, playback_id, moderation_id, decision, decided_at) values
  ('e3333333-3333-4333-8333-333333333333', gen_random_uuid(), 'a', 'x', 'y', 'z', 'approved', now() - interval '100 days');
insert into public.reel_moderation_actions (id, action, from_status, reason, created_at) values
  ('e4444444-4444-4444-8444-444444444444', 'hide', 'visible', 'reasoned action text here', now() - interval '100 days'),
  ('e5555555-5555-4555-8555-555555555555', 'hide', 'visible', 'reasoned action text here', now() - interval '10 days');
insert into public.hoop_group_moderation_events (post_id, actor_id, from_status, to_status, created_at) values
  ('f1111111-1111-4111-8111-111111111111', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'visible', 'hidden', now() - interval '120 days'),
  ('f1111111-1111-4111-8111-111111111111', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'hidden', 'visible', now() - interval '100 days'),
  ('f2222222-2222-4222-8222-222222222222', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'visible', 'hidden', now() - interval '120 days'),
  ('f2222222-2222-4222-8222-222222222222', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'hidden', 'visible', now() - interval '5 days');
insert into public.copyright_reports (id, status, reviewed_at) values
  ('f3333333-3333-4333-8333-333333333333', 'dismissed', now() - interval '100 days');
insert into public.reviews (id, author_id) values ('f4444444-4444-4444-8444-444444444444', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');
insert into public.native2_verification_review_access_events (id, request_id, asset_id, created_at) values
  ('f5555555-5555-4555-8555-555555555555', gen_random_uuid(), gen_random_uuid(), now() - interval '100 days'),
  ('f6666666-6666-4666-8666-666666666666', gen_random_uuid(), gen_random_uuid(), now() - interval '10 days');
insert into public.ambassador_owner_audit (actor_id, ambassador_id, action, details, created_at) values
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', gen_random_uuid(), 'grant', '{"note":"welcome"}', now() - interval '100 days'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', gen_random_uuid(), 'payout_issued', '{"payout_id":"po_1","amount":5000}', now() - interval '100 days'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', gen_random_uuid(), 'commission_set', '{"commission":0.5}', now() - interval '100 days'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', gen_random_uuid(), 'suspend', '{"note":"fraud"}', now() - interval '10 days');

-- A held risk flag (d4444) must survive the purge while the hold is active.
select public.hoop_moderation_place_retention_hold('risk_flag', 'd4444444-4444-4444-8444-444444444444', 'legal_hold', now() + interval '30 days');

do $$
begin
  -- Gate off: every purge raises "held" and deletes nothing.
  begin perform hoopcheck_moderation_private.purge_moderation_retention(100); raise exception 'Moderation purge ran with gate off';
  exception when sqlstate '42501' then null; end;
  begin perform hoopcheck_moderation_private.purge_verification_access_events(100); raise exception 'B2 purge ran with gate off';
  exception when sqlstate '42501' then null; end;
  begin perform hoopcheck_moderation_private.purge_ambassador_owner_audit(100); raise exception 'B3 purge ran with gate off';
  exception when sqlstate '42501' then null; end;
  if not exists (select from public.moderation_risk_flags where id = 'd1111111-1111-4111-8111-111111111111')
  then raise exception 'Gate-off purge deleted rows'; end if;

  -- Enable both gates (fixture-only simulation of the owner's future action).
  update hoopcheck_moderation_private.retention_config set moderation_purge_enabled = true, security_purge_enabled = true;

  perform hoopcheck_moderation_private.purge_moderation_retention(100);
  perform hoopcheck_moderation_private.purge_verification_access_events(100);
  perform hoopcheck_moderation_private.purge_ambassador_owner_audit(100);

  -- Risk flags: due+cleared deleted; recent survives; open survives; held survives.
  if exists (select from public.moderation_risk_flags where id = 'd1111111-1111-4111-8111-111111111111')
    or not exists (select from public.moderation_risk_flags where id = 'd2222222-2222-4222-8222-222222222222')
    or not exists (select from public.moderation_risk_flags where id = 'd3333333-3333-4333-8333-333333333333')
    or not exists (select from public.moderation_risk_flags where id = 'd4444444-4444-4444-8444-444444444444')
  then raise exception 'Risk flag purge outcome wrong'; end if;

  -- Decision tables: due deleted, recent survives.
  if exists (select from hoopcheck_story_inspection.reviews where job_id = 'e1111111-1111-4111-8111-111111111111')
    or not exists (select from hoopcheck_story_inspection.reviews where job_id = 'e2222222-2222-4222-8222-222222222222')
    or exists (select from hoopcheck_reel_submission_private.reviews where post_id = 'e3333333-3333-4333-8333-333333333333')
    or exists (select from public.reel_moderation_actions where id = 'e4444444-4444-4444-8444-444444444444')
    or not exists (select from public.reel_moderation_actions where id = 'e5555555-5555-4555-8555-555555555555')
  then raise exception 'Decision table purge outcome wrong'; end if;

  -- Group events follow the parent post: quiet post purged, active post kept whole.
  if exists (select from public.hoop_group_moderation_events where post_id = 'f1111111-1111-4111-8111-111111111111')
    or (select count(*) from public.hoop_group_moderation_events where post_id = 'f2222222-2222-4222-8222-222222222222') <> 2
  then raise exception 'Group event parent-following purge wrong'; end if;

  -- D7 + D2: copyright rows and review rows are never touched by this purge.
  if not exists (select from public.copyright_reports where id = 'f3333333-3333-4333-8333-333333333333')
    or not exists (select from public.reviews where id = 'f4444444-4444-4444-8444-444444444444')
  then raise exception 'Excluded tables were purged'; end if;

  -- B2: due deleted, recent survives.
  if exists (select from public.native2_verification_review_access_events where id = 'f5555555-5555-4555-8555-555555555555')
    or not exists (select from public.native2_verification_review_access_events where id = 'f6666666-6666-4666-8666-666666666666')
  then raise exception 'B2 purge outcome wrong'; end if;

  -- B3: plain old row deleted; finance-bearing rows survive at any age; recent survives.
  if (select count(*) from public.ambassador_owner_audit) <> 3
    or exists (select from public.ambassador_owner_audit where action = 'grant')
    or not exists (select from public.ambassador_owner_audit where action = 'payout_issued')
    or not exists (select from public.ambassador_owner_audit where action = 'commission_set')
    or not exists (select from public.ambassador_owner_audit where action = 'suspend')
  then raise exception 'B3 finance guard outcome wrong'; end if;

  -- Dispositions not yet due survive the purge untouched.
  if (select count(*) from hoopcheck_moderation_private.case_dispositions) <> 4
  then raise exception 'Undue dispositions were purged'; end if;
end $$;

-- Due-disposition lifecycle, driven with backdated fixture dispositions.
insert into public.review_reports (id, review_id, reporter_id, reason, status) values
  ('a5555555-5555-4555-8555-555555555555', gen_random_uuid(), 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'held case', 'dismissed'),
  ('a6666666-6666-4666-8666-666666666666', gen_random_uuid(), 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'reopened case', 'dismissed');
insert into hoopcheck_moderation_private.case_dispositions
  (stream, source_id, source_fingerprint, category, reviewed_by, closed_at, retain_until, hold_reason, hold_until, original_evidence, original_present)
values
  -- hold lapsed, retain_until passed: original + disposition both go.
  ('review_report', 'a5555555-5555-4555-8555-555555555555',
   md5(jsonb_build_array('a5555555-5555-4555-8555-555555555555'::uuid, (select review_id from public.review_reports where id = 'a5555555-5555-4555-8555-555555555555'), 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'::uuid, 'dismissed', 'held case')::text),
   'safety', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', now() - interval '120 days', now() - interval '30 days',
   'legal_hold', now() - interval '60 days', 'evidence', true),
  -- reopened after disposition (status/reason changed): purge must skip both rows.
  ('review_report', 'a6666666-6666-4666-8666-666666666666', 'stale-fingerprint',
   'spam', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', now() - interval '120 days', now() - interval '30 days',
   null, null, null, true);
update public.review_reports set status = 'open', reason = 'reopened reason' where id = 'a6666666-6666-4666-8666-666666666666';

do $$
begin
  perform hoopcheck_moderation_private.purge_moderation_retention(100);
  if exists (select from public.review_reports where id = 'a5555555-5555-4555-8555-555555555555')
    or exists (select from hoopcheck_moderation_private.case_dispositions where source_id = 'a5555555-5555-4555-8555-555555555555')
  then raise exception 'Due held disposition not completed by purge'; end if;
  if not exists (select from public.review_reports where id = 'a6666666-6666-4666-8666-666666666666')
    or not exists (select from hoopcheck_moderation_private.case_dispositions where source_id = 'a6666666-6666-4666-8666-666666666666')
  then raise exception 'Purge forced past changed evidence'; end if;

  -- Releasing the risk-flag hold makes it purgeable on the next pass.
  perform public.hoop_moderation_release_retention_hold('risk_flag', 'd4444444-4444-4444-8444-444444444444');
  perform hoopcheck_moderation_private.purge_moderation_retention(100);
  if exists (select from public.moderation_risk_flags where id = 'd4444444-4444-4444-8444-444444444444')
  then raise exception 'Released hold row not purged'; end if;
end $$;
rollback;
