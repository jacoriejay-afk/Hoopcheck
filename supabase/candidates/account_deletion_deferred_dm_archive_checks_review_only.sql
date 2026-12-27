-- REVIEW ONLY: keep deferred DM archive checks privileged but read-only.
-- Neither trigger gains mutation authority, any caller grant or a new deletion route.
-- Exact source preimages; stop on catalog drift. Never apply this file as-is.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
LOCK TABLE hoop_dm_private.erasure_threads,hoop_dm_private.report_dispositions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
DO $guard$
BEGIN
 IF (SELECT count(*) FROM pg_catalog.pg_proc p WHERE p.oid IN (
  pg_catalog.to_regprocedure('hoop_dm_private.archive_requires_original_removal()'),
  pg_catalog.to_regprocedure('hoop_dm_private.report_archive_requires_removal()'))
 AND pg_catalog.pg_get_userbyid(p.proowner)='postgres' AND NOT p.prosecdef
 AND p.prorettype='pg_catalog.trigger'::regtype AND p.proconfig=ARRAY['search_path=""']
 AND p.proacl=ARRAY['postgres=X/postgres'::aclitem]
 AND ((p.proname='archive_requires_original_removal' AND pg_catalog.md5(p.prosrc)='b3949bac79d2e69c1d5b20a6f277ca6b') OR
 (p.proname='report_archive_requires_removal' AND pg_catalog.md5(p.prosrc)='5856b227f4cc11f51ac6f6e7f8cde0a3')))<>2
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_trigger t WHERE t.tgrelid='hoop_dm_private.erasure_threads'::regclass
 AND t.tgname='erasure_archive_atomic' AND t.tgfoid=pg_catalog.to_regprocedure('hoop_dm_private.archive_requires_original_removal()')
 AND t.tgenabled='O' AND NOT t.tgisinternal AND t.tgdeferrable AND t.tginitdeferred AND t.tgtype=5 AND t.tgqual IS NULL)
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_trigger t WHERE t.tgrelid='hoop_dm_private.report_dispositions'::regclass
 AND t.tgname='dm_report_archive_atomic' AND t.tgfoid=pg_catalog.to_regprocedure('hoop_dm_private.report_archive_requires_removal()')
 AND t.tgenabled='O' AND NOT t.tgisinternal AND t.tgdeferrable AND t.tginitdeferred AND t.tgtype=17 AND t.tgqual IS NULL
 AND t.tgattr::text=(SELECT a.attnum::text FROM pg_catalog.pg_attribute a WHERE a.attrelid=t.tgrelid AND a.attname='staged' AND NOT a.attisdropped))
 THEN RAISE EXCEPTION 'DM deferred archive check preimage unavailable'; END IF;
END $guard$;
ALTER FUNCTION hoop_dm_private.archive_requires_original_removal() SECURITY DEFINER;
ALTER FUNCTION hoop_dm_private.report_archive_requires_removal() SECURITY DEFINER;
-- Both original source bodies, private ACLs and deferred constraint timing stay identical.
-- A surviving original still aborts at COMMIT; no direct execute grant to workers.
ROLLBACK;
