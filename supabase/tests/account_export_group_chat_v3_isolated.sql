-- Disposable baseline fixture runs both the complete v2 upgrade and rollback.
\set ON_ERROR_STOP on
\ir account_export_attendance_v2_isolated.sql
\ir ../candidates/account_export_attendance_v2_review_only.sql
CREATE TEMP TABLE group_export_v2_worker AS
 SELECT prosrc,proowner,prosecdef,proconfig,proacl,provolatile,proparallel,proisstrict
 FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one()');
CREATE TEMP TABLE group_export_v2_constraints AS
 SELECT conname,pg_get_constraintdef(oid) AS definition,convalidated,condeferrable,condeferred,connoinherit
 FROM pg_catalog.pg_constraint WHERE conrelid='hoopcheck_export_private.policy'::regclass;

-- The private-group candidate is real; only pre-existing support tables are synthetic.
ALTER TABLE public.profiles ADD PRIMARY KEY(id),ADD COLUMN is_adult boolean DEFAULT true;
ALTER TABLE public.player_contact_requests ADD COLUMN player_id uuid;
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
\ir ../candidates/hoopchat_private_groups_review_only.sql
INSERT INTO hoopcheck_private_group.groups(id,name,creator_id) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001','Own private group','11111111-1111-4111-8111-111111111111'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000002','OTHER_PRIVATE_GROUP','22222222-2222-4222-8222-222222222222');
INSERT INTO hoopcheck_private_group.members(group_id,user_id,role) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001','11111111-1111-4111-8111-111111111111','owner'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001','22222222-2222-4222-8222-222222222222','member'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000002','22222222-2222-4222-8222-222222222222','owner');
INSERT INTO hoopcheck_private_group.messages(group_id,id,sender_id,body,reply_to_id) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-000000000003','22222222-2222-4222-8222-222222222222','OTHER_PRIVATE_GROUP_BODY',NULL),
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-000000000004','11111111-1111-4111-8111-111111111111','Own private group message','aaaaaaaa-aaaa-4aaa-8aaa-000000000003');
INSERT INTO hoopcheck_private_group.invites(group_id,user_id,inviter_id) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000002','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');
INSERT INTO hoopcheck_private_group.reactions(group_id,message_id,actor_id,emoji) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-000000000003','11111111-1111-4111-8111-111111111111','🏀'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-000000000004','22222222-2222-4222-8222-222222222222','👏');

\ir ../candidates/account_export_group_chat_v3_review_only.sql
DO $assert$ BEGIN
 IF (SELECT enabled FROM hoopcheck_export_private.policy WHERE singleton)
 OR has_function_privilege('authenticated','public.run_account_export_worker()','EXECUTE')
 OR has_function_privilege('authenticated','hoopcheck_export_private.group_chat_owned(text,uuid)','EXECUTE')
 OR has_function_privilege('service_role','hoopcheck_export_private.group_chat_owned(text,uuid)','EXECUTE')
 OR has_function_privilege('service_role','hoopcheck_private_group.export_owned(uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'v3 activated early or exposed raw group projection'; END IF;
 IF EXISTS(SELECT 1 FROM hoopcheck_export_private.group_chat_owned('owned-records-v1','11111111-1111-4111-8111-111111111111')
 UNION ALL SELECT 1 FROM hoopcheck_export_private.group_chat_owned('owned-records-v2-attendance','11111111-1111-4111-8111-111111111111'))
 THEN RAISE EXCEPTION 'v1/v2 group projection changed'; END IF;
END $assert$;
UPDATE hoopcheck_export_private.jobs SET created_at=now()-interval '1 day';
UPDATE hoopcheck_export_private.policy SET enabled=true,scope_version='owned-records-v3-group-chat';
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_active":"true","mfa":"true"}',false);
SELECT public.account_export_job('request','aaaaaaaa-aaaa-4aaa-8aaa-000000000009');
RESET ROLE;
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $assert$ BEGIN
 IF public.run_account_export_worker() IS DISTINCT FROM 'ready' THEN RAISE EXCEPTION 'v3 snapshot did not finish'; END IF;
END $assert$;
RESET ROLE;
DO $assert$ BEGIN
 IF (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id='aaaaaaaa-aaaa-4aaa-8aaa-000000000009' AND section LIKE 'arena_%')<>3
 OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id='aaaaaaaa-aaaa-4aaa-8aaa-000000000009' AND section LIKE '%private_group%')<>5
 OR EXISTS(SELECT 1 FROM hoopcheck_export_private.records WHERE job_id='aaaaaaaa-aaaa-4aaa-8aaa-000000000009' AND (payload::text LIKE '%OTHER_PRIVATE_GROUP%' OR payload::text LIKE '%22222222-2222-4222-8222-222222222222%' OR payload::text LIKE '%👏%'))
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_export_private.records WHERE job_id='aaaaaaaa-aaaa-4aaa-8aaa-000000000009' AND section='private_group_messages' AND payload->>'body'='Own private group message')
 THEN RAISE EXCEPTION 'v3 scope, sender isolation or attendance changed'; END IF;
END $assert$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","session_active":"true","mfa":"true"}',false);
DO $assert$ BEGIN
 BEGIN PERFORM public.account_export_job('download','aaaaaaaa-aaaa-4aaa-8aaa-000000000009');
 RAISE EXCEPTION 'Second owner read first owner group export'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $assert$;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_active":"true","mfa":"true"}',false);
DO $assert$ DECLARE p jsonb;q jsonb; BEGIN
 p:=public.account_export_job('download','aaaaaaaa-aaaa-4aaa-8aaa-000000000009');
 q:=public.account_export_job('download','aaaaaaaa-aaaa-4aaa-8aaa-000000000009',50);
 IF p->>'scope'<>'owned-records-v3-group-chat' OR p->>'complete'<>'false' OR jsonb_array_length(p->'rows')<>50
 OR (p->>'next_after')::int<>50 OR jsonb_array_length(q->'rows')<>22 OR q->>'next_after' IS NOT NULL
 THEN RAISE EXCEPTION 'v3 pagination or honest partial contract failed'; END IF;
END $assert$;
SELECT public.account_export_job('cancel','aaaaaaaa-aaaa-4aaa-8aaa-000000000009');
RESET ROLE;
UPDATE hoopcheck_export_private.policy SET enabled=false;
\ir ../candidates/account_export_group_chat_v3_rollback_review_only.sql
DO $exact$ BEGIN
 IF EXISTS(
  (SELECT conname,pg_get_constraintdef(oid),convalidated,condeferrable,condeferred,connoinherit
   FROM pg_catalog.pg_constraint WHERE conrelid='hoopcheck_export_private.policy'::regclass
   EXCEPT SELECT * FROM group_export_v2_constraints)
  UNION ALL
  (SELECT * FROM group_export_v2_constraints EXCEPT
   SELECT conname,pg_get_constraintdef(oid),convalidated,condeferrable,condeferred,connoinherit
   FROM pg_catalog.pg_constraint WHERE conrelid='hoopcheck_export_private.policy'::regclass))
 OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_proc p CROSS JOIN group_export_v2_worker b
 WHERE p.oid=to_regprocedure('hoopcheck_export_private.work_one()')
 AND p.prosrc=b.prosrc AND p.proowner=b.proowner AND p.prosecdef=b.prosecdef
 AND p.proconfig IS NOT DISTINCT FROM b.proconfig AND p.proacl IS NOT DISTINCT FROM b.proacl
 AND p.provolatile=b.provolatile AND p.proparallel=b.proparallel AND p.proisstrict=b.proisstrict)
 OR EXISTS(SELECT 1 FROM hoopcheck_export_private.records WHERE job_id='aaaaaaaa-aaaa-4aaa-8aaa-000000000009')
 OR to_regprocedure('hoopcheck_export_private.group_chat_owned(text,uuid)') IS NOT NULL
 THEN RAISE EXCEPTION 'v3 rollback or cancellation drift'; END IF;
END $exact$;
\echo PASS: private group v3 owner-only export, attendance retained, pagination, cancellation and exact v2 rollback
