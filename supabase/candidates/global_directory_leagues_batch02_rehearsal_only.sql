-- ISOLATED ACCEPTANCE ONLY. DO NOT RUN ON PRODUCTION.
-- Batch 02: 14 league candidates linked to 357 team entries, not approved team inserts.
-- Swedish and Finnish divisions and Swiss NLB/NL1 verified at league level; preserve reserve squad identities.
-- ABA membership remains provisional. TBL is one cross-border league. 94X50 rebrand of formerly named USBL reported by league/club announcement; hold separate USBL team claims for identity reconciliation. Future expansion is not current membership.
-- Prior package 01 unaffected. No league or team writes performed by preflight.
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
('Sweden','mens','Basketettan','2026-27','https://www.basket.se/nyheter/basketettan-och-superettan-2026-2027/'),
('Sweden','womens','Basketettan','2026-27','https://www.basket.se/nyheter/basketettan-och-superettan-2026-2027/'),
('Sweden','mens','Superettan','2026-27','https://www.superettanherr.se/game-schedule'),
('Finland','mens','I divisioona A','2026-27','https://basket.fi/uutiset/paasarjojen-sarjalisenssit-kaudelle-2026-2027-myonnetty-keski-suomi-palaa-liigakartalle-ennatysmaara-joukkueita-paasarjoissa/'),
('Finland','mens','I divisioona B','2026-27','https://basket.fi/uutiset/paasarjojen-sarjalisenssit-kaudelle-2026-2027-myonnetty-keski-suomi-palaa-liigakartalle-ennatysmaara-joukkueita-paasarjoissa/'),
('Finland','womens','Naisten I divisioona','2026-27','https://basket.fi/uutiset/kausiennakko-naisten-i-divisioona-2026-2027/'),
('Lithuania','mens','NKL','2026-27','https://nkl.lt/nkl-tvarkarastis/'),
('Switzerland','mens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison'),
('Switzerland','mens','NL1','2026-27','https://swiss.basketball/news/les-championnats-de-nl1-2026-2027-debutent-ce-week-end'),
('Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison'),
('Switzerland','womens','NL1','2026-27','https://swiss.basketball/news/les-championnats-de-nl1-2026-2027-debutent-ce-week-end'),
('United States','mens','American Basketball Association','2026-27','https://www.realabaleague.com/teams'),
('United States','mens','The Basketball League','2026','https://thebasketballleague.net/faq/'),
('United States','mens','94X50','2026','https://www.sharksbasketball.com/fans-have-spoken-professional-basketball-league-officially-becomes-94x50/');
do $rehearsal$
declare
 p record;
 new_id uuid;
 inserted_count integer:=0;
begin
 if (select count(*) from directory_league_proposed)<>14 then raise exception 'Unexpected package size'; end if;
 for p in select * from directory_league_proposed loop
   if exists(select 1 from public.leagues l where l.basketball_type=p.gender
      and (l.country=p.country or p.name='The Basketball League')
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
 if inserted_count<>14 then raise exception 'Unexpected insert count'; end if;
 raise notice '14 league records inserted and verified in transaction; rolling back.';
end $rehearsal$;
rollback;
