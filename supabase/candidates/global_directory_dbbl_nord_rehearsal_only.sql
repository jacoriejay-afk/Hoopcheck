-- ISOLATED ACCEPTANCE ONLY. No production execution. Existing 45-league package includes 2. DBBL.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $guard$ begin
 if current_database() not in ('hoopcheck_directory_acceptance','hoopcheck_acceptance') or current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then raise exception 'Isolated acceptance only'; end if;
end $guard$;
create temporary table dbbl_nord_candidates(name text primary key,aliases text[] not null) on commit drop;
insert into dbbl_nord_candidates values
('Talents BonnRhöndorf',ARRAY['Talents BonnRhöndorf','Bonn Rhöndorf']::text[]),
('WINGS Leverkusen',ARRAY['WINGS Leverkusen','Leverkusen','Wings Basketball']::text[]),
('BG74 Veilchen Ladies Göttingen',ARRAY['BG74 Veilchen Ladies Göttingen','Göttingen','BG 74 Göttingen','Veilchen Ladies']::text[]),
('VfL VIACTIV-AstroLadies Bochum',ARRAY['VfL VIACTIV-AstroLadies Bochum','Bochum','AstroLadies Bochum','VfL Bochum']::text[]),
('ChemCats Chemnitz',ARRAY['ChemCats Chemnitz','Chemnitz','ChemCats']::text[]),
('New Basket 92 Oberhausen',ARRAY['New Basket 92 Oberhausen','Oberhausen','New Basket Oberhausen','New Baskets Oberhausen']::text[]),
('TuS Lichterfelde',ARRAY['TuS Lichterfelde','Lichterfelde','TuSLi']::text[]),
('BG 89 AVIDES Hurricanes',ARRAY['BG 89 AVIDES Hurricanes','Rotenburg','AVIDES Hurricanes','Rotenburg Scheeßel']::text[]),
('Eimsbütteler Turnverband',ARRAY['Eimsbütteler Turnverband','Eimsbütteler TV','ETV Hamburg','ETV Hamburg Basketball']::text[]),
('UBC Münster',ARRAY['UBC Münster','UBC Muenster']::text[]),
('SCALA Hamburg',ARRAY['SCALA Hamburg','SCALA Longhorns Hamburg','SCALA Longhorns']::text[]);
do $rehearsal$
declare c record; l uuid; n integer; t uuid;
begin
 if (select count(*) from dbbl_nord_candidates)<>11 then raise exception 'Expected 11 German women candidates'; end if;
 if exists(select 1 from dbbl_nord_candidates candidate_row cross join lateral unnest(candidate_row.aliases) a(alias) join (select name,country from public.womens_teams union all select name,country from public.teams where basketball_type='womens') x on lower(x.country)='germany' and trim(regexp_replace(regexp_replace(lower(normalize(x.name,NFKD)),'[̀-ͯ]','','g'),'[^[:alnum:]]+',' ','g'))=trim(regexp_replace(regexp_replace(lower(normalize(a.alias,NFKD)),'[̀-ͯ]','','g'),'[^[:alnum:]]+',' ','g'))) then raise exception 'Possible German women identity collision'; end if;
 select count(*) into n from public.womens_leagues where lower(country)='germany' and lower(name)='2. dbbl' and active;
 if n<>1 then raise exception 'Expected one active German 2. DBBL league'; end if;
 select id into l from public.womens_leagues where lower(country)='germany' and lower(name)='2. dbbl' and active;
 for c in select * from dbbl_nord_candidates order by name loop
   insert into public.womens_teams(name,country,league_id,league_name,active) values(c.name,'Germany',l,'2. DBBL',true) returning id into t;
   if not exists(select 1 from public.teams where id=t and basketball_type='womens' and name=c.name) then raise exception 'Missing women mirror'; end if;
 end loop;
 raise notice 'German DBBL Nord: 11 candidates rehearsed only.';
end $rehearsal$;
rollback;
