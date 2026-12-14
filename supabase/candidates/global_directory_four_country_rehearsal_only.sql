-- ISOLATED ACCEPTANCE ONLY. Never execute on production. Rollback-only.
-- 83 staged candidates from four countries; source membership and alias review remain required for activation.
-- Prerequisite: corresponding league records must exist in the same isolated acceptance environment.
-- Historical 2026 entries do not establish future membership. No updates of existing teams.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $guard$ begin
 if current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then raise exception 'Explicit isolated acceptance session required'; end if;
end $guard$;
select pg_advisory_xact_lock(hashtext('hoopcheck:directory:four-country:rehearsal'));
create temporary table four_country_candidates(name text,country text,gender text,competition text,season text,evidence text,normalized_name text,primary key(country,gender,normalized_name)) on commit drop;
insert into four_country_candidates values
('Quilpué Basquetbol','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','quilpue basquetbol'),
('San Luis de Quillota','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','san luis de quillota'),
('Liceo Mixto','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','liceo mixto'),
('Rencort Atlético','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','rencort atletico'),
('Club Carrera','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','club carrera'),
('Truenos Talca','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','truenos talca'),
('Montessori Talca','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','montessori talca'),
('Universidad Austral de Chile','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','universidad austral de chile'),
('Jorge V','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','jorge v'),
('Black Stars','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','black stars'),
('Estrella del Sur','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','estrella del sur'),
('CDSB Constitución','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','cdsb constitucion'),
('American Junior College','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','american junior college'),
('CD Brisas','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','cd brisas'),
('CD Batallón de Atacama','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','cd batallon de atacama'),
('Alemán de Concepción','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','aleman de concepcion'),
('Universitarios','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','universitarios'),
('CD Municipal Chillán','Chile','womens','LNF Segunda División','2026','https://chilelnf.cl/lnf-2','cd municipal chillan'),
('Diablos de Miranda','Venezuela','mens','SPB','2026','https://www.spbven.com/la-spb-presento-cambios-en-su-formato-de-competencia/','diablos de miranda'),
('Marinos de Anzoátegui','Venezuela','mens','SPB','2026','https://www.spbven.com/la-spb-presento-cambios-en-su-formato-de-competencia/','marinos de anzoategui'),
('Panteras de Miranda','Venezuela','mens','SPB','2026','https://www.spbven.com/la-spb-presento-cambios-en-su-formato-de-competencia/','panteras de miranda'),
('Piratas de La Guaira','Venezuela','mens','SPB','2026','https://www.spbven.com/la-spb-presento-cambios-en-su-formato-de-competencia/','piratas de la guaira'),
('Spartans Distrito Capital','Venezuela','mens','SPB','2026','https://www.spbven.com/la-spb-presento-cambios-en-su-formato-de-competencia/','spartans distrito capital'),
('Cocodrilos de Caracas','Venezuela','mens','SPB','2026','https://www.spbven.com/la-spb-presento-cambios-en-su-formato-de-competencia/','cocodrilos de caracas'),
('Frontinos del Táchira','Venezuela','mens','SPB','2026','https://www.spbven.com/la-spb-presento-cambios-en-su-formato-de-competencia/','frontinos del tachira'),
('Gaiteros del Zulia','Venezuela','mens','SPB','2026','https://www.spbven.com/la-spb-presento-cambios-en-su-formato-de-competencia/','gaiteros del zulia'),
('Héroes de Falcón','Venezuela','mens','SPB','2026','https://www.spbven.com/la-spb-presento-cambios-en-su-formato-de-competencia/','heroes de falcon'),
('Pioneros del Ávila','Venezuela','mens','SPB','2026','https://www.spbven.com/la-spb-presento-cambios-en-su-formato-de-competencia/','pioneros del avila'),
('Trotamundos de Carabobo','Venezuela','mens','SPB','2026','https://www.spbven.com/la-spb-presento-cambios-en-su-formato-de-competencia/','trotamundos de carabobo'),
('CLIP Teams','Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/','clip teams'),
('SC Braga','Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/','sc braga'),
('CPN ANTARTE','Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/','cpn antarte'),
('Maia Basket','Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/','maia basket'),
('Galitos FFONSECA','Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/','galitos ffonseca'),
('CD Póvoa','Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/','cd povoa'),
('Gafanha Reis & Ana','Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/','gafanha reis ana'),
('Boa Viagem Angra Açores','Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/','boa viagem angra acores'),
('Académico FC','Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/','academico fc'),
('ACD Ferragudo Cidade Lagoa','Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/','acd ferragudo cidade lagoa'),
('Portimonense SC','Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/','portimonense sc'),
('Carnide Clube','Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/','carnide clube'),
('SIMECQ','Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/','simecq'),
('Sport Algés e Dafundo','Portugal','womens','Campeonato Nacional da 1ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/042-campeonato-nacional-da-1a-divisao-feminina-2026-2027/','sport alges e dafundo'),
('Club 5Basket JBL M&PUB','Portugal','womens','Campeonato Nacional da 2ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/044-campeonato-nacional-da-2a-divisao-feminina-2026-2027-calendarios-definitivos/','club 5basket jbl m pub'),
('BC Limiense','Portugal','womens','Campeonato Nacional da 2ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/044-campeonato-nacional-da-2a-divisao-feminina-2026-2027-calendarios-definitivos/','bc limiense'),
('CB Viana TINTAS BRICOR','Portugal','womens','Campeonato Nacional da 2ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/044-campeonato-nacional-da-2a-divisao-feminina-2026-2027-calendarios-definitivos/','cb viana tintas bricor'),
('GD Bolacesto','Portugal','womens','Campeonato Nacional da 2ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/044-campeonato-nacional-da-2a-divisao-feminina-2026-2027-calendarios-definitivos/','gd bolacesto'),
('Club Sport Marítimo/CAB','Portugal','womens','Campeonato Nacional da 2ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/044-campeonato-nacional-da-2a-divisao-feminina-2026-2027-calendarios-definitivos/','club sport maritimo cab'),
('Vitória SC','Portugal','womens','Campeonato Nacional da 2ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/044-campeonato-nacional-da-2a-divisao-feminina-2026-2027-calendarios-definitivos/','vitoria sc'),
('SC Maria da Fonte','Portugal','womens','Campeonato Nacional da 2ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/044-campeonato-nacional-da-2a-divisao-feminina-2026-2027-calendarios-definitivos/','sc maria da fonte'),
('ATC','Portugal','womens','Campeonato Nacional da 2ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/044-campeonato-nacional-da-2a-divisao-feminina-2026-2027-calendarios-definitivos/','atc'),
('GDAS Basket','Portugal','womens','Campeonato Nacional da 2ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/044-campeonato-nacional-da-2a-divisao-feminina-2026-2027-calendarios-definitivos/','gdas basket'),
('AFM','Portugal','womens','Campeonato Nacional da 2ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/044-campeonato-nacional-da-2a-divisao-feminina-2026-2027-calendarios-definitivos/','afm'),
('Juvemaia ACDC','Portugal','womens','Campeonato Nacional da 2ª Divisão Feminina','2026-27','https://www.fpb.pt/comunicado/044-campeonato-nacional-da-2a-divisao-feminina-2026-2027-calendarios-definitivos/','juvemaia acdc'),
('SAV Vacallo Basket','Switzerland','mens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','sav vacallo basket'),
('Goldcoast Wallabies','Switzerland','mens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','goldcoast wallabies'),
('BC Alte Kanti Aarau','Switzerland','mens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','bc alte kanti aarau'),
('BC Bären Kleinbasel','Switzerland','mens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','bc baren kleinbasel'),
('Swiss Central Basketball','Switzerland','mens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','swiss central basketball'),
('BC Boncourt','Switzerland','mens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','bc boncourt'),
('BC Winterthur','Switzerland','mens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','bc winterthur'),
('Meyrin Basket','Switzerland','mens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','meyrin basket'),
('Morges-Saint-Prex Red Devils','Switzerland','mens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','morges saint prex red devils'),
('Bernex Basket','Switzerland','mens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','bernex basket'),
('Villars Basket','Switzerland','mens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','villars basket'),
('Union Lavaux Riviera Basket','Switzerland','mens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','union lavaux riviera basket'),
('Citroen Muraltese','Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','citroen muraltese'),
('Riva Basket','Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','riva basket'),
('BC Zürich 93','Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','bc zurich 93'),
('BC Winterthur','Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','bc winterthur'),
('Bellinzona','Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','bellinzona'),
('BC Arlesheim','Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','bc arlesheim'),
('BC Fémina Bern','Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','bc femina bern'),
('Blonay Basket','Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','blonay basket'),
('Martigny Basket','Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','martigny basket'),
('Lausanne Prilly Basket','Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','lausanne prilly basket'),
('USY Bisonnes','Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','usy bisonnes'),
('Lionnes de Genève pwd by Grand-Saconnex','Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','lionnes de geneve pwd by grand saconnex'),
('Sion Basket','Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','sion basket'),
('Villars Basket','Switzerland','womens','NLB','2026-27','https://swiss.basketball/news/la-nlb-lance-sa-nouvelle-saison','villars basket'),
('Neuchâtelles Eagles Basket','Switzerland','womens','NL1','2026-27','https://swiss.basketball/news/les-championnats-de-nl1-2026-2027-debutent-ce-week-end','neuchatelles eagles basket'),
('DEL Basket','Switzerland','womens','NL1','2026-27','https://swiss.basketball/news/les-championnats-de-nl1-2026-2027-debutent-ce-week-end','del basket'),
('Bernex Basket','Switzerland','womens','NL1','2026-27','https://swiss.basketball/news/les-championnats-de-nl1-2026-2027-debutent-ce-week-end','bernex basket');
do $rehearsal$
declare c record; l uuid; t uuid; inserted_count integer:=0;
begin
 if (select count(*) from four_country_candidates)<>83 then raise exception 'Unexpected candidate count'; end if;
 if exists(select 1 from four_country_candidates candidate_row join (
 select id,name,country,basketball_type as gender from public.teams
 union all select id,name,country,'womens' from public.womens_teams
 ) x on lower(x.country)=lower(candidate_row.country) and x.gender=candidate_row.gender
 cross join lateral (select trim(regexp_replace(regexp_replace(lower(normalize(x.name,NFKD)),'[̀-ͯ]','','g'),'[^[:alnum:]]+',' ','g')) as k) n
 where n.k=candidate_row.normalized_name or (least(length(n.k),length(candidate_row.normalized_name))>=6 and (strpos(' '||n.k||' ',' '||candidate_row.normalized_name||' ')>0 or strpos(' '||candidate_row.normalized_name||' ',' '||n.k||' ')>0))) then
 raise exception 'Possible existing identity; stop entire batch'; end if;
 for c in select * from four_country_candidates order by country,competition,gender,name loop
   if c.gender='mens' then
     select id into strict l from public.leagues where name=c.competition and country=c.country and basketball_type='mens' and season=c.season and active;
     insert into public.teams(name,country,league_name,league_id,basketball_type,active,source) values(c.name,c.country,c.competition,l,'mens',true,c.evidence) returning id into t;
     if not exists(select 1 from public.teams x where x.id=t and x.name=c.name and x.country=c.country and x.league_id=l and x.basketball_type='mens' and x.active) then raise exception 'Men readback failed: %',c.name; end if;
   elsif c.gender='womens' then
     select id into strict l from public.womens_leagues where name=c.competition and country=c.country and active;
     insert into public.womens_teams(name,country,league_name,league_id,active) values(c.name,c.country,c.competition,l,true) returning id into t;
     if not exists(select 1 from public.womens_teams x where x.id=t and x.name=c.name and x.country=c.country and x.league_id=l and x.active) or not exists(select 1 from public.teams x where x.id=t and x.name=c.name and x.country=c.country and x.basketball_type='womens' and x.active) then raise exception 'Women authoritative/mirror readback failed: %',c.name; end if;
   else raise exception 'Invalid gender'; end if;
   inserted_count:=inserted_count+1;
 end loop;
 if inserted_count<>83 then raise exception 'Unexpected insert count'; end if;
end $rehearsal$;
rollback;
