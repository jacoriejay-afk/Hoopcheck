-- Isolated acceptance only; never production. Historical 2026 membership, not 2027.
-- Source: https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker
-- Rehearse 20 distinct senior squads, without creating manually duplicated women's mirrors.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $guard$
begin
 if current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then raise exception 'Explicit isolated acceptance session required'; end if;
end $guard$;
select pg_advisory_xact_lock(hashtext('hoopcheck:global-directory:nbl1-central:rehearsal'));
create temporary table reviewed_central(name text,gender text,evidence text,primary key(name,gender)) on commit drop;
insert into reviewed_central values
('Central Districts Lions','mens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('Eastern Mavericks','mens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('Forestville Eagles','mens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('North Adelaide Rockets','mens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('Norwood Flames','mens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('South Adelaide Panthers','mens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('Southern Tigers','mens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('Sturt Sabres','mens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('West Adelaide Bearcats','mens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('Woodville Warriors','mens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('Central Districts Lions','womens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('Eastern Mavericks','womens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('Forestville Eagles','womens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('North Adelaide Rockets','womens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('Norwood Flames','womens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('South Adelaide Panthers','womens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('Southern Tigers','womens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('Sturt Sabres','womens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('West Adelaide Bearcats','womens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker'),
('Woodville Warriors','womens','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker');
do $rehearse$
declare c record; l uuid; w uuid; t uuid; n integer; inserted_count integer:=0;
begin
 if (select count(*) from reviewed_central)<>20 then raise exception 'Expected 20 squads'; end if;
 if exists(select 1 from reviewed_central candidate_row join public.teams existing_row on existing_row.basketball_type=candidate_row.gender and lower(existing_row.country)='australia' and (lower(existing_row.name)=lower(candidate_row.name) or strpos(lower(existing_row.name),lower(candidate_row.name))>0 or strpos(lower(candidate_row.name),lower(existing_row.name))>0))
 or exists(select 1 from reviewed_central candidate_row join public.womens_teams existing_row on candidate_row.gender='womens' and lower(existing_row.country)='australia' and (lower(existing_row.name)=lower(candidate_row.name) or strpos(lower(existing_row.name),lower(candidate_row.name))>0 or strpos(lower(candidate_row.name),lower(existing_row.name))>0)) then raise exception 'Possible existing squad; reconcile before rehearsal'; end if;
 select count(*) into n from public.leagues where lower(country)='australia' and basketball_type='mens' and lower(name)='nbl1 central';
 if n=0 then insert into public.leagues(name,country,basketball_type,season,source,active) values('NBL1 Central','Australia','mens','2026','https://www.nbl1.com.au/news/2026-nbl1-central-roster-tracker',true); elsif n<>1 then raise exception 'Ambiguous men league'; end if;
 select id into strict l from public.leagues where country='Australia' and name='NBL1 Central' and basketball_type='mens' and season='2026' and active;
 select count(*) into n from public.womens_leagues where lower(country)='australia' and lower(name)='nbl1 central';
 if n=0 then
   if exists(select 1 from public.leagues where basketball_type='womens' and lower(country)='australia' and lower(name)='nbl1 central') then raise exception 'Reconcile women league mirror'; end if;
   insert into public.womens_leagues(name,country,active) values('NBL1 Central','Australia',true);
 elsif n<>1 then raise exception 'Ambiguous women league'; end if;
 select id into strict w from public.womens_leagues where country='Australia' and name='NBL1 Central' and active;
 for c in select * from reviewed_central loop
   if c.gender='mens' then
     insert into public.teams(name,country,league_name,league_id,basketball_type,source,active) values(c.name,'Australia','NBL1 Central',l,'mens',c.evidence,true) returning id into t;
     if not exists(select 1 from public.teams x where x.id=t and x.name=c.name and x.league_id=l and x.basketball_type='mens' and x.active) then raise exception 'Men readback failed'; end if;
   elsif c.gender='womens' then
     insert into public.womens_teams(name,country,league_name,league_id,active) values(c.name,'Australia','NBL1 Central',w,true) returning id into t;
     if not exists(select 1 from public.womens_teams x where x.id=t and x.name=c.name and x.league_id=w and x.active) or not exists(select 1 from public.teams x where x.id=t and x.name=c.name and x.basketball_type='womens' and x.active) then raise exception 'Women authoritative/mirror readback failed'; end if;
   else raise exception 'Invalid gender'; end if;
   inserted_count:=inserted_count+1;
 end loop;
 if inserted_count<>20 then raise exception 'Expected 20 inserted squads'; end if;
end $rehearse$;
rollback;
