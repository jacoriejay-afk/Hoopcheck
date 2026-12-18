-- REVIEW ONLY. Reuse the existing private export tick only after the v9
-- bridge, old-originals compatibility and signed owner media lanes have been
-- independently accepted. No hosted registration, grants or policy switch.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';

CREATE TABLE hoopcheck_export_private.comment_v9_release_policy(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 signed_transport_accepted boolean NOT NULL DEFAULT false,
 client_compatibility_accepted boolean NOT NULL DEFAULT false,
 enabled boolean NOT NULL DEFAULT false,
 CHECK(NOT enabled OR (signed_transport_accepted AND client_compatibility_accepted))
);
INSERT INTO hoopcheck_export_private.comment_v9_release_policy DEFAULT VALUES;
ALTER TABLE hoopcheck_export_private.comment_v9_release_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_export_private.comment_v9_release_policy FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_export_private.comment_v9_ready()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND enabled AND scope_version='owned-records-v5-comment-checks')
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND enabled)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND enabled AND signed_transport_accepted AND client_compatibility_accepted)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_legacy_media_policy WHERE singleton AND enabled)
 AND EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_policy WHERE singleton AND enabled AND accepted_scope='owned-records-v9-comment-media')
 AND EXISTS(SELECT FROM hoopcheck_export_private.media_policy WHERE singleton AND enabled)
 AND pg_catalog.has_function_privilege('authenticated','public.account_export_job_v9(text,uuid,bigint,text)','EXECUTE')
 AND pg_catalog.has_function_privilege('authenticated','public.account_export_inline_comment_manifest(uuid,uuid)','EXECUTE')
 AND pg_catalog.has_function_privilege('authenticated','public.account_export_inline_comment_download(uuid,uuid)','EXECUTE')
$f$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.comment_v9_ready() FROM PUBLIC,anon,authenticated,service_role;

-- Remove expired inline-only attempts or deleted-comment receipts, never
-- metadata that still binds retained bytes and never legacy Storage receipts.
CREATE FUNCTION hoopcheck_comment_attachment_private.prune_expired_inline_receipts()
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE n integer;
BEGIN
 DELETE FROM hoopcheck_comment_attachment_private.journal j
 USING (
  SELECT w.admission_id FROM hoopcheck_comment_attachment_private.journal w
  WHERE w.inline_transport AND w.expires_at<=statement_timestamp()
    AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media m WHERE m.admission_id=w.admission_id)
  ORDER BY w.expires_at,w.admission_id LIMIT 250 FOR UPDATE OF w SKIP LOCKED
 ) expired
 WHERE j.admission_id=expired.admission_id;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.prune_expired_inline_receipts() FROM PUBLIC,anon,authenticated,service_role;

-- Preserve exact existing authority, single-owner lock semantics and all
-- old status tokens. Both lanes are bounded to one claim per existing tick.
DO $guard$
DECLARE body text;
BEGIN
 SELECT prosrc INTO body FROM pg_catalog.pg_proc WHERE oid=pg_catalog.to_regprocedure('public.run_account_export_worker()');
 IF body IS NULL OR pg_catalog.md5(body)<>'331d590b8d2f1a09b730acc77af018e5'
 THEN RAISE EXCEPTION 'Existing export scheduler entry differs'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION public.run_account_export_worker() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE legacy text; additional text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 legacy:=hoopcheck_export_private.work_one();
 -- Retention still runs if V9 intake was paused. A v9 cleanup error must not
 -- roll back a correctly completed v5 job.
 BEGIN
  PERFORM hoopcheck_comment_attachment_private.prune_expired_inline_receipts();
 EXCEPTION WHEN OTHERS THEN NULL;
 END;
 IF NOT hoopcheck_export_private.comment_v9_ready() THEN RETURN legacy; END IF;
 BEGIN
  additional:=hoopcheck_export_private.work_one_comment_v9();
 EXCEPTION WHEN OTHERS THEN additional:='retry';
 END;
 IF additional IN ('failed','retry') AND legacy NOT IN ('failed','retry') THEN RETURN additional; END IF;
 IF legacy='idle' AND additional='ready' THEN RETURN additional; END IF;
 RETURN legacy;
END $f$;
REVOKE ALL ON FUNCTION public.run_account_export_worker() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.run_account_export_worker() TO service_role;

-- Close both entry points when the reviewed export lane is incomplete.
-- Existing v5-resume branches are left as-is.
DO $gate$
DECLARE definition text; body text; target regprocedure;
 needle constant text:='RETURN hoopcheck_export_private.comment_v9_owner_action(p_action,p_job,p_after);';
BEGIN
 target:=pg_catalog.to_regprocedure('public.account_export_job_v9(text,uuid,bigint,text)');
 SELECT p.prosrc,pg_catalog.pg_get_functiondef(p.oid) INTO body,definition FROM pg_catalog.pg_proc p WHERE p.oid=target;
 IF body IS NULL OR (length(body)-length(replace(body,needle,'')))<>length(needle)
 OR position('RETURN hoopcheck_export_private.owner_action(p_action,old_job,p_after);' in body)=0
 THEN RAISE EXCEPTION 'Expected exact v9 owner compatibility wrapper missing'; END IF;
 EXECUTE replace(definition,needle,'IF NOT hoopcheck_export_private.comment_v9_ready() THEN RAISE EXCEPTION ''Export disabled'' USING ERRCODE=''42501''; END IF; '||needle);
END $gate$;
CREATE OR REPLACE FUNCTION hoopcheck_comment_attachment_private.inline_allowed()
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy p,
 hoopcheck_comment_attachment_private.inline_limits l
 WHERE p.singleton AND l.singleton AND p.enabled AND NOT p.lifecycle_accepted AND l.accepted)
 AND hoopcheck_export_private.comment_v9_ready()
$f$;
COMMIT;
