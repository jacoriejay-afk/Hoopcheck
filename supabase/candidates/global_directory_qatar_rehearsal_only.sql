-- Isolated acceptance only, never production. Five Qatar 2026-27 candidates.
-- Qatar SC and six Azerbaijan names and MBK Handlova already have identities; no updates.
-- Source: https://www.qatarbasketball.qa/news/announcement-of-the-first-round-schedule-for-the-mens-general-league-championship/
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $guard$ begin
 if current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then raise exception 'Explicit isolated acceptance session required'; end if;
end $guard$;
select pg_advisory_xact_lock(hashtext('hoopcheck:directory:qatar:rehearsal'));
create temporary table qatar_candidates(name text primary key,pattern text not null) on commit drop;
insert into qatar_candidates values
('Al Khor','^al[ -]?khor([ -]|$)'),
('Al Gharafa','^al[ -]?gharafa([ -]|$)'),
('Al Ahli','^al[ -]?ahli([ -]|$)'),
('Al Shamal','^al[ -]?shamal([ -]|$)'),
('Al Wakrah','^al[ -]?wakrah([ -]|$)');
do $rehearsal$
declare c record; l uuid; t uuid; n integer:=0;
begin
 if (select count(*) from qatar_candidates)<>5 then raise exception 'Unexpected candidate count'; end if;
 select id into strict l from public.leagues where id='5979f4ac-46e4-4bbc-bbf3-469ef34ccc76'::uuid and name='Qatar Basketball League' and country='Qatar' and basketball_type='mens' and season='2026-27' and active;
 if exists(select 1 from qatar_candidates candidate_row join public.teams x on x.basketball_type='mens' and lower(x.country)='qatar' and lower(x.name)~candidate_row.pattern) then raise exception 'Potential existing Qatar identity'; end if;
 for c in select * from qatar_candidates order by name loop
   insert into public.teams(name,country,league_name,league_id,basketball_type,active,source) values(c.name,'Qatar','Qatar Basketball League',l,'mens',true,'https://www.qatarbasketball.qa/news/announcement-of-the-first-round-schedule-for-the-mens-general-league-championship/') returning id into t;
   if not exists(select 1 from public.teams x where x.id=t and x.name=c.name and x.league_id=l and x.country='Qatar' and x.basketball_type='mens' and x.active) then raise exception 'Qatar readback failed'; end if;
   n:=n+1;
 end loop;
 if n<>5 then raise exception 'Unexpected insert count'; end if;
end $rehearsal$;
rollback;
