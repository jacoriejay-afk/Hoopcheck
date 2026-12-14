-- ISOLATED ACCEPTANCE ONLY; never production. Candidate rehearsal, not activation.
-- Official registration list 2026-27: https://www.feb.es/2026/7/21/baloncesto/comision-delegada-confirma-composicion-las-ligas-masculinas-202627-feb/105668.aspx
-- 11 identity/squad holds omitted. No existing team changes.
-- Remaining candidate names are source registration names, not proof of independent club identity.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $guard$ begin
 if current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then raise exception 'Explicit isolated acceptance session required'; end if;
end $guard$;
select pg_advisory_xact_lock(hashtext('hoopcheck:directory:tercera-feb:rehearsal'));
create temporary table tercera_candidates(name text primary key,source_name text not null,conference text not null) on commit drop;
insert into tercera_candidates values
('Universidad de Oviedo','Universidad de Oviedo','A'),
('Traumacor Culleredo','Traumacor Culleredo','A'),
('Círculo Gijón Baloncesto','Círculo Gijón Baloncesto','A'),
('Calvo Basket Xiria','Calvo Basket Xiria','A'),
('Baloncesto Villa de Mieres 2012','Baloncesto Villa de Mieres 2012','A'),
('Tifón Muebles Novobasket','Tifón Muebles Novobasket','A'),
('Restaurante Los Arcos CB Solares','Restaurante Los Arcos CB Solares','A'),
('Ucoga Seguros CB Chantada','Ucoga Seguros CB Chantada','A'),
('Lis Data Solutions Bezana','Lis Data Solutions Bezana','A'),
('Marín Ence Peixegalego','Marín Ence Peixegalego','A'),
('De Morro Fino Cantbasket','De Morro Fino Cantbasket','A'),
('Sigaltec Basket Base Club','Sigaltec Basket Base Club','A'),
('Constru. Gonzalo Crespo Pas Piélagos','Constru. Gonzalo Crespo Pas Piélagos','A'),
('Megacalzado Ardoi','Megacalzado Ardoi','A'),
('Hotel 4Postes','Hotel 4Postes','A'),
('CB Valle de Egües','CB Valle de Egües','A'),
('Universidad de Deusto Loiola Indautxu','Universidad de Deusto Loiola Indautxu','A'),
('Ulla Oil Rosalía','Ulla Oil Rosalía','A'),
('Ulacia ZKE','Ulacia ZKE','A'),
('Baloncesto La Flecha','Baloncesto La Flecha','A'),
('Iruki Take','Iruki Take','A'),
('Recoletas Salud Salamanca','Recoletas Salud Salamanca','A'),
('Teknei Bizkaia Zornotza','Teknei Bizkaia Zornotza','A'),
('Caja Rural RDL','Caja Rural RDL','A'),
('San Prudencio','San Prudencio','A'),
('Ineltron Santo Domingo de Betanzos','Ineltron Santo Domingo de Betanzos','A'),
('Tabirako Baque','Tabirako Baque','A'),
('Zentro Basket Madrid','Zentro Basket Madrid','B'),
('Cesus Distrito Olímpico','Cesus Distrito Olímpico','B'),
('Qualis CB Villa de Valdemoro','Qualis CB Villa de Valdemoro','B'),
('CB Las Rozas','CB Las Rozas','B'),
('CD Mensajero Isla de Palma','CD Mensajero Isla de Palma','B'),
('EB Felipe Antón','EB Felipe Antón','B'),
('CB Aridane','CB Aridane','B'),
('CB Dadarmo de Güimar','CB Dadarmo de Güimar','B'),
('Fundación Globalcaka La Roda','Fundación Globalcaka La Roda','B'),
('El Ventero CBV','El Ventero CBV','B'),
('Basket Globalcaja Quintanar','Basket Globalcaja Quintanar','B'),
('Stop Biogás Tobarra','Stop Biogás Tobarra','B'),
('AG Movialsa QualitySport Criptana','AG Movialsa QualitySport Criptana','B'),
('Uros de Rivas','Uros de Rivas','B'),
('Real Canoe NC','Real Canoe NC','B'),
('Fundal Alcobendas','Fundal Alcobendas','B'),
('Baloncesto Alcalá','Baloncesto Alcalá','B'),
('Grupo Egido Pintobasket','Grupo Egido Pintobasket','B'),
('Baloncesto Telde','Baloncesto Telde','B'),
('CB 7 Palmas','CB 7 Palmas','B'),
('Inmobiliaria Gálvez Santa Cruz','Inmobiliaria Gálvez Santa Cruz','B'),
('Lujisa Guadalajara Basket','Lujisa Guadalajara Basket','B'),
('Baloncesto Talavera','Baloncesto Talavera','B'),
('Recucym Bazu','Recucym Bazu','B'),
('Basket Cervantes Ciudad Real','Basket Cervantes Ciudad Real','B'),
('Florange UE Mataró','Florange UE Mataró','C'),
('Ibersol CB Tarragona','Ibersol CB Tarragona','C'),
('CB Vic - Universitat de Vic','CB Vic - Universitat de Vic','C'),
('DM Group Mollet','DM Group Mollet','C'),
('Tibu-ron Castelldefels','Tibu-ron Castelldefels','C'),
('CB granollers','CB granollers','C'),
('Tenea CB Esparreguera','Tenea CB Esparreguera','C'),
('Eglobe Tecla Sala','Eglobe Tecla Sala','C'),
('UE Mongat','UE Mongat','C'),
('CB Quart Fai Berti','CB Quart Fai Berti','C'),
('CB Cuarte de Huerva','CB Cuarte de Huerva','C'),
('Immo Sa Marina Ciutat D´Inca Bàsquet','Immo Sa Marina Ciutat D´Inca Bàsquet','C'),
('Flanigan Calvià','Flanigan Calvià','C'),
('Pujol Mollerussa','Pujol Mollerussa','C'),
('CB Navas Víscola','CB Navas Víscola','C'),
('Sandá CB L´Hospitalet','Sandá CB L´Hospitalet','C'),
('CB Valls Tallers Pablo Martínez','CB Valls Tallers Pablo Martínez','C'),
('Monbus CB Igualada','Monbus CB Igualada','C'),
('CB Cornellá','CB Cornellá','C'),
('CB Roser','CB Roser','C'),
('CB Artés','CB Artés','C'),
('La Parroquia Bàsquet Samá','La Parroquia Bàsquet Samá','C'),
('Fundación Grupo Jorge Bto. Zuera','Fundación Grupo Jorge Bto. Zuera','C'),
('Letra Corpórea Barbastro','Letra Corpórea Barbastro','C'),
('Sa Tintina CB Es Castell Menorca','Sa Tintina CB Es Castell Menorca','C'),
('Superm. Diskont CB Ciutadella Ponent','Superm. Diskont CB Ciutadella Ponent','C'),
('CDBO Byspania Tíjola','CDBO Byspania Tíjola','D'),
('Baublock Tugasa Gymnástica','Baublock Tugasa Gymnástica','D'),
('CB San Fernando','CB San Fernando','D'),
('Oh!Tels ULB','Oh!Tels ULB','D'),
('Dehesas R. Climanavas Agrimetal Peñarroya','Dehesas R. Climanavas Agrimetal Peñarroya','D'),
('San Antonio Cáceres','San Antonio Cáceres','D'),
('CB La Zubia','CB La Zubia','D'),
('Lithium Iberia Sagrado Cáceres','Lithium Iberia Sagrado Cáceres','D'),
('Molina Olea CB Costa Motril','Molina Olea CB Costa Motril','D'),
('Bosco Mérida Patrimonio de la Humanidad','Bosco Mérida Patrimonio de la Humanidad','D'),
('Hospital Ochoa Marbella','Hospital Ochoa Marbella','D'),
('Colegio El Pinar','Colegio El Pinar','D'),
('CB Novaschool Rincón de la Victoria','CB Novaschool Rincón de la Victoria','D'),
('Eiffage CB Ciudad de Dos Hermanas','Eiffage CB Ciudad de Dos Hermanas','D'),
('Ática Sevilla CB Coria','Ática Sevilla CB Coria','D'),
('Surseeds B. Murgi','Surseeds B. Murgi','D'),
('AD Rem Onuba','AD Rem Onuba','D'),
('Insolac CB Alcalá','Insolac CB Alcalá','D'),
('CB Spain','CB Spain','D'),
('Ecolculture CB Almería','Ecolculture CB Almería','D'),
('La Cartonera Lucentina Coto Lucena','La Cartonera Lucentina Coto Lucena','D'),
('Baloncesto Comarca de la Axarquía','Baloncesto Comarca de la Axarquía','D'),
('CB Fénix','CB Fénix','D'),
('CB Puerto Sagunto','CB Puerto Sagunto','E'),
('The Fitzgerald El Pilar','The Fitzgerald El Pilar','E'),
('FUndació Caixa Rural Vila-Real','FUndació Caixa Rural Vila-Real','E'),
('Socage Jovens L´Eliana','Socage Jovens L´Eliana','E'),
('Topsurface NB Paterna','Topsurface NB Paterna','E'),
('CB Jovens Almàssera','CB Jovens Almàssera','E'),
('CB Tabernes Blanques - Fernando Gil','CB Tabernes Blanques - Fernando Gil','E'),
('Halal Food Quality Uixó Bàsquet','Halal Food Quality Uixó Bàsquet','E'),
('CB Morvedre','CB Morvedre','E'),
('Bauhaus Godella','Bauhaus Godella','E'),
('Cemalu Aldaia','Cemalu Aldaia','E'),
('Turbo Manises CBC M-Q','Turbo Manises CBC M-Q','E'),
('Burjassot CB','Burjassot CB','E'),
('Rigalli Alginet','Rigalli Alginet','E'),
('Velabasket CB Sueca','Velabasket CB Sueca','E'),
('CMG Hidráulica NB Torrent','CMG Hidráulica NB Torrent','E'),
('Servigroup Benidorm','Servigroup Benidorm','E'),
('CBI Elche x Hoteles Ibis','CBI Elche','E'),
('CB Jorge Juan Castelló Since 1907','CB Jorge Juan Castelló Since 1907','E'),
('Personalhome Adesavi','Personalhome Adesavi','E'),
('Eset Ontinent','Eset Ontinent','E'),
('SCD Carolinas','SCD Carolinas','E'),
('CB Ifach Calpe','CB Ifach Calpe','E'),
('Denia Basker','Denia Basker','E'),
('Inversus Infante','Inversus Infante','E'),
('Inversus Aceitunas Fruyper AD Cortera Sur','Inversus Aceitunas Fruyper AD Cortera Sur','E');
do $rehearsal$
declare c record; l uuid; t uuid; n integer; inserted_count integer:=0;
begin
 if (select count(*) from tercera_candidates)<>127 then raise exception 'Unexpected candidate count'; end if;
 -- Conservative runtime collision check; abort entire batch if new ambiguity discovered.
 if exists(select 1 from tercera_candidates candidate_row join public.teams existing_row on lower(existing_row.country)='spain' and existing_row.basketball_type='mens' where
 regexp_replace(lower(normalize(existing_row.name,NFKD)),'[^[:alnum:]]','','g') in (regexp_replace(lower(normalize(candidate_row.name,NFKD)),'[^[:alnum:]]','','g'),regexp_replace(lower(normalize(candidate_row.source_name,NFKD)),'[^[:alnum:]]','','g'))
 or (least(length(existing_row.name),length(candidate_row.source_name))>=6 and (strpos(lower(existing_row.name),lower(candidate_row.source_name))>0 or strpos(lower(candidate_row.source_name),lower(existing_row.name))>0))) then raise exception 'Potential existing team identity'; end if;
 select count(*) into n from public.leagues where country='Spain' and basketball_type='mens' and lower(name)='tercera feb';
 if n=0 then insert into public.leagues(name,country,basketball_type,season,source,active) values('Tercera FEB','Spain','mens','2026-27','https://www.feb.es/2026/7/21/baloncesto/comision-delegada-confirma-composicion-las-ligas-masculinas-202627-feb/105668.aspx',true); elsif n<>1 then raise exception 'Ambiguous Tercera FEB league'; end if;
 select id into strict l from public.leagues where country='Spain' and name='Tercera FEB' and basketball_type='mens' and season='2026-27' and active;
 for c in select * from tercera_candidates order by conference,name loop
   insert into public.teams(name,country,league_name,league_id,basketball_type,source,active) values(c.name,'Spain','Tercera FEB',l,'mens','https://www.feb.es/2026/7/21/baloncesto/comision-delegada-confirma-composicion-las-ligas-masculinas-202627-feb/105668.aspx',true) returning id into t;
   if not exists(select 1 from public.teams x where x.id=t and x.name=c.name and x.country='Spain' and x.league_id=l and x.basketball_type='mens' and x.active) then raise exception 'Readback failure: %',c.name; end if;
   inserted_count:=inserted_count+1;
 end loop;
 if inserted_count<>127 then raise exception 'Unexpected inserts'; end if;
end $rehearsal$;
rollback;
