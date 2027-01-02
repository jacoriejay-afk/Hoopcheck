-- Test-only operator restoration. Requires the exact installation binding.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
SELECT set_config('hc_version.run', :'run_id', true) AS ignored \gset
SELECT set_config('hc_version.revision', :'revision', true) AS ignored \gset
DO $guard$
BEGIN
 IF current_user<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR to_regnamespace('hc_group_version_install') IS NULL
 THEN RAISE EXCEPTION 'Exact isolated Test installation required'; END IF;
END $guard$;
LOCK TABLE hoopcheck_private_group.media IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE hoopcheck_private_group.media_switch IN ACCESS EXCLUSIVE MODE;
DO $restore$
DECLARE r record; p pg_proc; active boolean;
BEGIN
 IF NOT EXISTS(SELECT FROM hc_group_version_install.binding WHERE singleton
   AND run_id::text=current_setting('hc_version.run') AND revision=current_setting('hc_version.revision'))
 OR (SELECT count(*) FROM hc_group_version_install.routines)<>7
 OR EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE enabled)
 OR EXISTS(SELECT FROM hoopcheck_private_group.media)
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopchat-group-private')
 THEN RAISE EXCEPTION 'Exact binding and empty disabled group media required'; END IF;
 IF to_regclass('hc_media_qual_private.permit') IS NOT NULL THEN
  EXECUTE 'SELECT EXISTS(SELECT FROM hc_media_qual_private.permit WHERE phase<>''retired'')' INTO active;
  IF active THEN RAISE EXCEPTION 'Cleanup permit remains open'; END IF;
 END IF;
 IF to_regprocedure('public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)') IS NOT NULL THEN
  IF has_function_privilege('service_role',to_regprocedure('public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)'),'EXECUTE')
  THEN RAISE EXCEPTION 'Cleanup execution remains granted'; END IF;
 END IF;
 FOR r IN SELECT * FROM hc_group_version_install.routines LOOP
  SELECT * INTO p FROM pg_proc WHERE oid=to_regprocedure(r.signature);
  IF (r.after_md5 IS NULL AND FOUND) OR
    (r.after_md5 IS NOT NULL AND (NOT FOUND OR pg_get_userbyid(p.proowner)<>'postgres'
      OR md5(pg_get_functiondef(p.oid)) IS DISTINCT FROM r.after_md5
      OR p.proacl::text IS DISTINCT FROM r.after_acl))
  THEN RAISE EXCEPTION 'Installed routine changed: %',r.signature; END IF;
  IF r.expected_md5 IS NOT NULL AND md5(r.before_def) IS DISTINCT FROM r.expected_md5
  THEN RAISE EXCEPTION 'Invalid saved routine: %',r.signature; END IF;
 END LOOP;
 DROP FUNCTION public.hoopchat_private_group_media_object(uuid);
 DROP FUNCTION public.hoopchat_finalize_private_group_media(uuid,uuid,text,text);
 FOR r IN SELECT * FROM hc_group_version_install.routines WHERE expected_md5 IS NOT NULL LOOP
  EXECUTE r.before_def;
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',r.signature);
  IF r.signature='public.hoopchat_review_private_group_media(uuid,uuid,text,boolean)' THEN
   EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',r.signature);
  ELSE
   EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',r.signature);
  END IF;
  SELECT * INTO p FROM pg_proc WHERE oid=to_regprocedure(r.signature);
  IF NOT FOUND OR pg_get_userbyid(p.proowner)<>'postgres'
   OR md5(pg_get_functiondef(p.oid)) IS DISTINCT FROM r.expected_md5
   OR p.proacl::text IS DISTINCT FROM r.expected_acl
  THEN RAISE EXCEPTION 'Routine restoration mismatch: %',r.signature; END IF;
 END LOOP;
 ALTER TABLE hoopcheck_private_group.media DROP COLUMN object_version;
END $restore$;
DROP TABLE hc_group_version_install.routines;
DROP TABLE hc_group_version_install.binding;
DROP SCHEMA hc_group_version_install;
COMMIT;

