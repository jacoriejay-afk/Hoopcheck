-- REVIEW ONLY. Sixth Player Market candidate; apply only within an isolated
-- reviewed transaction after the existing five candidates. No execution grants.
DO $guard$ BEGIN
 IF to_regprocedure('hoopcheck_player_market.actor()') IS NULL
 OR to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 THEN RAISE EXCEPTION 'Reviewed Player Market, active-session and MFA prerequisites required'; END IF;
END $guard$;

CREATE OR REPLACE FUNCTION hoopcheck_player_market.actor()
RETURNS uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT p.id FROM public.profiles p
 JOIN auth.sessions s ON s.user_id=p.id AND s.id::text=auth.jwt()->>'session_id'
 WHERE p.id=auth.uid() AND p.is_adult IS TRUE AND p.moderation_status='normal'
 AND p.account_type IN ('player','coach','agent','scout','manager')
 AND (s.not_after IS NULL OR s.not_after>now())
 AND auth.jwt()->>'role'='authenticated'
 AND coalesce(auth.jwt()->>'is_anonymous','false')='false'
 AND NOT (auth.jwt() ? 'client_id')
 AND public.confirm_active_account_session() IS TRUE
 AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p.id AND d.status IN ('pending','processing','failed','completed'))
$$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.actor() FROM PUBLIC,anon,authenticated,service_role;
-- Still no grant on the public dispatcher or private schema.
