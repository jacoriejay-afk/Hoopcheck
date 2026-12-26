-- REVIEW ONLY / isolated provider fixture ACL containment. No hosted execution.
-- Two legacy Storage permissive predicates depend directly on relations whose
-- anon/authenticated table AND column SELECT grants are absent. PostgreSQL
-- checks relation ACLs at planning regardless of bucket predicate; even an
-- unrelated signed INSERT/SELECT errors. Do not restore legacy media via
-- SECURITY DEFINER or broad grants: the existing Build25 message attachment
-- hold is active and legacy bucket+rows are empty. Preserve effective denial.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
LOCK TABLE hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_config IN SHARE MODE NOWAIT;
DO $g$
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND NOT media_enabled AND NOT media_video_enabled)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.machine_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopchat-attachments' AND NOT public)
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopchat-attachments')
 OR EXISTS(SELECT FROM public.player_contact_messages WHERE attachment_path IS NOT NULL)
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id IN('hoop-dm-media','hoopcheck-dm-version-proof'))
 OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap WHERE phase NOT IN('stopped','closed'))
 OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit WHERE phase NOT IN('retired','finished'))
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%')<>42
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '82de8e35f66e258d1bcd07399af18eb6'
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'dm_provider_fixture_%')<>8
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '32e218a65fbcc682c25eb23fec918669'
 OR (SELECT md5(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='hoopchat attachment participant read' AND permissive='PERMISSIVE' AND cmd='SELECT' AND roles=ARRAY['authenticated']::name[]) IS DISTINCT FROM '1abcbe8eeb394dd9ed7de094a913d2ad'
 OR (SELECT md5(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='hoopchat attachment sender upload' AND permissive='PERMISSIVE' AND cmd='INSERT' AND roles=ARRAY['authenticated']::name[]) IS DISTINCT FROM 'd81a49f1d18915edef06fb0c90ed8615'
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='player_contact_messages' AND policyname IN('build25_dm_attachment_hold_insert','build25_dm_attachment_hold_update') AND permissive='RESTRICTIVE' AND roles=ARRAY['anon','authenticated']::name[] AND ((cmd='INSERT' AND qual IS NULL) OR (cmd='UPDATE' AND qual='(attachment_path IS NULL)')) AND with_check='((attachment_path IS NULL) AND (attachment_mime IS NULL) AND (attachment_size_bytes IS NULL) AND (attachment_kind IS NULL) AND (attachment_duration_ms IS NULL) AND (moderation_status = ''approved''::text))')<>2
 OR EXISTS(SELECT FROM pg_class c CROSS JOIN (VALUES('anon'),('authenticated')) AS role(name) WHERE c.oid IN('public.player_contact_requests'::regclass,'public.player_contact_messages'::regclass)
 AND (NOT c.relrowsecurity OR has_table_privilege(role.name,c.oid,'SELECT,INSERT,UPDATE,DELETE') OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege(role.name,c.oid,a.attnum,'SELECT'))))
 THEN RAISE EXCEPTION 'legacy attachment hold or exact isolated baseline changed; no repair authorized'; END IF;
END $g$;
-- Keep policy identities, command, role and permissive status. A false
-- permissive policy never grants access. No other policy or bucket changes.
ALTER POLICY "hoopchat attachment participant read" ON storage.objects USING (false);
ALTER POLICY "hoopchat attachment sender upload" ON storage.objects WITH CHECK (false);
DO $v$
BEGIN
 IF (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%')<>42
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '5400ed8683dc13c853d49462caccfe3f'
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%' AND policyname NOT IN('hoopchat attachment participant read','hoopchat attachment sender upload')) IS DISTINCT FROM '04880715d1ff938884df7b45da425723'
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '32e218a65fbcc682c25eb23fec918669'
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND permissive='PERMISSIVE' AND roles=ARRAY['authenticated']::name[] AND ((policyname='hoopchat attachment participant read' AND cmd='SELECT' AND qual='false' AND with_check IS NULL) OR (policyname='hoopchat attachment sender upload' AND cmd='INSERT' AND qual IS NULL AND with_check='false')))<>2
 OR EXISTS(SELECT FROM pg_depend d JOIN pg_policy p ON d.classid='pg_policy'::regclass AND d.objid=p.oid AND d.refclassid='pg_class'::regclass WHERE p.polrelid='storage.objects'::regclass AND d.refobjid IN('public.player_contact_requests'::regclass,'public.player_contact_messages'::regclass))
 OR EXISTS(SELECT FROM pg_class c CROSS JOIN (VALUES('anon'),('authenticated')) AS role(name) WHERE c.oid IN('public.player_contact_requests'::regclass,'public.player_contact_messages'::regclass)
 AND (has_table_privilege(role.name,c.oid,'SELECT,INSERT,UPDATE,DELETE') OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege(role.name,c.oid,a.attnum,'SELECT'))))
 THEN RAISE EXCEPTION 'legacy hold or unrelated Storage policies/ACL diverged'; END IF;
END $v$;
ROLLBACK;
