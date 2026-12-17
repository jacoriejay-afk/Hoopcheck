\set ON_ERROR_STOP on
-- Databases are isolated, but PostgreSQL login roles belong to the test cluster.
DO $roles$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END
$roles$;
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_security;
CREATE SCHEMA hoopcheck_deletion_private;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('fixture.uid',true),'')::uuid$$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.mfa',true)='yes'$$;
CREATE FUNCTION hoopcheck_deletion_private.active_caller_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.active',true)='yes'$$;
CREATE FUNCTION hoopcheck_security.is_approved_owner() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT auth.uid()='10000000-0000-4000-8000-000000000003'$$;
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
CREATE TABLE public.admin_roles(user_id uuid,role text);
CREATE TABLE public.public_business_inquiries(id uuid,name text,email text,type text,message text,created_at timestamptz);
CREATE TABLE public.sponsor_inquiries(id uuid PRIMARY KEY,user_id uuid,type text,message text,status text DEFAULT 'open',created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
INSERT INTO public.admin_roles VALUES ('10000000-0000-4000-8000-000000000003','admin'),('10000000-0000-4000-8000-000000000004','admin');
INSERT INTO public.sponsor_inquiries(id,user_id,type,message) VALUES
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','sponsor','Own message'),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','inquire','Foreign message'),
 ('20000000-0000-4000-8000-000000000003',NULL,'inquire','Deleted account message');
\ir ../migrations/20261217082000_business_inquiry_status_management.sql
\ir ../migrations/20261217090000_signed_business_inquiry_tracking.sql
SET ROLE authenticated;
SET fixture.uid='10000000-0000-4000-8000-000000000001';SET fixture.active='yes';SET fixture.mfa='yes';
DO $test$ BEGIN
 IF (SELECT id::text FROM public.my_business_inquiries()) IS DISTINCT FROM '20000000-0000-4000-8000-000000000001'
 OR (SELECT to_jsonb(i) ? 'message' FROM public.my_business_inquiries() i) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Signed inbox crossed owner or exposed message'; END IF;
 BEGIN PERFORM public.admin_list_signed_business_inquiries(); RAISE EXCEPTION 'Customer accessed staff inbox'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SET fixture.mfa='no';
DO $test$ BEGIN
 BEGIN PERFORM public.my_business_inquiries(); RAISE EXCEPTION 'Read without MFA'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SET fixture.mfa='yes';SET fixture.uid='10000000-0000-4000-8000-000000000004';
DO $test$ BEGIN
 BEGIN PERFORM public.admin_list_signed_business_inquiries(); RAISE EXCEPTION 'Non-owner admin accessed inbox'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SET fixture.uid='10000000-0000-4000-8000-000000000003';
DO $test$ DECLARE row record; BEGIN
 IF (SELECT count(*) FROM public.admin_list_signed_business_inquiries())<>2 THEN RAISE EXCEPTION 'Erased owner inquiry returned'; END IF;
 SELECT * INTO STRICT row FROM public.admin_list_signed_business_inquiries() i WHERE i.id='20000000-0000-4000-8000-000000000001';
 IF (SELECT inbox_status FROM public.admin_set_signed_business_inquiry_status(row.id,row.updated_at,'in_progress')) IS DISTINCT FROM 'in_progress' THEN RAISE EXCEPTION 'Missing update receipt'; END IF;
 IF EXISTS(SELECT FROM public.admin_set_signed_business_inquiry_status(row.id,row.updated_at,'closed')) THEN RAISE EXCEPTION 'Stale update admitted'; END IF;
END $test$;
RESET ROLE;
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES ('10000000-0000-4000-8000-000000000002');
SET ROLE authenticated;
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.admin_list_signed_business_inquiries())<>1 THEN RAISE EXCEPTION 'Frozen request returned'; END IF;
END $test$;
SET fixture.uid='10000000-0000-4000-8000-000000000001';
DO $test$ BEGIN
 IF (SELECT inbox_status FROM public.my_business_inquiries()) IS DISTINCT FROM 'in_progress' THEN RAISE EXCEPTION 'Owner cannot track update'; END IF;
END $test$;
RESET ROLE;
\ir ../candidates/signed_business_inquiry_tracking_rollback_review_only.sql
DO $test$ BEGIN
 IF to_regprocedure('public.my_business_inquiries()') IS NOT NULL
 OR (SELECT status FROM public.sponsor_inquiries WHERE id='20000000-0000-4000-8000-000000000001') IS DISTINCT FROM 'in_progress'
 THEN RAISE EXCEPTION 'Rollback did not preserve existing inquiry'; END IF;
END $test$;
