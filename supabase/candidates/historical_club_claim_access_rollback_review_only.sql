-- Close the historical workflow without deleting intake, provenance or decisions.
-- Keep the web/native Career Claims gates off as the first rollback action.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='12s';
REVOKE ALL ON public.historical_club_seasons,public.historical_club_requests FROM PUBLIC,anon,authenticated;
REVOKE INSERT(player_id,historical_name,country,city,league_name,division,basketball_type,season_start_year,season_end_year)
 ON public.historical_club_requests FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.owner_list_historical_club_requests(integer), public.decide_historical_club_request(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
