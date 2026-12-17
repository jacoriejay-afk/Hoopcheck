\set ON_ERROR_STOP on
-- Run only in an empty local hoopcheck_scoped_staff_fixture.
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA hoopcheck_comment_checks_private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('fixture.actor',true),'')::uuid$$;
CREATE FUNCTION hoopcheck_comment_checks_private.actor_allowed() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT auth.uid() IS NOT NULL AND current_setting('fixture.mfa',true)='yes' AND current_setting('fixture.active',true)='yes'$$;
CREATE TABLE hoopcheck_comment_checks_private.hoopfeed_checks(dummy bool);
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text,moderation_status text);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
CREATE TABLE private.fan_group_scoped_identity(id uuid PRIMARY KEY);
CREATE TABLE private.fan_group_scoped_comment_map(legacy_id uuid,group_id uuid,post_id uuid,UNIQUE(legacy_id,group_id,post_id));
CREATE TABLE private.fan_group_scoped_submissions(id uuid PRIMARY KEY,group_id uuid,kind text,parent_post_id uuid,UNIQUE(id,group_id,kind,parent_post_id));
CREATE TABLE private.fan_group_scoped_publications(submission_id uuid PRIMARY KEY);
CREATE TABLE private.fan_group_scoped_read_posts(id uuid,group_id uuid,author_id uuid);
CREATE VIEW private.fan_group_scoped_read_comments AS
 SELECT g.group_id,g.post_id,g.legacy_id AS id,'22222222-2222-4222-8222-222222222222'::uuid AS author_id,'legacy content'::text AS body,now() AS created_at
 FROM private.fan_group_scoped_comment_map g
 UNION ALL
 SELECT g.group_id,g.parent_post_id,g.id,'22222222-2222-4222-8222-222222222222'::uuid,'scoped content',now()
 FROM private.fan_group_scoped_submissions g JOIN private.fan_group_scoped_publications p ON p.submission_id=g.id;
CREATE FUNCTION private.hoopfeed_share_sender_unblocked(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.blocked',true) IS DISTINCT FROM $1::text$$;
CREATE FUNCTION private.fan_group_scoped_history_group(text,uuid,uuid) RETURNS uuid LANGUAGE plpgsql STABLE AS $f$
BEGIN
 IF $1<>'women' OR $2<>'aaaaaaaa-aaaa-4aaa-8aaa-000000000001' OR $3<>'aaaaaaaa-aaaa-4aaa-8aaa-000000000002' OR current_setting('fixture.membership',true) IS DISTINCT FROM 'yes'
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN $3;
END $f$;
INSERT INTO public.profiles VALUES ('11111111-1111-4111-8111-111111111111','fan','normal'),('22222222-2222-4222-8222-222222222222','fan','normal');
INSERT INTO private.fan_group_scoped_identity VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-000000000002');
INSERT INTO private.fan_group_scoped_read_posts VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-000000000003','aaaaaaaa-aaaa-4aaa-8aaa-000000000002','22222222-2222-4222-8222-222222222222');
INSERT INTO private.fan_group_scoped_comment_map VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-000000000004','aaaaaaaa-aaaa-4aaa-8aaa-000000000002','aaaaaaaa-aaaa-4aaa-8aaa-000000000003');
INSERT INTO private.fan_group_scoped_submissions VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-000000000005','aaaaaaaa-aaaa-4aaa-8aaa-000000000002','comment','aaaaaaaa-aaaa-4aaa-8aaa-000000000003');
INSERT INTO private.fan_group_scoped_publications VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-000000000005');
\ir ../candidates/scoped_fan_group_comment_checks_review_only.sql
SET fixture.membership='yes'; SET fixture.mfa='yes'; SET fixture.active='yes';
SET fixture.actor='11111111-1111-4111-8111-111111111111';
DO $f$
DECLARE c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-000000000001'; g uuid:='aaaaaaaa-aaaa-4aaa-8aaa-000000000002';
 p uuid:='aaaaaaaa-aaaa-4aaa-8aaa-000000000003'; legacy uuid:='aaaaaaaa-aaaa-4aaa-8aaa-000000000004'; scoped uuid:='aaaaaaaa-aaaa-4aaa-8aaa-000000000005';
BEGIN
 IF (SELECT x.group_id FROM public.scoped_fan_group_exact_comment('women',c,g,p,legacy) x) IS DISTINCT FROM g
 OR (SELECT count(*) FROM public.scoped_fan_group_exact_comment('women',c,g,scoped,legacy))<>0
 OR (SELECT count(*) FROM public.scoped_fan_group_comment_check_state('women',c,g,p,ARRAY[legacy,scoped]))<>2
 OR has_function_privilege('authenticated','public.scoped_fan_group_exact_comment(text,uuid,uuid,uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Exact scoped lookup or held ACL failed'; END IF;
 IF (SELECT total FROM public.scoped_fan_group_set_comment_check('women',c,g,p,legacy,true)) IS DISTINCT FROM 1::bigint
 OR (SELECT total FROM public.scoped_fan_group_set_comment_check('women',c,g,p,legacy,true)) IS DISTINCT FROM 1::bigint
 OR (SELECT total FROM public.scoped_fan_group_set_comment_check('women',c,g,p,scoped,true)) IS DISTINCT FROM 1::bigint
 THEN RAISE EXCEPTION 'Scoped idempotency failed'; END IF;
 PERFORM set_config('fixture.membership','no',true);
 BEGIN PERFORM public.scoped_fan_group_exact_comment('women',c,g,p,legacy); RAISE EXCEPTION 'Removed member read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.membership','yes',true);
 PERFORM set_config('fixture.blocked','22222222-2222-4222-8222-222222222222',true);
 IF EXISTS(SELECT FROM public.scoped_fan_group_exact_comment('women',c,g,p,legacy)) THEN RAISE EXCEPTION 'Blocked author read'; END IF;
 DELETE FROM private.fan_group_scoped_publications WHERE submission_id=scoped;
 IF EXISTS(SELECT FROM hoopcheck_comment_checks_private.scoped_fan_group_checks WHERE comment_id=scoped) THEN RAISE EXCEPTION 'Revoked publication left checks'; END IF;
 DELETE FROM private.fan_group_scoped_comment_map WHERE legacy_id=legacy;
 IF EXISTS(SELECT FROM hoopcheck_comment_checks_private.scoped_fan_group_checks) THEN RAISE EXCEPTION 'Removed legacy comment left checks'; END IF;
END $f$;
\echo PASS: exact group and post, revoked membership, blocked author, explicit Checks and mapped/scoped cascades

-- Isolated transaction only: simulate the intended authenticated RPC
-- transport without granting any private schema privileges or keeping grants.
BEGIN;
GRANT EXECUTE ON FUNCTION public.scoped_fan_group_exact_comment(text,uuid,uuid,uuid,uuid),
 public.scoped_fan_group_comment_check_state(text,uuid,uuid,uuid,uuid[]),
 public.scoped_fan_group_set_comment_check(text,uuid,uuid,uuid,uuid,boolean) TO authenticated;
INSERT INTO private.fan_group_scoped_comment_map VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-000000000004','aaaaaaaa-aaaa-4aaa-8aaa-000000000002','aaaaaaaa-aaaa-4aaa-8aaa-000000000003');
SET LOCAL ROLE authenticated;
SET LOCAL fixture.actor='11111111-1111-4111-8111-111111111111';
SET LOCAL fixture.membership='yes';
SET LOCAL fixture.mfa='yes';
SET LOCAL fixture.active='yes';
SET LOCAL fixture.blocked='';
DO $signed$
DECLARE c constant uuid:='aaaaaaaa-aaaa-4aaa-8aaa-000000000001'; g constant uuid:='aaaaaaaa-aaaa-4aaa-8aaa-000000000002';
 p constant uuid:='aaaaaaaa-aaaa-4aaa-8aaa-000000000003'; exact_id constant uuid:='aaaaaaaa-aaaa-4aaa-8aaa-000000000004';
BEGIN
 IF (SELECT count(*) FROM public.scoped_fan_group_exact_comment('women',c,g,p,exact_id))<>1
 OR (SELECT count(*) FROM public.scoped_fan_group_exact_comment('women',c,g,exact_id,exact_id))<>0
 THEN RAISE EXCEPTION 'Signed exact target contract failed'; END IF;
 BEGIN PERFORM 1 FROM hoopcheck_comment_checks_private.scoped_fan_group_checks; RAISE EXCEPTION 'Raw reactions visible'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.scoped_fan_group_exact_comment('men',c,g,p,exact_id); RAISE EXCEPTION 'Wrong directory read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT total FROM public.scoped_fan_group_set_comment_check('women',c,g,p,exact_id,true)) IS DISTINCT FROM 1::bigint
 THEN RAISE EXCEPTION 'Signed member change failed'; END IF;
 PERFORM set_config('fixture.membership','no',true);
 BEGIN PERFORM public.scoped_fan_group_exact_comment('women',c,g,p,exact_id); RAISE EXCEPTION 'Revoked membership read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.membership','yes',true);
 PERFORM set_config('fixture.active','no',true);
 IF EXISTS(SELECT FROM public.scoped_fan_group_exact_comment('women',c,g,p,exact_id))
 OR EXISTS(SELECT FROM public.scoped_fan_group_set_comment_check('women',c,g,p,exact_id,false))
 THEN RAISE EXCEPTION 'Inactive session accessed scoped comment'; END IF;
 PERFORM set_config('fixture.active','yes',true);
 PERFORM set_config('fixture.mfa','no',true);
 IF EXISTS(SELECT FROM public.scoped_fan_group_exact_comment('women',c,g,p,exact_id))
 OR EXISTS(SELECT FROM public.scoped_fan_group_comment_check_state('women',c,g,p,ARRAY[exact_id]))
 THEN RAISE EXCEPTION 'Missing MFA accessed scoped comment'; END IF;
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.blocked','22222222-2222-4222-8222-222222222222',true);
 IF EXISTS(SELECT FROM public.scoped_fan_group_exact_comment('women',c,g,p,exact_id))
 THEN RAISE EXCEPTION 'Blocked author exposed in signed transport'; END IF;
END $signed$;
ROLLBACK;
DO $held$ BEGIN
 IF has_function_privilege('authenticated','public.scoped_fan_group_exact_comment(text,uuid,uuid,uuid,uuid)','EXECUTE')
 OR has_function_privilege('authenticated','public.scoped_fan_group_set_comment_check(text,uuid,uuid,uuid,uuid,boolean)','EXECUTE')
 OR has_function_privilege('service_role','public.scoped_fan_group_exact_comment(text,uuid,uuid,uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Fixture left a release grant behind'; END IF;
END $held$;
\echo PASS: authenticated fixture transport fences exact scope, raw ACL, revoked members, account session and MFA
