-- ISOLATED ACCEPTANCE ONLY; never production. Rollback-only candidate rehearsal.
-- 36 men's entries. Historical 2026 seasons are not evidence of 2027 membership.
-- Source-reviewed labels; no claim that every canonical identity is independently confirmed.
-- The matching league records must exist in this isolated transaction or acceptance database.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $guard$ begin
 if current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then raise exception 'Explicit isolated acceptance session required'; end if;
end $guard$;
select pg_advisory_xact_lock(hashtext('hoopcheck:directory:pacific-latin:rehearsal'));
create temporary table pacific_latin_candidates(name text,country text,competition text,season text,city text,evidence text,aliases text[],primary key(country,name)) on commit drop;
insert into pacific_latin_candidates values
('Conta Simples Rio Claro','Brazil','Liga Ouro','2026-27',NULL,'https://lnb.com.br/noticias/liga-ouro-2026-27-e-confirmada-com-seis-equipes-e-inicio-no-final-de-novembro/',ARRAY['conta simples rio claro','rio claro','rio claro basquete']::text[]),
('Grupo BT/Clube de Campo de Tatuí','Brazil','Liga Ouro','2026-27',NULL,'https://lnb.com.br/noticias/liga-ouro-2026-27-e-confirmada-com-seis-equipes-e-inicio-no-final-de-novembro/',ARRAY['grupo bt clube de campo de tatui','tatui','clube de campo de tatui']::text[]),
('Olympico Club','Brazil','Liga Ouro','2026-27',NULL,'https://lnb.com.br/noticias/liga-ouro-2026-27-e-confirmada-com-seis-equipes-e-inicio-no-final-de-novembro/',ARRAY['olympico club']::text[]),
('Taipei Taishin Mars','Taiwan','TPBL','2026-27',NULL,'https://tpbl.basketball/about',ARRAY['taipei taishin mars','taipei mars','taishin mars']::text[]),
('New Taipei CTBC DEA','Taiwan','TPBL','2026-27',NULL,'https://tpbl.basketball/about',ARRAY['new taipei ctbc dea','new taipei dea','ctbc dea']::text[]),
('Kaohsiung Aquas','Taiwan','TPBL','2026-27',NULL,'https://tpbl.basketball/about',ARRAY['kaohsiung aquas','kaohsiung aquas bc']::text[]),
('Águilas Naco','Mexico','CIBAPAC','2026','Naco','https://www.ligacibapac.mx/equipos',ARRAY['aguilas naco','aguilas']::text[]),
('Bandidos Mexicali','Mexico','CIBAPAC','2026','Mexicali','https://www.ligacibapac.mx/equipos',ARRAY['bandidos mexicali','bandidos']::text[]),
('Chapulines Oaxaca de Juárez','Mexico','CIBAPAC','2026','Oaxaca de Juárez','https://www.ligacibapac.mx/equipos',ARRAY['chapulines oaxaca de juarez','chapulines']::text[]),
('Colorados San Luis Río Colorado','Mexico','CIBAPAC','2026','San Luis Río Colorado','https://www.ligacibapac.mx/equipos',ARRAY['colorados san luis rio colorado','colorados']::text[]),
('Escuderos Zapopan','Mexico','CIBAPAC','2026','Zapopan','https://www.ligacibapac.mx/equipos',ARRAY['escuderos zapopan','escuderos']::text[]),
('FG Guasave','Mexico','CIBAPAC','2026','Guasave','https://www.ligacibapac.mx/equipos',ARRAY['fg guasave']::text[]),
('Gallos Aguascalientes','Mexico','CIBAPAC','2026','Aguascalientes','https://www.ligacibapac.mx/equipos',ARRAY['gallos aguascalientes','gallos']::text[]),
('Gorilas Tecate','Mexico','CIBAPAC','2026','Tecate','https://www.ligacibapac.mx/equipos',ARRAY['gorilas tecate','gorilas']::text[]),
('Guaycuras La Paz','Mexico','CIBAPAC','2026','La Paz','https://www.ligacibapac.mx/equipos',ARRAY['guaycuras la paz','guaycuras']::text[]),
('Guerreros Navolato','Mexico','CIBAPAC','2026','Navolato','https://www.ligacibapac.mx/equipos',ARRAY['guerreros navolato','guerreros']::text[]),
('Guindas Nogales','Mexico','CIBAPAC','2026','Nogales','https://www.ligacibapac.mx/equipos',ARRAY['guindas nogales','guindas']::text[]),
('Iguanas Puerto Vallarta','Mexico','CIBAPAC','2026','Puerto Vallarta','https://www.ligacibapac.mx/equipos',ARRAY['iguanas puerto vallarta','iguanas']::text[]),
('Jaibos Tampico','Mexico','CIBAPAC','2026','Tampico','https://www.ligacibapac.mx/equipos',ARRAY['jaibos tampico','jaibos']::text[]),
('Lobos Ensenada','Mexico','CIBAPAC','2026','Ensenada','https://www.ligacibapac.mx/equipos',ARRAY['lobos ensenada','lobos']::text[]),
('Ocelotes Tuxtla Gutiérrez','Mexico','CIBAPAC','2026','Tuxtla Gutiérrez','https://www.ligacibapac.mx/equipos',ARRAY['ocelotes tuxtla gutierrez','ocelotes']::text[]),
('Paskolas Navojoa','Mexico','CIBAPAC','2026','Navojoa','https://www.ligacibapac.mx/equipos',ARRAY['paskolas navojoa','paskolas']::text[]),
('Pelícanos Los Cabos','Mexico','CIBAPAC','2026','Los Cabos','https://www.ligacibapac.mx/equipos',ARRAY['pelicanos los cabos','pelicanos']::text[]),
('Serpientes Tijuana','Mexico','CIBAPAC','2026','Tijuana','https://www.ligacibapac.mx/equipos',ARRAY['serpientes tijuana','serpientes']::text[]),
('Soles Los Mochis','Mexico','CIBAPAC','2026','Los Mochis','https://www.ligacibapac.mx/equipos',ARRAY['soles los mochis','soles']::text[]),
('Titanes Tijuana','Mexico','CIBAPAC','2026','Tijuana','https://www.ligacibapac.mx/equipos',ARRAY['titanes tijuana','titanes']::text[]),
('Toros Mexicali','Mexico','CIBAPAC','2026','Mexicali','https://www.ligacibapac.mx/equipos',ARRAY['toros mexicali','toros']::text[]),
('Vaqueros Agua Prieta','Mexico','CIBAPAC','2026','Agua Prieta','https://www.ligacibapac.mx/equipos',ARRAY['vaqueros agua prieta','vaqueros']::text[]),
('Escazú Escoba','Costa Rica','Liga Superior de Baloncesto','2026',NULL,'https://www.lsbcostarica.com/',ARRAY['escazu escoba']::text[]),
('ARBA San Ramón','Costa Rica','Liga Superior de Baloncesto','2026',NULL,'https://www.lsbcostarica.com/',ARRAY['arba san ramon']::text[]),
('Seminario E.L.','Costa Rica','Liga Superior de Baloncesto','2026',NULL,'https://www.lsbcostarica.com/',ARRAY['seminario e l']::text[]),
('AGB Grecia','Costa Rica','Liga Superior de Baloncesto','2026',NULL,'https://www.lsbcostarica.com/',ARRAY['agb grecia']::text[]),
('AAB Jaguars','Costa Rica','Liga Superior de Baloncesto','2026',NULL,'https://www.lsbcostarica.com/',ARRAY['aab jaguars']::text[]),
('Roswell','Costa Rica','Liga Superior de Baloncesto','2026',NULL,'https://www.lsbcostarica.com/',ARRAY['roswell']::text[]),
('SEMEDES-LH','Costa Rica','Liga Superior de Baloncesto','2026',NULL,'https://www.lsbcostarica.com/',ARRAY['semedes lh']::text[]),
('JMC Sharks Limón','Costa Rica','Liga Superior de Baloncesto','2026',NULL,'https://www.lsbcostarica.com/',ARRAY['jmc sharks limon']::text[]);
do $rehearsal$
declare c record; l uuid; t uuid; n integer:=0;
begin
 if (select count(*) from pacific_latin_candidates)<>36 then raise exception 'Unexpected candidate count'; end if;
 if exists(select 1 from pacific_latin_candidates candidate_row join public.teams x on x.basketball_type='mens' and (lower(x.country)=lower(candidate_row.country) or candidate_row.country='Taiwan' and lower(x.country)='chinese taipei')
 cross join lateral (select trim(regexp_replace(regexp_replace(lower(normalize(x.name,NFKD)),'[̀-ͯ]','','g'),'[^[:alnum:]]+',' ','g')) k) z
 cross join lateral unnest(candidate_row.aliases) a(k)
 where z.k=a.k or (least(length(z.k),length(a.k))>=6 and (strpos(' '||z.k||' ',' '||a.k||' ')>0 or strpos(' '||a.k||' ',' '||z.k||' ')>0))) then raise exception 'Potential existing club identity'; end if;
 for c in select * from pacific_latin_candidates order by country,name loop
   select id into strict l from public.leagues where name=c.competition and country=c.country and basketball_type='mens' and season=c.season and active;
   insert into public.teams(name,country,city,league_name,league_id,basketball_type,source,active) values(c.name,c.country,c.city,c.competition,l,'mens',c.evidence,true) returning id into t;
   if not exists(select 1 from public.teams x where x.id=t and x.name=c.name and x.country=c.country and x.city is not distinct from c.city and x.league_id=l and x.basketball_type='mens' and x.active) then raise exception 'Readback failed: %',c.name; end if;
   n:=n+1;
 end loop;
 if n<>36 then raise exception 'Unexpected insert count'; end if;
end $rehearsal$;
rollback;
