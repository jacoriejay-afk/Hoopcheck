-- REVIEW ONLY. No hosted execution authorized. Restrictive policy layers
-- over every permissive Storage policy, scopes only the DM bucket and
-- applies to authenticated and anon. No service-role/other bucket changes.
-- Atomically hold media sending too: media_enabled=false alone does not fence
-- Storage, and this policy alone does not fence the send RPC. Keep text DM enabled.
-- Rehearsal: replace terminal COMMIT with ROLLBACK; never run on a hosted DB
-- based on this review-only source. Exact current readback required.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
-- Drain existing sends that already took an ACCESS SHARE lock on config.
LOCK TABLE hoop_dm_private.config IN ACCESS EXCLUSIVE MODE;
LOCK TABLE storage.objects IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE hoop_dm_private.message_attachments IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE hoop_dm_private.machine_scans IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF (SELECT count(*) FROM hoop_dm_private.config)<>1
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND media_enabled)
 OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoop-dm-media' AND public=false)
 OR NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='storage' AND c.relname='objects' AND c.relrowsecurity)
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoop-dm-media')
 OR EXISTS(SELECT FROM hoop_dm_private.message_attachments)
 OR EXISTS(SELECT FROM hoop_dm_private.machine_scans)
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
 AND ((policyname='hoop_dm_media_insert' AND cmd='INSERT' AND roles=ARRAY['authenticated']::name[] AND with_check='((bucket_id = ''hoop-dm-media''::text) AND hoop_dm_private.media_upload_ok(name))')
 OR (policyname='hoop_dm_media_select' AND cmd='SELECT' AND roles=ARRAY['authenticated']::name[] AND qual='((bucket_id = ''hoop-dm-media''::text) AND hoop_dm_private.media_read_ok(name))')
 OR (policyname='hoop_dm_media_delete' AND cmd='DELETE' AND roles=ARRAY['authenticated']::name[] AND qual='((bucket_id = ''hoop-dm-media''::text) AND hoop_dm_private.media_delete_ok(name))')))<>3
 OR EXISTS(SELECT FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='hoop_dm_media_emergency_hold')
 THEN RAISE EXCEPTION 'DM emergency hold baseline changed; stop and reconcile'; END IF;
END $guard$;
UPDATE hoop_dm_private.config SET media_enabled=false WHERE singleton AND enabled AND media_enabled;
CREATE POLICY hoop_dm_media_emergency_hold ON storage.objects AS RESTRICTIVE
 FOR ALL TO anon, authenticated
 USING (bucket_id IS DISTINCT FROM 'hoop-dm-media')
 WITH CHECK (bucket_id IS DISTINCT FROM 'hoop-dm-media');
COMMIT;
-- Reversible removal (only after immutable access, private classification and
-- retention gates pass, and exact current policy definition is rechecked):
-- DROP POLICY hoop_dm_media_emergency_hold ON storage.objects;
-- UPDATE hoop_dm_private.config SET media_enabled=true WHERE singleton;
-- Do not restore until full corrected admission/moderation/retention gates pass.
