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
  state text NOT NULL DEFAULT 'armed' CHECK(state IN ('armed','running','held','cleaned')),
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

  -- Signup creates a profile. Permit only this exact synthetic fan profile,
  -- and hold every retained relationship before the Auth cascade can run.
  LOCK TABLE public.profiles IN SHARE MODE NOWAIT;
  IF OLD.raw_user_meta_data->>'username' IS DISTINCT FROM 'q'||left(replace(permit.fixture_id::text,'-',''),19)
     OR OLD.raw_user_meta_data->>'terms_version' IS DISTINCT FROM 'synthetic-qualification-only'
     OR NOT EXISTS(SELECT FROM public.profiles p WHERE p.id=OLD.id
       AND p.username='q'||left(replace(permit.fixture_id::text,'-',''),19)
       AND p.account_type::text='fan' AND p.terms_version='synthetic-qualification-only'
       AND p.birthdate='1990-01-01'::date AND p.gender::text='prefer_not_to_say' AND p.agreed_to_terms)
  THEN RAISE EXCEPTION 'Synthetic profile scope held' USING ERRCODE='42501'; END IF;
  LOCK TABLE hoop_dm_private.conversations,hoop_dm_private.messages IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  IF EXISTS(SELECT FROM hoop_dm_private.conversations
       WHERE OLD.id IN (participant_a_id,participant_b_id,started_by,last_message_sender_id))
     OR EXISTS(SELECT FROM hoop_dm_private.messages WHERE sender_id=OLD.id)
  THEN RAISE EXCEPTION 'Synthetic profile has shared messages' USING ERRCODE='42501'; END IF;
  FOR edge IN
    SELECT k.conrelid AS child,k.convalidated,cardinality(k.conkey) AS child_count,
      cardinality(k.confkey) AS parent_count,ca.attname AS child_col,pa.attname AS parent_col
    FROM pg_catalog.pg_constraint k
    LEFT JOIN pg_catalog.pg_attribute ca ON ca.attrelid=k.conrelid AND ca.attnum=k.conkey[1]
    LEFT JOIN pg_catalog.pg_attribute pa ON pa.attrelid=k.confrelid AND pa.attnum=k.confkey[1]
    WHERE k.contype='f' AND k.confrelid='public.profiles'::regclass
  LOOP
    IF NOT edge.convalidated OR edge.child_count<>1 OR edge.parent_count<>1
       OR edge.parent_col IS DISTINCT FROM 'id'
    THEN RAISE EXCEPTION 'Synthetic profile reference shape held' USING ERRCODE='42501'; END IF;
    EXECUTE format('LOCK TABLE %s IN SHARE ROW EXCLUSIVE MODE NOWAIT',edge.child::regclass);
    EXECUTE format('SELECT EXISTS(SELECT FROM %s WHERE %I=$1)',edge.child::regclass,edge.child_col)
      INTO linked USING OLD.id;
    IF linked THEN RAISE EXCEPTION 'Synthetic profile has retained references' USING ERRCODE='42501'; END IF;
  END LOOP;
  IF NOT coalesce(hoopcheck_deletion_private.zero_financial_subject_clear(OLD.id),false)
     OR NOT coalesce(hoopcheck_deletion_private.known_shared_cascade_clear(OLD.id),false)
     OR NOT coalesce(hoopcheck_deletion_private.volume01_reward_owner_rows_absent(OLD.id),false)
  THEN RAISE EXCEPTION 'Synthetic Auth records retained' USING ERRCODE='42501'; END IF;

  -- The parent DELETE already locks auth.users. Reject every referencing row
  -- except the checked signup profile and email identity. Unknown rows hold.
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
    IF edge.child='public.profiles'::regclass AND edge.confdeltype='c'
       AND edge.child_cols=ARRAY['id']::text[] AND edge.parent_cols=ARRAY['id']::text[]
    THEN CONTINUE; END IF;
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
