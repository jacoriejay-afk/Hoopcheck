
-- Capture exact installed definitions and ACLs for guarded restoration.
DO $guard$
BEGIN
 IF EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('public.hoopchat_review_private_group_media(uuid,uuid,text,boolean)'))
 OR to_regprocedure('public.hoopchat_private_group_media_object(uuid)') IS NULL
 OR to_regprocedure('public.hoopchat_finalize_private_group_media(uuid,uuid,text,text)') IS NULL
 OR NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid='hoopcheck_private_group.media'::regclass
  AND attname='object_version' AND atttypid='text'::regtype AND NOT attisdropped)
 OR EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE enabled)
 OR EXISTS(SELECT FROM hoopcheck_private_group.media)
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopchat-group-private')
 THEN RAISE EXCEPTION 'Unexpected installed baseline'; END IF;
END $guard$;
UPDATE hc_group_version_install.routines r SET
 after_md5=(SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p WHERE p.oid=to_regprocedure(r.signature)),
 after_acl=(SELECT p.proacl::text FROM pg_proc p WHERE p.oid=to_regprocedure(r.signature));
COMMIT;

