\set ON_ERROR_STOP on
\ir account_export_group_chat_v3_isolated.sql
\ir ../candidates/account_export_group_chat_v3_review_only.sql

-- Synthetic source tables/columns for the existing reviewed attachment
-- shape; this is PostgreSQL behavior, not hosted Storage acceptance.
ALTER TABLE public.player_contact_messages ADD COLUMN attachment_path text,ADD COLUMN attachment_kind text,
 ADD COLUMN attachment_mime text,ADD COLUMN attachment_size_bytes integer,ADD COLUMN attachment_duration_ms integer,
 ADD COLUMN moderation_status text NOT NULL DEFAULT 'approved';
CREATE TABLE hoopcheck_private_group.media(
 id uuid PRIMARY KEY,group_id uuid,message_id uuid,owner_id uuid,path text,mime text,bytes int,state text,
 object_id uuid,sha256 text,created_at timestamptz NOT NULL DEFAULT now());
UPDATE public.player_contact_messages SET attachment_path='DO_NOT_EXPORT_DM_PATH',attachment_kind='voice',attachment_mime='audio/m4a',
 attachment_size_bytes=1024,attachment_duration_ms=875,moderation_status='pending' WHERE body='own message 1';
UPDATE public.player_contact_messages SET attachment_path='OTHER_PRIVATE_FILE',attachment_kind='file',attachment_mime='application/pdf',
 attachment_size_bytes=2048 WHERE body='OTHER_PRIVATE';
INSERT INTO hoopcheck_private_group.media(id,group_id,message_id,owner_id,path,mime,bytes,state,object_id,sha256)
VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000051','aaaaaaaa-aaaa-4aaa-8aaa-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-000000000004','11111111-1111-4111-8111-111111111111',
  'DO_NOT_EXPORT_GROUP_PATH','image/jpeg',1234,'approved','aaaaaaaa-aaaa-4aaa-8aaa-000000000052',repeat('a',64)),
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000053','aaaaaaaa-aaaa-4aaa-8aaa-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-000000000003','22222222-2222-4222-8222-222222222222',
  'OTHER_PRIVATE_GROUP_FILE','application/pdf',654,'pending',NULL,NULL);

CREATE TEMP TABLE chat_export_v3_proc AS
 SELECT prosrc,proowner,prosecdef,proconfig,proacl,provolatile,proparallel,proisstrict
 FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one()');
CREATE TEMP TABLE chat_export_v3_constraints AS
 SELECT conname,pg_get_constraintdef(oid) AS definition,convalidated,condeferrable,condeferred,connoinherit
 FROM pg_catalog.pg_constraint WHERE conrelid='hoopcheck_export_private.policy'::regclass;

\ir ../candidates/account_export_chat_attachments_v4_review_only.sql
DO $guard$ BEGIN
 IF (SELECT enabled FROM hoopcheck_export_private.policy WHERE singleton)
 OR has_function_privilege('authenticated','hoopcheck_export_private.chat_attachments_owned(text,uuid)','EXECUTE')
 OR has_function_privilege('service_role','hoopcheck_export_private.chat_attachments_owned(text,uuid)','EXECUTE')
 OR EXISTS(SELECT 1 FROM hoopcheck_export_private.chat_attachments_owned('owned-records-v3-group-chat','11111111-1111-4111-8111-111111111111'))
 THEN RAISE EXCEPTION 'v4 enabled, exposed, or changed prior scope'; END IF;
END $guard$;
UPDATE hoopcheck_export_private.jobs SET created_at=now()-interval '1 day';
UPDATE hoopcheck_export_private.policy SET enabled=true,scope_version='owned-records-v4-chat-attachments',max_attempts=1;
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_active":"true","mfa":"true"}',false);
SELECT public.account_export_job('request','aaaaaaaa-aaaa-4aaa-8aaa-000000000055');
RESET ROLE;
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $assert$ BEGIN IF public.run_account_export_worker() IS DISTINCT FROM 'ready' THEN RAISE EXCEPTION 'v4 scoped snapshot failed'; END IF; END $assert$;
RESET ROLE;

DO $assert$ DECLARE job uuid:='aaaaaaaa-aaaa-4aaa-8aaa-000000000055'; receipt jsonb; BEGIN
 SELECT payload INTO STRICT receipt FROM hoopcheck_export_private.records WHERE job_id=job AND section='chat_attachment_scope_receipt';
 IF receipt<>jsonb_build_object('scope','owned-records-v4-chat-attachments','owned_dm_count',1,'owned_group_count',1,'attachment_metadata_complete',true,'original_media_included',false,'account_wide_complete',false)
 OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=job AND section='sent_dm_attachment_metadata' AND payload->>'mime'='audio/m4a' AND payload->>'state'='pending')<>1
 OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=job AND section='sent_group_attachment_metadata' AND payload->>'mime'='image/jpeg')<>1
 OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=job AND section LIKE 'arena_%')<>3
 OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=job AND section LIKE '%private_group%')<>5
 OR EXISTS(SELECT 1 FROM hoopcheck_export_private.records WHERE job_id=job AND (payload::text LIKE '%DO_NOT_EXPORT%' OR payload::text LIKE '%OTHER_PRIVATE%' OR payload::text LIKE '%000000000052%' OR payload::text LIKE '%owner_id%'))
 THEN RAISE EXCEPTION 'v4 receipt counts or output privacy drift'; END IF;
END $assert$;

SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_active":"true","mfa":"true"}',false);
DO $assert$ DECLARE p jsonb;q jsonb; BEGIN
 p:=public.account_export_job('download','aaaaaaaa-aaaa-4aaa-8aaa-000000000055');
 q:=public.account_export_job('download','aaaaaaaa-aaaa-4aaa-8aaa-000000000055',50);
 IF p->>'scope'<>'owned-records-v4-chat-attachments' OR p->>'complete'<>'false'
  OR jsonb_array_length(p->'rows')<>50 OR q->>'next_after' IS NOT NULL
  OR (p->>'row_count')::int<>50+jsonb_array_length(q->'rows')
 THEN RAISE EXCEPTION 'v4 owner receipt/page contract failed'; END IF;
END $assert$;
SELECT set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","session_active":"true","mfa":"true"}',false);
DO $assert$ BEGIN
 BEGIN PERFORM public.account_export_job('download','aaaaaaaa-aaaa-4aaa-8aaa-000000000055');
 RAISE EXCEPTION 'Foreign export access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $assert$;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_active":"true","mfa":"true"}',false);
SELECT public.account_export_job('cancel','aaaaaaaa-aaaa-4aaa-8aaa-000000000055');
RESET ROLE;

-- Mismatched group ownership or invalid DM metadata fails the job closed
-- rather than producing an apparently empty or partially successful report.
UPDATE hoopcheck_export_private.jobs SET created_at=now()-interval '1 day';
UPDATE hoopcheck_private_group.media SET message_id='aaaaaaaa-aaaa-4aaa-8aaa-000000000003' WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-000000000051';
SET ROLE authenticated;
SELECT public.account_export_job('request','aaaaaaaa-aaaa-4aaa-8aaa-000000000056');
RESET ROLE;
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $assert$ BEGIN IF public.run_account_export_worker() IS DISTINCT FROM 'failed' THEN RAISE EXCEPTION 'Incomplete ownership accepted'; END IF; END $assert$;
RESET ROLE;
UPDATE hoopcheck_private_group.media SET message_id='aaaaaaaa-aaaa-4aaa-8aaa-000000000004' WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-000000000051';

UPDATE hoopcheck_export_private.jobs SET created_at=now()-interval '1 day';
UPDATE public.player_contact_messages SET attachment_mime=NULL WHERE body='own message 1';
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_active":"true","mfa":"true"}',false);
SELECT public.account_export_job('request','aaaaaaaa-aaaa-4aaa-8aaa-000000000057');
RESET ROLE;
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $assert$ BEGIN IF public.run_account_export_worker() IS DISTINCT FROM 'failed' THEN RAISE EXCEPTION 'Incomplete DM metadata accepted'; END IF; END $assert$;
RESET ROLE;
UPDATE public.player_contact_messages SET attachment_mime='audio/m4a' WHERE body='own message 1';

UPDATE hoopcheck_export_private.jobs SET created_at=now()-interval '1 day';
UPDATE public.profiles SET bio=repeat('a',16777217) WHERE id='11111111-1111-4111-8111-111111111111';
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_active":"true","mfa":"true"}',false);
SELECT public.account_export_job('request','aaaaaaaa-aaaa-4aaa-8aaa-000000000058');
RESET ROLE;
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $assert$ BEGIN IF public.run_account_export_worker() IS DISTINCT FROM 'failed' THEN RAISE EXCEPTION 'Oversize export accepted'; END IF; END $assert$;
RESET ROLE;
UPDATE public.profiles SET bio=NULL WHERE id='11111111-1111-4111-8111-111111111111';
DO $assert$ BEGIN
 IF EXISTS(SELECT 1 FROM hoopcheck_export_private.records WHERE job_id IN (
 'aaaaaaaa-aaaa-4aaa-8aaa-000000000055','aaaaaaaa-aaaa-4aaa-8aaa-000000000056',
 'aaaaaaaa-aaaa-4aaa-8aaa-000000000057','aaaaaaaa-aaaa-4aaa-8aaa-000000000058'))
 THEN RAISE EXCEPTION 'Cancelled/failed v4 left deliverable records'; END IF;
END $assert$;

UPDATE hoopcheck_export_private.policy SET enabled=false;
\ir ../candidates/account_export_chat_attachments_v4_rollback_review_only.sql
DO $exact$ BEGIN
 IF EXISTS(
  (SELECT conname,pg_get_constraintdef(oid),convalidated,condeferrable,condeferred,connoinherit
   FROM pg_catalog.pg_constraint WHERE conrelid='hoopcheck_export_private.policy'::regclass
   EXCEPT SELECT * FROM chat_export_v3_constraints)
  UNION ALL
  (SELECT * FROM chat_export_v3_constraints EXCEPT
   SELECT conname,pg_get_constraintdef(oid),convalidated,condeferrable,condeferred,connoinherit
   FROM pg_catalog.pg_constraint WHERE conrelid='hoopcheck_export_private.policy'::regclass))
 OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_proc p CROSS JOIN chat_export_v3_proc b
 WHERE p.oid=to_regprocedure('hoopcheck_export_private.work_one()')
 AND p.prosrc=b.prosrc AND p.proowner=b.proowner AND p.prosecdef=b.prosecdef
 AND p.proconfig IS NOT DISTINCT FROM b.proconfig AND p.proacl IS NOT DISTINCT FROM b.proacl
 AND p.provolatile=b.provolatile AND p.proparallel=b.proparallel AND p.proisstrict=b.proisstrict)
 OR to_regprocedure('hoopcheck_export_private.chat_attachments_owned(text,uuid)') IS NOT NULL
 THEN RAISE EXCEPTION 'v4 rollback drift'; END IF;
END $exact$;
\echo PASS: v4 owner-only chat attachment metadata, exact receipt, incompleteness/size guards and exact v3 rollback
