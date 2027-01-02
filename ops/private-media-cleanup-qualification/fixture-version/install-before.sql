-- Test-only operator fragment. Materialize with prepare.mjs after independent review.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
SELECT set_config('hc_version.run', :'run_id', true) AS ignored \gset
SELECT set_config('hc_version.revision', :'revision', true) AS ignored \gset
DO $guard$
BEGIN
 IF current_user<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR current_setting('hc_version.run') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 OR current_setting('hc_version.revision') !~ '^[0-9a-f]{40}$'
 OR to_regnamespace('hc_group_version_install') IS NOT NULL
 OR to_regnamespace('hc_media_qual_private') IS NOT NULL
 THEN RAISE EXCEPTION 'Exact isolated Test and fresh installation required'; END IF;
END $guard$;
LOCK TABLE hoopcheck_private_group.media IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE hoopcheck_private_group.media_switch IN ACCESS EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF (SELECT count(*) FROM hoopcheck_private_group.media_switch WHERE id=true AND NOT enabled)<>1
 OR EXISTS(SELECT FROM hoopcheck_private_group.media)
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopchat-group-private')
 OR EXISTS(SELECT FROM pg_attribute WHERE attrelid='hoopcheck_private_group.media'::regclass AND attname='object_version' AND NOT attisdropped)
 THEN RAISE EXCEPTION 'Empty disabled group media baseline required'; END IF;
END $guard$;
CREATE SCHEMA hc_group_version_install;
REVOKE ALL ON SCHEMA hc_group_version_install FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hc_group_version_install.binding (
 singleton boolean PRIMARY KEY CHECK(singleton), run_id uuid NOT NULL, revision text NOT NULL
);
INSERT INTO hc_group_version_install.binding VALUES
 (true,current_setting('hc_version.run')::uuid,current_setting('hc_version.revision'));
CREATE TABLE hc_group_version_install.routines (
 signature text PRIMARY KEY, expected_md5 text, expected_acl text,
 before_def text, after_md5 text, after_acl text
);
ALTER TABLE hc_group_version_install.binding ENABLE ROW LEVEL SECURITY;
ALTER TABLE hc_group_version_install.routines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hc_group_version_install FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO hc_group_version_install.routines(signature,expected_md5,expected_acl) VALUES
 ('public.hoopchat_may_upload_private_group_media(text,text)','2eccee637aed2d63edf224732cdb06bd','{postgres=X/postgres,authenticated=X/postgres}'),
 ('public.hoopchat_private_group_media_index(uuid,uuid[])','783f4640ef3af1f8d221b94205fe2a2c','{postgres=X/postgres,authenticated=X/postgres}'),
 ('public.hoopchat_reserve_private_group_media(uuid,uuid,uuid,text,integer)','76900835794d0dcf929e3c9faf88c674','{postgres=X/postgres,authenticated=X/postgres}'),
 ('public.hoopchat_resolve_private_group_media(uuid,uuid)','cd500a660ccf767c5aefeaa5bfbecad8','{postgres=X/postgres,authenticated=X/postgres}'),
 ('public.hoopchat_review_private_group_media(uuid,uuid,text,boolean)','e1693a57e5665d140df415bd0e0ebce4','{postgres=X/postgres,service_role=X/postgres}'),
 ('public.hoopchat_private_group_media_object(uuid)',NULL,NULL),
 ('public.hoopchat_finalize_private_group_media(uuid,uuid,text,text)',NULL,NULL);
DO $guard$
DECLARE r record; p pg_proc;
BEGIN
 FOR r IN SELECT * FROM hc_group_version_install.routines LOOP
  SELECT * INTO p FROM pg_proc WHERE oid=to_regprocedure(r.signature);
  IF r.expected_md5 IS NULL THEN
   IF FOUND THEN RAISE EXCEPTION 'Unexpected new routine baseline'; END IF;
  ELSE
   IF NOT FOUND OR pg_get_userbyid(p.proowner)<>'postgres' OR NOT p.prosecdef
    OR md5(pg_get_functiondef(p.oid)) IS DISTINCT FROM r.expected_md5
    OR p.proacl::text IS DISTINCT FROM r.expected_acl
   THEN RAISE EXCEPTION 'Routine baseline mismatch: %',r.signature; END IF;
   UPDATE hc_group_version_install.routines SET before_def=pg_get_functiondef(p.oid) WHERE signature=r.signature;
  END IF;
 END LOOP;
END $guard$;
-- Pinned integrity candidate body follows. The global switch stays off.

