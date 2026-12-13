#!/usr/bin/env node
'use strict';
// Generates SQL only. No database connection. Never use production credentials.
// Requires the dedicated isolated hoopcheck_directory_acceptance or existing hoopcheck_acceptance database and explicit
// session opt-in hoopcheck.directory_acceptance_only=on. Execute with psql -X
// and ON_ERROR_STOP in that isolated database only; generated file rolls back.
// Counts are proposed rows, not successful inserts or approved directory listings.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const pins=[
  [
    "leagues_batch01",
    "2cb2af949f66b7de73347ed70e8c65df4d0dfd2f",
    20
  ],
  [
    "leagues_batch02",
    "f3bdf6e4247a5ae5d39db4994097f137467a896a",
    14
  ],
  [
    "leagues_batch03",
    "ea0648472b62d06137ca9699ccef6efea388513d",
    11
  ],
  [
    "first_five",
    "4307d213f509351bcc8c462bab343d521193f8cb",
    5
  ],
  [
    "upshot_vba",
    "b18c44e0697728297a9346564c2067145403855b",
    10
  ],
  [
    "nbl1_central",
    "72ef199a1cbcd226cae5eed94d44c11008ac77d4",
    20
  ],
  [
    "bleague",
    "b6190540f8d4932157781fd2f0fb19c6236510fa",
    49
  ],
  [
    "tercera_feb",
    "41aaffefce77c9c099f614aaa64afd5c2ad9fe6f",
    127
  ],
  [
    "nbl1_remaining",
    "ab4ba60ae54097b8c8086ef98f256da55e02dc23",
    117
  ],
  [
    "greece_lower",
    "81d4ad3675acc876c95712416ad28a591423e39f",
    132
  ],
  [
    "four_country",
    "c5a9adf4c86d2f3c0d92b92d957e3cbc299c7e74",
    83
  ],
  [
    "pacific_latin",
    "2b0d696bd2abaed18ceedf56e203e11b33f64618",
    36
  ],
  [
    "qatar",
    "66b8dc401b71cb2e3e347f692d926a9c480d48c1",
    5
  ]
];
function body(sql,name){
 const lines=sql.split(/\r?\n/);
 const starts=lines.map((x,i)=>/^\s*begin;\s*$/i.test(x)?i:-1).filter(i=>i>=0),ends=lines.map((x,i)=>/^\s*rollback;\s*$/i.test(x)?i:-1).filter(i=>i>=0);
 if(starts.length!==1||ends.length!==1||starts[0]>=ends[0]||lines.slice(0,starts[0]).some(x=>x.trim()&&!x.trim().startsWith("--"))||lines.slice(ends[0]+1).some(x=>x.trim()&&!x.trim().startsWith("--")))throw Error("Unexpected transaction boundaries "+name);
 let out=lines.slice(starts[0]+1,ends[0]).join("\n");
 if(/^\s*(?:commit|rollback|savepoint|release|start transaction|prepare transaction|end;)\b[^\n]*;\s*$/im.test(out)||/^\s*\\/m.test(out) )throw Error("Unexpected transaction or psql command "+name);
 if(name.startsWith("leagues_batch"))out=out.replace(/\bdirectory_league_proposed\b/g,"directory_league_proposed_"+name.slice(-2));
 return out;
}
const leagueCount=pins.slice(0,3).reduce((n,x)=>n+x[2],0);
const teamCount=pins.slice(3).reduce((n,x)=>n+x[2],0);
if(leagueCount!==45||teamCount!==584)throw Error('Unexpected pinned package totals');
const blocks=pins.map(([name,hash,count])=>{
 const filename='global_directory_'+name+'_rehearsal_only.sql';
 const bytes=fs.readFileSync(path.join(__dirname,filename));
 const actual=crypto.createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
 if(actual!==hash)throw Error('Pinned Git blob mismatch: '+filename);
 return '-- BEGIN PINNED PACKAGE '+name+' ('+count+' candidates)\n'+body(bytes.toString('utf8'),name)+'\n-- END PINNED PACKAGE '+name;
});
const header=String.raw`-- Generated acceptance SQL: 45 proposed league rows, 584 candidate team rows.
-- ALL rows are temporary rehearsal writes. No activation or production execution.
\set ON_ERROR_STOP on
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $combined_guard$
begin
 if current_database() not in ('hoopcheck_directory_acceptance','hoopcheck_acceptance') then
   raise exception 'Dedicated isolated directory acceptance database required';
 end if;
 if current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then
   raise exception 'Explicit acceptance session opt-in required';
 end if;
end $combined_guard$;
select pg_advisory_xact_lock(hashtext('hoopcheck:directory:combined-rehearsal'));
-- Fail before candidate writes if directory shape or key trigger behavior is absent.
do $schema_gate$
declare missing text;
begin
 select string_agg(v.tbl||'.'||v.col, ', ' order by v.tbl,v.col) into missing
 from (values
      ('leagues','id'),
      ('leagues','name'),
      ('leagues','country'),
      ('leagues','basketball_type'),
      ('leagues','season'),
      ('leagues','source'),
      ('leagues','active'),
      ('womens_leagues','id'),
      ('womens_leagues','name'),
      ('womens_leagues','country'),
      ('womens_leagues','active'),
      ('teams','id'),
      ('teams','name'),
      ('teams','country'),
      ('teams','city'),
      ('teams','basketball_type'),
      ('teams','league_name'),
      ('teams','league_id'),
      ('teams','source'),
      ('teams','active'),
      ('womens_teams','id'),
      ('womens_teams','name'),
      ('womens_teams','country'),
      ('womens_teams','city'),
      ('womens_teams','league_name'),
      ('womens_teams','league_id'),
      ('womens_teams','active')
 ) v(tbl,col)
 where not exists(select 1 from information_schema.columns c where c.table_schema='public' and c.table_name=v.tbl and c.column_name=v.col);
 if missing is not null then raise exception 'Incompatible directory schema; missing %',missing; end if;
 if not exists(select 1 from information_schema.triggers where event_object_schema='public' and event_object_table='teams' and trigger_name='teams_ensure_fan_group' and event_manipulation='INSERT')
 or not exists(select 1 from information_schema.triggers where event_object_schema='public' and event_object_table='womens_teams' and trigger_name='womens_teams_sync_fan_group_mirror' and event_manipulation='INSERT') then
  raise exception 'Required fan-group or women-team mirror insert trigger missing';
 end if;
 if not exists(select 1 from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1] where c.contype='f' and c.conrelid='public.teams'::regclass and c.confrelid='public.leagues'::regclass and cardinality(c.conkey)=1 and a.attname='league_id')
 or not exists(select 1 from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1] where c.contype='f' and c.conrelid='public.womens_teams'::regclass and c.confrelid='public.womens_leagues'::regclass and cardinality(c.conkey)=1 and a.attname='league_id') then
  raise exception 'Incorrect gender-specific league foreign key';
 end if;
end $schema_gate$;
-- Record complete row values in transaction-local snapshots. Never return row contents.
create temporary table directory_before_teams on commit drop as select id,to_jsonb(t) as row_value from public.teams t;
create temporary table directory_before_womens on commit drop as select id,to_jsonb(t) as row_value from public.womens_teams t;
`;
const finalAcceptance=String.raw`-- Verify the cumulative result, not merely independent package notices.
do $final_acceptance$
begin
 if (select count(*) from public.teams t where not exists(select 1 from directory_before_teams b where b.id=t.id) and t.basketball_type='mens')<>417 then raise exception 'Expected 417 new men team rows'; end if;
 if (select count(*) from public.teams t where not exists(select 1 from directory_before_teams b where b.id=t.id) and t.basketball_type='womens')<>167 then raise exception 'Expected 167 new women mirror rows'; end if;
 if (select count(*) from public.teams t where not exists(select 1 from directory_before_teams b where b.id=t.id))<>584 then raise exception 'Unexpected main directory row delta'; end if;
 if (select count(*) from public.womens_teams t where not exists(select 1 from directory_before_womens b where b.id=t.id))<>167 then raise exception 'Expected 167 authoritative women rows'; end if;
 if exists(select 1 from public.womens_teams w where not exists(select 1 from directory_before_womens b where b.id=w.id) and not exists(select 1 from public.teams t where t.id=w.id and t.basketball_type='womens' and t.name=w.name and t.country=w.country)) then raise exception 'Missing same-ID women mirror'; end if;
 if exists(select 1 from directory_before_teams b left join public.teams t on t.id=b.id where t.id is null or to_jsonb(t) is distinct from b.row_value) or exists(select 1 from directory_before_womens b left join public.womens_teams t on t.id=b.id where t.id is null or to_jsonb(t) is distinct from b.row_value) then raise exception 'Existing club records changed'; end if;
 raise notice 'Directory rehearsal: 584 new team identities, 167 authoritative women mirrors, existing team rows preserved. Rolling back.';
end $final_acceptance$;
`;
process.stdout.write(header+'\n'+blocks.join('\n\n')+'\n'+finalAcceptance+'\nrollback;\n');
