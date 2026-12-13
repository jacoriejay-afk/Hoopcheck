-- Disposable PostgreSQL 17 fixture only. Not a production schema restore.
-- No production credentials, user data, policies, migrations or deployment.
do $fixture_guard$
begin
  if current_database() <> 'hoopcheck_directory_acceptance'
     or current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then
    raise exception 'Disposable directory fixture and explicit opt-in required';
  end if;
  if to_regclass('public.teams') is not null or to_regclass('public.leagues') is not null
     or to_regclass('public.womens_teams') is not null or to_regclass('public.womens_leagues') is not null then
    raise exception 'Fixture requires an empty database';
  end if;
end $fixture_guard$;
begin;
create table public.leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null, country text, basketball_type text not null check (basketball_type in ('mens','womens')),
  season text, source text, active boolean not null default true
);
create table public.womens_leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null, country text, active boolean not null default true
);
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null, country text, city text, league_name text, league_id uuid references public.leagues(id),
  basketball_type text not null check (basketball_type in ('mens','womens')), source text, active boolean not null default true,
  logo_url text, logo_bg text
);
create table public.womens_teams (
  id uuid primary key default gen_random_uuid(),
  name text not null, country text, city text, league_name text, league_id uuid references public.womens_leagues(id),
  active boolean not null default true, logo_url text, logo_bg text
);
create table public.team_fan_groups (
  team_id uuid primary key references public.teams(id) on delete cascade, group_name text not null
);
create table public.team_fan_group_moderators (
  team_id uuid references public.teams(id) on delete cascade, moderator_type text not null, primary key(team_id,moderator_type)
);
-- Model only the production insert-side directory behavior examined read-only.
-- These local functions intentionally use invoker privileges; they are not migrations.
create function public.ensure_team_fan_group() returns trigger language plpgsql as $f$
begin
  insert into public.team_fan_groups(team_id,group_name) values(new.id,new.name || ' Fan Group')
  on conflict(team_id) do update set group_name=excluded.group_name;
  if not exists(select 1 from public.team_fan_group_moderators m where m.team_id=new.id) then
    insert into public.team_fan_group_moderators(team_id,moderator_type) values(new.id,'platform') on conflict do nothing;
  end if;
  return new;
end $f$;
create trigger teams_ensure_fan_group after insert or update of name on public.teams
for each row execute function public.ensure_team_fan_group();
create function public.sync_womens_team_fan_group_mirror() returns trigger language plpgsql as $f$
begin
  if tg_op='DELETE' then
    delete from public.teams t where t.id=old.id and t.source='womens_teams_mirror';
    return old;
  end if;
  insert into public.teams as existing (id,name,country,city,league_name,active,basketball_type,logo_url,logo_bg,source)
  values(new.id,new.name,new.country,new.city,new.league_name,new.active,'womens',new.logo_url,new.logo_bg,'womens_teams_mirror')
  on conflict(id) do update set name=excluded.name,country=excluded.country,city=excluded.city,league_name=excluded.league_name,
   active=excluded.active,basketball_type=excluded.basketball_type,logo_url=excluded.logo_url,logo_bg=excluded.logo_bg
  where existing.source='womens_teams_mirror';
  return new;
end $f$;
create trigger womens_teams_sync_fan_group_mirror after insert or delete or update on public.womens_teams
for each row execute function public.sync_womens_team_fan_group_mirror();
insert into public.leagues(name,country,basketball_type,season,active) values
 ('NBB','Brazil','mens','2026-27',true),
 ('Basketligaen','Denmark','mens','2026-27',true);
insert into public.leagues(id,name,country,basketball_type,season,active)
values('5979f4ac-46e4-4bbc-bbf3-469ef34ccc76','Qatar Basketball League','Qatar','mens','2026-27',true);
insert into public.leagues(name,country,basketball_type,season,active)
values('Synthetic Men League','Fixture Country','mens','2026-27',true);
insert into public.womens_leagues(name,country,active)
values('Synthetic Women League','Fixture Country',true);
insert into public.teams(name,country,league_name,league_id,basketball_type)
select 'Synthetic Existing Men','Fixture Country',name,id,'mens' from public.leagues where name='Synthetic Men League';
insert into public.womens_teams(name,country,league_name,league_id)
select 'Synthetic Existing Women','Fixture Country',name,id from public.womens_leagues where name='Synthetic Women League';
commit;
