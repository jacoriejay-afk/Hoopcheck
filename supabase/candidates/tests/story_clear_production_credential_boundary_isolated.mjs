import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.DM_PGLITE||'@electric-sql/pglite');
const root=new URL('../../migrations/',import.meta.url);
const candidate=new URL('../story_clear_production_credential_boundary_review_only.sql',import.meta.url);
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
    const s=await readFile(new URL('20261222120300_hoop_story_video_review_lifecycle.sql',root),'utf8');
    const from=s.indexOf('CREATE FUNCTION hoopcheck_story_inspection.output_current(');
    const end=s.indexOf('$f$;',from)+4;
    assert.ok(from>=0&&end>from);
    await db.exec(s.slice(from,end));
    await db.exec('REVOKE ALL ON FUNCTION hoopcheck_story_inspection.output_current(public.hoop_story_video_jobs,hoopcheck_story_inspection.transcodes) FROM PUBLIC,anon,authenticated,service_role;');
  }
  await db.exec(await readFile(new URL(name,root),'utf8'));
 }
 step='configs';
 for(const [file,table] of [['20261222120300_hoop_story_video_review_lifecycle.sql','review_config'],['20261222120700_hoop_story_video_publication.sql','publication_config']]){
  const s=await readFile(new URL(file,root),'utf8'), p=s.indexOf('CREATE TABLE '+ns+table+'('),e=s.indexOf(';',p)+1;
  assert.ok(p>=0&&e>p);await db.exec(s.slice(p,e));
  await db.exec('INSERT INTO '+ns+table+' (singleton,enabled) VALUES(true,true)');
 }
 for(const t of ['config','transcode_config','machine_config'])await db.exec('UPDATE '+ns+t+' SET enabled=true');
 await db.exec('CREATE ROLE '+legacy+' LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION');
 for(const r of oldRoles)await db.exec('GRANT '+r+' TO '+legacy+' WITH ADMIN FALSE, INHERIT FALSE, SET TRUE');
 const code=await readFile(candidate,'utf8');
 step='snapshot';
 const before=await existing(), members=await existingRoles(), beforeFlags=await flags();
 assert.deepEqual(beforeFlags,[true,true,true,true,true,false]);assert.equal(members.length,3);
 // Precondition drift must roll back; a changed flag cannot be overwritten.
 await db.exec('UPDATE '+ns+'supplemental_config SET enabled=true');
 await assert.rejects(db.exec(code),/switch or permit state drift/);
 await db.exec('ROLLBACK');
 assert.equal((await q("SELECT 1 FROM pg_roles WHERE rolname=$1",[role])).length,0);
 await db.exec('UPDATE '+ns+'supplemental_config SET enabled=false');
 step='candidate';
 await db.exec(code);
 const after=await existing();
 assert.deepEqual(after,before,'legacy function body/ACL changed');
 assert.deepEqual(await existingRoles(),members,'legacy role grants changed');
 assert.deepEqual(await flags(),beforeFlags,'live flag changed');
 assert.equal((await q('SELECT enabled FROM '+ns+'technical_budget_config'))[0].enabled,false);
 assert.equal((await q('SELECT count(*)::int n FROM '+ns+'technical_budget_months'))[0].n,0);
 await assert.rejects(db.exec('UPDATE '+ns+'technical_budget_config SET enabled=true'),/story_production_credential_only_hold/);
 step='alias inventory';
 const aliases=(await q("select p.proname,md5(p.prosrc) body_md5,p.proacl::text acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname=$1 and p.proname like '%clear_scan%' order by p.proname",['hoopcheck_story_inspection']));
 assert.equal(aliases.length,8);
 step='ACL check';
 for(const [name,args] of sigs){
  const target=ns+name+'('+args+')';
  assert.equal((await q('select has_function_privilege($1,$2,\'EXECUTE\') allowed',[role,target]))[0].allowed,name!=='begin_clear_scan_internal');
  for(const r of ['anon','authenticated','service_role',legacy,...oldRoles])assert.equal((await q('select has_function_privilege($1,$2,\'EXECUTE\') allowed',[r,target]))[0].allowed,false);
 }
 for(const t of ['supplemental_permits','supplemental_requests','machine_scans','technical_budget_config','technical_budget_months'])assert.equal((await q('select has_table_privilege($1,$2,\'SELECT,INSERT,UPDATE,DELETE\') allowed',[role,ns+t]))[0].allowed,false);
 await db.exec('CREATE ROLE '+login+' LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION; GRANT '+role+' TO '+login+' WITH ADMIN FALSE, INHERIT FALSE, SET TRUE');
 // Reconcile rerun/refusal prior to lowering this disposable session to restricted login. PGlite's session-authorization reset semantics differ from remote physical sessions.
 assert.deepEqual(await flags(),beforeFlags);
 assert.deepEqual(await existing(),before);
 assert.deepEqual(await existingRoles(),members);
 await assert.rejects(db.exec(code),/already present|Existing clear role/);
 await db.exec('ROLLBACK');
 step='login';
 await db.exec('SET SESSION AUTHORIZATION '+login);
 for(const r of [legacy,'postgres',...oldRoles])await assert.rejects(db.exec('SET ROLE '+r));
 step='role';
 await db.exec('SET ROLE '+role);
 step='call aliases';
 for(const [name,args,expected] of sigs){
  if(name==='begin_clear_scan_internal')continue;
  const cast=args.split(',').map(t=>'NULL::'+t).join(',');
  assert.equal((await q('SELECT '+ns+name+'('+cast+') result'))[0].result,expected);
 }
 await assert.rejects(q('SELECT * FROM '+ns+'machine_scans'));
 await assert.rejects(q('SELECT '+ns+'claim_machine_story_scan(NULL::uuid)'));
 console.log('PASS detached PostgreSQL 17 fixture: exact legacy function bodies/ACLs/memberships and 5 enabled + 1 disabled flags unchanged; drift/replay rolled back; hard-held budget; seven role-only aliases denied; no raw tables or legacy role assumption.');
 console.log('Alias hashes/ACLs (nonsecret): '+JSON.stringify(aliases));
}catch(e){console.error('FAILED',step,e.message, e.code || '');process.exitCode=1;}finally{await db.close();}
