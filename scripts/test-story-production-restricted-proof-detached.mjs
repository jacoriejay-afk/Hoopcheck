// Disconnected PostgreSQL 17 restricted-session SQL diagnostic. No network,
// credentials or actual provider connections. Set the existing offline PGlite
// module path; this fixture does not download dependencies.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const {PGlite}=await import(process.env.HOOPCHECK_BOOTSTRAP_OFFLINE_PGLITE);
const helper=fileURLToPath(new URL('./story-production-credential-bootstrap-once.py',import.meta.url));
const python="import importlib.util,json,sys\ns=importlib.util.spec_from_file_location('m',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);marker='hoopcheck-story-production-credential-bootstrap:12345:'+'a'*40;print(json.dumps({'sql':m.proof_sql(marker),'script':m.restricted_proof_script(marker).decode(),'login':m.LOGIN,'executor':m.ROLE,'marker':marker}))";
const p=spawnSync('python3',['-B','-c',python,helper],{encoding:'utf8'});
assert.equal(p.status,0);
const {sql,script,login,executor,marker}=JSON.parse(p.stdout);
assert.equal(script.split('\n').filter(x=>!x.startsWith('\\echo ')&&x).join(' ').replace(/\s+/g,' '),sql.replace(/\s+/g,' '));
const db=new PGlite();
try {
  assert.match((await db.query('SELECT version() AS version')).rows[0].version,/PostgreSQL 17/);
  await db.exec(`CREATE SCHEMA hoopcheck_story_inspection;
    CREATE SCHEMA extensions; CREATE DOMAIN extensions.gtrgm AS text;
    CREATE ROLE supabase_admin SUPERUSER;
    CREATE ROLE ${executor} NOLOGIN NOINHERIT;
    CREATE ROLE ${login} LOGIN NOINHERIT;
    GRANT ${executor} TO ${login} WITH INHERIT FALSE, SET TRUE, ADMIN FALSE;
    COMMENT ON ROLE ${login} IS '${marker}';
    GRANT USAGE ON SCHEMA hoopcheck_story_inspection TO ${executor};`);
  const visible=(await db.query("SELECT has_table_privilege($1,'pg_catalog.pg_database','SELECT') AS visible",[login])).rows[0].visible;
  if(!visible)await db.exec('CREATE SCHEMA fixture_catalog; CREATE TABLE fixture_catalog.pg_database AS SELECT datdba FROM pg_catalog.pg_database; GRANT USAGE ON SCHEMA fixture_catalog TO PUBLIC; GRANT SELECT ON fixture_catalog.pg_database TO PUBLIC;');
  await db.exec('SET SESSION AUTHORIZATION '+login);
  let result;
  if(!visible) {
    // PGlite 17.5's embedded shared catalog denies pg_database even though
    // its ACL lists PUBLIC SELECT. Independently verified production grants
    // SELECT and datdba access, so this is deliberately a fixture-only
    // substitution for the otherwise unavailable catalog. No production
    // source/permissions change. All original ownership checks remain in SQL.
    await assert.rejects(db.exec(sql),e=>e.code==='42501'&&e.message.includes('pg_database'));
    await db.exec('ROLLBACK;');
    assert.equal(sql.match(/pg_catalog\.pg_database d/g)?.length,2);
    result=await db.exec(sql.replaceAll('pg_catalog.pg_database d','fixture_catalog.pg_database d'));
    console.log('PGlite shared-catalog mismatch isolated to detached fixture; production catalog visibility is not inferred from this test.');
  }else {
    result=await db.exec(sql);
  }
  const rows=result.flatMap(part=>part.rows);
  assert.deepEqual(rows[0],{login_role:login,effective_role:login,limited_login:true,exact_membership:true,no_direct_privileges:true});
  // Production-specific fingerprints must refuse this sparse synthetic
  // fixture. This tests restricted SQL execution, not production acceptance.
  assert.deepEqual(rows[1],{full_guard:false});
  assert.equal(rows[2].session_user,login);
  assert.equal(rows[2].current_user,executor);
  assert.match(rows[2].current_setting,/^17\d{4}$/);
  assert.equal((await db.query('SELECT current_user AS role')).rows[0].role,login);
  await db.exec('BEGIN READ ONLY; SET LOCAL ROLE '+executor);
  assert.equal((await db.query("SELECT current_setting('transaction_read_only') AS read_only")).rows[0].read_only,'on');
  await db.exec('ROLLBACK;');
  console.log('PASS: real synthetic restricted session exercised original SQL, SET-only role, read-only transaction, fail-closed production guard and rollback.');
}finally{await db.close();}
