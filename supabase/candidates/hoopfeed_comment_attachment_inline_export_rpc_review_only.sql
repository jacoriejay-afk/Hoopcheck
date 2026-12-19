-- REVIEW ONLY. HTTP-facing RPCs for the held v9 comment-media export.
-- No policy changes, worker grants, locators or production activation.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';
DO $guard$
BEGIN
 IF to_regprocedure('hoopcheck_export_private.inline_comment_manifest(uuid,uuid)') IS NULL
 OR to_regprocedure('hoopcheck_export_private.resolve_inline_comment_export(uuid,uuid,uuid)') IS NULL
 OR to_regprocedure('hoopcheck_export_private.verified_owner()') IS NULL
 THEN RAISE EXCEPTION 'Inline comment export baseline unavailable'; END IF;
END $guard$;
CREATE FUNCTION public.account_export_inline_comment_manifest(p_job uuid,p_after uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
 SELECT hoopcheck_export_private.inline_comment_manifest(p_job,p_after)
$f$;
CREATE FUNCTION public.account_export_inline_comment_download(p_job uuid,p_item uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE uid uuid:=hoopcheck_export_private.verified_owner(); receipt jsonb;
BEGIN
 IF uid IS NULL OR p_job IS NULL OR p_item IS NULL
 OR NOT hoopcheck_export_private.inline_comment_job(uid,p_job)
 THEN RAISE EXCEPTION 'Export media unavailable' USING ERRCODE='42501'; END IF;
 receipt:=hoopcheck_export_private.resolve_inline_comment_export(uid,p_job,p_item);
 IF receipt IS NULL OR hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid
 OR NOT hoopcheck_export_private.inline_comment_job(uid,p_job)
 THEN RAISE EXCEPTION 'Export media unavailable' USING ERRCODE='42501'; END IF;
 RETURN receipt;
END $f$;
REVOKE ALL ON FUNCTION public.account_export_inline_comment_manifest(uuid,uuid),
 public.account_export_inline_comment_download(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.account_export_inline_comment_manifest(uuid,uuid),
 public.account_export_inline_comment_download(uuid,uuid) TO authenticated;
COMMIT;
