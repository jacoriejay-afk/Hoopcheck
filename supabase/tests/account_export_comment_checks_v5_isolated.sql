\set ON_ERROR_STOP on
\ir account_export_chat_attachments_v4_isolated.sql
\ir ../candidates/account_export_chat_attachments_v4_review_only.sql
CREATE TEMP TABLE export_v4_snapshot AS SELECT prosrc,proacl,proconfig,proowner FROM pg_proc WHERE oid='hoopcheck_export_private.work_one()'::regprocedure;
CREATE SCHEMA hoopcheck_comment_checks_private;
DO $f$ DECLARE x text; BEGIN
 FOREACH x IN ARRAY ARRAY['hoopfeed','hoopgroups','clubgroup','fanfeed'] LOOP
 EXECUTE format('CREATE TABLE hoopcheck_comment_checks_private.%I (actor_id uuid,comment_id uuid)',x||'_checks');
 EXECUTE format('INSERT INTO hoopcheck_comment_checks_private.%I VALUES (''11111111-1111-4111-8111-111111111111'',''aaaaaaaa-aaaa-4aaa-8aaa-000000000071''),(''22222222-2222-4222-8222-222222222222'',''aaaaaaaa-aaaa-4aaa-8aaa-000000000072'')',x||'_checks');
 END LOOP;
END $f$;
UPDATE hoopcheck_export_private.policy SET enabled=true,scope_version='owned-records-v4-chat-attachments';
CREATE TEMP TABLE export_v4_policy AS SELECT to_jsonb(p)-'scope_version' AS settings FROM hoopcheck_export_private.policy p WHERE singleton;
\ir ../candidates/account_export_comment_checks_v5_review_only.sql
DO $policy$ BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_export_private.policy p CROSS JOIN export_v4_policy prev
  WHERE p.singleton AND p.enabled AND p.scope_version='owned-records-v5-comment-checks' AND to_jsonb(p)-'scope_version'=prev.settings)
 THEN RAISE EXCEPTION 'Live cutover paused service or changed control settings'; END IF;
END $policy$;
DO $proof$
DECLARE v text:='owned-records-v5-comment-checks'; picked uuid:='11111111-1111-4111-8111-111111111111';
BEGIN
 IF (SELECT count(*) FROM hoopcheck_export_private.comment_checks_owned(v,picked))<>4
 OR EXISTS(SELECT FROM hoopcheck_export_private.comment_checks_owned(v,picked) r WHERE r.payload->>'comment_id'<>'aaaaaaaa-aaaa-4aaa-8aaa-000000000071' OR (SELECT count(*) FROM jsonb_object_keys(r.payload))<>2)
 OR EXISTS(SELECT FROM hoopcheck_export_private.comment_checks_owned('owned-records-v4-chat-attachments',picked))
 OR has_function_privilege('authenticated','hoopcheck_export_private.comment_checks_owned(text,uuid)','EXECUTE')
 OR has_function_privilege('service_role','hoopcheck_export_private.comment_checks_owned(text,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Owner-only v5 projection failed'; END IF;
END $proof$;
CREATE TABLE public.player_team_season_claims(id uuid,player_id uuid,team_id uuid,womens_team_id uuid,season_start_year smallint,season_end_year smallint,start_date date,end_date date,verification_status text,created_at timestamptz);
CREATE TABLE public.historical_club_requests(id uuid,player_id uuid,historical_name text,country text,city text,league_name text,division text,basketball_type text,season_start_year smallint,season_end_year smallint,status text,resolved_snapshot_id uuid,created_at timestamptz);
INSERT INTO public.player_team_season_claims(id,player_id,verification_status) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000081','11111111-1111-4111-8111-111111111111','pending'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000082','22222222-2222-4222-8222-222222222222','verified');
INSERT INTO public.historical_club_requests(id,player_id,historical_name,status) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000083','11111111-1111-4111-8111-111111111111','Own historical intake','pending'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000084','22222222-2222-4222-8222-222222222222','Foreign historical intake','resolved');
DO $career$ BEGIN
 BEGIN
  PERFORM hoopcheck_export_private.historical_career_v5_owned('owned-records-v5-comment-checks','11111111-1111-4111-8111-111111111111');
  RAISE EXCEPTION 'Invalid success' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM <> 'Historical career projection unavailable' THEN RAISE; END IF;
 END;
END $career$;
\ir ../candidates/account_export_historical_career_projection_review_only.sql
CREATE SCHEMA hoopcheck_achievement_private;
CREATE TABLE hoopcheck_achievement_private.claims(id uuid,player_id uuid,kind text,title text,awarding_body text,awarded_on date,evidence_url text,status text,created_at timestamptz,reviewed_at timestamptz,review_note text,reviewed_by uuid);
INSERT INTO hoopcheck_achievement_private.claims(id,player_id,title,status,reviewed_by) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000085','11111111-1111-4111-8111-111111111111','Own award','pending','22222222-2222-4222-8222-222222222222'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-000000000086','22222222-2222-4222-8222-222222222222','Foreign award','approved',NULL);
-- A deployment with no scoped tables still fulfills a complete export of
-- existing standard reactions, without a scoped placeholder or missing rows.
UPDATE hoopcheck_export_private.jobs SET created_at=now()-interval '1 day';
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_active":"true","mfa":"true"}',false);
SELECT public.account_export_job('request','aaaaaaaa-aaaa-4aaa-8aaa-000000000073');
RESET ROLE;
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $proof$ BEGIN
 IF public.run_account_export_worker() IS DISTINCT FROM 'ready' THEN RAISE EXCEPTION 'v5 snapshot failed'; END IF;
END $proof$;
RESET ROLE;
DO $proof$ BEGIN
 IF (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id='aaaaaaaa-aaaa-4aaa-8aaa-000000000073' AND section='comment_checks')<>4
 OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id='aaaaaaaa-aaaa-4aaa-8aaa-000000000073' AND section='comment_checks' AND payload->>'comment_id'<>'aaaaaaaa-aaaa-4aaa-8aaa-000000000071')
 THEN RAISE EXCEPTION 'v5 worker omitted or crossed owner reactions'; END IF;
 IF (SELECT array_agg(payload->>'id' ORDER BY payload->>'id') FROM hoopcheck_export_private.records
   WHERE job_id='aaaaaaaa-aaaa-4aaa-8aaa-000000000073' AND section IN ('career_claims','historical_club_requests'))
   IS DISTINCT FROM ARRAY['aaaaaaaa-aaaa-4aaa-8aaa-000000000081','aaaaaaaa-aaaa-4aaa-8aaa-000000000083']
 THEN RAISE EXCEPTION 'v5 worker omitted or crossed owner Career Claims'; END IF;
 IF (SELECT array_agg(payload->>'id') FROM hoopcheck_export_private.records
   WHERE job_id='aaaaaaaa-aaaa-4aaa-8aaa-000000000073' AND section='player_achievement_claims')
   IS DISTINCT FROM ARRAY['aaaaaaaa-aaaa-4aaa-8aaa-000000000085']
 OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id='aaaaaaaa-aaaa-4aaa-8aaa-000000000073'
   AND section='player_achievement_claims' AND (payload?'reviewed_by' OR payload?'player_id'))
 THEN RAISE EXCEPTION 'v5 worker omitted or crossed owner achievement claims'; END IF;
END $proof$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_active":"true","mfa":"true"}',false);
SELECT public.account_export_job('cancel','aaaaaaaa-aaaa-4aaa-8aaa-000000000073');
RESET ROLE;
UPDATE hoopcheck_export_private.jobs SET created_at=now()-interval '1 day';
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","session_active":"true","mfa":"true"}',false);
SELECT public.account_export_job('request','aaaaaaaa-aaaa-4aaa-8aaa-000000000074');
RESET ROLE;
INSERT INTO hoopcheck_deletion_private.frozen_accounts(owner_id) VALUES('11111111-1111-4111-8111-111111111111');
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DO $proof$ BEGIN
 IF public.run_account_export_worker() IS DISTINCT FROM 'failed' THEN RAISE EXCEPTION 'v5 worker exported frozen owner'; END IF;
END $proof$;
RESET ROLE;
DO $proof$ BEGIN
 IF EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id='aaaaaaaa-aaaa-4aaa-8aaa-000000000074')
 THEN RAISE EXCEPTION 'frozen v5 owner records were written'; END IF;
END $proof$;
DELETE FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id='11111111-1111-4111-8111-111111111111';
-- The same function adds only the owner's rows once scoped history exists.
CREATE TABLE hoopcheck_comment_checks_private.scoped_fan_group_checks(actor_id uuid,comment_id uuid);
INSERT INTO hoopcheck_comment_checks_private.scoped_fan_group_checks VALUES
 ('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-000000000075'),
 ('22222222-2222-4222-8222-222222222222','aaaaaaaa-aaaa-4aaa-8aaa-000000000076');
DO $proof$ BEGIN
 IF (SELECT array_agg(payload->>'comment_id') FROM hoopcheck_export_private.comment_checks_owned('owned-records-v5-comment-checks','11111111-1111-4111-8111-111111111111')
 WHERE payload->>'surface'='scoped_fan_group') IS DISTINCT FROM ARRAY['aaaaaaaa-aaaa-4aaa-8aaa-000000000075']
 THEN RAISE EXCEPTION 'optional scoped projection missing or crossed owner'; END IF;
END $proof$;
-- Reset only disposable fixture data, emulating rollback before users post.
TRUNCATE hoopcheck_comment_checks_private.hoopfeed_checks,hoopcheck_comment_checks_private.hoopgroups_checks,
 hoopcheck_comment_checks_private.clubgroup_checks,hoopcheck_comment_checks_private.fanfeed_checks,
 hoopcheck_comment_checks_private.scoped_fan_group_checks,public.historical_club_requests,public.player_team_season_claims,
 hoopcheck_achievement_private.claims;
\ir ../candidates/account_export_comment_checks_v5_rollback_review_only.sql
DO $rollback$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc p CROSS JOIN export_v4_snapshot s WHERE p.oid='hoopcheck_export_private.work_one()'::regprocedure
 AND p.prosrc=s.prosrc AND p.proacl=s.proacl AND p.proowner=s.proowner AND p.proconfig=s.proconfig)
 OR to_regprocedure('hoopcheck_export_private.comment_checks_owned(text,uuid)') IS NOT NULL
 OR to_regprocedure('hoopcheck_export_private.historical_career_v5_owned(text,uuid)') IS NOT NULL
 OR to_regprocedure('hoopcheck_export_private.achievement_claims_v5_owned(text,uuid)') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.policy p CROSS JOIN export_v4_policy prev
 WHERE p.singleton AND p.enabled AND p.scope_version='owned-records-v4-chat-attachments' AND to_jsonb(p)-'scope_version'=prev.settings)
 THEN RAISE EXCEPTION 'v4 rollback differs or paused service'; END IF;
END $rollback$;
\echo PASS: owner-only comment Check projections, older scopes isolated, no raw access, exact v4 rollback
