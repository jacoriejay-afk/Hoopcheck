-- Allow an eligible author to withdraw one exact post. Existing staff audit,
-- reports, replies and data-erasure paths are retained.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='12s';

DO $guard$
BEGIN
 IF to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 OR to_regprocedure('hoopcheck_group_access.post_visible(uuid,uuid)') IS NULL
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_class WHERE oid=to_regclass('public.hoop_group_posts') AND relrowsecurity)
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_class WHERE oid=to_regclass('public.hoop_group_channels') AND relrowsecurity)
 THEN RAISE EXCEPTION 'HoopGroups withdrawal requires the private group and account security baseline'; END IF;
END
$guard$;

CREATE FUNCTION public.withdraw_own_hoop_group_post(p_space uuid,p_channel uuid,p_post uuid)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $withdraw$
DECLARE actor uuid:=auth.uid(); withdrawn uuid;
BEGIN
 IF actor IS NULL OR p_space IS NULL OR p_channel IS NULL OR p_post IS NULL
 OR public.confirm_active_account_session() IS DISTINCT FROM true
 OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 THEN RETURN NULL; END IF;

 -- Recheck after taking the same per-owner fence used by account deletion.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,17001));
 UPDATE public.hoop_group_posts AS p
 SET moderation_status='removed'
 FROM public.hoop_group_channels AS c
 WHERE p.id=p_post AND p.channel_id=p_channel AND c.id=p.channel_id AND c.space_id=p_space
 AND p.author_id=actor AND p.moderation_status IN ('pending','approved')
 AND public.confirm_active_account_session() IS TRUE
 AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND hoopcheck_group_access.post_visible(c.id,actor) IS TRUE
 RETURNING p.id INTO withdrawn;
 RETURN withdrawn;
END
$withdraw$;
REVOKE ALL ON FUNCTION public.withdraw_own_hoop_group_post(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_own_hoop_group_post(uuid,uuid,uuid) TO authenticated;
COMMIT;
