-- REVIEW ONLY: package creates the proposed 2. DBBL parent league, not teams.
-- Compare current authoritative aliases first. Approval must bind the target and package SHA.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
do $guard$
begin
  if current_setting('hoopcheck.approved_dbbl_league_database', true) is distinct from current_database()
     or current_setting('hoopcheck.approved_dbbl_league_action', true) is distinct from 'forward' then
    raise exception 'DBBL forward requires reviewed, target-bound authorization';
  end if;
end $guard$;
lock table public.womens_leagues in share row exclusive mode;
lock table public.leagues in share mode;
do $dbbl$
declare
  league_id constant uuid := 'b9f5e4db-dc9b-4be7-81aa-dad23186c932';
begin
  if exists (
    select 1
    from (
      select id,name,country from public.womens_leagues
      union all
      select id,name,country from public.leagues where basketball_type = 'womens'
    ) c
    where c.id = league_id
       or (lower(btrim(c.country)) in ('germany','deutschland','de','ger')
       and regexp_replace(lower(normalize(c.name,NFKD)), '[^[:alnum:]]+', ' ', 'g')
           ~ '(^| )(2|second|zweite) (toyota )?(dbbl|bundesliga|damen basketball bundesliga)( |$)')
  ) then
    raise exception 'Possible existing German second-division league; review identity without writing';
  end if;

  insert into public.womens_leagues(id,name,country,level,active)
  values(league_id,'2. DBBL','Germany','Professional',true);

  if not exists (
    select 1 from public.womens_leagues
    where id=league_id and name='2. DBBL' and country='Germany'
      and level='Professional' and active
  ) then raise exception 'DBBL league readback mismatch'; end if;
end $dbbl$;
commit;
