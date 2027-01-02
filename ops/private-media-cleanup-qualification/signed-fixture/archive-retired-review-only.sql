-- Review only. Preserve the exact retired Test journals before a fresh install.
-- This does not qualify media or authorize a run. Failure rolls back all DDL.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path=public,extensions;
SELECT set_config('hc_archive.run', :'run_id', true) AS ignored \gset
SELECT set_config('hc_archive.fence', :'fence', true) AS ignored \gset
SELECT set_config('hc_archive.revision', :'revision', true) AS ignored \gset
SELECT set_config('hc_archive.github_run', :'github_run', true) AS ignored \gset
DO $guard$
BEGIN
 IF current_user<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR to_regnamespace('hc_fixture_private') IS NULL OR to_regnamespace('hc_media_qual_private') IS NULL
 OR to_regnamespace('hc_fixture_archive_v1') IS NOT NULL OR to_regnamespace('hc_media_qual_archive_v1') IS NOT NULL
 THEN RAISE EXCEPTION 'Exact isolated retired installation required'; END IF;
END $guard$;
-- Match the existing writer lock order. DDL locks time out rather than
-- terminating sessions or waiting indefinitely.
SELECT pg_advisory_xact_lock(781240,92);
LOCK TABLE storage.objects IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE hc_fixture_private.installation,hc_fixture_private.runs,hc_fixture_private.accounts,
 hc_fixture_private.slots,hc_media_qual_private.permit,hc_media_qual_private.objects IN ACCESS EXCLUSIVE MODE;
DO $archive$
DECLARE fp text; a hc_fixture_private.accounts; r hc_fixture_private.runs; x record;
 before_rows jsonb:='{}'; row_hash text; after_hash text; target text; table_name text;
BEGIN
 -- CATALOG_FINGERPRINT
WITH ns AS (
 SELECT oid,nspname,nspowner,nspacl FROM pg_namespace
 WHERE nspname IN ('hc_fixture_private','hc_media_qual_private')
), procs AS (
 SELECT p.* FROM pg_proc p WHERE p.pronamespace IN (SELECT oid FROM ns)
 OR p.oid=to_regprocedure('public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)')
), rels AS (
 SELECT c.* FROM pg_class c WHERE c.relnamespace IN (SELECT oid FROM ns)
), entries AS (
 SELECT 'schema:'||nspname||':'||nspowner::text||':'||coalesce(nspacl::text,'') AS v FROM ns
 UNION ALL SELECT 'proc:'||oid::text||':'||proowner::text||':'||coalesce(proacl::text,'')||':'||pg_get_functiondef(oid) FROM procs
 UNION ALL SELECT 'rel:'||oid::text||':'||relname||':'||relkind::text||':'||relowner::text||':'||coalesce(relacl::text,'')||':'||relrowsecurity::text||':'||relforcerowsecurity::text FROM rels
 UNION ALL SELECT 'col:'||att.attrelid::text||':'||att.attnum::text||':'||att.attname||':'||att.atttypid::text||':'||att.attnotnull::text||':'||coalesce(att.attacl::text,'')||':'||coalesce(pg_get_expr(d.adbin,d.adrelid),'') FROM pg_attribute att LEFT JOIN pg_attrdef d ON d.adrelid=att.attrelid AND d.adnum=att.attnum WHERE att.attrelid IN (SELECT oid FROM rels) AND att.attnum>0 AND NOT att.attisdropped
 UNION ALL SELECT 'constraint:'||c.oid::text||':'||pg_get_constraintdef(c.oid,true) FROM pg_constraint c WHERE c.connamespace IN (SELECT oid FROM ns)
 UNION ALL SELECT 'index:'||i.indexrelid::text||':'||pg_get_indexdef(i.indexrelid) FROM pg_index i WHERE i.indrelid IN (SELECT oid FROM rels)
 UNION ALL SELECT 'trigger:'||t.oid::text||':'||t.tgenabled::text||':'||pg_get_triggerdef(t.oid,true) FROM pg_trigger t WHERE NOT t.tgisinternal AND (t.tgfoid IN (SELECT oid FROM procs) OR t.tgrelid IN (SELECT oid FROM rels))
 UNION ALL SELECT 'policy:'||p.oid::text||':'||p.polname||':'||p.polcmd::text||':'||p.polpermissive::text||':'||p.polroles::text||':'||coalesce(pg_get_expr(p.polqual,p.polrelid),'')||':'||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'') FROM pg_policy p WHERE p.polrelid IN (SELECT oid FROM rels)
)
SELECT md5(string_agg(v,E'\n' ORDER BY v COLLATE "C")) INTO fp FROM entries
 ;
 -- The pin includes private definitions, ACLs, table structure and all
 -- dependent triggers, plus the public cleanup coordinator.
 IF fp IS DISTINCT FROM 'df42d5a522a41874eff6a4234f8f7880'
 THEN RAISE EXCEPTION 'Retired catalog drift; preserve and review'; END IF;
 SELECT * INTO STRICT a FROM hc_fixture_private.accounts WHERE singleton FOR UPDATE;
 SELECT * INTO STRICT r FROM hc_fixture_private.runs WHERE run_id=a.run_id FOR UPDATE;
 IF a.run_id::text<>current_setting('hc_archive.run') OR a.fence::text<>current_setting('hc_archive.fence')
 OR a.revision<>current_setting('hc_archive.revision') OR a.github_run<>current_setting('hc_archive.github_run')
 OR r.fence<>a.fence OR r.revision<>a.revision OR r.github_run<>a.github_run
 OR r.owner_id IS DISTINCT FROM a.owner_id OR r.peer_id IS DISTINCT FROM a.peer_id
 OR a.state<>'retired' OR r.phase<>'retired'
 OR (SELECT count(*) FROM hc_fixture_private.runs)<>1
 OR (SELECT count(*) FROM hc_fixture_private.accounts)<>1
 OR (SELECT count(*) FROM hc_fixture_private.slots WHERE run_id=r.run_id)<>4
 OR EXISTS(SELECT FROM hc_fixture_private.slots WHERE run_id<>r.run_id OR state NOT IN ('pending','absent'))
 OR NOT EXISTS(SELECT FROM hc_fixture_private.installation WHERE singleton AND removed AND signing_key IS NULL)
 OR NOT hc_fixture_private.baseline() OR NOT hc_media_qual_private.hooks_ok()
 OR EXISTS(SELECT FROM hc_media_qual_private.permit WHERE phase NOT IN ('retired','aborted')
    OR run_id<>r.run_id OR fence<>r.fence OR owner_id<>r.owner_id OR revision<>r.revision OR github_run<>r.github_run)
 OR has_function_privilege('service_role','public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Exact retired binding and disabled gates required'; END IF;
 IF EXISTS(SELECT FROM auth.users WHERE id IN (a.owner_id,a.peer_id)
   OR raw_app_meta_data->>'hc_fixture_run'=a.run_id::text)
 OR EXISTS(SELECT FROM public.profiles WHERE id IN (a.owner_id,a.peer_id))
 OR EXISTS(SELECT FROM auth.identities WHERE user_id IN (a.owner_id,a.peer_id))
 OR EXISTS(SELECT FROM auth.sessions WHERE user_id IN (a.owner_id,a.peer_id) OR id=ANY(a.auth_session_ids))
 OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id IN (a.owner_id::text,a.peer_id::text)
   OR session_id=ANY(a.auth_session_ids) OR id=ANY(a.auth_refresh_ids))
 OR EXISTS(SELECT FROM auth.mfa_factors WHERE user_id IN (a.owner_id,a.peer_id) OR id=ANY(a.auth_factor_ids))
 OR EXISTS(SELECT FROM auth.mfa_challenges WHERE factor_id=ANY(a.auth_factor_ids))
 OR EXISTS(SELECT FROM auth.mfa_amr_claims WHERE session_id=ANY(a.auth_session_ids))
 OR EXISTS(SELECT FROM auth.mfa_recovery_code_sets WHERE user_id IN (a.owner_id,a.peer_id) OR mfa_factor_id=ANY(a.auth_factor_ids))
 OR EXISTS(SELECT FROM storage.objects o WHERE o.owner_id IN (a.owner_id::text,a.peer_id::text)
   OR EXISTS(SELECT FROM hc_fixture_private.slots s WHERE s.bucket=o.bucket_id AND s.path=o.name))
 OR EXISTS(SELECT FROM pg_policy p JOIN hc_fixture_private.installation i ON i.singleton
   WHERE p.polrelid='storage.objects'::regclass AND
    ((p.polname='private_group_media_upload_gate' AND pg_get_expr(p.polwithcheck,p.polrelid) IS DISTINCT FROM i.original_gate)
     OR (p.polname='hoop_dm_media_emergency_hold' AND pg_get_expr(p.polwithcheck,p.polrelid) IS DISTINCT FROM i.original_dm_gate)))
 OR EXISTS(SELECT FROM pg_policy WHERE polrelid='storage.objects'::regclass AND polname='hc_fixture_exact_insert')
 OR to_regprocedure('public.hc_private_fixture_begin(uuid,uuid,text)') IS NOT NULL
 OR to_regprocedure('public.hc_private_fixture_control(text,uuid,uuid,integer,uuid,text,text)') IS NOT NULL
 OR to_regprocedure('public.hc_private_fixture_upload_ok(text,text,text)') IS NOT NULL
 OR to_regprocedure('public.hc_private_fixture_operator(text,uuid,uuid,text,text,text,text,uuid,text,boolean,jsonb)') IS NOT NULL
 THEN RAISE EXCEPTION 'Retirement or policy restoration evidence changed'; END IF;
 -- Hash each complete row set before moving it. Values never leave SQL.
 FOR x IN SELECT * FROM (VALUES
  ('hc_fixture_private','hc_fixture_archive_v1','installation'),
  ('hc_fixture_private','hc_fixture_archive_v1','runs'),
  ('hc_fixture_private','hc_fixture_archive_v1','accounts'),
  ('hc_fixture_private','hc_fixture_archive_v1','slots'),
  ('hc_media_qual_private','hc_media_qual_archive_v1','permit'),
  ('hc_media_qual_private','hc_media_qual_archive_v1','objects')) v(old_schema,new_schema,rel)
 LOOP
  EXECUTE format('SELECT md5(coalesce(string_agg(md5(to_jsonb(t)::text), '''' ORDER BY md5(to_jsonb(t)::text)),'''')) FROM %I.%I t',x.old_schema,x.rel) INTO row_hash;
  before_rows:=before_rows||jsonb_build_object(x.new_schema||'.'||x.rel,row_hash);
 END LOOP;
 -- Remove only the eight verified external writer hooks. The private
 -- permit_guard stays with its historical table.
 DROP TRIGGER hc_media_qual_storage ON storage.objects;
 DROP TRIGGER hc_media_qual_dm ON hoop_dm_private.message_attachments;
 DROP TRIGGER hc_media_qual_group ON hoopcheck_private_group.media;
 DROP TRIGGER hc_media_qual_dm_message ON hoop_dm_private.messages;
 DROP TRIGGER hc_media_qual_group_message ON hoopcheck_private_group.messages;
 DROP TRIGGER hc_media_qual_dm_conversation ON hoop_dm_private.conversations;
 DROP TRIGGER hc_media_qual_group_parent ON hoopcheck_private_group.groups;
 DROP TRIGGER hc_media_qual_group_member ON hoopcheck_private_group.members;
 ALTER SCHEMA hc_fixture_private RENAME TO hc_fixture_archive_v1;
 ALTER SCHEMA hc_media_qual_private RENAME TO hc_media_qual_archive_v1;
 ALTER FUNCTION public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)
  SET SCHEMA hc_media_qual_archive_v1;
 REVOKE ALL ON SCHEMA hc_fixture_archive_v1,hc_media_qual_archive_v1 FROM PUBLIC,anon,authenticated,service_role;
 REVOKE ALL ON ALL TABLES IN SCHEMA hc_fixture_archive_v1,hc_media_qual_archive_v1 FROM PUBLIC,anon,authenticated,service_role;
 REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hc_fixture_archive_v1,hc_media_qual_archive_v1 FROM PUBLIC,anon,authenticated,service_role;
 CREATE FUNCTION hc_fixture_archive_v1.reject_write() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
 BEGIN RAISE EXCEPTION 'Retired audit journal is read only'; END $f$;
 REVOKE ALL ON FUNCTION hc_fixture_archive_v1.reject_write() FROM PUBLIC,anon,authenticated,service_role;
 FOR x IN SELECT * FROM (VALUES
  ('hc_fixture_archive_v1','installation'),('hc_fixture_archive_v1','runs'),
  ('hc_fixture_archive_v1','accounts'),('hc_fixture_archive_v1','slots'),
  ('hc_media_qual_archive_v1','permit'),('hc_media_qual_archive_v1','objects')) v(s,rel)
 LOOP
  EXECUTE format('CREATE TRIGGER aaa_archive_readonly BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON %I.%I FOR EACH STATEMENT EXECUTE FUNCTION hc_fixture_archive_v1.reject_write()',x.s,x.rel);
  EXECUTE format('SELECT md5(coalesce(string_agg(md5(to_jsonb(t)::text), '''' ORDER BY md5(to_jsonb(t)::text)),'''')) FROM %I.%I t',x.s,x.rel) INTO after_hash;
  IF after_hash IS DISTINCT FROM before_rows->>(x.s||'.'||x.rel)
  THEN RAISE EXCEPTION 'Audit row preservation failed'; END IF;
 END LOOP;
 IF to_regnamespace('hc_fixture_private') IS NOT NULL OR to_regnamespace('hc_media_qual_private') IS NOT NULL
 OR to_regprocedure('public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)') IS NOT NULL
 THEN RAISE EXCEPTION 'Fresh installation names remain occupied'; END IF;
END $archive$;
ROLLBACK;
