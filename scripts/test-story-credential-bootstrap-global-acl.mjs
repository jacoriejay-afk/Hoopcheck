// Detached PGlite PG17-only proof. No network, secrets, credentials, or hosted DB.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const packagePath=process.env.HOOPCHECK_BOOTSTRAP_OFFLINE_PGLITE;
assert.ok(packagePath,"Supply the already trusted local PGlite package path; no download");
const {PGlite}=await import(packagePath);
const db=new PGlite();
const helper=fileURLToPath(new URL("./story-credential-bootstrap-once.py",import.meta.url));
const role="hoopcheck_story_clear_scan_executor";
const q=async s=>(await db.query(s)).rows;
try {
 await db.exec("CREATE ROLE supabase_admin SUPERUSER; CREATE ROLE "+role+" NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION; SET ROLE supabase_admin; GRANT "+role+" TO postgres WITH ADMIN TRUE, INHERIT FALSE, SET FALSE; RESET ROLE; CREATE SCHEMA cron; CREATE SCHEMA extensions; CREATE SCHEMA hoopcheck_story_inspection; REVOKE ALL ON SCHEMA cron,extensions FROM PUBLIC; GRANT USAGE ON SCHEMA hoopcheck_story_inspection TO "+role+"; CREATE TABLE cron.job(id int); GRANT SELECT ON cron.job TO PUBLIC; CREATE SEQUENCE cron.jobid_seq; GRANT SELECT ON SEQUENCE cron.jobid_seq TO PUBLIC; CREATE VIEW extensions.pg_stat_statements AS SELECT 1 id; GRANT SELECT ON extensions.pg_stat_statements TO PUBLIC;");
 const rel=(await q(`SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind::text,pg_get_userbyid(c.relowner),c.relacl::text,n.nspacl::text,(SELECT count(*) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL)) ORDER BY n.nspname,c.relname) AS baseline FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('cron','extensions') AND c.relkind IN ('r','v','S')`))[0].baseline;
 const settings=(await q(`SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind::text,pg_get_userbyid(c.relowner),c.relacl::text,n.nspacl::text) ORDER BY n.nspname,c.relname) AS baseline FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='pg_catalog' AND c.relname='pg_settings'`))[0].baseline;
 // Only in detached test override known provider metadata with synthetic fixture values;
 // PGlite grants as its built-in postgres superuser, so its isolated synthetic creator-grantor is pinned separately. The actual runner requires real supabase_admin and its six object ACLs/signature pins are immutable.
 const py="import importlib.util,json,sys\nspec=importlib.util.spec_from_file_location('helper',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)\nfixture=json.load(sys.stdin);m.RAW_RELATIONS=fixture['rel'];m.SYSTEM_WRITE_BASELINE=fixture['settings'];creator=m.provider_creator;m.provider_creator=lambda role: creator(role).replace(\"g.rolname='supabase_admin'\",\"g.rolname='postgres'\");print(json.dumps({'rel':m.global_relation_proof(m.ROLE),'schema':m.schema_proof(m.ROLE,True),'membership':m.membership_proof(False)}))";
 const result=spawnSync("python3",["-c",py,helper],{input:JSON.stringify({rel,settings}),encoding:"utf8",env:{PATH:process.env.PATH,PYTHONDONTWRITEBYTECODE:"1"}});
 assert.equal(result.status,0,"offline query generation");
 const proof=JSON.parse(result.stdout);
 const ok=async expr=>(await q("SELECT ("+expr+") IS TRUE AS ok"))[0].ok;
 assert.equal(await ok(proof.rel),true,"denied-schema PUBLIC relation grant allowlist accepted");
 assert.equal(await ok(proof.schema),true,"exact schema permissions");
 assert.equal(await ok(proof.membership),true,"exact creator admin-only membership accepted");
 await db.exec("GRANT USAGE ON SCHEMA cron TO "+role+";");
 assert.equal(await ok(proof.rel),false,"schema usage makes previously denied grants effective and is rejected");
 assert.equal(await ok(proof.schema),false);
 await db.exec("REVOKE USAGE ON SCHEMA cron FROM "+role+";");
 assert.equal(await ok(proof.rel),true);
 await db.exec("GRANT UPDATE ON cron.job TO PUBLIC;");
 assert.equal(await ok(proof.rel),false,"additional raw PUBLIC privilege rejected even when schema denied");
 await db.exec("REVOKE UPDATE ON cron.job FROM PUBLIC;");
 await db.exec("CREATE TABLE public.extra_acl(x int); GRANT SELECT ON public.extra_acl TO "+role+";");
 assert.equal(await ok(proof.rel),false,"extra direct accessible table grant rejected");
 await db.exec("REVOKE SELECT ON public.extra_acl FROM "+role+"; CREATE SCHEMA pgx; GRANT USAGE ON SCHEMA pgx TO "+role+"; CREATE TABLE pgx.extra_acl(x int); GRANT SELECT ON pgx.extra_acl TO "+role+";");
 assert.equal(await ok(proof.rel),false,"pgx is not a pg_ system schema and extra grants are rejected");
 assert.equal(await ok(proof.schema),false,"pgx schema USAGE rejected");
 await db.exec("DROP SCHEMA pgx CASCADE; CREATE ROLE extra_assumable; GRANT extra_assumable TO "+role+" WITH SET TRUE, INHERIT FALSE, ADMIN FALSE;");
 assert.equal(await ok(proof.membership),false,"extra SET role rejected");
 console.log("PASS detached PG17 denied-schema baseline accepted; USAGE, extra raw/direct ACL and SET membership denied.");
} catch(e){console.error("HELD offline ACL proof:", e.code||e.name, e.message);process.exitCode=1;}
finally {await db.close();}

