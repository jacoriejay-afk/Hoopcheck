#!/usr/bin/env node
'use strict';
// Generates SQL only. No database connection. Never use production credentials.
// Requires a dedicated database named hoopcheck_directory_acceptance and explicit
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
 if current_database() <> 'hoopcheck_directory_acceptance' then
   raise exception 'Dedicated isolated directory acceptance database required';
 end if;
 if current_setting('hoopcheck.directory_acceptance_only',true) is distinct from 'on' then
   raise exception 'Explicit acceptance session opt-in required';
 end if;
end $combined_guard$;
select pg_advisory_xact_lock(hashtext('hoopcheck:directory:combined-rehearsal'));
`;
process.stdout.write(header+'\n'+blocks.join('\n\n')+'\nrollback;\n');
