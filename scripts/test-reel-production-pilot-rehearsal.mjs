import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {readFile} from "node:fs/promises";
import {spawnSync} from "node:child_process";

const read = path => readFile(new URL("../"+path,import.meta.url),"utf8");
const sql = await read("supabase/candidates/reel_production_pilot_switch_rehearsal_review_only.sql");
const preflight = await read("supabase/candidates/media_production_cutover_preflight_read_only.sql");
const pins = [...sql.matchAll(/\('([\w.]+)', '([a-f0-9]{32})', '([a-f0-9]{32})'\)/g)];
assert.equal(pins.length,7);
assert.equal(new Set(pins.map(p=>p[1])).size,7);
for(const [tuple] of pins) assert.ok(preflight.includes(tuple),"unreviewed function pin");
const code=sql.replace(/--[^\n]*/g,"");
assert.doesNotMatch(code,/\b(COMMIT|GRANT|REVOKE|CREATE|ALTER|DROP|TRUNCATE|DELETE|INSERT|CALL)\b/i);
assert.match(code,/ROLLBACK;\s*$/);
assert.equal((code.match(/\bUPDATE\b/gi)||[]).length,1);
assert.match(code,/storage_cleanup_qualified/);
assert.match(code,/storage_allowance_until>clock_timestamp\(\)\+interval '20 minutes'/);
assert.match(code,/storage_lifetime_budget-storage_lifetime_used=1/);
assert.match(code,/storage_delivery_budget-storage_delivery_used=1/);
assert.match(code,/SHARE ROW EXCLUSIVE MODE NOWAIT/);
assert.match(code,/Reel config side effects require review/);
assert.match(code,/Reel rehearsal postimage drifted/);
assert.equal((code.match(/7690937582311211359/g)||[]).length,1);
console.log("Reel rehearsal source checks passed");
if(process.argv.includes("--static")) process.exit(0);
assert.equal(process.env.GITHUB_ACTIONS,"true","isolated CI fixture only");
assert.equal(process.env.CI,"true","isolated CI fixture only");

// The fixture uses only the CI service on loopback. It creates a unique database
// and never connects to an application database or a provider.
const name="hc_media_cutover_"+process.pid+"_"+randomBytes(4).toString("hex");
const env={...process.env,PGOPTIONS:"-c search_path=pg_catalog,public,extensions"};
function psql(db,statement,expectSuccess=true) {
 const r=spawnSync("psql",["-X","-qAt","-v","ON_ERROR_STOP=1","-h","127.0.0.1","-p","5432","-U","postgres","-d",db],{input:statement,encoding:"utf8",env,maxBuffer:4*1024*1024});
 if(r.error) throw r.error;
 if(expectSuccess) assert.equal(r.status,0,r.stderr);
 else assert.notEqual(r.status,0,"expected guard refusal");
 return expectSuccess?r.stdout.trim():r.stderr;
}
let created=false;
try {
 assert.equal(psql("postgres","SELECT current_database();"),"postgres");
 psql("postgres","CREATE DATABASE "+name+";"); created=true;
 const names=pins.map(p=>p[1]);
 const schemas=["hoopcheck_reel_submission_private"];
 psql(name,`
 CREATE SCHEMA ${schemas[0]};
 CREATE TABLE hoopcheck_reel_submission_private.config(
  singleton boolean PRIMARY KEY CHECK(singleton),enabled boolean NOT NULL,
  publication_enabled boolean NOT NULL,worker_enabled boolean NOT NULL,
  storage_worker_enabled boolean NOT NULL,storage_delivery_enabled boolean NOT NULL,
  storage_cleanup_qualified boolean NOT NULL,storage_allowance_evidence text,
  storage_allowance_until timestamptz,storage_lifetime_budget integer NOT NULL,
  storage_lifetime_used integer NOT NULL,storage_delivery_budget integer NOT NULL,
  storage_delivery_used integer NOT NULL,
  CHECK(NOT(storage_worker_enabled AND worker_enabled))
 );
 CREATE TABLE hoopcheck_reel_submission_private.work(post_id uuid PRIMARY KEY);
 CREATE TABLE hoopcheck_reel_submission_private.storage_work(post_id uuid PRIMARY KEY);
 INSERT INTO hoopcheck_reel_submission_private.config VALUES
  (true,true,true,true,false,false,true,repeat('a',64),clock_timestamp()+interval '1 hour',1,0,1,0);
 `+names.map(n=>"CREATE FUNCTION "+n+"() RETURNS integer LANGUAGE sql IMMUTABLE AS 'SELECT 1';").join("\n"));
 const cluster=psql(name,"SELECT system_identifier::text FROM pg_control_system();");
 assert.match(cluster,/^[0-9]+$/);
 const metadata=JSON.parse(psql(name,`
 SELECT jsonb_agg(jsonb_build_object('name',n.nspname||'.'||p.proname,'body',md5(p.prosrc),
 'metadata',md5(jsonb_build_object('definition',pg_get_functiondef(p.oid),'owner',pg_get_userbyid(p.proowner),
 'acl',p.proacl::text,'security_definer',p.prosecdef,'config',p.proconfig)::text)))
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname||'.'||p.proname IN (${names.map(n=>"'"+n+"'").join(",")});`));
 assert.equal(metadata.length,7);
 const byName=new Map(metadata.map(p=>[p.name,p]));
 // Substitute synthetic pins and cluster only in this disposable fixture.
 const fixture=sql.replace("7690937582311211359",cluster)
  .replace(/\('([\w.]+)', '([a-f0-9]{32})', '([a-f0-9]{32})'\)/g,(_,n)=>{
   const p=byName.get(n); assert.ok(p); return "('"+n+"', '"+p.body+"', '"+p.metadata+"')";
  });
 const snapshot=()=>psql(name,"SELECT to_jsonb(c)::text FROM hoopcheck_reel_submission_private.config c;");
 const baseline=snapshot();
 assert.match(psql(name,sql,false),/Reel rehearsal target denied/);
 psql(name,fixture);
 assert.equal(snapshot(),baseline,"successful rehearsal must roll back exactly");
 const cases=[
  ["UPDATE hoopcheck_reel_submission_private.config SET storage_cleanup_qualified=false;","Reel pilot prerequisites absent or expired"],
  ["UPDATE hoopcheck_reel_submission_private.config SET storage_allowance_evidence=NULL;","Reel pilot prerequisites absent or expired"],
  ["UPDATE hoopcheck_reel_submission_private.config SET storage_allowance_until=clock_timestamp();","Reel pilot prerequisites absent or expired"],
  ["UPDATE hoopcheck_reel_submission_private.config SET storage_delivery_used=1;","Reel pilot prerequisites absent or expired"],
  ["UPDATE hoopcheck_reel_submission_private.config SET storage_lifetime_used=1;","Reel pilot prerequisites absent or expired"],
  ["INSERT INTO hoopcheck_reel_submission_private.work VALUES ('00000000-0000-4000-8000-000000000001');","Reel work must be reconciled"],
  ["INSERT INTO hoopcheck_reel_submission_private.storage_work VALUES ('00000000-0000-4000-8000-000000000001');","Reel work must be reconciled"],
  ["CREATE OR REPLACE FUNCTION public.storage_reel_cleanup() RETURNS integer LANGUAGE sql IMMUTABLE AS 'SELECT 2';","Reel function pins drifted"],
  ["CREATE FUNCTION public.fixture_trigger() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END;'; CREATE TRIGGER fixture_trigger BEFORE UPDATE ON hoopcheck_reel_submission_private.config FOR EACH ROW EXECUTE FUNCTION public.fixture_trigger();","Reel config side effects require review"]
 ];
 for(const [change,reason] of cases) {
  // Each negative case is rolled back before the next case. The candidate's
  // own transaction is exercised on a separately committed fixture mutation.
  psql(name,change);
  const before=snapshot();
  assert.ok(psql(name,fixture,false).includes(reason),reason);
  assert.equal(snapshot(),before,"refusal must preserve the config");
  psql(name,`
   DELETE FROM hoopcheck_reel_submission_private.work;
   DELETE FROM hoopcheck_reel_submission_private.storage_work;
   DROP TRIGGER IF EXISTS fixture_trigger ON hoopcheck_reel_submission_private.config;
   DROP FUNCTION IF EXISTS public.fixture_trigger();
   CREATE OR REPLACE FUNCTION public.storage_reel_cleanup() RETURNS integer LANGUAGE sql IMMUTABLE AS 'SELECT 1';
   UPDATE hoopcheck_reel_submission_private.config SET storage_cleanup_qualified=true,
    storage_allowance_evidence=repeat('a',64),storage_allowance_until=clock_timestamp()+interval '1 hour',
    storage_lifetime_used=0,storage_delivery_used=0;
  `);
 }
 console.log("Isolated Reel switch rollback and "+cases.length+" refusal cases passed");
} finally {
 if(created) psql("postgres","DROP DATABASE "+name+";");
}
