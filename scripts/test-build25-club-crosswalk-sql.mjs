// Run with a local PGlite v0.3+ load path. Never starts or connects to a server.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
if (!process.env.PGLITE_MODULE?.startsWith('/tmp/')) throw Error('Set PGLITE_MODULE to an isolated local PGlite entry point under /tmp');
const { PGlite }=await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const db=await PGlite.create();
const dir='../data/directory/reconciliation/';
const registry=JSON.parse(readFileSync(new URL(dir+'build25-club-crosswalk-20261214.json',import.meta.url),'utf8'));
const sql=readFileSync(new URL(dir+'build25-club-crosswalk-read-only.sql',import.meta.url),'utf8');
const [abb,mex,abra,achilleas]=registry.clubs;
const [abbA,abbB]=abb.candidate_ids;
const [mxA,mxB,mxC]=mex.candidate_ids;
const [achA,achB]=achilleas.candidate_ids;
const [abraA]=abra.candidate_ids;
const abraSponsor='20202020-2020-4020-a020-202020202020',women='20202020-2020-4020-a020-202020202021';
try {
 await db.exec(`
   create table public.teams (id uuid primary key, name text, country text, city text, basketball_type text, league_id uuid, league_name text, active boolean);
   create table public.womens_teams (id uuid primary key,name text,country text,city text,league_id uuid,league_name text,active boolean);
   create table public.reviews(review_id uuid primary key, team_id uuid references teams(id) on delete cascade);
   create table public.team_histories(team_id uuid references teams(id) on delete restrict, season text, unique(team_id,season));
   create table public.payments(id integer primary key, club_id uuid references teams(id) on delete set null, metadata jsonb);
   insert into teams values
    ('${abbA}','ABB EGO Spor','Türkiye','Ankara','mens',null,'TBL',true),
    ('${abbB}','A.B.B. EGO Spor','Turkey','Ankara','mens',null,'TBL 2',true),
    ('${mxA}','Abejas de Leon','Mexico','León','mens',null,'Liga Nacional de Baloncesto Profesional',false),
    ('${mxB}','Abejas de León','Mexico','León','mens',null,'LNBP',true),
    ('${mxC}','Abejas de León','Mexico','León','mens',null,'LNBP',false),
    ('${abraA}','Abra Weavers','Philippines','Bangued','mens',null,'MPBL',true),
    ('${abraSponsor}','Abra Solid North Weavers','Philippines','Bangued','mens',null,'MPBL',true),
    ('${achA}','Αχιλλέας Καϊμακλίου','Cyprus','Nicosia','mens',null,'Cypriot Division A',true);
   insert into womens_teams values
    ('${women}','Abejas de León Femenil','Mexico','León',null,'LNBP Femenil',true);
   insert into reviews values ('20202020-2020-4020-a020-202020202022','${mxA}');
   insert into team_histories values ('${abbB}','2025-26');
   insert into payments values (1,'${mxC}',jsonb_build_object('provider_ref','fixture','club_uuid','${mxC}'));
 `);
 const snapshot=async()=> (await db.exec('select * from teams order by id; select * from womens_teams; select * from reviews; select * from team_histories; select * from payments')).map(r=>r.rows);
 const before=await snapshot();
 const result=(await db.exec(sql)).filter(part=>part.rows.length).map(part=>part.rows);
 const [matches,foreign,columns]=result;
 assert.equal(matches.length, 10);
 assert.ok(matches.every(match=>match.disposition==='hold_review_only'));
 assert.equal(matches.find(row=>row.id===achB).match_reason,'historical_uuid_not_found');
 assert.equal(matches.find(row=>row.id===women).match_reason,'separate_side_name_match');
 assert.equal(matches.find(row=>row.id===abraSponsor).match_reason,'name_candidate_only');
 assert.equal(matches.find(row=>row.id===abbB).expected_side_and_country,true);
 assert.equal(foreign.length,3);
 assert.ok(foreign.some(row=>row.referencing_relation==='team_histories' && row.collision_indexes.some(i=>i.includes('(team_id, season)'))));
 assert.ok(columns.some(row=>row.table_name==='payments'&&row.column_name==='metadata'));
 assert.deepEqual(await snapshot(),before);
 await assert.rejects(db.exec('begin read only; delete from public.teams;'),/read-only transaction/);
 await db.exec('rollback');
 assert.deepEqual(await snapshot(),before);
 console.log('PASS Build 25 PostgreSQL preflight: candidate UUIDs, missing row, separate women’s squad, sponsor alias, FK/unique inventory, and exact before/after persistence');
} finally { await db.close(); }
