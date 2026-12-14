-- ISOLATED ACCEPTANCE ONLY. DO NOT RUN ON PRODUCTION.
-- Batch 03: 11 proposed league records, 127 associated staged competition entries.
-- Portugal lower divisions: staged selections only, not complete league rosters.
-- Germany 2. DBBL: northern group only; southern group not yet staged.
-- Paraguay 2026: staged Apertura entrants, not evidence of current Clausura or 2027 membership.
-- 2026 completed seasons do not establish next-season membership.
-- No team inserts, no production changes. League-level source confirmation does not clear team identity.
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
('Taiwan','mens','TPBL','2026-27','https://tpbl.basketball/about'),
('Vietnam','mens','VBA','2026','https://vba.vn/news/vba-khoi-dong-mua-giai-thu-11'),
('Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/'),
('Portugal','womens','Campeonato Nacional da 2ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/044-campeonato-nacional-da-2a-divisao-feminina-2026-2027-calendarios-definitivos/'),
('Germany','womens','2. DBBL','2026-27','https://toyota-dbbl.de/2-bundesliga/2-bundesliga-nord/der-norden-beginnt-nun-im-suedlichen-rheinland/'),
('Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2'),
('Brazil','mens','Liga Ouro','2026-27','https://lnb.com.br/noticias/liga-ouro-2026-27-e-confirmada-com-seis-equipes-e-inicio-no-final-de-novembro/'),
('Venezuela','mens','SPB','2026','https://www.spbven.com/la-spb-presento-cambios-en-su-formato-de-competencia/'),
('Paraguay','womens','Liga Nacional de Básquetbol Femenina','2026','https://www.cpb.com.py/noticias/lnbf-apertura-2026-fixture-oficial'),
('Mexico','mens','CIBAPAC','2026','https://www.ligacibapac.mx/equipos'),
('Costa Rica','mens','Liga Superior de Baloncesto','2026','https://www.lsbcostarica.com/info-lsb');
do $rehearsal$
declare
 p record;
 new_id uuid;
 inserted_count integer:=0;
begin
 if (select count(*) from directory_league_proposed)<>11 then raise exception 'Unexpected package size'; end if;
 for p in select * from directory_league_proposed loop
   if exists(select 1 from public.leagues l where l.basketball_type=p.gender
      and case trim(regexp_replace(lower(normalize(l.country, NFKC)), '[^[:alnum:]]+', ' ', 'g')) when 'chinese taipei' then 'taiwan' when 'turkiye' then 'turkey' else trim(regexp_replace(lower(normalize(l.country, NFKC)), '[^[:alnum:]]+', ' ', 'g')) end=case trim(regexp_replace(lower(normalize(p.country, NFKC)), '[^[:alnum:]]+', ' ', 'g')) when 'chinese taipei' then 'taiwan' when 'turkiye' then 'turkey' else trim(regexp_replace(lower(normalize(p.country, NFKC)), '[^[:alnum:]]+', ' ', 'g')) end
      and trim(regexp_replace(lower(normalize(l.name, NFKC)), '[^[:alnum:]]+', ' ', 'g'))=trim(regexp_replace(lower(normalize(p.name, NFKC)), '[^[:alnum:]]+', ' ', 'g')))
     or (p.gender='womens' and exists(select 1 from public.womens_leagues l where case trim(regexp_replace(lower(normalize(l.country, NFKC)), '[^[:alnum:]]+', ' ', 'g')) when 'chinese taipei' then 'taiwan' when 'turkiye' then 'turkey' else trim(regexp_replace(lower(normalize(l.country, NFKC)), '[^[:alnum:]]+', ' ', 'g')) end=case trim(regexp_replace(lower(normalize(p.country, NFKC)), '[^[:alnum:]]+', ' ', 'g')) when 'chinese taipei' then 'taiwan' when 'turkiye' then 'turkey' else trim(regexp_replace(lower(normalize(p.country, NFKC)), '[^[:alnum:]]+', ' ', 'g')) end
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
 if inserted_count<>11 then raise exception 'Unexpected insert count'; end if;
 raise notice '11 league records inserted and verified in transaction; rolling back.';
end $rehearsal$;
rollback;
