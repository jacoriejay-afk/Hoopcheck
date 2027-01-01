\set ON_ERROR_STOP on
-- Fresh disposable PostgreSQL only. All identities and rows below are synthetic.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE SCHEMA retirement_fixture;
GRANT USAGE ON SCHEMA auth,hoopcheck_deletion_private,retirement_fixture TO anon,authenticated,service_role;

CREATE TABLE auth.users(id uuid PRIMARY KEY, role text NOT NULL DEFAULT 'authenticated', banned_until timestamptz);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,not_after timestamptz);
CREATE TABLE auth.refresh_tokens(user_id text NOT NULL);
CREATE TABLE auth.identities(user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE);
CREATE TABLE auth.mfa_factors(user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,status text NOT NULL);
CREATE OR REPLACE FUNCTION auth.jwt()
RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb)
$$;
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(auth.jwt()->>'sub','')::uuid
$$;
GRANT EXECUTE ON FUNCTION auth.jwt(),auth.uid() TO anon,authenticated,service_role;

CREATE TABLE public.admin_roles(user_id uuid NOT NULL,role text NOT NULL);
CREATE TABLE public.profiles(id uuid PRIMARY KEY);
CREATE TABLE public.account_deletion_requests(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','cancelled','processing','completed','failed')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  scheduled_for timestamptz NOT NULL DEFAULT now(),
  prior_profile_visibility text,
  cancelled_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK((status='cancelled')=(cancelled_at IS NOT NULL)),
  CHECK((status='completed')=(completed_at IS NOT NULL))
);
ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;

\ir ../candidates/appstore_deletion_worker_state.sql

CREATE TABLE hoopcheck_deletion_private.frozen_accounts(
  owner_id uuid PRIMARY KEY,
  request_id uuid NOT NULL UNIQUE REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
  frozen_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE hoopcheck_deletion_private.completion_delivery(
  request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
  envelope bytea,
  provider_id text,
  first_attempt_at timestamptz,
  delivered_at timestamptz,
  scrubbed_at timestamptz
);
CREATE TABLE hoopcheck_deletion_private.minimized_completion_receipts(
  receipt_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  completed_at timestamptz NOT NULL,
  policy_version text NOT NULL
);

DO $tables$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY[
    'apple_revocation_receipts',
    'arena_erasure_approvals','arena_erasure_receipts',
    'arena_venue_erasure_approvals','arena_venue_erasure_receipts',
    'export_cleanup_approvals','export_cleanup_receipts',
    'feed_comment_approvals','feed_comment_receipts',
    'owner_residual_approvals','owner_residual_receipts',
    'private_rows_approvals','private_rows_receipts',
    'reel_erasure_approvals','reel_erasure_receipts',
    'review_cleanup_approvals','review_retention_approvals','review_retention_receipts',
    'shared_group_receipts','shared_group_scope_approvals','storage_cleanup_approvals'
  ] LOOP
    EXECUTE format(
      'CREATE TABLE hoopcheck_deletion_private.%I(request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT)',
      tab
    );
  END LOOP;
END
$tables$;
CREATE TABLE hoopcheck_deletion_private.shared_group_elections(
  request_id uuid PRIMARY KEY REFERENCES hoopcheck_deletion_private.shared_group_scope_approvals(request_id) ON DELETE RESTRICT
);
CREATE TABLE hoopcheck_deletion_private.dm_media_cleanup_paths(
  request_id uuid NOT NULL REFERENCES hoopcheck_deletion_private.worker_state(request_id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL,
  storage_path text NOT NULL,
  confirmed_at timestamptz,
  purged_at timestamptz,
  PRIMARY KEY(request_id,storage_path)
);

CREATE TABLE hoopcheck_deletion_private.zero_financial_deletion_policy(
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  producer_coverage_sha256 text
);
INSERT INTO hoopcheck_deletion_private.zero_financial_deletion_policy
VALUES(true,true,repeat('a',64));
CREATE TABLE hoopcheck_deletion_private.zero_financial_request_admission(
  request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE CASCADE,
  policy_version text NOT NULL,
  producer_coverage_sha256 text NOT NULL
);
CREATE TABLE hoopcheck_deletion_private.ordinary_zero_arena_receipts(
  request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE CASCADE,
  policy_version text NOT NULL,
  project_ref text NOT NULL,
  producer_coverage_sha256 text NOT NULL
);
CREATE TABLE hoopcheck_deletion_private.ordinary_zero_review_receipts(
  request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE CASCADE,
  policy_version text NOT NULL,
  project_ref text NOT NULL,
  producer_coverage_sha256 text NOT NULL
);
CREATE TABLE retirement_fixture.financial_links(owner_id uuid NOT NULL);
CREATE TABLE retirement_fixture.shared_holds(owner_id uuid NOT NULL);
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.zero_financial_subject_clear(p_owner uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
  SELECT p_owner IS NOT NULL
    AND EXISTS(SELECT 1 FROM hoopcheck_deletion_private.zero_financial_deletion_policy WHERE singleton AND enabled)
    AND NOT EXISTS(SELECT 1 FROM retirement_fixture.financial_links WHERE owner_id=p_owner)
$$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.zero_financial_subject_clear(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.known_shared_cascade_clear(p_owner uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
  SELECT p_owner IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM retirement_fixture.shared_holds WHERE owner_id=p_owner)
$$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.known_shared_cascade_clear(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.verify_known_account_absence(
  p_request uuid,p_owner uuid,p_fence uuid
) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$ SELECT true $$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)
  TO service_role;
CREATE OR REPLACE FUNCTION public.verify_approved_deletion_known_absence(
  p_request uuid,p_owner uuid,p_fence uuid
) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT hoopcheck_deletion_private.verify_known_account_absence(p_request,p_owner,p_fence) $$;
REVOKE ALL ON FUNCTION public.verify_approved_deletion_known_absence(uuid,uuid,uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.verify_approved_deletion_known_absence(uuid,uuid,uuid)
  TO service_role;

\ir ../migrations/20270101090000_account_deletion_operator_retirement_safeguards.sql

DO $defaults$
BEGIN
  IF (SELECT worker_enabled FROM hoopcheck_deletion_private.worker_config WHERE singleton)
    THEN RAISE EXCEPTION 'Migration enabled the worker'; END IF;
  IF NOT hoopcheck_deletion_private.completion_retirement_production_inventory_matches()
    THEN RAISE EXCEPTION 'Exact 30-edge fixture was not accepted'; END IF;
  IF has_function_privilege('service_role','public.approve_ordinary_account_deletion_for_queue(uuid)','execute')
    OR has_function_privilege('service_role','public.retire_completed_ordinary_account_deletion_request(uuid)','execute')
    THEN RAISE EXCEPTION 'Service role unexpectedly received operator controls'; END IF;
END
$defaults$;

INSERT INTO auth.users(id) VALUES
 ('00000000-0000-4000-8000-000000000001'),
 ('10000000-0000-4000-8000-000000000001'),
 ('20000000-0000-4000-8000-000000000001'),
 ('30000000-0000-4000-8000-000000000001'),
 ('40000000-0000-4000-8000-000000000001'),
 ('50000000-0000-4000-8000-000000000001'),
 ('60000000-0000-4000-8000-000000000001');
INSERT INTO auth.sessions(id,user_id) VALUES
 ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000005','40000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000006','50000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000007','60000000-0000-4000-8000-000000000001');
INSERT INTO public.admin_roles VALUES('00000000-0000-4000-8000-000000000001','admin');
UPDATE hoopcheck_deletion_private.worker_config
  SET worker_enabled=false,policy_version='hoopcheck-deletion-v1-owner-approved'
  WHERE singleton;

INSERT INTO public.account_deletion_requests(id,user_id,scheduled_for) VALUES
 ('00000000-0000-4000-8000-000000000010','10000000-0000-4000-8000-000000000001',now()-interval '1 minute'),
 ('00000000-0000-4000-8000-000000000020','20000000-0000-4000-8000-000000000001',now()-interval '1 minute');

SELECT set_config('request.jwt.claims',
  jsonb_build_object(
    'role','authenticated','sub','20000000-0000-4000-8000-000000000001',
    'session_id','00000000-0000-4000-8000-000000000003',
    'is_anonymous',false,'aal','aal1',
    'amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',floor(extract(epoch FROM clock_timestamp()))::bigint::text))
  )::text,false);
SET ROLE authenticated;
DO $not_admin$
BEGIN
  IF public.approve_ordinary_account_deletion_for_queue('00000000-0000-4000-8000-000000000010')
    THEN RAISE EXCEPTION 'Non-admin queued a deletion'; END IF;
END
$not_admin$;
RESET ROLE;

SELECT set_config('request.jwt.claims',
  jsonb_build_object(
    'role','authenticated','sub','00000000-0000-4000-8000-000000000001',
    'session_id','00000000-0000-4000-8000-000000000002',
    'is_anonymous',false,'aal','aal1',
    'amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',floor(extract(epoch FROM clock_timestamp()))::bigint::text))
  )::text,false);
SET ROLE authenticated;
DO $approve$
BEGIN
  IF NOT public.approve_ordinary_account_deletion_for_queue('00000000-0000-4000-8000-000000000010')
    THEN RAISE EXCEPTION 'Fresh admin could not explicitly queue an ordinary request'; END IF;
  IF public.approve_ordinary_account_deletion_for_queue('00000000-0000-4000-8000-000000000010')
    THEN RAISE EXCEPTION 'Duplicate operator approval was accepted'; END IF;
END
$approve$;
RESET ROLE;

INSERT INTO hoopcheck_deletion_private.worker_state(request_id,policy_version)
VALUES('00000000-0000-4000-8000-000000000020','hoopcheck-deletion-v1-owner-approved');
UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=true WHERE singleton;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
SET ROLE service_role;
DO $claim$
DECLARE claimed uuid;
BEGIN
  SELECT c.request_id INTO claimed FROM public.claim_account_deletion_worker() c;
  IF claimed IS DISTINCT FROM '00000000-0000-4000-8000-000000000010'::uuid
    THEN RAISE EXCEPTION 'Worker did not select only the explicitly approved ordinary request'; END IF;
  IF EXISTS(SELECT 1 FROM public.claim_account_deletion_worker())
    THEN RAISE EXCEPTION 'Worker claimed an unapproved queue row'; END IF;
END
$claim$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=false WHERE singleton;

CREATE OR REPLACE FUNCTION retirement_fixture.seed_completed(
  p_request uuid,p_owner uuid,p_freeze_age interval,p_with_shared_receipt boolean DEFAULT false
) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $seed$
DECLARE done_at timestamptz;
BEGIN
  UPDATE public.account_deletion_requests
    SET status='completed',completed_at=pg_catalog.clock_timestamp(),updated_at=pg_catalog.clock_timestamp()
    WHERE id=p_request AND user_id=p_owner;
  SELECT completed_at INTO STRICT done_at FROM public.account_deletion_requests WHERE id=p_request;
  UPDATE hoopcheck_deletion_private.worker_state
    SET next_step=13,fence=NULL,lease_until=NULL
    WHERE request_id=p_request AND approved_by IS NOT NULL
      AND approval_scope='ordinary_zero_financial';
  IF NOT FOUND THEN RAISE EXCEPTION 'Fixture request lacks operator approval'; END IF;
  INSERT INTO hoopcheck_deletion_private.worker_receipts(request_id,step_number,receipt)
  SELECT p_request,n,'step_'||n FROM generate_series(1,12) n;
  INSERT INTO hoopcheck_deletion_private.frozen_accounts(owner_id,request_id,frozen_at)
  VALUES(p_owner,p_request,pg_catalog.clock_timestamp()-p_freeze_age);
  INSERT INTO hoopcheck_deletion_private.completion_delivery(request_id,delivered_at,scrubbed_at)
  VALUES(p_request,done_at,done_at);
  INSERT INTO hoopcheck_deletion_private.zero_financial_request_admission
    VALUES(p_request,'hoopcheck-deletion-v1-owner-approved',repeat('a',64));
  INSERT INTO hoopcheck_deletion_private.ordinary_zero_arena_receipts
    VALUES(p_request,'hoopcheck-deletion-v1-owner-approved','oibsppyngtbfaitlxlvl',repeat('a',64));
  INSERT INTO hoopcheck_deletion_private.ordinary_zero_review_receipts
    VALUES(p_request,'hoopcheck-deletion-v1-owner-approved','oibsppyngtbfaitlxlvl',repeat('a',64));
  INSERT INTO hoopcheck_deletion_private.minimized_completion_receipts(completed_at,policy_version)
  VALUES(done_at,'hoopcheck-deletion-v1-owner-approved');
  DELETE FROM auth.users WHERE id=p_owner;
  IF p_with_shared_receipt THEN
    INSERT INTO hoopcheck_deletion_private.shared_group_receipts(request_id) VALUES(p_request);
  END IF;
END
$seed$;

SELECT set_config('request.jwt.claims',
  jsonb_build_object(
    'role','authenticated','sub','00000000-0000-4000-8000-000000000001',
    'session_id','00000000-0000-4000-8000-000000000002',
    'is_anonymous',false,'aal','aal1',
    'amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',floor(extract(epoch FROM clock_timestamp()))::bigint::text))
  )::text,false);

INSERT INTO public.account_deletion_requests(id,user_id,scheduled_for) VALUES
 ('00000000-0000-4000-8000-000000000030','30000000-0000-4000-8000-000000000001',now()-interval '1 minute'),
 ('00000000-0000-4000-8000-000000000040','40000000-0000-4000-8000-000000000001',now()-interval '1 minute'),
 ('00000000-0000-4000-8000-000000000060','60000000-0000-4000-8000-000000000001',now()-interval '1 minute');
SET ROLE authenticated;
DO $approve_retire$
BEGIN
  IF NOT public.approve_ordinary_account_deletion_for_queue('00000000-0000-4000-8000-000000000030')
    OR NOT public.approve_ordinary_account_deletion_for_queue('00000000-0000-4000-8000-000000000040')
    OR NOT public.approve_ordinary_account_deletion_for_queue('00000000-0000-4000-8000-000000000060')
    THEN RAISE EXCEPTION 'Test ordinary requests could not be approved'; END IF;
END
$approve_retire$;
RESET ROLE;

SELECT retirement_fixture.seed_completed(
 '00000000-0000-4000-8000-000000000030',
 '30000000-0000-4000-8000-000000000001',interval '10 minutes',false
);
SELECT retirement_fixture.seed_completed(
 '00000000-0000-4000-8000-000000000040',
 '40000000-0000-4000-8000-000000000001',interval '2 hours',true
);
SELECT retirement_fixture.seed_completed(
 '00000000-0000-4000-8000-000000000060',
 '60000000-0000-4000-8000-000000000001',interval '2 hours',false
);
INSERT INTO retirement_fixture.financial_links VALUES('60000000-0000-4000-8000-000000000001');

SET ROLE authenticated;
DO $retire_early$
BEGIN
  IF public.retire_completed_ordinary_account_deletion_request('00000000-0000-4000-8000-000000000030')
    THEN RAISE EXCEPTION 'Freeze was released before the access-token drain window'; END IF;
END
$retire_early$;
RESET ROLE;

DO $early_retirement_state$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.account_deletion_requests WHERE id='00000000-0000-4000-8000-000000000030')
    OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts WHERE request_id='00000000-0000-4000-8000-000000000030')
    THEN RAISE EXCEPTION 'Early retirement changed protected state'; END IF;
END
$early_retirement_state$;

UPDATE hoopcheck_deletion_private.frozen_accounts
  SET frozen_at=pg_catalog.clock_timestamp()-interval '2 hours'
  WHERE request_id='00000000-0000-4000-8000-000000000030';

SET ROLE authenticated;
DO $retire_eligible$
BEGIN
  IF NOT public.retire_completed_ordinary_account_deletion_request('00000000-0000-4000-8000-000000000030')
    THEN RAISE EXCEPTION 'Eligible ordinary request did not retire atomically'; END IF;
END
$retire_eligible$;
RESET ROLE;

DO $eligible_retirement_state$
BEGIN
  IF EXISTS(SELECT 1 FROM public.account_deletion_requests WHERE id='00000000-0000-4000-8000-000000000030')
    OR EXISTS(SELECT 1 FROM hoopcheck_deletion_private.worker_state WHERE request_id='00000000-0000-4000-8000-000000000030')
    OR EXISTS(SELECT 1 FROM hoopcheck_deletion_private.worker_receipts WHERE request_id='00000000-0000-4000-8000-000000000030')
    OR EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts WHERE request_id='00000000-0000-4000-8000-000000000030')
    OR EXISTS(SELECT 1 FROM hoopcheck_deletion_private.completion_delivery WHERE request_id='00000000-0000-4000-8000-000000000030')
    THEN RAISE EXCEPTION 'Eligible request retained a linked control row'; END IF;
  IF NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.minimized_completion_receipts
    WHERE policy_version='hoopcheck-deletion-v1-owner-approved')
    THEN RAISE EXCEPTION 'Unlinked minimized completion receipt was not preserved'; END IF;
END
$eligible_retirement_state$;

SET ROLE authenticated;
DO $retirement_holds$
BEGIN
  IF public.retire_completed_ordinary_account_deletion_request('00000000-0000-4000-8000-000000000040')
    THEN RAISE EXCEPTION 'Shared-group evidence did not hold retirement'; END IF;
  IF public.retire_completed_ordinary_account_deletion_request('00000000-0000-4000-8000-000000000060')
    THEN RAISE EXCEPTION 'Financially linked account did not hold retirement'; END IF;
END
$retirement_holds$;
RESET ROLE;

DO $held_retirement_state$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.shared_group_receipts WHERE request_id='00000000-0000-4000-8000-000000000040')
    OR NOT EXISTS(SELECT 1 FROM public.account_deletion_requests WHERE id='00000000-0000-4000-8000-000000000040')
    THEN RAISE EXCEPTION 'Shared-group evidence was not preserved'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.account_deletion_requests WHERE id='00000000-0000-4000-8000-000000000060')
    THEN RAISE EXCEPTION 'Financially linked request was not preserved'; END IF;
END
$held_retirement_state$;

-- The existing Step 10 verifier composes with a separate lease-bound reward
-- check. An absent schema passes; a partial schema blocks completion.
INSERT INTO auth.users(id) VALUES('70000000-0000-4000-8000-000000000001');
INSERT INTO public.account_deletion_requests(id,user_id,status,scheduled_for)
VALUES('00000000-0000-4000-8000-000000000070',
 '70000000-0000-4000-8000-000000000001','processing',now());
INSERT INTO hoopcheck_deletion_private.worker_state(
 request_id,policy_version,approved_at,approved_by,approval_scope,fence,lease_until,next_step
) VALUES(
 '00000000-0000-4000-8000-000000000070','hoopcheck-deletion-v1-owner-approved',now(),
 '00000000-0000-4000-8000-000000000001','ordinary_zero_financial',
 '00000000-0000-4000-8000-000000000071',now()+interval '5 minutes',10
);
INSERT INTO hoopcheck_deletion_private.worker_receipts(request_id,step_number,receipt)
SELECT '00000000-0000-4000-8000-000000000070',n,'step_'||n FROM generate_series(1,9) n;
INSERT INTO hoopcheck_deletion_private.frozen_accounts(owner_id,request_id)
VALUES('70000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000070');
DELETE FROM auth.users WHERE id='70000000-0000-4000-8000-000000000001';
UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=true WHERE singleton;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
SET ROLE service_role;
DO $reward_absent$
BEGIN
  IF NOT public.verify_approved_deletion_known_absence(
    '00000000-0000-4000-8000-000000000070',
    '70000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000071'
  ) THEN RAISE EXCEPTION 'Never-installed Volume 01 schema did not pass Step 10'; END IF;
END
$reward_absent$;
RESET ROLE;
CREATE SCHEMA hoopcheck_rewards;
CREATE TABLE hoopcheck_rewards.days(owner_id uuid,day date,protected boolean);
SET ROLE service_role;
DO $reward_partial$
BEGIN
  IF public.verify_approved_deletion_known_absence(
    '00000000-0000-4000-8000-000000000070',
    '70000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000071'
  ) THEN RAISE EXCEPTION 'Partial Volume 01 schema passed Step 10'; END IF;
END
$reward_partial$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=false WHERE singleton;
