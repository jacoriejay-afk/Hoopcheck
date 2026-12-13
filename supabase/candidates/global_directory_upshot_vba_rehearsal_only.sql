-- Isolated acceptance only. This is not a migration or activation script.
-- 10 source-confirmed 2026 club identities; all 2027 expansion entries excluded.
-- Requires current schema and explicit session setting. Never run on production.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $guard$
begin
 if current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then raise exception 'Explicit isolated acceptance session required'; end if;
end $guard$;
select pg_advisory_xact_lock(hashtext('hoopcheck:global-directory:upshot-vba:rehearsal'));
create temporary table reviewed_clubs(name text,city text,pattern text,country text,gender text,league text,season text,source text,primary key(country,gender,name)) on commit drop;
insert into reviewed_clubs values
('Hanoi Buffaloes','Hanoi','hanoi|ha noi|hà nội|buffalo','Vietnam','mens','VBA','2026','https://vbf.vn/du-lieu-vbf/giai-dau/giai-bong-ro-chuyen-nghiep-viet-nam-vba-2026/'),
('Danang Dragons','Da Nang','danang|da nang|đà nẵng|dragon','Vietnam','mens','VBA','2026','https://vbf.vn/du-lieu-vbf/giai-dau/giai-bong-ro-chuyen-nghiep-viet-nam-vba-2026/'),
('Nha Trang Dolphins','Nha Trang','nha trang|dolphin','Vietnam','mens','VBA','2026','https://vbf.vn/du-lieu-vbf/giai-dau/giai-bong-ro-chuyen-nghiep-viet-nam-vba-2026/'),
('Saigon Heat','Ho Chi Minh City','saigon|sai gon|sài gòn|heat','Vietnam','mens','VBA','2026','https://vbf.vn/du-lieu-vbf/giai-dau/giai-bong-ro-chuyen-nghiep-viet-nam-vba-2026/'),
('Ho Chi Minh City Wings','Ho Chi Minh City','ho chi minh|hcm|wings','Vietnam','mens','VBA','2026','https://vbf.vn/du-lieu-vbf/giai-dau/giai-bong-ro-chuyen-nghiep-viet-nam-vba-2026/'),
('Cantho Catfish','Can Tho','cantho|can tho|cần thơ|catfish','Vietnam','mens','VBA','2026','https://vbf.vn/du-lieu-vbf/giai-dau/giai-bong-ro-chuyen-nghiep-viet-nam-vba-2026/'),
('Jacksonville Waves','Jacksonville','jacksonville|upshot.*waves','United States','womens','UPSHOT League','2026','https://upshotleague.com/teams/'),
('Charlotte Crown','Charlotte','charlotte|upshot.*crown','United States','womens','UPSHOT League','2026','https://upshotleague.com/teams/'),
('Greensboro Groove','Greensboro','greensboro|upshot.*groove','United States','womens','UPSHOT League','2026','https://upshotleague.com/teams/'),
('Savannah Steel','Savannah','savannah|upshot.*steel','United States','womens','UPSHOT League','2026','https://upshotleague.com/teams/');
do $rehearse$
declare c record; league_id_value uuid; club_id uuid; n integer; count_inserted integer:=0;
begin
 if (select count(*) from reviewed_clubs)<>10 then raise exception 'Expected ten candidates'; end if;
 for c in select * from reviewed_clubs loop
   if exists(select 1 from public.teams t where t.basketball_type=c.gender and (lower(t.country)=lower(c.country) or c.country='Vietnam' and lower(t.country) in ('viet nam','việt nam')) and t.name~*c.pattern)
   or (c.gender='womens' and exists(select 1 from public.womens_teams t where lower(t.country)=lower(c.country) and t.name~*c.pattern)) then
      raise exception 'Potential existing team identity: %',c.name;
   end if;
 end loop;
 -- League rows may already have been inserted by an isolated league rehearsal.
 -- If absent, create only these two. Any ambiguous or conflicting identity aborts.
 select count(*) into n from public.leagues where basketball_type='mens' and lower(country) in ('vietnam','viet nam','việt nam') and (name~*'(^VBA$|Vietnam.*Basketball|Việt Nam.*Bóng rổ)');
 if n=0 then
   insert into public.leagues(name,country,basketball_type,season,source,active) values('VBA','Vietnam','mens','2026','https://vbf.vn/du-lieu-vbf/giai-dau/giai-bong-ro-chuyen-nghiep-viet-nam-vba-2026/',true);
 elsif n<>1 then raise exception 'Ambiguous VBA league'; end if;
 select count(*) into n from public.womens_leagues where lower(country)='united states' and name~*'upshot';
 if n=0 then
   if exists(select 1 from public.leagues where basketball_type='womens' and name~*'upshot') then raise exception 'UPSHOT exists in main league table; reconcile before import'; end if;
   insert into public.womens_leagues(name,country,active) values('UPSHOT League','United States',true);
 elsif n<>1 then raise exception 'Ambiguous UPSHOT league'; end if;
 for c in select * from reviewed_clubs order by gender,name loop
   if c.gender='mens' then
     select id into strict league_id_value from public.leagues where country=c.country and name=c.league and basketball_type='mens' and season=c.season and active;
     insert into public.teams(name,city,country,league_name,league_id,basketball_type,active,source) values(c.name,c.city,c.country,c.league,league_id_value,'mens',true,c.source) returning id into club_id;
     if not exists(select 1 from public.teams t where t.id=club_id and t.name=c.name and t.country=c.country and t.league_id=league_id_value and t.basketball_type='mens' and t.active) then raise exception 'Men readback failed: %',c.name; end if;
   else
     select id into strict league_id_value from public.womens_leagues where country=c.country and name=c.league and active;
     insert into public.womens_teams(name,city,country,league_name,league_id,active) values(c.name,c.city,c.country,c.league,league_id_value,true) returning id into club_id;
     if not exists(select 1 from public.womens_teams t where t.id=club_id and t.name=c.name and t.league_id=league_id_value and t.active) then raise exception 'Women authoritative readback failed: %',c.name; end if;
     if not exists(select 1 from public.teams t where t.id=club_id and t.name=c.name and t.country=c.country and t.basketball_type='womens' and t.active) then raise exception 'Women mirror readback failed: %',c.name; end if;
   end if;
   count_inserted:=count_inserted+1;
 end loop;
 if count_inserted<>10 then raise exception 'Unexpected insert count'; end if;
 raise notice 'Ten clubs and women same-ID mirrors verified inside transaction; rolling back.';
end $rehearse$;
rollback;
