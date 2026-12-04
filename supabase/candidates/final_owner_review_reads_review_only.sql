-- REVIEW ONLY. Do not deploy. Install after the accepted AUTH prerequisites,
-- before review-author ACL changes. The export snapshot remains a separate API.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='25s';
DO $pre$ BEGIN
 IF to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 OR to_regprocedure('public.get_own_review_snapshot()') IS NULL
 OR to_regnamespace('hoopcheck_review_private') IS NULL
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='public.reviews'::regclass AND relrowsecurity)
 THEN RAISE EXCEPTION 'Owner read prerequisites missing'; END IF;
END $pre$;
CREATE FUNCTION hoopcheck_review_private.require_review_owner(p_expected_owner uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $guard$
DECLARE v_owner uuid := auth.uid();
BEGIN
 IF v_owner IS NULL OR p_expected_owner IS DISTINCT FROM v_owner
 OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false') <> 'false'
 OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS NOT TRUE
 OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=v_owner AND u.email_confirmed_at IS NOT NULL)
 OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=v_owner AND p.moderation_status IN ('normal','warned','flagged'))
 THEN RAISE EXCEPTION 'Verified active owner required' USING ERRCODE='42501'; END IF;
 RETURN v_owner;
END $guard$;
REVOKE ALL ON FUNCTION hoopcheck_review_private.require_review_owner(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_review_private.own_reviews_page(p_expected_owner uuid,p_after uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $page$
DECLARE v_owner uuid; v_rows jsonb;
BEGIN
 v_owner:=hoopcheck_review_private.require_review_owner(p_expected_owner);
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.id),'[]'::jsonb) INTO v_rows FROM (
   SELECT id,status,title,body,overall_rating,created_at,coach_id,team_id,league_id
   FROM public.reviews WHERE author_id=v_owner AND (p_after IS NULL OR id>p_after)
   ORDER BY id LIMIT 100
 ) r;
 RETURN jsonb_build_object('owner_id',v_owner,'rows',v_rows);
END $page$;
CREATE FUNCTION hoopcheck_review_private.own_review_count(p_expected_owner uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $count$
DECLARE v_owner uuid; v_count bigint;
BEGIN
 v_owner:=hoopcheck_review_private.require_review_owner(p_expected_owner);
 SELECT count(*) INTO v_count FROM public.reviews WHERE author_id=v_owner;
 RETURN jsonb_build_object('owner_id',v_owner,'count',v_count);
END $count$;
CREATE FUNCTION hoopcheck_review_private.has_own_review(p_expected_owner uuid,p_target_type text,p_target_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $target$
DECLARE v_owner uuid;
BEGIN
 v_owner:=hoopcheck_review_private.require_review_owner(p_expected_owner);
 IF p_target_type IS NULL OR p_target_type NOT IN ('team','coach','league') OR p_target_id IS NULL
 THEN RAISE EXCEPTION 'Invalid review target' USING ERRCODE='22023'; END IF;
 RETURN EXISTS(SELECT 1 FROM public.reviews WHERE author_id=v_owner AND
 CASE p_target_type WHEN 'team' THEN team_id=p_target_id WHEN 'coach' THEN coach_id=p_target_id WHEN 'league' THEN league_id=p_target_id ELSE false END);
END $target$;
REVOKE ALL ON FUNCTION hoopcheck_review_private.own_reviews_page(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_review_private.own_reviews_page(uuid,uuid) TO authenticated;
CREATE FUNCTION public.get_own_reviews_page(p_expected_owner uuid,p_after uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $wrapper$
 SELECT hoopcheck_review_private.own_reviews_page(p_expected_owner,p_after)
$wrapper$;
REVOKE ALL ON FUNCTION public.get_own_reviews_page(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_own_reviews_page(uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION hoopcheck_review_private.own_review_count(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_review_private.own_review_count(uuid) TO authenticated;
CREATE FUNCTION public.get_own_review_count(p_expected_owner uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $wrapper$
 SELECT hoopcheck_review_private.own_review_count(p_expected_owner)
$wrapper$;
REVOKE ALL ON FUNCTION public.get_own_review_count(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_own_review_count(uuid) TO authenticated;
REVOKE ALL ON FUNCTION hoopcheck_review_private.has_own_review(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_review_private.has_own_review(uuid,text,uuid) TO authenticated;
CREATE FUNCTION public.has_own_review(p_expected_owner uuid,p_target_type text,p_target_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $wrapper$
 SELECT hoopcheck_review_private.has_own_review(p_expected_owner,p_target_type,p_target_id)
$wrapper$;
REVOKE ALL ON FUNCTION public.has_own_review(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.has_own_review(uuid,text,uuid) TO authenticated;
COMMIT;
