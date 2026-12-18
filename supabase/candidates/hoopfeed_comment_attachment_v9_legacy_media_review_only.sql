-- REVIEW ONLY. Allow an explicitly accepted parallel v9 job to read the
-- already-approved legacy media inventory, with the same exact storage
-- identity and existing owner/lease checks. Does not widen the bucket policy,
-- change approved source rules, alter old jobs, or set any production flag.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';

CREATE TABLE hoopcheck_export_private.comment_v9_legacy_media_policy(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_export_private.comment_v9_legacy_media_policy DEFAULT VALUES;
ALTER TABLE hoopcheck_export_private.comment_v9_legacy_media_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_export_private.comment_v9_legacy_media_policy FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_export_private.comment_v9_legacy_media_allowed(p_scope text,p_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT p_scope='owned-records-v9-comment-media' AND p_owner IS NOT NULL
 AND EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND enabled AND scope_version='owned-records-v5-comment-checks')
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND enabled)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_legacy_media_policy WHERE singleton AND enabled)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=p_owner)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.comment_v9_legacy_media_allowed(text,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- These are the exact deployed v5-era resolver bodies, confirmed read-only.
-- Replace one predicate only; a different installed baseline aborts.
DO $patch$
DECLARE entry record; definition text; body text;
 needle constant text := 'AND ep.scope_version=j.scope_version';
 replacement constant text := 'AND (ep.scope_version=j.scope_version OR (ep.scope_version=''owned-records-v5-comment-checks'' AND hoopcheck_export_private.comment_v9_legacy_media_allowed(j.scope_version,j.owner_id)))';
BEGIN
 FOR entry IN SELECT * FROM (VALUES
   ('hoopcheck_export_private.owner_media_manifest(uuid,uuid)','fc6aba28e13b83950d345e3739b73e1a'),
   ('hoopcheck_export_private.resolve_media(uuid,uuid,uuid)','919dc9ff4bab5df3d41de97b1d0b61e8'),
   ('hoopcheck_export_private.prepare_media_inventory(uuid)','fd069e29ccca5639ac81352995e904bc'),
   ('hoopcheck_export_private.prepare_next_media_inventory()','9603cf3a098be080f3a89aada9ab9934')
 ) AS v(signature,expected)
 LOOP
  SELECT p.prosrc,pg_catalog.pg_get_functiondef(p.oid) INTO body,definition
  FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure(entry.signature);
  IF body IS NULL OR pg_catalog.md5(body)<>entry.expected
     OR (length(body)-length(replace(body,needle,'')))<>length(needle)
  THEN RAISE EXCEPTION 'Existing export media baseline differs: %',entry.signature; END IF;
  EXECUTE replace(definition,needle,replacement);
 END LOOP;
END $patch$;
COMMIT;
