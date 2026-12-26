import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const {PGlite}=await import(process.env.HOOPCHECK_BOOTSTRAP_OFFLINE_PGLITE);
const root=process.env.HOOPCHECK_BOOTSTRAP_FIXTURE_MIGRATIONS;
assert.ok(root?.endsWith('/'));
const candidate=process.env.HOOPCHECK_BOOTSTRAP_FIXTURE_CANDIDATE;
assert.ok(candidate);
const db=new PGlite();
const ns='hoopcheck_story_inspection.';
const role='hoopcheck_story_clear_scan_executor', login='hoopcheck_story_clear_scan_login', legacy='hoopcheck_story_scan_login';
const q=async(s,p)=> (await db.query(s,p)).rows;
const migrations=['20261222120100_hoop_story_video_inspection.sql','20261222120200_hoop_story_video_transcode.sql','20261222120400_hoop_story_video_automated_moderation.sql','20261222120500_hoop_story_supplemental_reservations.sql'];
const oldRoles=['hoopcheck_story_machine_moderator','hoopcheck_story_supplemental_executor','hoopcheck_story_supplemental_stopper'];
const sigs=[
 ['read_clear_scan_admission','uuid,uuid',null],['begin_clear_scan_internal','uuid,uuid,uuid,text',false],['begin_clear_scan_budgeted','uuid,uuid,uuid,text',false],['check_clear_scan','uuid,uuid,uuid,text,text,text,uuid',false],['reserve_clear_scan_request','uuid,uuid,uuid,text,integer,text,text',false],['settle_clear_scan_request','uuid,uuid,uuid,text,integer,text,text,text,text',false],['stop_clear_scan_attempt','uuid,uuid,uuid,text',false],['finish_clear_scan_receipt','uuid,uuid,uuid,text,text,text,text,text,uuid,text',false]];
const existing=()=>q("select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) args,md5(p.prosrc) body,p.proacl::text acl,pg_get_userbyid(p.proowner) owner from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='hoopcheck_story_inspection' and p.proname not like '%clear_scan%' or n.nspname='public' and p.proname in ('claim_story_video_inspection','claim_story_video_transcode') order by 1,2,3");
const existingRoles=()=>q("select a.rolname as role,b.rolname as member,m.admin_option,m.inherit_option,m.set_option from pg_auth_members m join pg_roles a on a.oid=m.roleid join pg_roles b on b.oid=m.member where b.rolname='hoopcheck_story_scan_login' order by a.rolname");
const flags=async()=>Promise.all(['config','transcode_config','machine_config','review_config','publication_config','supplemental_config'].map(async(t)=>(await q('select enabled from '+ns+t+' where singleton'))[0].enabled));
let step='start';
try {
 assert.match((await q('select version() version'))[0].version,/PostgreSQL 17/);
 await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA storage;CREATE SCHEMA auth;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE TABLE storage.buckets(id text primary key,public boolean);
 CREATE TABLE storage.objects(id uuid primary key,version text,name text,bucket_id text,archived_at timestamptz,is_delete_marker bool default false,is_versioned bool default false,metadata jsonb);
 ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
 INSERT INTO storage.buckets VALUES('hoopfeed-private-videos',false);
 CREATE TABLE public.hoop_story_video_jobs(id uuid primary key,owner_id uuid,state text,created_at timestamptz DEFAULT now(),object_path text,size_bytes bigint,content_type text,declared_duration_ms integer);
 `);
 step='baseline';
 for(const [i,name] of migrations.entries()){
  if(i===2){
    const s=await readFile(root+'20261222120300_hoop_story_video_review_lifecycle.sql','utf8');
    const from=s.indexOf('CREATE FUNCTION hoopcheck_story_inspection.output_current(');
    const end=s.indexOf('$f$;',from)+4;
    assert.ok(from>=0&&end>from);
    await db.exec(s.slice(from,end));
    await db.exec('REVOKE ALL ON FUNCTION hoopcheck_story_inspection.output_current(public.hoop_story_video_jobs,hoopcheck_story_inspection.transcodes) FROM PUBLIC,anon,authenticated,service_role;');
  }
  await db.exec(await readFile(root+name,'utf8'));
 }
 step='configs';
 for(const [file,table] of [['20261222120300_hoop_story_video_review_lifecycle.sql','review_config'],['20261222120700_hoop_story_video_publication.sql','publication_config']]){
  const s=await readFile(root+file,'utf8'), p=s.indexOf('CREATE TABLE '+ns+table+'('),e=s.indexOf(';',p)+1;
  assert.ok(p>=0&&e>p);await db.exec(s.slice(p,e));
  await db.exec('INSERT INTO '+ns+table+' (singleton,enabled) VALUES(true,true)');
 }
 for(const t of ['config','transcode_config','machine_config'])await db.exec('UPDATE '+ns+t+' SET enabled=true');
 await db.exec('CREATE ROLE '+legacy+' LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION');
 for(const r of oldRoles)await db.exec('GRANT '+r+' TO '+legacy+' WITH ADMIN FALSE, INHERIT FALSE, SET TRUE');
 const code=await readFile(candidate,'utf8');

 step='six app functions fixture';
 await db.exec(`SET search_path=public,pg_catalog; SET check_function_bodies=off;
 CREATE TABLE public.profiles(id uuid PRIMARY KEY,display_name text);
 CREATE ROLE supabase_admin SUPERUSER;
 CREATE ROLE bootstrap_fixture_default_acl NOLOGIN;
 ALTER DEFAULT PRIVILEGES FOR ROLE bootstrap_fixture_default_acl REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
 CREATE SCHEMA cron; REVOKE ALL ON SCHEMA cron FROM PUBLIC;
 CREATE TABLE cron.job(id int);
 GRANT SELECT ON cron.job TO PUBLIC;
 CREATE FUNCTION cron.synthetic_fixture_catalog() RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
 `);
 // Exact six function definitions and triggers, already reviewed as production fixture; no actual row access.
 await db.exec(await readFile(process.env.HOOPCHECK_BOOTSTRAP_FIXTURE_ACL_DEFS,'utf8'));
 for (const sig of ['can_view_player_feed_post(uuid)','check_profile_text_safety()','lock_player_identity_fields()','prevent_user_moderation_fields()','prevent_user_privileged_profile_fields()','touch_last_seen()']) {
    await db.exec('GRANT EXECUTE ON FUNCTION public.'+sig+' TO anon,authenticated,service_role; REVOKE EXECUTE ON FUNCTION public.'+sig+' FROM PUBLIC;');
 }
 await db.exec('SET check_function_bodies=on;');
 step='exact held candidate';
 await db.exec(code);
 // PGlite is not Supabase. Simulate only the provider-owned creator admin-only grant and provider ACL baseline.
 await db.exec('GRANT '+role+' TO postgres WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;');
 const helper=fileURLToPath(new URL('./story-production-credential-bootstrap-once.py',import.meta.url));
 const py0="import importlib.util,json,sys\ns=importlib.util.spec_from_file_location('m',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);print(json.dumps({'identity':m.canonical_identity(),'rel':m.relation_priv(m.ROLE),'write':m.relation_priv(m.ROLE,True)}))";
 const generate=(p,input)=>{const r=spawnSync('python3',['-c',p,helper],{input:JSON.stringify(input??{}),encoding:'utf8',env:{PATH:process.env.PATH,PYTHONDONTWRITEBYTECODE:'1'}});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);};
 const z=generate(py0);
 const nonsys="n.nspname NOT IN ('pg_catalog','information_schema') AND left(n.nspname,3)<>'pg_'", relfrom=" FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE ";
 const relcols="n.nspname,c.relname,c.relkind::text,pg_get_userbyid(c.relowner),c.relacl::text,n.nspacl::text";
 const rel=(await q("SELECT jsonb_agg(jsonb_build_array("+relcols+",(SELECT count(*) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL)) ORDER BY n.nspname,c.relname) baseline"+relfrom+nonsys+" AND ("+z.rel+")"))[0].baseline;
 const settings=(await q("SELECT jsonb_agg(jsonb_build_array("+relcols+") ORDER BY n.nspname,c.relname) baseline"+relfrom+"NOT ("+nonsys+") AND ("+z.write+")"))[0].baseline;
 const pub=(await q("SELECT count(*)::int n,md5(jsonb_agg(jsonb_build_array(n.nspname,p.proname,"+z.identity+",pg_get_userbyid(p.proowner),coalesce(p.proacl,acldefault('f',p.proowner))::text,n.nspacl::text) ORDER BY n.nspname,p.proname,"+z.identity+")::text) fp FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE "+nonsys+" AND EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE')"))[0];
 const def=(await q("SELECT md5(jsonb_agg(jsonb_build_array(pg_get_userbyid(d.defaclrole),coalesce(n.nspname,''),d.defaclobjtype::text,d.defaclacl::text) ORDER BY pg_get_userbyid(d.defaclrole),coalesce(n.nspname,''),d.defaclobjtype)::text) fp FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace"))[0].fp;
 assert.ok(rel&&settings&&pub.n>0&&pub.fp&&def);
 const py="import importlib.util,json,sys\ns=importlib.util.spec_from_file_location('m',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);f=json.load(sys.stdin);orig=m.production_boundary();originaldark=m.DARK_QUERY;m.RAW_RELATIONS=f['rel'];m.SYSTEM_WRITE_BASELINE=f['settings'];m.RAW_INACCESSIBLE_FUNC_COUNT=f['pub']['n'];m.RAW_INACCESSIBLE_FUNC_MD5=f['pub']['fp'];m.DEFAULT_ACL_MD5=f['def'];creator=m.provider_creator;m.provider_creator=lambda role: creator(role).replace(\"g.rolname='supabase_admin'\",\"g.rolname='postgres'\");print(json.dumps({'original':orig,'boundary':m.production_boundary(),'individual':m.production_boundary_checks(),'roleproof':m.executor_proof(False),'dark':'('+m.BASE_DARK_QUERY.removeprefix('SELECT (').removesuffix(') AS ready')+' AND '+m.production_boundary()+' AND '+m.executor_proof(False)+')','post':m.installed_with_login('hoopcheck-story-production-credential-bootstrap:12345:'+'a'*40)}))";
 const proof=generate(py,{rel,settings,pub,def});
 const ok=async expr=>(await q('SELECT ('+expr+') IS TRUE ok'))[0].ok;
 step='actual SQL proof detached fixture';
 assert.equal(await ok(proof.original),false,'production fingerprint must refuse test fixture');
 for (const [i,c] of proof.individual.entries()) if(!(await ok(c))) console.error('synthetic individual boundary failed',i,c);
 assert.equal(await ok(proof.boundary),true,'exact legacy, six ACL, trigger, schema, held budget and function body guard');
 assert.equal(await ok(proof.roleproof),true,'role ACL and membership guard');
 assert.equal(await ok(proof.dark),true,'precreate guard held production-shaped fixture');
 await db.exec('UPDATE '+ns+'machine_config SET enabled=false');
 assert.equal(await ok(proof.dark),false,'ordinary flag change rejected');
 await db.exec('UPDATE '+ns+'machine_config SET enabled=true');
 await assert.rejects(db.exec('UPDATE '+ns+'technical_budget_config SET enabled=true'),/story_production_credential_only_hold/);
 await db.exec('GRANT EXECUTE ON FUNCTION public.touch_last_seen() TO PUBLIC');
 assert.equal(await ok(proof.boundary),false,'six ACL regression or global PUBLIC drift rejected');
 await db.exec('REVOKE EXECUTE ON FUNCTION public.touch_last_seen() FROM PUBLIC');
 assert.equal(await ok(proof.dark),true);
 await db.exec('ALTER TABLE '+ns+'technical_budget_config DROP CONSTRAINT story_production_credential_only_hold');
 assert.equal(await ok(proof.boundary),false,'hard hold removed');
 await db.exec('ALTER TABLE '+ns+'technical_budget_config ADD CONSTRAINT story_production_credential_only_hold CHECK(NOT enabled)');

 step='exact expired CLI operator catalog fixture';
 // No network, provider call, real CLI session or credential. Actual
 // PostgreSQL catalog rows in PGlite, with fixture-only OIDs and the
 // bootstrap superuser grantor translation already used above.
 const cliPy="import importlib.util,json,sys\ns=importlib.util.spec_from_file_location('m',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);f=json.load(sys.stdin);original=m.expired_cli_state_query();m.EXPIRED_CLI_OID=f.get('oid',m.EXPIRED_CLI_OID);m.EXPIRED_CLI_MEMBERSHIP_OID=f.get('membership_oid',m.EXPIRED_CLI_MEMBERSHIP_OID);m.EXPIRED_CLI_POSTGRES_OID=f.get('postgres_oid',m.EXPIRED_CLI_POSTGRES_OID);m.EXPIRED_CLI_SUPABASE_ADMIN_OID=f.get('grantor_oid',m.EXPIRED_CLI_SUPABASE_ADMIN_OID);fixture=m.expired_cli_state_query();print(json.dumps({'original':original,'fixtureGrantorUnchanged':fixture,'fixture':fixture.replace(\"g.rolname='supabase_admin'\",\"g.rolname='postgres'\")}))";
 const cliState=async(sql)=>(await q(sql))[0].state;
 const cliBefore=generate(cliPy,{});
 assert.equal(await cliState(cliBefore.original),'absent','zero CLI roles returns no-op');
 await db.exec("CREATE ROLE cli_login_postgres LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION CONNECTION LIMIT -1 VALID UNTIL '2026-12-05 08:12:31.877093+00'; GRANT postgres TO cli_login_postgres WITH SET TRUE, INHERIT FALSE, ADMIN FALSE;");
 const cliIds=(await q("SELECT r.oid,m.oid membership_oid,a.oid postgres_oid,g.oid grantor_oid FROM pg_roles r JOIN pg_auth_members m ON m.member=r.oid JOIN pg_roles a ON a.oid=m.roleid JOIN pg_roles g ON g.oid=m.grantor WHERE r.rolname='cli_login_postgres'"))[0];
 const cli=generate(cliPy,cliIds);
 assert.equal(await cliState(cli.original),'drift','production OID and provider grantor pins cannot match synthetic role');
 assert.equal(await cliState(cli.fixtureGrantorUnchanged),'drift','wrong grantor name refused even with fixture OIDs');
 assert.equal(await cliState(cli.fixture),'exact_expired','exact expired fixture identity accepted');
 assert.equal(await cliState(generate(cliPy,{...cliIds,membership_oid:cliIds.membership_oid+1}).fixture),'drift','changed membership OID refused');
 assert.equal(await cliState(generate(cliPy,{...cliIds,oid:cliIds.oid+1}).fixture),'drift','changed role OID refused');
 await db.exec("ALTER ROLE cli_login_postgres VALID UNTIL '2026-12-06 08:12:31.877093+00'");
 assert.equal(await cliState(cli.fixture),'drift','different expired timestamp refused');
 await db.exec("ALTER ROLE cli_login_postgres VALID UNTIL '2099-12-05 08:12:31.877093+00'");
 assert.equal(await cliState(cli.fixture),'drift','unexpired role refused');
 await db.exec("ALTER ROLE cli_login_postgres VALID UNTIL '2026-12-05 08:12:31.877093+00'");
 await db.exec("ALTER ROLE cli_login_postgres INHERIT");
 assert.equal(await cliState(cli.fixture),'drift','changed role attribute refused');
 await db.exec("ALTER ROLE cli_login_postgres NOINHERIT");
 await db.exec("ALTER ROLE cli_login_postgres CONNECTION LIMIT 1");
 assert.equal(await cliState(cli.fixture),'drift','changed connection limit refused');
 await db.exec("ALTER ROLE cli_login_postgres CONNECTION LIMIT -1");
 await db.exec("ALTER ROLE cli_login_postgres SET statement_timeout='1s'");
 assert.equal(await cliState(cli.fixture),'drift','extra role setting refused');
 await db.exec("ALTER ROLE cli_login_postgres RESET ALL");
 await db.exec("COMMENT ON ROLE cli_login_postgres IS 'synthetic changed role comment'");
 assert.equal(await cliState(cli.fixture),'drift','role comment drift refused');
 await db.exec("COMMENT ON ROLE cli_login_postgres IS NULL");
 await db.exec("CREATE ROLE cli_login_read_only NOLOGIN");
 assert.equal(await cliState(cli.fixture),'drift','another CLI role refuses plural DELETE');
 await db.exec("DROP ROLE cli_login_read_only");
 await db.exec("GRANT "+oldRoles[0]+" TO cli_login_postgres WITH SET TRUE,INHERIT FALSE,ADMIN FALSE");
 assert.equal(await cliState(cli.fixture),'drift','unexpected outgoing membership refused');
 await db.exec("REVOKE "+oldRoles[0]+" FROM cli_login_postgres");
 await db.exec("CREATE ROLE bootstrap_cli_incoming NOLOGIN; GRANT cli_login_postgres TO bootstrap_cli_incoming WITH SET TRUE,INHERIT FALSE,ADMIN FALSE;");
 assert.equal(await cliState(cli.fixture),'drift','incoming membership refused');
 await db.exec("REVOKE cli_login_postgres FROM bootstrap_cli_incoming;DROP ROLE bootstrap_cli_incoming");
 await db.exec("CREATE TABLE public.bootstrap_cli_dependency(n int);GRANT SELECT ON public.bootstrap_cli_dependency TO cli_login_postgres;");
 assert.equal(await cliState(cli.fixture),'drift','shared object ACL dependency refused');
 await db.exec("REVOKE SELECT ON public.bootstrap_cli_dependency FROM cli_login_postgres; DROP TABLE public.bootstrap_cli_dependency");
 assert.equal(await cliState(cli.fixture),'exact_expired','restored synthetic role metadata accepted');
 // PGlite has one embedded session and does not model a second active login.
 // Replace only the activity view within THIS detached check, to prove a
 // synthetic active session causes the same actual SQL predicate to refuse.
 await db.exec("CREATE TABLE public.bootstrap_fixture_cli_activity(usename name)");
 const sessionFixture=cli.fixture.replace("pg_catalog.pg_stat_activity","public.bootstrap_fixture_cli_activity");
 assert.equal(await cliState(sessionFixture),'exact_expired','no synthetic session accepted');
 await db.exec("INSERT INTO public.bootstrap_fixture_cli_activity VALUES('cli_login_postgres')");
 assert.equal(await cliState(sessionFixture),'drift','active synthetic CLI session refused');
 await db.exec("DROP TABLE public.bootstrap_fixture_cli_activity");
 // Local fixture DROP models the provider's acknowledged deletion effect;
 // the actual production runner uses the official management API only.
 await db.exec("DROP ROLE cli_login_postgres");
 assert.equal(await cliState(cli.fixture),'absent','post-delete full absence verified');
 if(!(await ok(proof.dark))) {
  console.error('after cleanup boundary',await ok(proof.boundary),'roleproof',await ok(proof.roleproof));
  for(const [i,c] of proof.individual.entries()) if(!(await ok(c))) console.error('after cleanup failed individual',i,c);
 }
 assert.equal(await ok(proof.dark),true,'all original Story guards unchanged after detached cleanup');
 step='synthetic restricted credential';
 await db.exec('CREATE ROLE '+login+' LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION; GRANT '+login+' TO postgres WITH ADMIN TRUE, INHERIT FALSE, SET FALSE; GRANT '+role+' TO '+login+' WITH ADMIN FALSE, INHERIT FALSE, SET TRUE; COMMENT ON ROLE '+login+" IS 'hoopcheck-story-production-credential-bootstrap:12345:"+ 'a'.repeat(40)+"';");
 assert.equal(await ok(proof.dark),false,'existing login refuses replay');
 assert.equal(await ok(proof.post),true,'only exact new login plus exact held boundary accepted');
 await db.exec('GRANT '+oldRoles[0]+' TO '+login+' WITH SET TRUE,INHERIT FALSE,ADMIN FALSE;');
 assert.equal(await ok(proof.post),false,'extra SET membership refused');
 console.log('PASS detached PG17 fixture: broad real production fingerprint rejected, exact reviewed function/trigger/ACL/role and disabled constraints accepted under synthetic global baseline, flag/ACL/hold/replay/extra role drift rejected; exact expired CLI role catalog, identity/expiry/settings/session/membership/dependency drift, and post-delete absence verified. No network or worker invocation.');
}catch(e){console.error('FAILED',step,e.message,e.code||'');process.exitCode=1;}finally{await db.close();}
