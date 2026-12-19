-- Add the historical directory and private missing-club intake alongside
-- the existing deployed player season-claim table. No source rows are seeded.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 IF to_regclass('public.player_team_season_claims') IS NULL
 OR to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 OR to_regprocedure('hoopcheck_security.is_approved_owner()') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 THEN RAISE EXCEPTION 'Expected career and account security baseline not installed'; END IF;
END
$guard$;
create table public.historical_club_seasons (
 id uuid primary key default gen_random_uuid(),
 team_id uuid references public.teams(id) on delete restrict,
 womens_team_id uuid references public.womens_teams(id) on delete restrict,
 season_start_year smallint not null check (season_start_year between 1900 and 2200),
 season_end_year smallint not null,
 historical_name text not null check (length(btrim(historical_name)) between 1 and 160),
 historical_league text not null check (length(btrim(historical_league)) between 1 and 160),
 historical_division text check (historical_division is null or length(btrim(historical_division)) between 1 and 100),
 historical_country text not null check (length(btrim(historical_country)) between 1 and 100),
 club_state text not null check (club_state in ('active','renamed','archived','unknown')),
 -- No private contract, evidence URL or player identity in the public directory.
 check (num_nonnulls(team_id,womens_team_id)=1),
 check (season_end_year in (season_start_year,season_start_year+1))
);
create unique index historical_mens_club_season_unique on public.historical_club_seasons(team_id,season_start_year,season_end_year) where team_id is not null;
create unique index historical_womens_club_season_unique on public.historical_club_seasons(womens_team_id,season_start_year,season_end_year) where womens_team_id is not null;
alter table public.historical_club_seasons enable row level security;
revoke all on public.historical_club_seasons from public, anon, authenticated;
grant select on public.historical_club_seasons to anon, authenticated;
grant select,insert,update,delete on public.historical_club_seasons to service_role;
create policy "published historical club season read" on public.historical_club_seasons for select to anon,authenticated using (true);
-- Private, independently reviewed provenance. No fuzzy-name mapping or automatic
-- successor equivalence. Historical rows must be created by trusted staff workflow.
create table public.historical_club_provenance (
 snapshot_id uuid primary key references public.historical_club_seasons(id) on delete restrict,
 verified_by uuid references public.profiles(id) on delete set null,
 source_reference text not null check(length(btrim(source_reference)) between 1 and 1000),
 verified_at timestamptz not null default now()
);
alter table public.historical_club_provenance enable row level security;
revoke all on public.historical_club_provenance from public,anon,authenticated;
grant select,insert,update,delete on public.historical_club_provenance to service_role;
CREATE FUNCTION hoopcheck_security.require_historical_provenance_reviewer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $body$
BEGIN
 IF NEW.verified_by IS NULL THEN RAISE EXCEPTION 'A historical provenance reviewer is required' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END
$body$;
REVOKE ALL ON FUNCTION hoopcheck_security.require_historical_provenance_reviewer() FROM PUBLIC,anon,authenticated,service_role;
-- Erasing the reviewer's account may clear their ID, but not the source receipt.
CREATE TRIGGER require_historical_provenance_reviewer BEFORE INSERT OR UPDATE OF source_reference, verified_at
ON public.historical_club_provenance FOR EACH ROW EXECUTE FUNCTION hoopcheck_security.require_historical_provenance_reviewer();
-- No historical snapshot can be published without separately recorded provenance.
-- Deferred FK supports atomic staff publication; no direct user access.
alter table public.historical_club_seasons add constraint historical_club_provenance_required
 foreign key(id) references public.historical_club_provenance(snapshot_id) deferrable initially deferred;
create table public.historical_club_requests (
 id uuid primary key default gen_random_uuid(),
 player_id uuid not null references public.profiles(id) on delete cascade,
 historical_name text not null check(length(btrim(historical_name)) between 1 and 160),
 country text not null check(length(btrim(country)) between 1 and 100),
 city text check(city is null or length(btrim(city)) between 1 and 100),
 league_name text not null check(length(btrim(league_name)) between 1 and 160),
 division text check(division is null or length(btrim(division)) between 1 and 100),
 basketball_type text not null check(basketball_type in ('mens','womens')),
 season_start_year smallint not null check(season_start_year between 1900 and 2200),
 season_end_year smallint not null,
 status text not null default 'pending' check(status in ('pending','resolved','rejected')),
 resolved_snapshot_id uuid references public.historical_club_seasons(id) on delete restrict,
 created_at timestamptz not null default now(),
 check(season_end_year in (season_start_year,season_start_year+1)),
 check((status='resolved')=(resolved_snapshot_id is not null))
);
create index historical_club_requests_owner_cursor on public.historical_club_requests(player_id,created_at desc,id);
create unique index historical_club_requests_pending_exact
on public.historical_club_requests(player_id,lower(btrim(historical_name)),lower(btrim(country)),lower(btrim(coalesce(city,''))),
 lower(btrim(league_name)),lower(btrim(coalesce(division,''))),basketball_type,season_start_year,season_end_year)
where status='pending';
alter table public.historical_club_requests enable row level security;
revoke all on public.historical_club_requests from public,anon,authenticated;
grant select on public.historical_club_requests to authenticated;
grant insert(player_id,historical_name,country,city,league_name,division,basketball_type,season_start_year,season_end_year) on public.historical_club_requests to authenticated;
grant select,insert,update,delete on public.historical_club_requests to service_role;
create policy "owner reads historical requests" on public.historical_club_requests for select to authenticated using(player_id=(select auth.uid()) and (select public.confirm_active_account_session()) is true and (select hoopcheck_security.mfa_satisfied()) is true);
create policy "player submits pending historical requests" on public.historical_club_requests for insert to authenticated with check(
 player_id=(select auth.uid()) and status='pending' and resolved_snapshot_id is null
 and (select public.confirm_active_account_session()) is true and (select hoopcheck_security.mfa_satisfied()) is true
 and season_start_year<=extract(year from current_date)
 and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.account_type='player')
);
-- Serialize intake against account deletion and bound unreviewed requests.
CREATE FUNCTION hoopcheck_security.guard_historical_club_intake() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $body$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL OR NEW.player_id IS DISTINCT FROM actor THEN
  RAISE EXCEPTION 'Verified player required' USING ERRCODE='42501';
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,17001));
 IF public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'Verified player session required' USING ERRCODE='42501';
 END IF;
 IF (SELECT count(*) FROM public.historical_club_requests
     WHERE player_id=actor AND (status='pending' OR created_at>=pg_catalog.statement_timestamp()-interval '24 hours'))>=12 THEN
  RAISE EXCEPTION 'Historical club request limit reached' USING ERRCODE='54000';
 END IF;
 RETURN NEW;
END
$body$;
REVOKE ALL ON FUNCTION hoopcheck_security.guard_historical_club_intake() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_historical_club_intake BEFORE INSERT ON public.historical_club_requests
FOR EACH ROW EXECUTE FUNCTION hoopcheck_security.guard_historical_club_intake();

CREATE FUNCTION hoopcheck_security.require_career_owner_admin() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $body$
BEGIN
 IF auth.uid() IS NULL OR hoopcheck_security.is_approved_owner() IS DISTINCT FROM true
 OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 OR public.confirm_active_account_session() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM public.admin_roles a WHERE a.user_id=auth.uid() AND lower(btrim(a.role))='admin') THEN
  RAISE EXCEPTION 'Approved owner admin required' USING ERRCODE='42501';
 END IF;
END
$body$;
REVOKE ALL ON FUNCTION hoopcheck_security.require_career_owner_admin() FROM PUBLIC,anon,authenticated,service_role;

-- Lists only pending administrative work. No player ID, identity document,
-- reviewer details or provenance reference appears in this receipt.
CREATE FUNCTION public.owner_list_historical_club_requests(p_limit integer DEFAULT 50)
RETURNS TABLE(id uuid,historical_name text,country text,league_name text,basketball_type text,
 season_start_year smallint,season_end_year smallint,created_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $body$
BEGIN
 PERFORM hoopcheck_security.require_career_owner_admin();
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid queue limit' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT r.id,r.historical_name,r.country,r.league_name,r.basketball_type,r.season_start_year,r.season_end_year,r.created_at
 FROM public.historical_club_requests r
 WHERE r.status='pending' AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=r.player_id)
 ORDER BY r.created_at,r.id LIMIT p_limit;
END
$body$;
REVOKE ALL ON FUNCTION public.owner_list_historical_club_requests(integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.owner_list_historical_club_requests(integer) TO authenticated;

-- This decision resolves a directory request only. It cannot verify a player
-- affiliation, issue a badge, or make the player or the source reference public.
CREATE FUNCTION public.decide_historical_club_request(p_request uuid,p_decision text,p_snapshot uuid DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $body$
DECLARE request_owner uuid; outcome text;
BEGIN
 PERFORM hoopcheck_security.require_career_owner_admin();
 IF p_request IS NULL OR p_decision IS NULL OR p_decision NOT IN ('resolved','rejected')
 OR ((p_decision='resolved') IS DISTINCT FROM (p_snapshot IS NOT NULL)) THEN
  RAISE EXCEPTION 'Invalid historical club decision' USING ERRCODE='22023';
 END IF;
 SELECT r.player_id INTO request_owner FROM public.historical_club_requests r WHERE r.id=p_request AND r.status='pending';
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(request_owner::text,17001));
 PERFORM hoopcheck_security.require_career_owner_admin();
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=request_owner) THEN RETURN NULL; END IF;
 UPDATE public.historical_club_requests r SET status=p_decision,resolved_snapshot_id=p_snapshot
 WHERE r.id=p_request AND r.player_id=request_owner AND r.status='pending'
 AND (p_decision='rejected' OR EXISTS(
  SELECT FROM public.historical_club_seasons s JOIN public.historical_club_provenance v ON v.snapshot_id=s.id
  WHERE s.id=p_snapshot AND s.season_start_year=r.season_start_year AND s.season_end_year=r.season_end_year
  AND ((r.basketball_type='mens' AND s.team_id IS NOT NULL) OR (r.basketball_type='womens' AND s.womens_team_id IS NOT NULL))
 ))
 RETURNING r.status INTO outcome;
 RETURN outcome;
END
$body$;
REVOKE ALL ON FUNCTION public.decide_historical_club_request(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.decide_historical_club_request(uuid,text,uuid) TO authenticated;
COMMIT;
