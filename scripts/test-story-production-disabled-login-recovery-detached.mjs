// Disconnected PG17 fixture; never a live role recovery or token use.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const {PGlite}=await import(process.env.HOOPCHECK_BOOTSTRAP_OFFLINE_PGLITE);
const helper=fileURLToPath(new URL('./story-production-disabled-login-recovery-review.py',import.meta.url));
const generate=(pins={})=>{
  const py="import importlib.util,json,sys\ns=importlib.util.spec_from_file_location('m',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);pins=json.load(sys.stdin);[setattr(m,k,v) for k,v in pins.items()];print(json.dumps({'pre':m.recovery_catalog_guard(),'post':m.recovery_catalog_after_guard(),'full':m.recovery_full_guard(),'after':m.recovery_full_after_guard(),'template':m.review_only_rollback_sql(),'marker':m.FAILED_RUN_MARKER,'login':m.base.LOGIN,'executor':m.base.ROLE}))";
  const p=spawnSync('python3',['-B','-c',py,helper],{encoding:'utf8',input:JSON.stringify(pins)});
  assert.equal(p.status,0);
  return JSON.parse(p.stdout);
};
const original=generate(), {login,executor,marker}=original;
assert.ok(original.pre.includes('31064::oid')&&original.pre.includes('31065::oid')&&original.pre.includes('31066::oid')&&original.pre.includes('30999::oid'));
assert.ok(original.full.includes('story_production_credential_only_hold')&&original.full.includes('finish_clear_scan_receipt'));
assert.ok(original.template.endsWith('ROLLBACK;'));
assert.equal((original.template.match(/DROP ROLE /g)||[]).length,1);
assert.doesNotMatch(original.template,/\bCOMMIT\s*;|\bDROP OWNED\b|\bREASSIGN OWNED\b|DROP ROLE IF EXISTS/);
const db=new PGlite();
const q=async(s,p)=>(await db.query(s,p)).rows;
const ok=async(s)=>(await q('SELECT ('+s+') IS TRUE AS ok'))[0].ok;
let step='setup';
try{
  assert.match((await q('SELECT version() v'))[0].v,/PostgreSQL 17/);
  await db.exec(`CREATE ROLE fixture_pg CREATEROLE NOINHERIT NOSUPERUSER;
  SET ROLE fixture_pg;
  CREATE ROLE ${executor} NOLOGIN NOINHERIT;
  CREATE ROLE ${login} NOLOGIN NOINHERIT;
  GRANT ${executor} TO ${login} WITH ADMIN FALSE, SET TRUE, INHERIT FALSE;
  COMMENT ON ROLE ${login} IS '${marker}'; RESET ROLE;`);
  const roles=Object.fromEntries((await q('SELECT rolname,oid::int FROM pg_roles WHERE rolname IN ($1,$2,$3,$4)',[login,executor,'fixture_pg','postgres'])).map(x=>[x.rolname,x.oid]));
  const membership=async(r,m,g)=>{
    const rows=await q('SELECT oid::int FROM pg_auth_members WHERE roleid=$1::oid AND member=$2::oid AND grantor=$3::oid',[roles[r],roles[m],roles[g]]);
    assert.equal(rows.length,1);return rows[0].oid;
  };
  const pins={
    LOGIN_OID:roles[login],EXECUTOR_OID:roles[executor],POSTGRES_OID:roles.fixture_pg,SUPABASE_ADMIN_OID:roles.postgres,
    LOGIN_CREATOR_MEMBERSHIP_OID:await membership(login,'fixture_pg','postgres'),
    LOGIN_EXECUTOR_MEMBERSHIP_OID:await membership(executor,login,'fixture_pg'),
    EXECUTOR_CREATOR_MEMBERSHIP_OID:await membership(executor,'fixture_pg','postgres'),
  };
  // PGlite bootstrap superuser is postgres; fixture_pg is the real non-superuser
  // CREATEROLE creator. Replace names in the fixture-only catalog predicate,
  // not in production source or in original pinned predicates.
  const detached=(p)=>{const a=generate(p);for(const k of ['pre','post'])a[k]=a[k].replaceAll("'postgres'","'fixture_pg'").replaceAll("'supabase_admin'","'postgres'");return a;};
  const fixture=detached(pins);
  step='exact catalog pins and drift';
  assert.equal(await ok(original.pre),false,'production OIDs reject detached database');
  assert.equal(await ok(fixture.pre),true,'exact synthetic role and creator/set memberships');
  assert.equal(await ok(fixture.post),false,'existing role is not recovered');
  assert.equal(await ok(detached({...pins,LOGIN_OID:pins.LOGIN_OID+1}).pre),false,'changed role OID rejected');
  for(const key of ['LOGIN_CREATOR_MEMBERSHIP_OID','LOGIN_EXECUTOR_MEMBERSHIP_OID','EXECUTOR_CREATOR_MEMBERSHIP_OID']){
    assert.equal(await ok(detached({...pins,[key]:pins[key]+1}).pre),false,'changed '+key+' rejected');
  }
  await db.exec(`COMMENT ON ROLE ${login} IS 'different run'`);assert.equal(await ok(fixture.pre),false);
  await db.exec(`COMMENT ON ROLE ${login} IS '${marker}'`);
  await db.exec('ALTER ROLE '+login+' LOGIN');assert.equal(await ok(fixture.pre),false);
  await db.exec('ALTER ROLE '+login+' NOLOGIN');
  await db.exec('ALTER ROLE '+login+' CONNECTION LIMIT 1');assert.equal(await ok(fixture.pre),false);
  await db.exec('ALTER ROLE '+login+' CONNECTION LIMIT -1');
  await db.exec("ALTER ROLE "+login+" SET statement_timeout='1s'");assert.equal(await ok(fixture.pre),false);
  await db.exec('ALTER ROLE '+login+' RESET ALL');
  await db.exec('CREATE ROLE drift_role NOLOGIN; GRANT drift_role TO '+login+' WITH SET TRUE, ADMIN FALSE, INHERIT FALSE');assert.equal(await ok(fixture.pre),false);
  await db.exec('REVOKE drift_role FROM '+login+';DROP ROLE drift_role');
  await db.exec('CREATE TABLE public.recovery_owned_dependency(n int);GRANT SELECT ON public.recovery_owned_dependency TO '+login);assert.equal(await ok(fixture.pre),false);
  await db.exec('REVOKE SELECT ON public.recovery_owned_dependency FROM '+login+';DROP TABLE public.recovery_owned_dependency');
  // PGlite has one session; a synthetic activity relation exercises exactly
  // the actual usesysid/usename predicate, never alters the production SQL.
  await db.exec('CREATE TABLE public.fixture_recovery_activity(usesysid oid,usename name)');
  const activeFixture=fixture.pre.replace('pg_catalog.pg_stat_activity','public.fixture_recovery_activity');
  assert.equal(await ok(activeFixture),true);
  await db.query('INSERT INTO public.fixture_recovery_activity VALUES($1::oid,$2)',[pins.LOGIN_OID,login]);
  assert.equal(await ok(activeFixture),false);
  await db.exec('DROP TABLE public.fixture_recovery_activity');
  assert.equal(await ok(fixture.pre),true);
  step='transactional role removal and rollback';
  // Fixture only: run exact catalog subset, NOT full production fingerprint.
  // PostgreSQL DROP ROLE must implicitly remove both pinned login memberships.
  // PGlite shared pg_shdescription cannot be read by the fixture operator.
  // Evaluate the exact catalog predicate under the bootstrap observer before
  // switching to the non-superuser actual drop authority within the same
  // disconnected transaction; production original operator already checked
  // this same marker through its creation/readback proof.
  await db.exec("BEGIN; DO $g$ BEGIN IF ("+fixture.pre+") IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'fixture drift'; END IF; END $g$; SET LOCAL ROLE fixture_pg; DROP ROLE "+login+";");
  await db.exec('RESET ROLE;');
  assert.equal(await ok(fixture.post),true,'only exact login role and two memberships removed');
  await db.exec('ROLLBACK;');
  assert.equal(await ok(fixture.pre),true,'rollback restores exact role and memberships');
  assert.equal(await ok(fixture.post),false);
  console.log('PASS disconnected PG17 exact identity/drift/dependency/session guards, creator-admin automatic removal, executor preservation, terminal rollback; no live operation.');
}catch(e){console.error('FAILED',step,e.message,e.code||'');process.exitCode=1;}finally{await db.close();}
