-- Worker-only projection. Rehearse with a versioned export worker and latest
-- account-deletion catalog; this file alone must not enable account export.
BEGIN;
CREATE FUNCTION hoopcheck_export_private.historical_career_owned(p_owner uuid)
RETURNS TABLE(section text,payload jsonb) LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $owned$
BEGIN
 IF p_owner IS NULL THEN RAISE EXCEPTION 'Verified owner required'; END IF;
 RETURN QUERY
 SELECT 'career_claims'::text,to_jsonb(r) FROM (
  SELECT id,team_id,womens_team_id,season_start_year,season_end_year,start_date,end_date,verification_status,created_at
  FROM public.player_team_season_claims WHERE player_id=p_owner
 ) r
 UNION ALL
 SELECT 'historical_club_requests'::text,to_jsonb(r) FROM (
  SELECT id,historical_name,country,city,league_name,division,basketball_type,season_start_year,season_end_year,status,resolved_snapshot_id,created_at
  FROM public.historical_club_requests WHERE player_id=p_owner
 ) r;
END
$owned$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.historical_career_owned(uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
