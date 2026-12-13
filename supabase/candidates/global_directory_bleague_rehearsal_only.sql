-- Isolated acceptance rehearsal only; never production. No permanent writes.
-- 49 candidate club inserts, preserving 6 existing club records without updates.
-- The historical Japan B.LEAGUE league and international affiliations are not changed.
-- Requires the three B.LEAGUE divisions from league package 01 already present in acceptance.
-- Official list: https://www.bleague.jp/en/new-bleague/club/
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $guard$ begin
 if current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then
   raise exception 'Explicit isolated acceptance session required';
 end if;
end $guard$;
select pg_advisory_xact_lock(hashtext('hoopcheck:directory:bleague:rehearsal'));
create temporary table candidate_japan(name text primary key,division text not null,aliases text[] not null) on commit drop;
insert into candidate_japan values
('Levanga Hokkaido','B.LEAGUE Premier',ARRAY['levanga hokkaido']::text[]),
('Sendai 89ers','B.LEAGUE Premier',ARRAY['sendai 89ers']::text[]),
('Akita Northern Happinets','B.LEAGUE Premier',ARRAY['akita northern happinets']::text[]),
('Ibaraki Robots','B.LEAGUE Premier',ARRAY['ibaraki robots']::text[]),
('Gunma Crane Thunders','B.LEAGUE Premier',ARRAY['gunma crane thunders']::text[]),
('Altiri Chiba','B.LEAGUE Premier',ARRAY['altiri chiba']::text[]),
('Tokyo Sunrockers','B.LEAGUE Premier',ARRAY['tokyo sunrockers']::text[]),
('Kawasaki Brave Thunders','B.LEAGUE Premier',ARRAY['kawasaki brave thunders']::text[]),
('Yokohama B-Corsairs','B.LEAGUE Premier',ARRAY['yokohama b corsairs']::text[]),
('Toyama Grouses','B.LEAGUE Premier',ARRAY['toyama grouses']::text[]),
('Shinshu Brave Warriors','B.LEAGUE Premier',ARRAY['shinshu brave warriors']::text[]),
('SeaHorses Mikawa','B.LEAGUE Premier',ARRAY['seahorses mikawa']::text[]),
('Nagoya Diamond Dolphins','B.LEAGUE Premier',ARRAY['nagoya diamond dolphins']::text[]),
('Shiga Lakes','B.LEAGUE Premier',ARRAY['shiga lakes']::text[]),
('Kyoto Hannaryz','B.LEAGUE Premier',ARRAY['kyoto hannaryz']::text[]),
('Osaka Evessa','B.LEAGUE Premier',ARRAY['osaka evessa']::text[]),
('Kobe Storks','B.LEAGUE Premier',ARRAY['kobe storks']::text[]),
('Shimane Susanoo Magic','B.LEAGUE Premier',ARRAY['shimane susanoo magic']::text[]),
('Hiroshima Dragonflies','B.LEAGUE Premier',ARRAY['hiroshima dragonflies']::text[]),
('Saga Ballooners','B.LEAGUE Premier',ARRAY['saga ballooners']::text[]),
('Aomori Wat''s','B.LEAGUE One',ARRAY['aomori wat s']::text[]),
('Iwate Big Bulls','B.LEAGUE One',ARRAY['iwate big bulls']::text[]),
('Yamagata Wyverns','B.LEAGUE One',ARRAY['yamagata wyverns']::text[]),
('Fukushima Firebonds','B.LEAGUE One',ARRAY['fukushima firebonds']::text[]),
('Koshigaya Alphas','B.LEAGUE One',ARRAY['koshigaya alphas']::text[]),
('Saitama Broncos','B.LEAGUE One',ARRAY['saitama broncos']::text[]),
('Tokyo United Basketball Club','B.LEAGUE One',ARRAY['tokyo united basketball club']::text[]),
('Earthfriends Tokyo Z','B.LEAGUE One',ARRAY['earthfriends tokyo z']::text[]),
('Tachikawa Dice','B.LEAGUE One',ARRAY['tachikawa dice']::text[]),
('Tokyo Hachioji Bee Trains','B.LEAGUE One',ARRAY['tokyo hachioji bee trains']::text[]),
('Yokohama Excellence','B.LEAGUE One',ARRAY['yokohama excellence']::text[]),
('Niigata Albirex BB','B.LEAGUE One',ARRAY['niigata albirex bb']::text[]),
('Kanazawa Samuraiz','B.LEAGUE One',ARRAY['kanazawa samuraiz']::text[]),
('Fukui Blowinds','B.LEAGUE One',ARRAY['fukui blowinds']::text[]),
('Gifu Swoops','B.LEAGUE One',ARRAY['gifu swoops']::text[]),
('Veltex Shizuoka','B.LEAGUE One',ARRAY['veltex shizuoka']::text[]),
('Fighting Eagles Nagoya','B.LEAGUE One',ARRAY['fighting eagles nagoya']::text[]),
('Bambitious Nara','B.LEAGUE One',ARRAY['bambitious nara']::text[]),
('TryHoop Okayama','B.LEAGUE One',ARRAY['tryhoop okayama']::text[]),
('Tokushima Gambarous','B.LEAGUE One',ARRAY['tokushima gambarous']::text[]),
('Kagawa Five Arrows','B.LEAGUE One',ARRAY['kagawa five arrows']::text[]),
('Ehime Orange Vikings','B.LEAGUE One',ARRAY['ehime orange vikings']::text[]),
('Rizing Zephyr Fukuoka','B.LEAGUE One',ARRAY['rizing zephyr fukuoka']::text[]),
('Kumamoto Volters','B.LEAGUE One',ARRAY['kumamoto volters']::text[]),
('Kagoshima Rebnise','B.LEAGUE One',ARRAY['kagoshima rebnise']::text[]),
('Shinagawa City Basketball Club','B.LEAGUE Next',ARRAY['shinagawa city basketball club']::text[]),
('Wolga Shonan','B.LEAGUE Next',ARRAY['volga shonan','wolga shonan','shonan united bc','shonan united']::text[]),
('Veertien Mie','B.LEAGUE Next',ARRAY['veertien mie']::text[]),
('Yamaguchi Patsfive','B.LEAGUE Next',ARRAY['yamaguchi patsfive']::text[]);
do $rehearse$
declare c record; league uuid; team uuid; inserted_count integer:=0;
begin
 if (select count(*) from candidate_japan)<>49 then raise exception 'Unexpected candidate count'; end if;
 if exists(select 1 from candidate_japan candidate_row join public.teams t on t.basketball_type='mens' and lower(t.country)='japan' where trim(regexp_replace(regexp_replace(lower(normalize(t.name,NFKD)),'[̀-ͯ]','','g'),'[^[:alnum:]]+',' ','g'))=any(candidate_row.aliases)) then
   raise exception 'Existing potential club identity; abort and reconcile';
 end if;
 for c in select * from candidate_japan order by division,name loop
   select l.id into strict league from public.leagues l where l.name=c.division and l.country='Japan' and l.basketball_type='mens' and l.season='2026-27' and l.active;
   insert into public.teams(name,country,league_name,league_id,basketball_type,active,source)
    values(c.name,'Japan',c.division,league,'mens',true,'https://www.bleague.jp/en/new-bleague/club/') returning id into team;
   if not exists(select 1 from public.teams t where t.id=team and t.name=c.name and t.country='Japan' and t.league_id=league and t.basketball_type='mens' and t.active) then
      raise exception 'Readback mismatch: %',c.name;
   end if;
   inserted_count:=inserted_count+1;
 end loop;
 if inserted_count<>49 then raise exception 'Unexpected inserted count'; end if;
end $rehearse$;
rollback;
