-- REVIEW ONLY: isolated HoopCheck Test oibsppyngtbfaitlxlvl; never run in production.
-- External operator must verify Test project and exact #1787 schema/hash first.
-- No permit armed, no identity created, no role granted by this transaction.
BEGIN;
DO $baseline$ BEGIN
 IF to_regclass('hoopcheck_security.owner_accounts') IS NULL
 OR md5(pg_get_functiondef('public.get_current_user_admin_role()'::regprocedure)) IS DISTINCT FROM '852fc7b7151ab5ea082585709f20a249'
 OR md5(pg_get_functiondef('public.confirm_active_account_session()'::regprocedure)) IS DISTINCT FROM 'd6f85c8c11635218e426131638268f52'
 OR md5(pg_get_functiondef('hoopcheck_security.is_approved_owner()'::regprocedure)) IS DISTINCT FROM '269ef43c8e13e9f8d5134dbcd0fa7d6c'
 OR md5(pg_get_functiondef('public.is_approved_claim_owner()'::regprocedure)) IS DISTINCT FROM '88b68d6ef6326fcc8f28510501679da3'
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.get_current_user_admin_role()'::regprocedure AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.confirm_active_account_session()'::regprocedure AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='hoopcheck_security.is_approved_owner()'::regprocedure AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.is_approved_claim_owner()'::regprocedure AND pg_get_userbyid(p.proowner)='postgres' AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR to_regprocedure('cron.schedule(text,text,text)') IS NULL OR to_regprocedure('cron.unschedule(bigint)') IS NULL
 OR EXISTS(SELECT FROM hoopcheck_security.owner_accounts)
 OR EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='admin_roles' AND policyname='owner_qa_temporary_authority')
 THEN RAISE EXCEPTION 'Owner QA exact Test baseline held'; END IF;
END $baseline$;
CREATE SCHEMA hoopcheck_owner_qa_private;
REVOKE ALL ON SCHEMA hoopcheck_owner_qa_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_owner_qa_private.once (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 permit_id uuid NOT NULL UNIQUE, project_ref text NOT NULL CHECK(project_ref='oibsppyngtbfaitlxlvl'),
 run_id text NOT NULL CHECK(run_id ~ '^[0-9]{1,24}$'), revision text NOT NULL CHECK(revision ~ '^[0-9a-f]{40}$'),
 proof_hash bytea NOT NULL CHECK(octet_length(proof_hash)=32),
 expires_at timestamptz NOT NULL, state text NOT NULL DEFAULT 'armed' CHECK(state IN ('armed','claimed','bound','verified','retired_roles','closed')),
 claimed_at timestamptz, stopped_at timestamptz, expiry_job_id bigint, user_id uuid, admin_created_at timestamptz, verified_at timestamptz
);
REVOKE ALL ON TABLE hoopcheck_owner_qa_private.once FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_owner_qa_private.dark() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT (SELECT count(*)=1 FROM public.hc_public_announcement WHERE id=1 AND NOT enabled AND title='' AND body='' AND revision=0)
 AND (SELECT count(*)=1 FROM public.hc_runtime_controls WHERE id=1 AND NOT feed_publication_paused AND NOT fan_feed_publication_paused AND revision=0)
 AND NOT EXISTS (SELECT 1 FROM public.hc_announcement_audit)
 AND NOT EXISTS (SELECT 1 FROM public.hc_runtime_controls_audit)
$$;
REVOKE ALL ON FUNCTION hoopcheck_owner_qa_private.dark() FROM PUBLIC,anon,authenticated,service_role;
-- Refuse all non-Auth dependencies, except the two exact rows inserted by this broker.
-- No business/profile deletions or cascade reliance. Unknown FK shape fails closed.
CREATE FUNCTION hoopcheck_owner_qa_private.no_business_reference(p_uid uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE f record; present boolean;
BEGIN
 FOR f IN SELECT n.nspname AS s,t.relname AS t,c.conkey AS keys,c.confkey AS target_keys,
   a.attname AS col, b.attname AS target_col
 FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class t ON t.oid=c.conrelid
 JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace
 LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
 LEFT JOIN pg_catalog.pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=c.confkey[1]
 WHERE c.contype='f' AND c.confrelid='auth.users'::regclass
 AND n.nspname <> 'auth'
 AND (n.nspname,t.relname) NOT IN (('public','admin_roles'),('hoopcheck_security','owner_accounts'))
 LOOP
  IF array_length(f.keys,1) IS DISTINCT FROM 1 OR array_length(f.target_keys,1) IS DISTINCT FROM 1 OR f.target_col IS DISTINCT FROM 'id' THEN RETURN false; END IF;
  EXECUTE format('SELECT EXISTS(SELECT 1 FROM %I.%I WHERE %I=$1)',f.s,f.t,f.col) INTO present USING p_uid;
  IF present THEN RETURN false; END IF;
 END LOOP;
 RETURN NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_uid);
END $$;
REVOKE ALL ON FUNCTION hoopcheck_owner_qa_private.no_business_reference(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Additional Test-only barrier; exact production predicates retained with one
-- narrowly scoped caller check. Never install these temporary bodies in production.
CREATE FUNCTION public.hc_owner_qa_authority_live() RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT FROM hoopcheck_owner_qa_private.once r
 WHERE r.singleton AND r.user_id=auth.uid()
 AND (r.stopped_at IS NOT NULL OR r.state NOT IN ('bound','verified')
 OR clock_timestamp()>=r.expires_at))
$$;
REVOKE ALL ON FUNCTION public.hc_owner_qa_authority_live() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hc_owner_qa_authority_live() TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.get_current_user_admin_role()
 RETURNS text
 LANGUAGE sql
 VOLATILE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select trim(lower(role))
  from public.admin_roles
  where user_id=(select auth.uid())
    and trim(lower(role)) in ('admin','moderator')
    and public.hc_owner_qa_authority_live()
  order by case when trim(lower(role))='admin' then 0 else 1 end
  limit 1;
$function$;
CREATE OR REPLACE FUNCTION public.confirm_active_account_session()
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 SELECT hoopcheck_deletion_private.active_caller_session() AND public.hc_owner_qa_authority_live()
$function$;
CREATE OR REPLACE FUNCTION hoopcheck_security.is_approved_owner()
 RETURNS boolean
 LANGUAGE sql
 VOLATILE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select exists(select 1 from hoopcheck_security.owner_accounts o where o.user_id=(select auth.uid())) AND public.hc_owner_qa_authority_live() $function$;
-- Signed clients cannot read their own expired Test admin row directly.
CREATE POLICY owner_qa_temporary_authority ON public.admin_roles AS RESTRICTIVE FOR SELECT TO authenticated USING(public.hc_owner_qa_authority_live());
CREATE TABLE hoopcheck_owner_qa_private.guard_snapshot(singleton bool PRIMARY KEY CHECK(singleton),admin_digest text NOT NULL,session_digest text NOT NULL,owner_digest text NOT NULL,helper_digest text NOT NULL);
REVOKE ALL ON TABLE hoopcheck_owner_qa_private.guard_snapshot FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO hoopcheck_owner_qa_private.guard_snapshot VALUES(true,
 md5(pg_get_functiondef('public.get_current_user_admin_role()'::regprocedure)),
 md5(pg_get_functiondef('public.confirm_active_account_session()'::regprocedure)),
 md5(pg_get_functiondef('hoopcheck_security.is_approved_owner()'::regprocedure)),
 md5(pg_get_functiondef('public.hc_owner_qa_authority_live()'::regprocedure)));
CREATE FUNCTION hoopcheck_owner_qa_private.roles_absent(p_uid uuid) RETURNS bool LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT FROM public.admin_roles WHERE user_id=p_uid)
 AND NOT EXISTS(SELECT FROM hoopcheck_security.owner_accounts WHERE user_id=p_uid)
$$;
REVOKE ALL ON FUNCTION hoopcheck_owner_qa_private.roles_absent(uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Exact physical withdrawal only; the independent wall-clock guard stays false even if rows drift.
CREATE FUNCTION hoopcheck_owner_qa_private.end_roles(p_permit uuid,p_run text,p_revision text) RETURNS bool
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r hoopcheck_owner_qa_private.once%ROWTYPE;
BEGIN
 SELECT * INTO r FROM hoopcheck_owner_qa_private.once WHERE singleton AND permit_id=p_permit AND project_ref='oibsppyngtbfaitlxlvl' AND run_id=p_run AND revision=p_revision FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Owner QA stop scope held'; END IF;
 IF r.user_id IS NULL THEN RETURN true; END IF;
 IF hoopcheck_owner_qa_private.roles_absent(r.user_id) THEN RETURN true; END IF;
 IF NOT EXISTS(SELECT FROM auth.users WHERE id=r.user_id AND email='owner-qa-'||p_permit::text||'@example.invalid'
 AND role='authenticated' AND raw_app_meta_data->>'owner_qa_permit'=p_permit::text
 AND raw_app_meta_data->>'owner_qa_marker'='hoopcheck-owner-ops-qa:'||p_permit::text
 AND created_at>=r.claimed_at AND created_at<=r.expires_at) THEN RETURN false; END IF;
 -- Delete only the broker-created exact role timestamp and owner PK; no broad grant/role deletion.
 DELETE FROM public.admin_roles WHERE user_id=r.user_id AND role='admin' AND created_at=r.admin_created_at;
 DELETE FROM hoopcheck_security.owner_accounts WHERE user_id=r.user_id;
 RETURN hoopcheck_owner_qa_private.roles_absent(r.user_id);
END $$;
REVOKE ALL ON FUNCTION hoopcheck_owner_qa_private.end_roles(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_owner_qa_private.expire_exact(p_permit uuid,p_run text,p_revision text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r hoopcheck_owner_qa_private.once%ROWTYPE;
 expected_name text:='hc-owner-qa-expiry-'||p_permit::text;
 expected_cmd text:=format('SELECT hoopcheck_owner_qa_private.expire_exact(%L::uuid,%L,%L)',p_permit::text,p_run,p_revision);
BEGIN
 SELECT * INTO r FROM hoopcheck_owner_qa_private.once WHERE singleton AND permit_id=p_permit AND project_ref='oibsppyngtbfaitlxlvl' AND run_id=p_run AND revision=p_revision FOR UPDATE;
 IF NOT FOUND OR r.expiry_job_id IS NULL OR NOT EXISTS(SELECT FROM cron.job j WHERE j.jobid=r.expiry_job_id AND j.jobname=expected_name AND j.command=expected_cmd AND j.schedule='* * * * *' AND j.database=current_database() AND j.username='postgres' AND j.active) THEN RAISE EXCEPTION 'Owner QA expiry job held'; END IF;
 IF r.stopped_at IS NULL AND clock_timestamp()<r.expires_at THEN RETURN; END IF;
 UPDATE hoopcheck_owner_qa_private.once SET stopped_at=coalesce(stopped_at,clock_timestamp()) WHERE singleton;
 IF hoopcheck_owner_qa_private.end_roles(p_permit,p_run,p_revision) THEN
  BEGIN PERFORM cron.unschedule(r.expiry_job_id); EXCEPTION WHEN OTHERS THEN NULL; END;
 END IF;
END $$;
REVOKE ALL ON FUNCTION hoopcheck_owner_qa_private.expire_exact(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.hc_owner_ops_qa_step(p_action text,p_permit_id uuid,p_run_id text,p_revision text,p_proof text,p_user_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r hoopcheck_owner_qa_private.once%ROWTYPE; u auth.users%ROWTYPE; n integer;
  expected_email text:='owner-qa-'||p_permit_id::text||'@example.invalid';
  expected_marker text:='hoopcheck-owner-ops-qa:'||p_permit_id::text;
  expiry_name text:='hc-owner-qa-expiry-'||p_permit_id::text;
  expiry_cmd text:=format('SELECT hoopcheck_owner_qa_private.expire_exact(%L::uuid,%L,%L)',p_permit_id::text,p_run_id,p_revision);
BEGIN
 IF p_action='verified' THEN
   IF (auth.jwt()->>'role') IS DISTINCT FROM 'authenticated' OR auth.uid() IS DISTINCT FROM p_user_id
      OR auth.jwt()->>'aal' IS DISTINCT FROM 'aal2' OR public.confirm_active_account_session() IS DISTINCT FROM true
      OR public.get_current_user_admin_role() IS DISTINCT FROM 'admin'
      OR public.is_approved_claim_owner() IS DISTINCT FROM true THEN RAISE EXCEPTION 'QA scope denied' USING ERRCODE='42501'; END IF;
 ELSE
   IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'QA scope denied' USING ERRCODE='42501'; END IF;
 END IF;
 IF p_proof IS NULL OR p_proof !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'QA scope denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM hoopcheck_owner_qa_private.once q WHERE q.singleton
 AND q.project_ref='oibsppyngtbfaitlxlvl' AND q.permit_id=p_permit_id AND q.run_id=p_run_id AND q.revision=p_revision
 AND q.proof_hash=sha256(convert_to(p_proof,'UTF8')) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'QA scope denied' USING ERRCODE='42501'; END IF;
 IF p_action IN ('claim','bind','verified') AND (r.expires_at <= clock_timestamp() OR r.stopped_at IS NOT NULL) THEN RAISE EXCEPTION 'QA expired' USING ERRCODE='42501'; END IF;
 IF p_action='claim' THEN
   IF r.state<>'armed' OR p_user_id IS NOT NULL OR r.expires_at>now()+interval '10 minutes'
      OR r.expires_at<=now()+interval '2 minutes' OR NOT hoopcheck_owner_qa_private.dark()
      OR EXISTS(SELECT 1 FROM hoopcheck_security.owner_accounts)
      OR EXISTS(SELECT 1 FROM auth.users WHERE lower(email)=expected_email OR raw_app_meta_data->>'owner_qa_permit'=p_permit_id::text OR raw_app_meta_data->>'owner_qa_marker'=expected_marker)
      THEN RAISE EXCEPTION 'QA claim denied' USING ERRCODE='42501'; END IF;
   IF EXISTS(SELECT FROM cron.job WHERE jobname=expiry_name) THEN RAISE EXCEPTION 'Owner QA expiry job collision'; END IF;
   r.expiry_job_id:=cron.schedule(expiry_name,'* * * * *',expiry_cmd);
   IF NOT EXISTS(SELECT FROM cron.job j WHERE j.jobid=r.expiry_job_id AND j.jobname=expiry_name AND j.command=expiry_cmd AND j.schedule='* * * * *' AND j.database=current_database() AND j.username='postgres' AND j.active) THEN RAISE EXCEPTION 'Owner QA expiry job not proven'; END IF;
   UPDATE hoopcheck_owner_qa_private.once SET state='claimed',claimed_at=clock_timestamp(),expiry_job_id=r.expiry_job_id WHERE singleton RETURNING * INTO r;
 ELSIF p_action='bind' THEN
   IF r.state<>'claimed' OR p_user_id IS NULL OR NOT hoopcheck_owner_qa_private.dark() OR EXISTS(SELECT 1 FROM hoopcheck_security.owner_accounts) THEN RAISE EXCEPTION 'QA bind denied' USING ERRCODE='42501'; END IF;
   SELECT * INTO STRICT u FROM auth.users WHERE id=p_user_id AND email=expected_email AND role='authenticated' AND email_confirmed_at IS NOT NULL
    AND raw_app_meta_data->>'owner_qa_permit'=p_permit_id::text AND raw_app_meta_data->>'owner_qa_marker'=expected_marker
    AND created_at>=r.claimed_at AND created_at<=r.expires_at FOR UPDATE;
   IF EXISTS(SELECT 1 FROM public.admin_roles WHERE user_id=p_user_id)
    OR EXISTS(SELECT 1 FROM auth.sessions WHERE user_id=p_user_id)
    OR EXISTS(SELECT FROM storage.objects WHERE owner=p_user_id OR owner_id=p_user_id::text)
    OR NOT hoopcheck_owner_qa_private.no_business_reference(p_user_id)
    THEN RAISE EXCEPTION 'QA bind denied' USING ERRCODE='42501'; END IF;
   IF NOT EXISTS(SELECT FROM cron.job j WHERE j.jobid=r.expiry_job_id AND j.jobname=expiry_name AND j.command=expiry_cmd AND j.schedule='* * * * *' AND j.database=current_database() AND j.username='postgres' AND j.active) THEN RAISE EXCEPTION 'Owner QA expiry job not proven'; END IF;
   INSERT INTO hoopcheck_security.owner_accounts(user_id) VALUES(p_user_id);
   INSERT INTO public.admin_roles(user_id,role) VALUES(p_user_id,'admin') RETURNING created_at INTO r.admin_created_at;
   UPDATE hoopcheck_owner_qa_private.once SET state='bound',user_id=p_user_id,admin_created_at=r.admin_created_at WHERE singleton RETURNING * INTO r;
 ELSIF p_action='verified' THEN
   IF r.state<>'bound' OR r.user_id IS DISTINCT FROM p_user_id OR NOT hoopcheck_owner_qa_private.dark() THEN RAISE EXCEPTION 'QA verification denied' USING ERRCODE='42501'; END IF;
   UPDATE hoopcheck_owner_qa_private.once SET state='verified',verified_at=clock_timestamp() WHERE singleton RETURNING * INTO r;
 ELSIF p_action='stop' THEN
   IF r.state NOT IN ('claimed','bound','verified') OR p_user_id IS NOT NULL THEN RAISE EXCEPTION 'Owner QA stop held'; END IF;
   UPDATE hoopcheck_owner_qa_private.once SET stopped_at=coalesce(stopped_at,clock_timestamp()) WHERE singleton RETURNING * INTO r;
   PERFORM hoopcheck_owner_qa_private.end_roles(p_permit_id,p_run_id,p_revision);
 ELSIF p_action='prepare_cleanup' THEN
   IF r.state NOT IN ('claimed','bound','verified') OR r.stopped_at IS NULL OR p_user_id IS NOT NULL THEN RAISE EXCEPTION 'QA cleanup held' USING ERRCODE='42501'; END IF;
   SELECT count(*) INTO n FROM auth.users WHERE lower(email)=expected_email OR raw_app_meta_data->>'owner_qa_permit'=p_permit_id::text OR raw_app_meta_data->>'owner_qa_marker'=expected_marker;
   IF n<>1 THEN RAISE EXCEPTION 'QA ambiguous create held' USING ERRCODE='42501'; END IF;
   SELECT * INTO STRICT u FROM auth.users WHERE email=expected_email AND role='authenticated' AND email_confirmed_at IS NOT NULL
    AND raw_app_meta_data->>'owner_qa_permit'=p_permit_id::text AND raw_app_meta_data->>'owner_qa_marker'=expected_marker
    AND created_at>=r.claimed_at AND created_at<=r.expires_at FOR UPDATE;
   IF r.user_id IS NOT NULL AND r.user_id<>u.id THEN RAISE EXCEPTION 'QA identity changed' USING ERRCODE='42501'; END IF;
   IF NOT hoopcheck_owner_qa_private.roles_absent(u.id)
    OR EXISTS(SELECT FROM auth.sessions WHERE user_id=u.id)
    OR EXISTS(SELECT FROM storage.objects WHERE owner=u.id OR owner_id=u.id::text)
    OR NOT hoopcheck_owner_qa_private.no_business_reference(u.id)
    THEN RAISE EXCEPTION 'Owner QA exact sessions, roles or business references held'; END IF;
   UPDATE hoopcheck_owner_qa_private.once SET state='retired_roles',user_id=u.id WHERE singleton RETURNING * INTO r;
 ELSIF p_action='finish' THEN
   IF r.state<>'retired_roles' OR r.user_id IS NULL OR p_user_id IS NOT NULL
      OR EXISTS(SELECT 1 FROM auth.users WHERE id=r.user_id OR lower(email)=expected_email OR raw_app_meta_data->>'owner_qa_permit'=p_permit_id::text OR raw_app_meta_data->>'owner_qa_marker'=expected_marker)
      OR EXISTS(SELECT 1 FROM auth.sessions WHERE user_id=r.user_id)
      OR EXISTS(SELECT 1 FROM auth.identities WHERE user_id=r.user_id)
      OR EXISTS(SELECT 1 FROM auth.mfa_factors WHERE user_id=r.user_id)
      OR EXISTS(SELECT 1 FROM public.admin_roles WHERE user_id=r.user_id)
      OR EXISTS(SELECT 1 FROM hoopcheck_security.owner_accounts WHERE user_id=r.user_id)
      OR EXISTS(SELECT FROM storage.objects WHERE owner=r.user_id OR owner_id=r.user_id::text)
      OR NOT hoopcheck_owner_qa_private.no_business_reference(r.user_id)
      OR NOT hoopcheck_owner_qa_private.dark()
    THEN RAISE EXCEPTION 'QA retirement held' USING ERRCODE='42501'; END IF;
   IF EXISTS(SELECT FROM cron.job j WHERE j.jobid=r.expiry_job_id) THEN
    IF NOT EXISTS(SELECT FROM cron.job j WHERE j.jobid=r.expiry_job_id AND j.jobname=expiry_name AND j.command=expiry_cmd AND j.schedule='* * * * *' AND j.database=current_database() AND j.username='postgres') THEN RAISE EXCEPTION 'Owner QA expiry retirement held'; END IF;
    IF NOT cron.unschedule(r.expiry_job_id) THEN RAISE EXCEPTION 'Owner QA expiry retirement failed'; END IF;
   END IF;
   IF EXISTS(SELECT FROM cron.job WHERE jobname=expiry_name) THEN RAISE EXCEPTION 'Owner QA expiry remains'; END IF;
   UPDATE hoopcheck_owner_qa_private.once SET state='closed' WHERE singleton RETURNING * INTO r;
 ELSE RAISE EXCEPTION 'QA action denied' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('permit_id',r.permit_id,'project_ref',r.project_ref,'run_id',r.run_id,'revision',r.revision,'state',r.state,
  'email',expected_email,'marker',expected_marker,'expires_at',r.expires_at,
  'user_id',CASE WHEN r.state='retired_roles' AND NOT hoopcheck_owner_qa_private.no_business_reference(r.user_id) THEN NULL ELSE r.user_id END,
  'controls_default_dark',hoopcheck_owner_qa_private.dark(),'controls_unchanged',hoopcheck_owner_qa_private.dark(),'audit_unchanged',hoopcheck_owner_qa_private.dark(),
  'stopped',r.stopped_at IS NOT NULL,'roles_removed',hoopcheck_owner_qa_private.roles_absent(r.user_id),'expiry_job_id',r.expiry_job_id,'expiry_job_absent',NOT EXISTS(SELECT FROM cron.job j WHERE j.jobid=r.expiry_job_id OR j.jobname=expiry_name),
  'identity_absent',r.state='closed','roles_absent',r.state='closed','session_absent',r.state='closed');
END $$;
REVOKE ALL ON FUNCTION public.hc_owner_ops_qa_step(text,uuid,text,text,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
DO $install_guard$ BEGIN
 IF EXISTS(SELECT 1 FROM hoopcheck_security.owner_accounts)
 OR NOT hoopcheck_owner_qa_private.dark()
 OR EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND NOT tgisinternal)
 THEN RAISE EXCEPTION 'Expected empty Test-only owner and Auth trigger baseline'; END IF;
END $install_guard$;
GRANT EXECUTE ON FUNCTION public.hc_owner_ops_qa_step(text,uuid,text,text,text,uuid) TO authenticated,service_role;
ROLLBACK;
