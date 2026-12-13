-- Isolated acceptance only, never production. 2026 historical roster candidates.
-- 117 staged squads; 6 uncertain identities or active memberships held outside this package.
-- No inferred 2027 participation; active flags here are simulation only, rolled back.
-- The eight league records from package 01 must exist in this same acceptance transaction or environment.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
do $guard$ begin
 if current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then raise exception 'Explicit isolated acceptance session required'; end if;
end $guard$;
select pg_advisory_xact_lock(hashtext('hoopcheck:directory:nbl1-remaining:rehearsal'));
create temporary table nbl1_candidates(name text,gender text,competition text,evidence text,primary key(name,gender)) on commit drop;
insert into nbl1_candidates values
('Ballarat Miners','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Bendigo Braves','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Casey Cavaliers','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Dandenong Rangers','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Diamond Valley Eagles','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Eltham Wildcats','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Frankston Blues','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Geelong United','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Hobart Chargers','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Keilor Thunder','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Kilsyth Cobras','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Knox Raiders','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Melbourne Tigers','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Mount Gambier Pioneers','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Northern Force','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Nunawading Spectres','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Ringwood Hawks','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Sandringham Sabres','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Waverley Falcons','mens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Ballarat Miners','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Bendigo Braves','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Casey Cavaliers','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Dandenong Rangers','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Diamond Valley Eagles','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Eltham Wildcats','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Frankston Blues','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Hobart Chargers','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Keilor Thunder','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Kilsyth Cobras','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Knox Raiders','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Melbourne Tigers','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Mount Gambier Pioneers','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Northern Force','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Nunawading Spectres','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Ringwood Hawks','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Sandringham Sabres','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Waverley Falcons','womens','NBL1 South','https://www.nbl1.com.au/news/2026-nbl1-south-roster-tracker'),
('Albury Wodonga Bandits','mens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Bankstown Bruins','mens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Central Coast Crusaders','mens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Hills Hornets','mens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Hornsby Ku-ring-Gai Spiders','mens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Inner West Bulls','mens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Maitland Mustangs','mens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Manly Warringah Sea Eagles','mens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Newcastle Falcons','mens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Norths Bears','mens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Penrith Panthers','mens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Sutherland Sharks','mens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Sydney Comets','mens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Canberra Gunners','mens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Albury Wodonga Bandits','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Bankstown Bruins','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Central Coast Crusaders','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Hills Hornets','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Hornsby Ku-ring-Gai Spiders','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Illawarra Hawks','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Inner West Bulls','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Maitland Mustangs','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Manly Warringah Sea Eagles','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Newcastle Falcons','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Norths Bears','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Penrith Panthers','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Sutherland Sharks','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Sydney Comets','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Canberra Nationals','womens','NBL1 East','https://www.nbl1.com.au/news/2026-nbl1-east-roster-tracker'),
('Cockburn Cougars','mens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Eastern Suns','mens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('East Perth Eagles','mens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Goldfields Giants','mens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Joondalup Wolves','mens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Lakeside Lightning','mens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Mandurah Magic','mens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Perry Lakes Hawks','mens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Perth Redbacks','mens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Rockingham Flames','mens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('South West Slammers','mens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Warwick Senators','mens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Willetton Tigers','mens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Geraldton Buccaneers','mens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Cockburn Cougars','womens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Eastern Suns','womens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('East Perth Eagles','womens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Goldfields Giants','womens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Joondalup Wolves','womens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Lakeside Lightning','womens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Mandurah Magic','womens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Perry Lakes Hawks','womens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Perth Redbacks','womens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Rockingham Flames','womens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('South West Slammers','womens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Warwick Senators','womens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Willetton Tigers','womens','NBL1 West','https://www.nbl1.com.au/news/2026-nbl1-west-roster-tracker'),
('Brisbane Capitals','mens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Ipswich Force','mens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Logan Thunder','mens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('North Gold Coast Seahawks','mens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Northside Wizards','mens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Southern Districts Spartans','mens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Sunshine Coast Phoenix','mens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Cairns Marlins','mens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Mackay Meteors','mens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Townsville Heat','mens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Gold Coast Rollers','mens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Brisbane Capitals','womens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Ipswich Force','womens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Logan Thunder','womens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('North Gold Coast Seahawks','womens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Northside Wizards','womens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Southern Districts Spartans','womens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Sunshine Coast Phoenix','womens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Cairns Dolphins','womens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Mackay Meteorettes','womens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Townsville Flames','womens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Rockhampton Cyclones','womens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Rockhampton Rockets','mens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker'),
('Gold Coast Rollers','womens','NBL1 North','https://www.nbl1.com.au/news/2026-nbl1-north-roster-tracker');
do $rehearsal$
declare c record; l uuid; t uuid; inserted_count integer:=0;
begin
 if (select count(*) from nbl1_candidates)<>117 then raise exception 'Unexpected candidate count'; end if;
 if exists(select 1 from nbl1_candidates candidate_row join public.teams x on x.basketball_type=candidate_row.gender and lower(x.country)='australia' and (lower(x.name)=lower(candidate_row.name) or strpos(lower(x.name),lower(candidate_row.name))>0 or strpos(lower(candidate_row.name),lower(x.name))>0))
 or exists(select 1 from nbl1_candidates candidate_row join public.womens_teams x on candidate_row.gender='womens' and lower(x.country)='australia' and (lower(x.name)=lower(candidate_row.name) or strpos(lower(x.name),lower(candidate_row.name))>0 or strpos(lower(candidate_row.name),lower(x.name))>0)) then raise exception 'Possible existing squad identity'; end if;
 for c in select * from nbl1_candidates order by competition,gender,name loop
  if c.gender='mens' then
   select id into strict l from public.leagues where name=c.competition and country='Australia' and basketball_type='mens' and season='2026' and active;
   insert into public.teams(name,country,league_name,league_id,basketball_type,active,source) values(c.name,'Australia',c.competition,l,'mens',true,c.evidence) returning id into t;
   if not exists(select 1 from public.teams x where x.id=t and x.name=c.name and x.country='Australia' and x.league_id=l and x.basketball_type='mens' and x.active) then raise exception 'Men readback failed: %',c.name; end if;
  elsif c.gender='womens' then
   select id into strict l from public.womens_leagues where name=c.competition and country='Australia' and active;
   insert into public.womens_teams(name,country,league_name,league_id,active) values(c.name,'Australia',c.competition,l,true) returning id into t;
   if not exists(select 1 from public.womens_teams x where x.id=t and x.name=c.name and x.league_id=l and x.active) or not exists(select 1 from public.teams x where x.id=t and x.name=c.name and x.country='Australia' and x.basketball_type='womens' and x.active) then raise exception 'Women authoritative/mirror readback failed: %',c.name; end if;
  else raise exception 'Invalid gender'; end if;
  inserted_count:=inserted_count+1;
 end loop;
 if inserted_count<>117 then raise exception 'Unexpected insert count'; end if;
end $rehearsal$;
rollback;
