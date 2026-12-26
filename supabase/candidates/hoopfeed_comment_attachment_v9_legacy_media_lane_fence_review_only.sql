-- REVIEW ONLY. Default-dark V9 legacy original-media lane fence.
-- Apply only after the already-reviewed C6 scheduler/ready definitions and
-- before the separate V9 cutover. No policy, grant, job, bucket, or object
-- write. The currently active V5 record export and natural expiry are not
-- modified. The generic media switch has never been enabled on this
-- production baseline; do not silently withdraw previously accepted V5
-- media. Existing V5 media inventory would abort this exact reconciliation.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
SET LOCAL search_path='';
DO $fence$
DECLARE entry record; body text; definition text; own name; config text[]; acl aclitem[]; secdef boolean;
 needle constant text := 'AND (ep.scope_version=j.scope_version OR (ep.scope_version=''owned-records-v5-comment-checks'' AND hoopcheck_export_private.comment_v9_legacy_media_allowed(j.scope_version,j.owner_id)))';
 replacement constant text := 'AND ep.scope_version=''owned-records-v5-comment-checks'' AND hoopcheck_export_private.comment_v9_ready() AND hoopcheck_export_private.comment_v9_legacy_media_allowed(j.scope_version,j.owner_id)';
BEGIN
 -- Lock the exact policy rows, not export jobs or retained data. The legacy
 -- global media switch is dark and unused; the separate cutover is still held.
 PERFORM 1 FROM hoopcheck_export_private.policy WHERE singleton AND enabled AND scope_version='owned-records-v5-comment-checks' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Expected current V5 record policy unavailable'; END IF;
 PERFORM 1 FROM hoopcheck_export_private.media_policy WHERE singleton AND NOT enabled AND max_objects IS NULL AND max_file_bytes IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Existing media policy is not the reviewed dark baseline'; END IF;
 IF EXISTS (SELECT 1 FROM hoopcheck_export_private.media_inventory i
             JOIN hoopcheck_export_private.jobs j ON j.id=i.job_id
             WHERE j.scope_version='owned-records-v5-comment-checks')
 OR NOT EXISTS (SELECT 1 FROM hoopcheck_export_private.comment_v9_release_policy
                WHERE singleton AND NOT enabled AND NOT signed_transport_accepted AND NOT client_compatibility_accepted FOR SHARE)
 OR NOT EXISTS (SELECT 1 FROM hoopcheck_export_private.comment_v9_legacy_media_policy WHERE singleton AND NOT enabled FOR SHARE)
 OR NOT EXISTS (SELECT 1 FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND NOT enabled FOR SHARE)
 OR NOT EXISTS (SELECT 1 FROM hoopcheck_export_private.inline_comment_policy WHERE singleton AND NOT enabled AND accepted_scope IS NULL AND max_objects IS NULL FOR SHARE)
 THEN RAISE EXCEPTION 'Expected unused V5 media and held V9 release unavailable'; END IF;
 -- Exact existing production helpers. Versioned Storage object matching,
 -- reviewed bucket and per-item approval logic are not replaced.
 IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.oid=pg_catalog.to_regprocedure('hoopcheck_export_private.comment_v9_ready()')
      AND pg_catalog.md5(p.prosrc)='18dccd5b0054e1b4478f40b0a3238c77'
      AND pg_catalog.pg_get_userbyid(p.proowner)='postgres' AND NOT p.prosecdef
      AND p.proconfig=ARRAY['search_path=""'] AND p.proacl=ARRAY['postgres=X/postgres'::aclitem])
 OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.oid=pg_catalog.to_regprocedure('hoopcheck_export_private.comment_v9_legacy_media_allowed(text,uuid)')
      AND pg_catalog.md5(p.prosrc)='5cf95603105f307fe8e739ce8465f88e'
      AND pg_catalog.pg_get_userbyid(p.proowner)='postgres' AND NOT p.prosecdef
      AND p.proconfig=ARRAY['search_path=""'] AND p.proacl=ARRAY['postgres=X/postgres'::aclitem])
 OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.oid=pg_catalog.to_regprocedure('hoopcheck_export_private.media_matches(uuid,hoopcheck_export_private.media_items)')
      AND pg_catalog.md5(p.prosrc)='df1a3c1938013c86a7b44f6d2bf117ae'
      AND pg_catalog.pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef
      AND p.proconfig=ARRAY['search_path=""'] AND p.proacl=ARRAY['postgres=X/postgres'::aclitem])
 THEN RAISE EXCEPTION 'Existing V9 media and exact version proofs differ'; END IF;
 FOR entry IN SELECT * FROM (VALUES
  ('hoopcheck_export_private.owner_media_manifest(uuid,uuid)','7e6648ddf03cf0ed37ec27d8a1b3f11d','371e479d2aa7ba3d01bd467d5fd94ffc','authenticated'),
  ('hoopcheck_export_private.resolve_media(uuid,uuid,uuid)','ef55d6eb28116562cc35fea2238b613e','14d43b16989445205fed6cc51d5c16a4','service_role'),
  ('hoopcheck_export_private.prepare_media_inventory(uuid)','53304833692b91dfa3542b98724fd36c','815c9499113175dd45d2e9cddf4dc134','service_role'),
  ('hoopcheck_export_private.prepare_next_media_inventory()','f7789bddc1c8ce0b52739b22ffab90d7','0214d935e6f102164535206fec454600','service_role')
 ) AS v(signature,expected,patched,grantee)
 LOOP
  SELECT p.prosrc,pg_catalog.pg_get_functiondef(p.oid),pg_catalog.pg_get_userbyid(p.proowner),p.proconfig,p.proacl,p.prosecdef
   INTO body,definition,own,config,acl,secdef
  FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure(entry.signature);
  IF body IS NULL OR pg_catalog.md5(body)<>entry.expected
     OR (length(body)-length(replace(body,needle,'')))<>length(needle)
     OR own IS DISTINCT FROM 'postgres' OR config IS DISTINCT FROM ARRAY['search_path=""']
     OR acl IS DISTINCT FROM ARRAY['postgres=X/postgres'::aclitem,(entry.grantee||'=X/postgres')::aclitem]
     OR secdef IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'Existing reviewed media function differs: %',entry.signature; END IF;
  EXECUTE replace(definition,needle,replacement);
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure(entry.signature)
    AND pg_catalog.md5(p.prosrc)=entry.patched AND pg_catalog.pg_get_userbyid(p.proowner)=own
    AND p.proconfig=config AND p.proacl=acl AND p.prosecdef=secdef)
  THEN RAISE EXCEPTION 'Unexpected media lane replacement: %',entry.signature; END IF;
 END LOOP;
END $fence$;
COMMIT;
