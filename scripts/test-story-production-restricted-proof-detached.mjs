// Disconnected PostgreSQL 17 restricted-session SQL diagnostic. No network,
// credentials or actual provider connections. Set the existing offline PGlite
// module path; this fixture does not download dependencies.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
const modulePath=process.env.HOOPCHECK_BOOTSTRAP_OFFLINE_PGLITE;
const {PGlite}=await import(modulePath);
const {pg_trgm}=await import(new URL('./contrib/pg_trgm.js',modulePath.startsWith('file:')?new URL(modulePath):pathToFileURL(modulePath)));
const helper=fileURLToPath(new URL('./story-production-credential-bootstrap-once.py',import.meta.url));
const python="import importlib.util,json,sys\ns=importlib.util.spec_from_file_location('m',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);marker='hoopcheck-story-production-credential-bootstrap:12345:'+'a'*40;print(json.dumps({'sql':m.proof_sql(marker),'script':m.restricted_proof_script(marker).decode(),'login':m.LOGIN,'executor':m.ROLE,'marker':marker,'canonical':m.canonical_identity()}))";
const p=spawnSync('python3',['-B','-c',python,helper],{encoding:'utf8'});
assert.equal(p.status,0);
const {sql,script,login,executor,marker,canonical}=JSON.parse(p.stdout);
assert.equal(script.split('\n').filter(x=>!x.startsWith('\\echo ')&&x).join(' ').replace(/\s+/g,' '),sql.replace(/\s+/g,' '));
const db=new PGlite({extensions:{pg_trgm}});
const q=async(s)=>(await db.query(s)).rows;
// Exact previous expression, solely in disconnected negative/parity tests.
const legacy="CASE WHEN n.nspname='extensions' AND p.proname='gtrgm_out' AND p.oid=pg_catalog.to_regprocedure('extensions.gtrgm_out(extensions.gtrgm)') AND pg_catalog.pg_get_function_identity_arguments(p.oid)='gtrgm' THEN 'extensions.gtrgm' WHEN n.nspname='extensions' AND p.proname='gtrgm_same' AND p.oid=pg_catalog.to_regprocedure('extensions.gtrgm_same(extensions.gtrgm,extensions.gtrgm,internal)') AND pg_catalog.pg_get_function_identity_arguments(p.oid)='gtrgm, gtrgm, internal' THEN 'extensions.gtrgm, extensions.gtrgm, internal' ELSE pg_catalog.pg_get_function_identity_arguments(p.oid) END";
const rowsFor=expr=>q("SELECT p.oid::int AS oid,p.proname,pg_catalog.pg_get_function_identity_arguments(p.oid) AS raw,"+expr+" AS canonical FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='extensions' AND p.proname IN ('gtrgm_out','gtrgm_same') ORDER BY p.oid");
const fingerprint=async(expr)=>(await q("SELECT pg_catalog.md5(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(n.nspname,p.proname,"+expr+",pg_catalog.pg_get_userbyid(p.proowner),COALESCE(p.proacl,pg_catalog.acldefault('f',p.proowner))::text,n.nspacl::text) ORDER BY n.nspname,p.proname,"+expr+")::text) AS md5 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='extensions'"))[0].md5;
try {
  assert.match((await db.query('SELECT version() AS version')).rows[0].version,/PostgreSQL 17/);
  await db.exec(`CREATE SCHEMA hoopcheck_story_inspection;
    CREATE SCHEMA extensions; CREATE EXTENSION pg_trgm WITH SCHEMA extensions; REVOKE ALL ON SCHEMA extensions FROM PUBLIC;
    CREATE ROLE supabase_admin SUPERUSER;
    CREATE ROLE ${executor} NOLOGIN NOINHERIT;
    CREATE ROLE ${login} LOGIN NOINHERIT;
    GRANT ${executor} TO ${login} WITH INHERIT FALSE, SET TRUE, ADMIN FALSE;
    COMMENT ON ROLE ${login} IS '${marker}';
    GRANT USAGE ON SCHEMA hoopcheck_story_inspection TO ${executor};`);
  // Real pg_trgm overloads are visible to the authorized observer. New
  // catalog OID matching must reproduce the precise reviewed canonical hash.
  await db.exec('SET search_path=extensions,public,pg_catalog;');
  const originals=await rowsFor(canonical);
  assert.equal(originals.length,2);
  assert.deepEqual(originals,await rowsFor(legacy));
  assert.ok(originals.some(x=>x.proname==='gtrgm_out'&&x.raw==='gtrgm'&&x.canonical==='extensions.gtrgm'));
  assert.ok(originals.some(x=>x.proname==='gtrgm_same'&&x.raw==='gtrgm, gtrgm, internal'&&x.canonical==='extensions.gtrgm, extensions.gtrgm, internal'));
  const originalHash=await fingerprint(canonical);
  assert.equal(originalHash,await fingerprint(legacy));
  // Same spelling in another schema and wrong-signature overloads cannot
  // masquerade as the original exact type OIDs; fingerprint must change.
  await db.exec(`CREATE SCHEMA shadow; CREATE DOMAIN shadow.gtrgm AS text;
    CREATE FUNCTION extensions.gtrgm_out(shadow.gtrgm) RETURNS text LANGUAGE sql AS $$ SELECT $1::text $$;
    CREATE FUNCTION extensions.gtrgm_same(extensions.gtrgm,extensions.gtrgm,text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    SET search_path=shadow,extensions,public,pg_catalog;`);
  const drift=await rowsFor(canonical);
  assert.equal(drift.length,4);
  assert.deepEqual(drift,await rowsFor(legacy));
  const decoy=drift.find(x=>x.proname==='gtrgm_out'&&!originals.some(y=>y.oid===x.oid));
  assert.equal(decoy.raw,'gtrgm');assert.equal(decoy.canonical,'gtrgm');
  const wrong=drift.find(x=>x.proname==='gtrgm_same'&&!originals.some(y=>y.oid===x.oid));
  assert.equal(wrong.canonical,wrong.raw);
  assert.notEqual(await fingerprint(canonical),originalHash);
  assert.equal(await fingerprint(canonical),await fingerprint(legacy));
  await db.exec('DROP FUNCTION extensions.gtrgm_out(shadow.gtrgm); DROP FUNCTION extensions.gtrgm_same(extensions.gtrgm,extensions.gtrgm,text); DROP DOMAIN shadow.gtrgm; DROP SCHEMA shadow; SET search_path=public,pg_catalog;');
  assert.equal(await fingerprint(canonical),originalHash);
  const visible=(await db.query("SELECT has_table_privilege($1,'pg_catalog.pg_database','SELECT') AS visible",[login])).rows[0].visible;
  if(!visible)await db.exec('CREATE SCHEMA fixture_catalog; CREATE TABLE fixture_catalog.pg_database AS SELECT datdba FROM pg_catalog.pg_database; GRANT USAGE ON SCHEMA fixture_catalog TO PUBLIC; GRANT SELECT ON fixture_catalog.pg_database TO PUBLIC;');
  await db.exec('SET SESSION AUTHORIZATION '+login);
  assert.equal((await q("SELECT pg_catalog.has_schema_privilege(current_user,'extensions','USAGE') AS allowed"))[0].allowed,false);
  assert.equal((await q("SELECT pg_catalog.has_schema_privilege('"+executor+"','extensions','USAGE') AS allowed"))[0].allowed,false);
  // Reproduce the actual observed SQLSTATE and message using the previous
  // canonical lookup under a real restricted session, NOT an impersonated API
  // or a synthetic exception. The corrected query returns the same hash.
  await assert.rejects(rowsFor(legacy),e=>e.code==='42501'&&e.message.includes('permission denied for schema extensions'));
  assert.equal(await fingerprint(canonical),originalHash);
  assert.deepEqual((await rowsFor(canonical)).map(x=>[x.oid,x.canonical]),originals.map(x=>[x.oid,x.canonical]));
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
  console.log('PASS: real pg_trgm no-USAGE legacy 42501 reproduced; exact canonical fingerprint parity and overload drift proved; corrected restricted SQL, SET-only role, read-only transaction, fail-closed production guard and rollback.');
}finally{await db.close();}
