-- Default-off account deletion safeguards. This migration changes no worker or
-- intake switch. Ordinary requests require a recent authenticated admin action,
-- current zero-financial proof and a recorded operator before the private queue
-- can claim them. Completed-request retirement is a separate manual admin call.
-- Financial, shared, provider, moderation and other retained evidence causes a
-- fail-closed hold. Freeze rows remain until the configured one-hour access
-- token lifetime plus a 60-second clock margin has elapsed.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path='';

DO $preflight$
BEGIN
  IF current_user IS DISTINCT FROM 'postgres'
    OR to_regclass('public.account_deletion_requests') IS NULL
    OR to_regclass('hoopcheck_deletion_private.worker_config') IS NULL
    OR to_regclass('hoopcheck_deletion_private.worker_state') IS NULL
    OR to_regclass('hoopcheck_deletion_private.worker_receipts') IS NULL
    OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
    OR to_regclass('hoopcheck_deletion_private.completion_delivery') IS NULL
    OR to_regclass('hoopcheck_deletion_private.minimized_completion_receipts') IS NULL
    OR to_regclass('hoopcheck_deletion_private.zero_financial_request_admission') IS NULL
    OR to_regclass('hoopcheck_deletion_private.zero_financial_deletion_policy') IS NULL
    OR to_regprocedure('hoopcheck_deletion_private.zero_financial_subject_clear(uuid)') IS NULL
    OR to_regclass('public.admin_roles') IS NULL
    OR to_regprocedure('hoopcheck_deletion_private.known_shared_cascade_clear(uuid)') IS NULL
    OR NOT EXISTS (SELECT 1 FROM hoopcheck_deletion_private.worker_config c WHERE c.singleton AND NOT c.worker_enabled)
    OR (to_regclass('hoopcheck_deletion_private.config') IS NOT NULL
        AND EXISTS (SELECT 1 FROM hoopcheck_deletion_private.config c WHERE c.singleton AND c.request_enabled))
  THEN
    RAISE EXCEPTION 'Deletion operator retirement prerequisites are unavailable';
  END IF;
END
$preflight$;

-- Exact 30-edge catalog guard. It is read-only and is checked again before
-- either queue approval or retirement. New or changed references stop both.
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.completion_retirement_production_inventory_matches()
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $function$
  WITH expected_names(child_name,parent_schema,parent_name,parent_key,delete_action) AS (
    SELECT n,'public','account_deletion_requests','id','r'::"char"
    FROM pg_catalog.unnest(ARRAY[
      'apple_revocation_receipts',
      'arena_erasure_approvals','arena_erasure_receipts',
      'arena_venue_erasure_approvals','arena_venue_erasure_receipts',
      'completion_delivery','export_cleanup_approvals','export_cleanup_receipts',
      'feed_comment_approvals','feed_comment_receipts',
      'frozen_accounts','owner_residual_approvals','owner_residual_receipts',
      'private_rows_approvals','private_rows_receipts',
      'reel_erasure_approvals','reel_erasure_receipts',
      'review_cleanup_approvals','review_retention_approvals','review_retention_receipts',
      'shared_group_receipts','shared_group_scope_approvals','storage_cleanup_approvals','worker_state'
    ]) AS n
    UNION ALL VALUES
      ('shared_group_elections','hoopcheck_deletion_private','shared_group_scope_approvals','request_id','r'::"char"),
      ('worker_receipts','hoopcheck_deletion_private','worker_state','request_id','r'::"char"),
      ('dm_media_cleanup_paths','hoopcheck_deletion_private','worker_state','request_id','r'::"char"),
      ('ordinary_zero_arena_receipts','public','account_deletion_requests','id','c'::"char"),
      ('ordinary_zero_review_receipts','public','account_deletion_requests','id','c'::"char"),
      ('zero_financial_request_admission','public','account_deletion_requests','id','c'::"char")
  ), expected(child_schema, child_name, child_keys, parent_schema, parent_name, parent_keys,
             update_action, delete_action, validated, is_deferrable, init_deferred) AS (
    SELECT 'hoopcheck_deletion_private'::text, child_name,
      ARRAY['request_id']::name[], parent_schema, parent_name, ARRAY[parent_key]::name[],
      'a'::"char",delete_action,true,false,false
    FROM expected_names
  ), boundary(schema_name,table_name) AS (
    SELECT 'public','account_deletion_requests'
    UNION
    SELECT child_schema,child_name FROM expected
  ), actual AS (
    SELECT cn.nspname::text, c.relname::text,
      ARRAY(SELECT a.attname FROM pg_catalog.unnest(k.conkey) WITH ORDINALITY AS x(attnum,pos)
        JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum=x.attnum ORDER BY x.pos),
      pn.nspname::text, p.relname::text,
      ARRAY(SELECT a.attname FROM pg_catalog.unnest(k.confkey) WITH ORDINALITY AS x(attnum,pos)
        JOIN pg_catalog.pg_attribute a ON a.attrelid=p.oid AND a.attnum=x.attnum ORDER BY x.pos),
      k.confupdtype,k.confdeltype,k.convalidated,k.condeferrable,k.condeferred
    FROM pg_catalog.pg_constraint k
    JOIN pg_catalog.pg_class c ON c.oid=k.conrelid
    JOIN pg_catalog.pg_namespace cn ON cn.oid=c.relnamespace
    JOIN pg_catalog.pg_class p ON p.oid=k.confrelid
    JOIN pg_catalog.pg_namespace pn ON pn.oid=p.relnamespace
    JOIN boundary b ON b.schema_name=pn.nspname::text AND b.table_name=p.relname::text
    WHERE k.contype='f'
  )
  SELECT NOT EXISTS (SELECT * FROM actual EXCEPT ALL SELECT * FROM expected)
     AND NOT EXISTS (SELECT * FROM expected EXCEPT ALL SELECT * FROM actual);
$function$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.completion_retirement_production_inventory_matches()
  FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE hoopcheck_deletion_private.worker_state
  ADD COLUMN IF NOT EXISTS approved_by uuid,
  ADD COLUMN IF NOT EXISTS approval_scope text;
DO $approval_constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid='hoopcheck_deletion_private.worker_state'::regclass
      AND conname='worker_state_operator_approval_scope_check'
  ) THEN
    ALTER TABLE hoopcheck_deletion_private.worker_state
      ADD CONSTRAINT worker_state_operator_approval_scope_check
      CHECK ((approved_by IS NULL AND approval_scope IS NULL)
          OR (approved_by IS NOT NULL AND approval_scope='ordinary_zero_financial'));
  END IF;
END
$approval_constraint$;

-- Operator actions require an active authenticated session, fresh sign-in,
-- current admin role and AAL2 where that operator has verified MFA.
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.current_deletion_operator()
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $operator$
DECLARE
  actor uuid := auth.uid();
  claims jsonb := auth.jwt();
  session_text text;
  now_epoch numeric := extract(epoch FROM pg_catalog.clock_timestamp());
BEGIN
  IF actor IS NULL OR claims->>'sub' IS DISTINCT FROM actor::text
    OR claims->>'role' IS DISTINCT FROM 'authenticated'
    OR coalesce(claims->>'is_anonymous','false') IS DISTINCT FROM 'false'
    OR claims ? 'client_id'
    OR coalesce(claims->>'session_id','') !~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
    OR jsonb_typeof(claims->'amr') IS DISTINCT FROM 'array'
    OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(claims->'amr') e
      WHERE e->>'method' IN ('password','oauth')
        AND CASE WHEN coalesce(e->>'timestamp','') ~ '^[0-9]{1,12}$'
          THEN (e->>'timestamp')::numeric BETWEEN now_epoch-300 AND now_epoch+5
          ELSE false END
    )
    OR NOT EXISTS (
      SELECT 1 FROM public.admin_roles ar
      WHERE ar.user_id=actor AND trim(lower(ar.role))='admin'
    )
  THEN RETURN NULL; END IF;

  IF EXISTS (
    SELECT 1 FROM auth.mfa_factors f
    WHERE f.user_id=actor AND f.status::text='verified'
  ) AND claims->>'aal' IS DISTINCT FROM 'aal2'
  THEN RETURN NULL; END IF;

  session_text := claims->>'session_id';
  IF NOT EXISTS (
    SELECT 1 FROM auth.sessions s
    JOIN auth.users u ON u.id=s.user_id
    WHERE s.id=session_text::uuid AND s.user_id=actor
      AND (s.not_after IS NULL OR s.not_after>pg_catalog.clock_timestamp())
      AND u.role='authenticated'
      AND (u.banned_until IS NULL OR u.banned_until<=pg_catalog.clock_timestamp())
  ) THEN RETURN NULL; END IF;

  RETURN actor;
END
$operator$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.current_deletion_operator()
  FROM PUBLIC,anon,authenticated,service_role;

-- This single explicit operator action is the only ordinary-request queue
-- entry. It does not turn on intake, the worker or a scheduler.
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.approve_ordinary_account_deletion(p_request uuid)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $approve$
DECLARE
  actor uuid;
  owner_id uuid;
  status_value text;
  scheduled_at timestamptz;
  existing_step integer;
  existing_fence uuid;
  existing_lease timestamptz;
  existing_approver uuid;
  existing_scope text;
BEGIN
  actor := hoopcheck_deletion_private.current_deletion_operator();
  IF actor IS NULL OR p_request IS NULL THEN RETURN false; END IF;

  SELECT r.user_id INTO owner_id
  FROM public.account_deletion_requests r WHERE r.id=p_request;
  IF NOT FOUND OR owner_id IS NULL THEN RETURN false; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text,17001));

  SELECT r.status,r.scheduled_for
    INTO status_value,scheduled_at
  FROM public.account_deletion_requests r
  WHERE r.id=p_request AND r.user_id=owner_id
  FOR UPDATE;
  IF NOT FOUND OR status_value IS DISTINCT FROM 'pending'
    OR scheduled_at IS NULL OR scheduled_at>pg_catalog.clock_timestamp()
  THEN RETURN false; END IF;
  IF NOT coalesce(hoopcheck_deletion_private.completion_retirement_production_inventory_matches(),false)
    OR NOT EXISTS (
      SELECT 1 FROM hoopcheck_deletion_private.worker_config c
      WHERE c.singleton AND c.policy_version='hoopcheck-deletion-v1-owner-approved'
    )
    OR NOT coalesce(hoopcheck_deletion_private.zero_financial_subject_clear(owner_id),false)
  THEN RETURN false; END IF;

  SELECT w.next_step,w.fence,w.lease_until,w.approved_by,w.approval_scope
    INTO existing_step,existing_fence,existing_lease,existing_approver,existing_scope
  FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=p_request FOR UPDATE;
  IF FOUND THEN
    IF existing_step IS DISTINCT FROM 1 OR existing_fence IS NOT NULL OR existing_lease IS NOT NULL
      OR existing_approver IS NOT NULL OR existing_scope IS NOT NULL
      OR EXISTS (SELECT 1 FROM hoopcheck_deletion_private.worker_receipts v WHERE v.request_id=p_request)
    THEN RETURN false; END IF;
    UPDATE hoopcheck_deletion_private.worker_state w
      SET policy_version='hoopcheck-deletion-v1-owner-approved',
          approved_at=pg_catalog.clock_timestamp(),approved_by=actor,
          approval_scope='ordinary_zero_financial',retry_after=pg_catalog.clock_timestamp(),
          failure_code=NULL
      WHERE w.request_id=p_request;
  ELSE
    INSERT INTO hoopcheck_deletion_private.worker_state
      (request_id,policy_version,approved_at,approved_by,approval_scope)
    VALUES (p_request,'hoopcheck-deletion-v1-owner-approved',
      pg_catalog.clock_timestamp(),actor,'ordinary_zero_financial');
  END IF;
  RETURN true;
EXCEPTION WHEN lock_not_available THEN
  RETURN false;
END
$approve$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.approve_ordinary_account_deletion(uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.approve_ordinary_account_deletion(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.approve_ordinary_account_deletion_for_queue(p_request uuid)
RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $wrapper$ SELECT hoopcheck_deletion_private.approve_ordinary_account_deletion(p_request) $wrapper$;
REVOKE ALL ON FUNCTION public.approve_ordinary_account_deletion_for_queue(uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.approve_ordinary_account_deletion_for_queue(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.claim_account_deletion_worker()
RETURNS TABLE(request_id uuid,owner_id uuid,fence uuid,policy_version text,completed text[])
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $claim$
DECLARE rid uuid; owner uuid; f uuid; version text; pos integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM hoopcheck_deletion_private.worker_config c
    WHERE c.singleton AND c.worker_enabled AND c.policy_version IS NOT NULL
  ) THEN RETURN; END IF;
  SELECT r.id,r.user_id,w.policy_version,w.next_step
    INTO rid,owner,version,pos
  FROM public.account_deletion_requests r
  JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
  JOIN hoopcheck_deletion_private.worker_config c
    ON c.singleton AND c.worker_enabled AND c.policy_version=w.policy_version
  WHERE r.status IN ('pending','processing','failed')
    AND r.scheduled_for<=pg_catalog.clock_timestamp()
    AND w.retry_after<=pg_catalog.clock_timestamp()
    AND (w.lease_until IS NULL OR w.lease_until<=pg_catalog.clock_timestamp())
    AND w.approved_by IS NOT NULL
    AND w.approval_scope='ordinary_zero_financial'
    AND w.approved_at<=pg_catalog.clock_timestamp()
  ORDER BY r.scheduled_for,r.id
  LIMIT 1 FOR UPDATE OF r,w SKIP LOCKED;
  IF NOT FOUND THEN RETURN; END IF;
  IF (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts v WHERE v.request_id=rid)<>pos-1
    OR EXISTS (SELECT 1 FROM hoopcheck_deletion_private.worker_receipts v WHERE v.request_id=rid AND v.step_number>=pos)
  THEN RAISE EXCEPTION 'Deletion checkpoint sequence invalid'; END IF;
  f:=gen_random_uuid();
  UPDATE hoopcheck_deletion_private.worker_state w
    SET fence=f,lease_until=pg_catalog.clock_timestamp()+interval '5 minutes',failure_code=NULL
    WHERE w.request_id=rid;
  UPDATE public.account_deletion_requests r
    SET status='processing',updated_at=pg_catalog.clock_timestamp() WHERE r.id=rid;
  RETURN QUERY SELECT rid,owner,f,version,
    coalesce((SELECT array_agg((hoopcheck_deletion_private.step_names())[v.step_number] ORDER BY v.step_number)
      FROM hoopcheck_deletion_private.worker_receipts v WHERE v.request_id=rid),ARRAY[]::text[]);
END
$claim$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.claim_account_deletion_worker()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.claim_account_deletion_worker() TO service_role;

CREATE OR REPLACE FUNCTION public.claim_account_deletion_worker()
RETURNS TABLE(request_id uuid,owner_id uuid,fence uuid,policy_version text,completed text[])
LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $wrapper$ SELECT * FROM hoopcheck_deletion_private.claim_account_deletion_worker() $wrapper$;
REVOKE ALL ON FUNCTION public.claim_account_deletion_worker()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_account_deletion_worker() TO service_role;

CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.assert_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=''
AS $assert$
SELECT EXISTS(
  SELECT 1 FROM hoopcheck_deletion_private.worker_state w
  JOIN public.account_deletion_requests r ON r.id=w.request_id
  JOIN hoopcheck_deletion_private.worker_config c
    ON c.singleton AND c.worker_enabled AND c.policy_version=w.policy_version
  WHERE w.request_id=p_request AND r.user_id=p_owner AND r.status='processing'
    AND w.fence=p_fence AND w.lease_until>pg_catalog.clock_timestamp()
    AND w.approved_by IS NOT NULL AND w.approval_scope='ordinary_zero_financial'
    AND w.approved_at<=pg_catalog.clock_timestamp()
    AND (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts v WHERE v.request_id=w.request_id)=w.next_step-1
    AND NOT EXISTS (SELECT 1 FROM hoopcheck_deletion_private.worker_receipts v
      WHERE v.request_id=w.request_id AND v.step_number>=w.next_step)
)
$assert$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.assert_account_deletion_worker(uuid,uuid,uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.assert_account_deletion_worker(uuid,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.assert_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid)
RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $wrapper$ SELECT hoopcheck_deletion_private.assert_account_deletion_worker(p_request,p_owner,p_fence) $wrapper$;
REVOKE ALL ON FUNCTION public.assert_account_deletion_worker(uuid,uuid,uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.assert_account_deletion_worker(uuid,uuid,uuid) TO service_role;

-- Manual retirement only. The request, worker, delivery and freeze rows are
-- removed together after the one-hour token TTL plus clock margin. All
-- financial and shared references, provider receipts and legal/retention
-- dispositions remain untouched and make a request ineligible.
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.retire_completed_ordinary_account_deletion(p_request uuid)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $retire$
DECLARE
  actor uuid;
  owner_id uuid;
  request_status text;
  completed_at_value timestamptz;
  version text;
  freeze_at timestamptz;
  coverage_sha text;
  relation_name text;
  protected_relations text[] := ARRAY[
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
  ];
  deleted_count integer;
  relation_has_rows boolean;
BEGIN
  actor := hoopcheck_deletion_private.current_deletion_operator();
  IF actor IS NULL OR p_request IS NULL THEN RETURN false; END IF;

  SELECT r.user_id INTO owner_id
  FROM public.account_deletion_requests r WHERE r.id=p_request;
  IF NOT FOUND OR owner_id IS NULL THEN RETURN false; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text,17001));

  SELECT r.status,r.completed_at,w.policy_version,f.frozen_at
    INTO request_status,completed_at_value,version,freeze_at
  FROM public.account_deletion_requests r
  JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
  JOIN hoopcheck_deletion_private.frozen_accounts f ON f.request_id=r.id AND f.owner_id=r.user_id
  WHERE r.id=p_request AND r.user_id=owner_id
  FOR UPDATE OF r,w,f;
  IF NOT FOUND OR request_status IS DISTINCT FROM 'completed'
    OR completed_at_value IS NULL OR NOT pg_catalog.isfinite(completed_at_value)
    OR version IS DISTINCT FROM 'hoopcheck-deletion-v1-owner-approved'
    OR freeze_at IS NULL OR NOT pg_catalog.isfinite(freeze_at)
    OR freeze_at>completed_at_value
    OR pg_catalog.clock_timestamp()<freeze_at+interval '3660 seconds'
  THEN RETURN false; END IF;

  IF NOT coalesce(hoopcheck_deletion_private.completion_retirement_production_inventory_matches(),false)
    OR NOT EXISTS (
      SELECT 1 FROM hoopcheck_deletion_private.worker_state w
      WHERE w.request_id=p_request AND w.next_step=13
        AND w.fence IS NULL AND w.lease_until IS NULL
        AND w.approved_by IS NOT NULL
        AND w.approval_scope='ordinary_zero_financial'
        AND w.approved_at<=completed_at_value
    )
    OR (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts v
        WHERE v.request_id=p_request AND v.step_number BETWEEN 1 AND 12)<>12
    OR EXISTS (SELECT 1 FROM hoopcheck_deletion_private.worker_receipts v
        WHERE v.request_id=p_request AND (v.step_number<1 OR v.step_number>12))
    OR NOT EXISTS (
      SELECT 1 FROM hoopcheck_deletion_private.completion_delivery d
      WHERE d.request_id=p_request AND d.envelope IS NULL AND d.provider_id IS NULL
        AND d.first_attempt_at IS NULL AND d.delivered_at IS NOT NULL
        AND d.scrubbed_at>=d.delivered_at
    )
    OR (SELECT count(*) FROM hoopcheck_deletion_private.minimized_completion_receipts m
        WHERE m.completed_at=completed_at_value AND m.policy_version=version)<>1
    OR NOT EXISTS (
      SELECT 1 FROM hoopcheck_deletion_private.zero_financial_deletion_policy p
      WHERE p.singleton AND p.enabled AND p.producer_coverage_sha256 IS NOT NULL
    )
  THEN RETURN false; END IF;

  SELECT p.producer_coverage_sha256 INTO coverage_sha
  FROM hoopcheck_deletion_private.zero_financial_deletion_policy p
  WHERE p.singleton AND p.enabled FOR SHARE NOWAIT;
  IF coverage_sha IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM hoopcheck_deletion_private.zero_financial_request_admission a
      WHERE a.request_id=p_request AND a.policy_version=version
        AND a.producer_coverage_sha256=coverage_sha
    )
    OR NOT coalesce(hoopcheck_deletion_private.zero_financial_subject_clear(owner_id),false)
    OR NOT coalesce(hoopcheck_deletion_private.known_shared_cascade_clear(owner_id),false)
    OR EXISTS (SELECT 1 FROM auth.users u WHERE u.id=owner_id)
    OR EXISTS (SELECT 1 FROM auth.sessions s WHERE s.user_id=owner_id)
    OR EXISTS (SELECT 1 FROM auth.refresh_tokens t WHERE t.user_id=owner_id::text)
    OR EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id=owner_id)
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=owner_id)
    OR EXISTS (SELECT 1 FROM hoopcheck_deletion_private.dm_media_cleanup_paths d
      WHERE d.request_id=p_request OR d.owner_id=owner_id)
  THEN RETURN false; END IF;

  IF EXISTS (
    SELECT 1 FROM hoopcheck_deletion_private.ordinary_zero_arena_receipts a
    WHERE a.request_id=p_request AND
      (a.policy_version IS DISTINCT FROM version
       OR a.producer_coverage_sha256 IS DISTINCT FROM coverage_sha
       OR a.project_ref NOT IN ('ucbdceaieyenljcwlhnj','oibsppyngtbfaitlxlvl'))
  ) OR EXISTS (
    SELECT 1 FROM hoopcheck_deletion_private.ordinary_zero_review_receipts r
    WHERE r.request_id=p_request AND
      (r.policy_version IS DISTINCT FROM version
       OR r.producer_coverage_sha256 IS DISTINCT FROM coverage_sha
       OR r.project_ref NOT IN ('ucbdceaieyenljcwlhnj','oibsppyngtbfaitlxlvl'))
  ) THEN RETURN false; END IF;

  FOREACH relation_name IN ARRAY protected_relations LOOP
    EXECUTE pg_catalog.format(
      'SELECT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.%I WHERE request_id=$1)',
      relation_name
    ) INTO STRICT relation_has_rows USING p_request;
    IF relation_has_rows THEN RETURN false; END IF;
  END LOOP;

  -- Lock the rows that will be retired. Shared/provider/legal evidence is
  -- never deleted by this operation. Any unknown FK edge already failed above.
  PERFORM 1 FROM hoopcheck_deletion_private.worker_receipts v
    WHERE v.request_id=p_request FOR UPDATE;
  PERFORM 1 FROM hoopcheck_deletion_private.completion_delivery d
    WHERE d.request_id=p_request FOR UPDATE;

  DELETE FROM hoopcheck_deletion_private.worker_receipts v WHERE v.request_id=p_request;
  DELETE FROM hoopcheck_deletion_private.completion_delivery d WHERE d.request_id=p_request;
  DELETE FROM hoopcheck_deletion_private.frozen_accounts f
    WHERE f.request_id=p_request AND f.owner_id=owner_id;
  DELETE FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=p_request;
  DELETE FROM public.account_deletion_requests r WHERE r.id=p_request AND r.user_id=owner_id;
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  IF deleted_count<>1 THEN
    RAISE EXCEPTION 'Ordinary account deletion retirement lost its locked request'
      USING ERRCODE='40001';
  END IF;
  RETURN true;
EXCEPTION WHEN lock_not_available THEN
  RETURN false;
END
$retire$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.retire_completed_ordinary_account_deletion(uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.retire_completed_ordinary_account_deletion(uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.retire_completed_ordinary_account_deletion_request(p_request uuid)
RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $wrapper$ SELECT hoopcheck_deletion_private.retire_completed_ordinary_account_deletion(p_request) $wrapper$;
REVOKE ALL ON FUNCTION public.retire_completed_ordinary_account_deletion_request(uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.retire_completed_ordinary_account_deletion_request(uuid)
  TO authenticated;

-- Assert the migration's expected relationship boundary before commit. Runtime
-- operations recheck this predicate immediately before any state change.
DO $catalog_check$
BEGIN
  IF NOT hoopcheck_deletion_private.completion_retirement_production_inventory_matches()
  THEN RAISE EXCEPTION 'Account deletion retirement catalog differs from the reviewed 30-edge inventory'; END IF;
END
$catalog_check$;
COMMIT;
