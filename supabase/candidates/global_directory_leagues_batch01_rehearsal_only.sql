-- ISOLATED ACCEPTANCE ONLY. DO NOT RUN ON PRODUCTION.
-- 20 proposed competition records; 511 staged team entries reference these groups.
-- Sources and season are retained in the VALUES below. League verification is not club clearance.
-- Greece National League 1: staged 42, federation October report 41; resolve before team insertion.
-- Japan: retain historical Japan B.LEAGUE record; never overwrite it or reassign current team IDs here.
-- G League: one US-based competition with Canadian/Mexican member clubs, not three separate leagues.
-- UPSHOT: one authoritative women's competition; 2027 expansion is future, not current membership.
-- NBL1 2026 is completed-season evidence; do not infer 2027 participants.
-- Existing women's team FK points to womens_leagues, main team FK to leagues; no manual team mirrors.
-- Opt in only on a current isolated acceptance schema. Always rolls back.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
select pg_advisory_xact_lock(hashtext('hoopcheck:global-directory-league-rehearsal'));
do $guard$
begin
 if current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then
   raise exception 'Explicit isolated acceptance session required';
 end if;
end $guard$;
create temporary table directory_league_proposed(country text,gender text,name text,season text,evidence text,primary key(country,gender,name)) on commit drop;
insert into directory_league_proposed values
('Spain','mens','Tercera FEB','2026-27','https://www.feb.es/2026/7/27/baloncesto/las-138-ilusiones-tercera-feb-ponen-marcha-con-sorteo-sus-calendarios-202627/105722.aspx'),
('Greece','mens','National League 1','2026-27','https://www.basket.gr/main-slider/klirosi-ton-ethnikon-protathlimaton-nl1-nl2-wbl2/185110/'),
('Greece','mens','National League 2','2026-27','https://www.basket.gr/main-slider/klirosi-ton-ethnikon-protathlimaton-nl1-nl2-wbl2/185110/'),
('Greece','womens','Women''s National League','2026-27','https://www.basket.gr/main-slider/klirosi-ton-ethnikon-protathlimaton-nl1-nl2-wbl2/185110/'),
('Greece','womens','Women''s Basketball League 2','2026-27','https://www.basket.gr/main-slider/klirosi-ton-ethnikon-protathlimaton-nl1-nl2-wbl2/185110/'),
('Japan','mens','B.LEAGUE Premier','2026-27','https://www.bleague.jp/new-bleague/examination/'),
('Japan','mens','B.LEAGUE One','2026-27','https://www.bleague.jp/new-bleague/examination/'),
('Japan','mens','B.LEAGUE Next','2026-27','https://www.bleague.jp/new-bleague/examination/'),
('Australia','mens','NBL1 South','2026','https://www.nbl1.com.au/news/when-does-each-nbl1-conference-tip-off-in-2026'),
('Australia','mens','NBL1 East','2026','https://www.nbl1.com.au/news/when-does-each-nbl1-conference-tip-off-in-2026'),
('Australia','mens','NBL1 West','2026','https://www.nbl1.com.au/news/when-does-each-nbl1-conference-tip-off-in-2026'),
('Australia','mens','NBL1 North','2026','https://www.nbl1.com.au/news/when-does-each-nbl1-conference-tip-off-in-2026'),
('Australia','mens','NBL1 Central','2026','https://www.nbl1.com.au/news/when-does-each-nbl1-conference-tip-off-in-2026'),
('Australia','womens','NBL1 South','2026','https://www.nbl1.com.au/news/when-does-each-nbl1-conference-tip-off-in-2026'),
('Australia','womens','NBL1 East','2026','https://www.nbl1.com.au/news/when-does-each-nbl1-conference-tip-off-in-2026'),
('Australia','womens','NBL1 West','2026','https://www.nbl1.com.au/news/when-does-each-nbl1-conference-tip-off-in-2026'),
('Australia','womens','NBL1 North','2026','https://www.nbl1.com.au/news/when-does-each-nbl1-conference-tip-off-in-2026'),
('Australia','womens','NBL1 Central','2026','https://www.nbl1.com.au/news/when-does-each-nbl1-conference-tip-off-in-2026'),
('United States','mens','NBA G League','2026-27','https://gleague.nba.com/about'),
('United States','womens','UPSHOT League','2026','https://upshotleague.com/upshot-league-announces-2027-schedule/');
do $rehearsal$
declare
 p record;
 new_id uuid;
 inserted_count integer:=0;
begin
 if (select count(*) from directory_league_proposed)<>20 then raise exception 'Unexpected package size'; end if;
 for p in select * from directory_league_proposed loop
   if exists(select 1 from public.leagues l where l.basketball_type=p.gender
      and (l.country=p.country or p.name='NBA G League')
      and trim(regexp_replace(lower(normalize(l.name, NFKC)), '[^[:alnum:]]+', ' ', 'g'))=trim(regexp_replace(lower(normalize(p.name, NFKC)), '[^[:alnum:]]+', ' ', 'g')))
     or (p.gender='womens' and exists(select 1 from public.womens_leagues l where l.country=p.country
      and trim(regexp_replace(lower(normalize(l.name, NFKC)), '[^[:alnum:]]+', ' ', 'g'))=trim(regexp_replace(lower(normalize(p.name, NFKC)), '[^[:alnum:]]+', ' ', 'g')))) then
     raise exception 'Existing possible league identity: % / % / %',p.country,p.gender,p.name;
   end if;
 end loop;
 for p in select * from directory_league_proposed loop
   if p.gender='mens' then
     insert into public.leagues(name,country,basketball_type,season,source,active)
       values(p.name,p.country,'mens',p.season,p.evidence,true) returning id into new_id;
     if not exists(select 1 from public.leagues l where l.id=new_id and l.name=p.name and l.country=p.country and l.basketball_type='mens' and l.season=p.season and l.active) then
       raise exception 'Men league readback failed: %',p.name; end if;
   elsif p.gender='womens' then
     -- No season or source field in current womens_leagues. Preserve evidence here.
     insert into public.womens_leagues(name,country,active) values(p.name,p.country,true) returning id into new_id;
     if not exists(select 1 from public.womens_leagues l where l.id=new_id and l.name=p.name and l.country=p.country and l.active) then
       raise exception 'Women league readback failed: %',p.name; end if;
   else raise exception 'Unexpected gender';
   end if;
   inserted_count:=inserted_count+1;
 end loop;
 if inserted_count<>20 then raise exception 'Unexpected insert count'; end if;
 raise notice '20 league records inserted and verified in transaction; rolling back.';
end $rehearsal$;
rollback;
