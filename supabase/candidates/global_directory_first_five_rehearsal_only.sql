-- REVIEW ONLY: rollback-only rehearsal for five source-confirmed club candidates.
-- Never run against production. Requires a current isolated acceptance schema.
-- No migrations, grants, policy edits, existing team updates or deletes.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
do $rehearsal$
declare
  expected record;
  resolved_league uuid;
  league_matches integer;
  inserted_id uuid;
  inserted_count integer := 0;
begin
  -- Validate the entire proposed batch before inserting any records.
  for expected in select * from (values
    ('Paulistano','Brazil','NBB','2026-27','%paulistan%','%paulistan%','https://lnb.com.br/noticias/nbb-caixa-2026-27-paulistano-72-x-81-pinheiros/'),
    ('Pinheiros','Brazil','NBB','2026-27','%pinheir%','%pinheir%','https://lnb.com.br/noticias/nbb-caixa-2026-27-paulistano-72-x-81-pinheiros/'),
    ('BK Vejen','Denmark','Basketligaen','2026-27','%vejen%','%vejen%','https://www.basketligaen.dk/game-schedule'),
    ('Gladsaxe Basketball Klub','Denmark','Basketligaen','2026-27','%gladsaxe%','%gladsaxe%','https://www.basketligaen.dk/game-schedule'),
    ('Holbæk-Stenhus','Denmark','Basketligaen','2026-27','%holb%','%stenhus%','https://www.basketligaen.dk/team/rfo82vr830/hol2_hol/kampprogram')
  ) v(name,country,league_name,season,pattern1,pattern2,evidence)
  loop
    select count(*) into league_matches from public.leagues l
    where l.country=expected.country and l.name=expected.league_name
      and l.basketball_type='mens' and l.active is true and l.season=expected.season;
    if league_matches<>1 then
      raise exception 'Ambiguous or missing active league: % / %',expected.country,expected.league_name;
    end if;
    if exists(select 1 from public.teams t where t.country=expected.country and t.basketball_type='mens'
      and (t.name ilike expected.pattern1 or t.name ilike expected.pattern2)) then
      raise exception 'Potential existing identity: %',expected.name;
    end if;
  end loop;
  -- Repeat league checks during insertion. Rollback-only rehearsal, never an activation.
  for expected in select * from (values
    ('Paulistano','Brazil','NBB','2026-27','https://lnb.com.br/noticias/nbb-caixa-2026-27-paulistano-72-x-81-pinheiros/'),
    ('Pinheiros','Brazil','NBB','2026-27','https://lnb.com.br/noticias/nbb-caixa-2026-27-paulistano-72-x-81-pinheiros/'),
    ('BK Vejen','Denmark','Basketligaen','2026-27','https://www.basketligaen.dk/game-schedule'),
    ('Gladsaxe Basketball Klub','Denmark','Basketligaen','2026-27','https://www.basketligaen.dk/game-schedule'),
    ('Holbæk-Stenhus','Denmark','Basketligaen','2026-27','https://www.basketligaen.dk/team/rfo82vr830/hol2_hol/kampprogram')
  ) v(name,country,league_name,season,evidence)
  loop
    select l.id into strict resolved_league from public.leagues l
    where l.country=expected.country and l.name=expected.league_name
      and l.basketball_type='mens' and l.active is true and l.season=expected.season;
    insert into public.teams(name,country,league_name,league_id,basketball_type,active,source)
      values(expected.name,expected.country,expected.league_name,resolved_league,'mens',true,expected.evidence)
      returning id into inserted_id;
    if not exists(select 1 from public.teams t where t.id=inserted_id and t.name=expected.name
      and t.country=expected.country and t.league_id=resolved_league and t.basketball_type='mens' and t.active is true) then
      raise exception 'Readback mismatch: %',expected.name;
    end if;
    inserted_count := inserted_count+1;
  end loop;
  if inserted_count<>5 then raise exception 'Unexpected insert count: %',inserted_count; end if;
  raise notice 'Five rows inserted and read back within rollback-only transaction.';
end
$rehearsal$;
rollback;
