-- This is a disconnected review candidate, NOT an install command.
BEGIN;
SET LOCAL search_path='';
DO $guard$ BEGIN
  IF current_user <> 'postgres'
     OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) <> '7720368535670470033'
     OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.config WHERE singleton AND NOT request_enabled)
     OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config
                   WHERE singleton AND NOT worker_enabled AND policy_version='hoopcheck-deletion-v1-owner-approved')
     OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
     OR EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_test_qualification_permit
               WHERE closed_at IS NULL AND expires_at>clock_timestamp())
  THEN RAISE EXCEPTION 'Exact Test scope held'; END IF;
END $guard$;
CREATE TABLE hoopcheck_deletion_private.signed_queue_qualification_permit(
  run_id text PRIMARY KEY CHECK(run_id ~ '^[1-9][0-9]{5,}$'),
  sha text NOT NULL CHECK(sha ~ '^[a-f0-9]{40}$'),
  browser_origin text NOT NULL CHECK(browser_origin ~ '^https://[a-z0-9-]+\.vercel\.app$'),
  fixture_id uuid NOT NULL UNIQUE,
  owner_id uuid NOT NULL UNIQUE,
  request_id uuid NOT NULL UNIQUE,
  operator_id uuid NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_utc timestamptz NOT NULL,
  claimed_at timestamptz,
  claimed_session_id uuid,
  finished_at timestamptz,
  approval_attempted_at timestamptz,
  approval_succeeded_at timestamptz,
  state text NOT NULL DEFAULT 'armed' CHECK(state IN ('armed','running','held','cleaned')),
  CHECK(approval_attempted_at IS NULL OR (claimed_at IS NOT NULL AND claimed_session_id IS NOT NULL)),
  CHECK(approval_succeeded_at IS NULL OR approval_attempted_at IS NOT NULL),
  CHECK(expires_utc>issued_at AND expires_utc<=issued_at+interval '5 minutes'),
  CHECK(fixture_id<>owner_id AND fixture_id<>request_id AND fixture_id<>operator_id
     AND owner_id<>request_id AND owner_id<>operator_id AND request_id<>operator_id),
  CHECK((state='armed' AND claimed_at IS NULL AND claimed_session_id IS NULL AND finished_at IS NULL)
     OR (state IN ('running','held') AND claimed_at IS NOT NULL AND claimed_session_id IS NOT NULL AND finished_at IS NULL)
     OR (state='cleaned' AND claimed_at IS NOT NULL AND claimed_session_id IS NOT NULL AND finished_at IS NOT NULL))
);
-- A held or indeterminate attempt blocks arming any new permit until independent
-- exact recovery. No public or service-role API can arm, claim, or read it.
CREATE UNIQUE INDEX signed_queue_single_active ON hoopcheck_deletion_private.signed_queue_qualification_permit((true))
 WHERE state IN ('armed','running','held');
ALTER TABLE hoopcheck_deletion_private.signed_queue_qualification_permit ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.signed_queue_qualification_permit FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.signed_queue_qualification_permit FROM PUBLIC,anon,authenticated,service_role;

-- The temporary admin row exists only inside this one signed RPC statement.
-- No caller can choose a different request, identity, role or SQL operation.
CREATE FUNCTION hoopcheck_deletion_private.approve_signed_queue_qualification(p_request uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $signed$
DECLARE
  actor uuid := auth.uid();
  claims jsonb := auth.jwt();
  p hoopcheck_deletion_private.signed_queue_qualification_permit%ROWTYPE;
  session_id uuid;
  role_xid text;
  affected integer;
  approved boolean;
  now_epoch numeric := extract(epoch FROM clock_timestamp());
BEGIN
  IF current_user <> 'postgres'
     OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) <> '7720368535670470033'
     OR actor IS NULL OR p_request IS NULL
     OR claims->>'sub' IS DISTINCT FROM actor::text
     OR claims->>'role' IS DISTINCT FROM 'authenticated'
     OR claims->>'iss' IS DISTINCT FROM 'https://oibsppyngtbfaitlxlvl.supabase.co/auth/v1'
     OR coalesce(claims->>'is_anonymous','false') <> 'false' OR claims ? 'client_id'
     OR coalesce(claims->>'session_id','') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
     OR jsonb_typeof(claims->'amr') IS DISTINCT FROM 'array'
  THEN RETURN false; END IF;
  IF NOT EXISTS (
    SELECT FROM jsonb_array_elements(claims->'amr') e
    WHERE e->>'method' IN ('password','oauth')
      AND CASE WHEN coalesce(e->>'timestamp','') ~ '^[0-9]{1,12}$'
        THEN (e->>'timestamp')::numeric BETWEEN now_epoch-300 AND now_epoch+5 ELSE false END
  ) THEN RETURN false; END IF;
  session_id := (claims->>'session_id')::uuid;
  IF EXISTS(SELECT FROM auth.mfa_factors f WHERE f.user_id=actor AND f.status::text='verified')
     AND claims->>'aal' IS DISTINCT FROM 'aal2'
  THEN RETURN false; END IF;
  IF NOT EXISTS(SELECT FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id
    WHERE s.id=session_id AND s.user_id=actor AND u.role='authenticated'
      AND u.deleted_at IS NULL AND (s.not_after IS NULL OR s.not_after>clock_timestamp())
      AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp()))
  THEN RETURN false; END IF;

  SELECT * INTO p FROM hoopcheck_deletion_private.signed_queue_qualification_permit
    WHERE request_id=p_request AND operator_id=actor AND claimed_session_id=session_id
      AND state='running' AND approval_attempted_at IS NULL
      AND expires_utc>clock_timestamp() AND expires_utc<=clock_timestamp()+interval '5 minutes'
    FOR UPDATE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.config WHERE singleton AND NOT request_enabled)
     OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled
       AND policy_version='hoopcheck-deletion-v1-owner-approved')
     OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
     OR EXISTS(SELECT FROM hoopcheck_deletion_private.ordinary_test_qualification_permit
       WHERE closed_at IS NULL AND expires_at>clock_timestamp())
     OR EXISTS(SELECT FROM hoopcheck_app_review_private.lease_keys WHERE revoked_at IS NULL)
     OR EXISTS(SELECT FROM hoopcheck_app_review_qualification.permit WHERE expires_at>clock_timestamp() AND restored_at IS NULL)
     OR EXISTS(SELECT FROM hoopcheck_v10_qualification_private.permit WHERE expires_at>clock_timestamp() AND finished_at IS NULL)
     OR EXISTS(SELECT FROM hoopcheck_group_signed_fixture.permit WHERE expires_at>clock_timestamp() AND finished_at IS NULL)
     OR EXISTS(SELECT FROM hoopcheck_notification_qualification_private.permit WHERE expires_at>clock_timestamp() AND NOT proof_complete)
     OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE expires_at>clock_timestamp())
     OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit WHERE expires_at>clock_timestamp())
     OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_mux_launch_permit WHERE expires_at>clock_timestamp() AND spent_at IS NULL)
     OR EXISTS(SELECT FROM hoopcheck_story_inspection.mux_test_permits WHERE expires_at>clock_timestamp() AND stopped_at IS NULL)
     OR EXISTS(SELECT FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND datname=current_database()
       AND backend_type='client backend' AND xact_start IS NOT NULL)
  THEN RETURN false; END IF;

  LOCK TABLE public.admin_roles IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  -- Prevent role triggers, rules or incoming references from producing side effects.
  IF EXISTS(SELECT FROM public.admin_roles)
     OR EXISTS(SELECT FROM pg_catalog.pg_trigger WHERE tgrelid='public.admin_roles'::regclass
       AND NOT tgisinternal AND tgenabled<>'D')
     OR EXISTS(SELECT FROM pg_catalog.pg_rewrite WHERE ev_class='public.admin_roles'::regclass)
     OR EXISTS(SELECT FROM pg_catalog.pg_constraint WHERE contype='f' AND confrelid='public.admin_roles'::regclass)
  THEN RETURN false; END IF;

  LOCK TABLE public.profiles IN SHARE MODE NOWAIT;
  PERFORM 1 FROM public.account_deletion_requests r
    WHERE r.id=p.request_id AND r.user_id=p.owner_id AND r.status='pending'
      AND r.scheduled_for<=clock_timestamp() FOR UPDATE NOWAIT;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM auth.users u WHERE u.id=p.owner_id
    AND u.email='ordinary-queue+'||p.fixture_id::text||'@example.invalid'
    AND u.raw_app_meta_data->>'hc_ordinary_queue_fixture'=p.fixture_id::text
    AND u.raw_app_meta_data->>'hc_ordinary_queue_run'=p.run_id
    AND u.raw_app_meta_data->>'hc_ordinary_queue_sha'=p.sha
    AND u.role='authenticated' FOR SHARE NOWAIT;
  IF NOT FOUND OR EXISTS(SELECT FROM public.profiles WHERE id=p.owner_id)
     OR EXISTS(SELECT FROM auth.sessions WHERE user_id=p.owner_id)
     OR NOT coalesce(hoopcheck_deletion_private.zero_financial_subject_clear(p.owner_id),false)
     OR NOT coalesce(hoopcheck_deletion_private.known_shared_cascade_clear(p.owner_id),false)
     OR NOT coalesce(hoopcheck_deletion_private.volume01_reward_owner_rows_absent(p.owner_id),false)
  THEN RETURN false; END IF;

  UPDATE hoopcheck_deletion_private.signed_queue_qualification_permit
    SET approval_attempted_at=clock_timestamp() WHERE run_id=p.run_id;
  INSERT INTO public.admin_roles(user_id,role) VALUES(actor,'admin') RETURNING xmin::text INTO role_xid;
  -- Reuse the existing approval with the original signed JWT and all safeguards.
  approved := hoopcheck_deletion_private.approve_ordinary_account_deletion(p_request);
  DELETE FROM public.admin_roles WHERE user_id=actor AND role='admin' AND xmin::text=role_xid;
  GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected<>1 OR EXISTS(SELECT FROM public.admin_roles WHERE user_id=actor)
  THEN RAISE EXCEPTION 'Temporary role removal held'; END IF;
  IF p.expires_utc<=clock_timestamp() THEN
    RAISE EXCEPTION 'Signed approval expired';
  END IF;
  IF approved IS TRUE THEN
    UPDATE hoopcheck_deletion_private.signed_queue_qualification_permit
      SET approval_succeeded_at=clock_timestamp() WHERE run_id=p.run_id;
  END IF;
  RETURN approved IS TRUE;
EXCEPTION WHEN lock_not_available THEN
  -- The exception block rolls back every change in this function.
  RETURN false;
END $signed$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.approve_signed_queue_qualification(uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.approve_signed_queue_qualification(uuid) TO authenticated;
CREATE FUNCTION public.approve_signed_queue_qualification(p_request uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $wrapper$ SELECT hoopcheck_deletion_private.approve_signed_queue_qualification(p_request) $wrapper$;
REVOKE ALL ON FUNCTION public.approve_signed_queue_qualification(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.approve_signed_queue_qualification(uuid) TO authenticated;

-- The GoTrue admin delete occurs on a separate connection. Recheck the exact
-- synthetic specimen in the DELETE transaction itself, while the parent row
-- is locked. Ordinary users are unaffected.
CREATE FUNCTION hoopcheck_deletion_private.guard_signed_queue_auth_delete()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $guard$
DECLARE
  permit hoopcheck_deletion_private.signed_queue_qualification_permit%ROWTYPE;
  edge record;
  linked boolean;
BEGIN
  SELECT * INTO permit FROM hoopcheck_deletion_private.signed_queue_qualification_permit
    WHERE owner_id=OLD.id FOR SHARE NOWAIT;
  IF NOT FOUND AND NOT coalesce(OLD.raw_app_meta_data ? 'hc_ordinary_queue_fixture',false)
  THEN RETURN OLD; END IF;
  IF permit.owner_id IS NULL OR permit.state IS DISTINCT FROM 'running'
     OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7720368535670470033'
     OR OLD.email IS DISTINCT FROM 'ordinary-queue+'||permit.fixture_id::text||'@example.invalid'
     OR OLD.raw_app_meta_data->>'hc_ordinary_queue_fixture' IS DISTINCT FROM permit.fixture_id::text
     OR OLD.raw_app_meta_data->>'hc_ordinary_queue_run' IS DISTINCT FROM permit.run_id
     OR OLD.raw_app_meta_data->>'hc_ordinary_queue_sha' IS DISTINCT FROM permit.sha
     OR EXISTS(SELECT FROM auth.sessions WHERE user_id=OLD.id)
     OR EXISTS(SELECT FROM public.admin_roles WHERE user_id=OLD.id)
  THEN RAISE EXCEPTION 'Synthetic Auth deletion held' USING ERRCODE='42501'; END IF;

  -- Auth-only synthetic identity. This Test project has no signup profile
  -- trigger, but fail closed if a profile appears for any reason.
  LOCK TABLE public.profiles IN SHARE MODE NOWAIT;
  IF EXISTS(SELECT FROM public.profiles WHERE id=OLD.id)
     OR NOT coalesce(hoopcheck_deletion_private.zero_financial_subject_clear(OLD.id),false)
     OR NOT coalesce(hoopcheck_deletion_private.known_shared_cascade_clear(OLD.id),false)
     OR NOT coalesce(hoopcheck_deletion_private.volume01_reward_owner_rows_absent(OLD.id),false)
  THEN RAISE EXCEPTION 'Synthetic Auth records retained' USING ERRCODE='42501'; END IF;

  -- The parent DELETE already locks auth.users. Reject every referencing row
  -- except the one email identity created by GoTrue. Unknown rows hold.
  FOR edge IN
    SELECT k.conrelid AS child, k.confdeltype,
      array_agg(ca.attname::text ORDER BY i) AS child_cols,
      array_agg(pa.attname::text ORDER BY i) AS parent_cols,
      string_agg(format('c.%I = p.%I',ca.attname,pa.attname),' AND ' ORDER BY i) AS join_sql
    FROM pg_catalog.pg_constraint k
    CROSS JOIN LATERAL generate_subscripts(k.conkey,1) AS i
    JOIN pg_catalog.pg_attribute ca ON ca.attrelid=k.conrelid AND ca.attnum=k.conkey[i]
    JOIN pg_catalog.pg_attribute pa ON pa.attrelid=k.confrelid AND pa.attnum=k.confkey[i]
    WHERE k.contype='f' AND k.confrelid='auth.users'::regclass
    GROUP BY k.oid,k.conrelid,k.confdeltype
  LOOP
    IF edge.child='auth.identities'::regclass AND edge.confdeltype='c'
       AND edge.child_cols=ARRAY['user_id']::text[] AND edge.parent_cols=ARRAY['id']::text[]
    THEN
      IF EXISTS(SELECT FROM pg_catalog.pg_constraint
                WHERE contype='f' AND confrelid='auth.identities'::regclass)
      THEN RAISE EXCEPTION 'Identity cascade shape held' USING ERRCODE='42501'; END IF;
      PERFORM 1 FROM auth.identities WHERE user_id=OLD.id FOR UPDATE NOWAIT;
      IF (SELECT count(*) FROM auth.identities WHERE user_id=OLD.id)>1
         OR EXISTS(SELECT FROM auth.identities WHERE user_id=OLD.id AND provider IS DISTINCT FROM 'email')
      THEN RAISE EXCEPTION 'Identity scope held' USING ERRCODE='42501'; END IF;
      CONTINUE;
    END IF;
    EXECUTE format('SELECT EXISTS(SELECT FROM %s c JOIN auth.users p ON %s WHERE p.id=$1)',
      edge.child::regclass,edge.join_sql) INTO linked USING OLD.id;
    IF linked THEN RAISE EXCEPTION 'Synthetic Auth has retained references' USING ERRCODE='42501'; END IF;
  END LOOP;
  RETURN OLD;
END $guard$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.guard_signed_queue_auth_delete()
  FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER signed_queue_auth_delete_guard BEFORE DELETE ON auth.users
  FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.guard_signed_queue_auth_delete();
ROLLBACK;
