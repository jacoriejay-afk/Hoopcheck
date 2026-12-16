\set ON_ERROR_STOP on
\ir account_export_chat_attachments_v4_isolated.sql
\ir ../candidates/account_export_chat_attachments_v4_review_only.sql
CREATE TEMP TABLE export_v4_snapshot AS SELECT prosrc,proacl,proconfig,proowner FROM pg_proc WHERE oid='hoopcheck_export_private.work_one()'::regprocedure;
CREATE SCHEMA hoopcheck_comment_checks_private;
DO $f$ DECLARE x text; BEGIN
 FOREACH x IN ARRAY ARRAY['hoopfeed','hoopgroups','clubgroup','fanfeed','scoped_fan_group'] LOOP
 EXECUTE format('CREATE TABLE hoopcheck_comment_checks_private.%I (actor_id uuid,comment_id uuid)',x||'_checks');
 EXECUTE format('INSERT INTO hoopcheck_comment_checks_private.%I VALUES (''11111111-1111-4111-8111-111111111111'',''aaaaaaaa-aaaa-4aaa-8aaa-000000000071''),(''22222222-2222-4222-8222-222222222222'',''aaaaaaaa-aaaa-4aaa-8aaa-000000000072'')',x||'_checks');
 END LOOP;
END $f$;
\ir ../candidates/account_export_comment_checks_v5_review_only.sql
DO $proof$
DECLARE v text:='owned-records-v5-comment-checks'; picked uuid:='11111111-1111-4111-8111-111111111111';
BEGIN
 IF (SELECT count(*) FROM hoopcheck_export_private.comment_checks_owned(v,picked))<>5
 OR EXISTS(SELECT FROM hoopcheck_export_private.comment_checks_owned(v,picked) r WHERE r.payload->>'comment_id'<>'aaaaaaaa-aaaa-4aaa-8aaa-000000000071' OR (SELECT count(*) FROM jsonb_object_keys(r.payload))<>2)
 OR EXISTS(SELECT FROM hoopcheck_export_private.comment_checks_owned('owned-records-v4-chat-attachments',picked))
 OR has_function_privilege('authenticated','hoopcheck_export_private.comment_checks_owned(text,uuid)','EXECUTE')
 OR has_function_privilege('service_role','hoopcheck_export_private.comment_checks_owned(text,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Owner-only v5 projection failed'; END IF;
END $proof$;
\ir ../candidates/account_export_comment_checks_v5_rollback_review_only.sql
DO $rollback$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc p CROSS JOIN export_v4_snapshot s WHERE p.oid='hoopcheck_export_private.work_one()'::regprocedure
 AND p.prosrc=s.prosrc AND p.proacl=s.proacl AND p.proowner=s.proowner AND p.proconfig=s.proconfig)
 OR to_regprocedure('hoopcheck_export_private.comment_checks_owned(text,uuid)') IS NOT NULL
 THEN RAISE EXCEPTION 'v4 rollback differs'; END IF;
END $rollback$;
\echo PASS: owner-only comment Check projections, older scopes isolated, no raw access, exact v4 rollback
