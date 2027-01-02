-- Review-only. Preserve the private audit journal; never drop it with CASCADE.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
SELECT set_config('hc_fixture.run', :'run_id', true) AS ignored \gset
SELECT set_config('hc_fixture.revision', :'revision', true) AS ignored \gset
DO $guard$
BEGIN
 IF current_user<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR to_regnamespace('hc_fixture_private') IS NULL
 THEN RAISE EXCEPTION 'Exact isolated Test installation required'; END IF;
END $guard$;
LOCK TABLE storage.objects IN SHARE ROW EXCLUSIVE MODE;
SELECT hc_fixture_private.lock_run();
DO $restore$
DECLARE i hc_fixture_private.installation; x record; p pg_proc; gate text; dm text; ins text; trig text; hooks_now jsonb; open_permit boolean; auth_trigger text; auth_token_trigger text;
BEGIN
 SELECT * INTO STRICT i FROM hc_fixture_private.installation WHERE singleton FOR UPDATE;
 IF i.removed OR EXISTS(SELECT FROM hc_fixture_private.runs WHERE phase<>'retired')
 OR (EXISTS(SELECT FROM hc_fixture_private.runs) AND NOT EXISTS(SELECT FROM hc_fixture_private.runs
  WHERE run_id::text=current_setting('hc_fixture.run') AND revision=current_setting('hc_fixture.revision') AND phase='retired'))
 THEN RAISE EXCEPTION 'Exact retired fixture binding required'; END IF;
 IF NOT EXISTS(SELECT FROM hc_fixture_private.accounts WHERE run_id::text=current_setting('hc_fixture.run')
  AND revision=current_setting('hc_fixture.revision') AND state='retired')
 THEN RAISE EXCEPTION 'Synthetic account retirement required'; END IF;
 SELECT pg_get_triggerdef(oid) INTO auth_trigger FROM pg_trigger WHERE tgrelid='auth.users'::regclass
  AND tgname='hc_fixture_auth_delete' AND tgenabled IN ('O','A') AND NOT tgisinternal;
 SELECT pg_get_triggerdef(oid) INTO auth_token_trigger FROM pg_trigger WHERE tgrelid='auth.refresh_tokens'::regclass
  AND tgname='hc_fixture_refresh_guard' AND tgenabled IN ('O','A') AND NOT tgisinternal;
 IF auth_trigger IS DISTINCT FROM i.auth_trigger OR auth_token_trigger IS DISTINCT FROM i.auth_token_trigger
 THEN RAISE EXCEPTION 'Auth guard drift'; END IF;
 IF has_function_privilege('service_role',
  'public.hc_private_fixture_operator(text,uuid,uuid,text,text,text,text,uuid,text,boolean,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Coordinator execution must be revoked'; END IF;
 IF NOT hc_fixture_private.baseline() OR EXISTS(SELECT FROM storage.objects o
  JOIN hc_fixture_private.runs r ON o.owner_id IN (r.owner_id::text,r.peer_id::text)
  WHERE o.bucket_id IN ('hoop-dm-media','hoopchat-group-private'))
 THEN RAISE EXCEPTION 'Disabled media and empty fixture required'; END IF;
 IF to_regclass('hc_media_qual_private.permit') IS NOT NULL THEN
  EXECUTE 'SELECT EXISTS(SELECT FROM hc_media_qual_private.permit WHERE phase NOT IN (''retired'',''aborted''))' INTO open_permit;
  IF open_permit THEN RAISE EXCEPTION 'Cleanup permit must be retired'; END IF;
 END IF;
 IF to_regprocedure('public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)') IS NOT NULL
 AND has_function_privilege('service_role',to_regprocedure('public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)'),'EXECUTE')
 THEN RAISE EXCEPTION 'Cleanup execution must be revoked'; END IF;
 SELECT pg_get_expr(polwithcheck,polrelid) INTO gate FROM pg_policy
  WHERE polrelid='storage.objects'::regclass AND polname='private_group_media_upload_gate';
 SELECT pg_get_expr(polwithcheck,polrelid) INTO dm FROM pg_policy
  WHERE polrelid='storage.objects'::regclass AND polname='hoop_dm_media_emergency_hold';
 SELECT pg_get_expr(polwithcheck,polrelid) INTO ins FROM pg_policy
  WHERE polrelid='storage.objects'::regclass AND polname='hc_fixture_exact_insert';
 SELECT pg_get_triggerdef(oid) INTO trig FROM pg_trigger WHERE tgrelid='storage.objects'::regclass
  AND tgname='hc_fixture_capture' AND tgenabled IN ('O','A') AND NOT tgisinternal;
 SELECT jsonb_object_agg(tgrelid::regclass::text||':'||tgname,pg_get_triggerdef(oid)) INTO hooks_now
 FROM pg_trigger WHERE NOT tgisinternal AND tgenabled IN ('O','A') AND
  (tgfoid=to_regprocedure('hc_fixture_private.guard_context()') OR
   (tgrelid='storage.objects'::regclass AND tgname IN ('hc_fixture_a_insert_fence','hc_fixture_commit')));
 IF hc_fixture_private.policy_state() IS DISTINCT FROM i.policies OR hooks_now IS DISTINCT FROM i.hooks
 OR gate IS DISTINCT FROM i.installed_gate OR dm IS DISTINCT FROM i.installed_dm_gate OR ins IS DISTINCT FROM i.insert_gate
 OR trig IS DISTINCT FROM i.capture_trigger OR i.functions IS NULL
 THEN RAISE EXCEPTION 'Fixture installation drift; preserve for review'; END IF;
 FOR x IN SELECT * FROM jsonb_each_text(i.functions) LOOP
  SELECT * INTO p FROM pg_proc WHERE oid=x.key::oid;
  IF NOT FOUND OR pg_get_userbyid(p.proowner)<>'postgres'
  OR (md5(pg_get_functiondef(p.oid))||':'||coalesce(p.proacl::text,'')||':'||p.proowner::text)
   IS DISTINCT FROM x.value THEN RAISE EXCEPTION 'Fixture function drift'; END IF;
 END LOOP;
 EXECUTE format('ALTER POLICY hoop_dm_media_emergency_hold ON storage.objects WITH CHECK (%s)',i.original_dm_gate);
 EXECUTE format('ALTER POLICY private_group_media_upload_gate ON storage.objects WITH CHECK (%s)',i.original_gate);
END $restore$;
DROP TRIGGER hc_fixture_auth_delete ON auth.users;
DROP TRIGGER hc_fixture_refresh_guard ON auth.refresh_tokens;
DROP TRIGGER hc_fixture_dm_conversation ON hoop_dm_private.conversations;
DROP TRIGGER hc_fixture_dm_message ON hoop_dm_private.messages;
DROP TRIGGER hc_fixture_dm_attachment ON hoop_dm_private.message_attachments;
DROP TRIGGER hc_fixture_group ON hoopcheck_private_group.groups;
DROP TRIGGER hc_fixture_member ON hoopcheck_private_group.members;
DROP TRIGGER hc_fixture_group_message ON hoopcheck_private_group.messages;
DROP TRIGGER hc_fixture_group_media ON hoopcheck_private_group.media;
DROP POLICY hc_fixture_exact_insert ON storage.objects;
DROP TRIGGER hc_fixture_capture ON storage.objects;
DROP TRIGGER hc_fixture_a_insert_fence ON storage.objects;
DROP TRIGGER hc_fixture_commit ON storage.objects;
DROP FUNCTION public.hc_private_fixture_upload_ticket(uuid,uuid,integer);
DROP FUNCTION public.hc_private_fixture_operator(text,uuid,uuid,text,text,text,text,uuid,text,boolean,jsonb);
DROP FUNCTION public.hc_private_fixture_begin(uuid,uuid,text);
DROP FUNCTION public.hc_private_fixture_control(text,uuid,uuid,integer,uuid,text,text);
DROP FUNCTION public.hc_private_fixture_upload_ok(text,text,text);
UPDATE hc_fixture_private.installation SET removed=true,signing_key=NULL WHERE singleton;
DO $check$
BEGIN
 IF (SELECT pg_get_expr(polwithcheck,polrelid) FROM pg_policy
  WHERE polrelid='storage.objects'::regclass AND polname='private_group_media_upload_gate')
  IS DISTINCT FROM (SELECT original_gate FROM hc_fixture_private.installation WHERE singleton)
 OR (SELECT pg_get_expr(polwithcheck,polrelid) FROM pg_policy
  WHERE polrelid='storage.objects'::regclass AND polname='hoop_dm_media_emergency_hold')
  IS DISTINCT FROM (SELECT original_dm_gate FROM hc_fixture_private.installation WHERE singleton)
 THEN RAISE EXCEPTION 'Original policy was not restored'; END IF;
END $check$;
ROLLBACK;
