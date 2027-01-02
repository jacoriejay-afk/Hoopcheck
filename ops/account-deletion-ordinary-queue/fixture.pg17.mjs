// This harness is only for the disposable GitHub PostgreSQL service.
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {preflightSql,seedSql,verifySql,cleanupSql} from "./runner.mjs";
import {emitSignedApprovalFixture} from "./signed-approval-fixture.pg17.mjs";
if(process.env.GITHUB_ACTIONS!=="true" || process.env.HC_DISPOSABLE_QUEUE_FIXTURE!=="true"
 || process.env.PGHOST!=="127.0.0.1" || process.env.PGDATABASE!=="hc_ordinary_queue_fixture"
 || !/^[0-9]+$/.test(process.argv[2]??"")) throw Error("Disposable fixture required");
const root=process.cwd(),read=p=>readFileSync(resolve(root,p),"utf8");
const p={run_id:"123456",sha:"a".repeat(40),fixture_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
 owner_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",request_id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",
 operator_id:"dddddddd-dddd-4ddd-8ddd-dddddddddddd",expires_utc:"2027-01-01T00:10:00Z"};
let base=read("supabase/tests/account_deletion_operator_retirement_isolated.sql");
const end="\\ir ../migrations/20270101090000_account_deletion_operator_retirement_safeguards.sql";
if(base.split(end).length!==2) throw Error("Fixture source changed");
base=base.slice(0,base.indexOf(end)+end.length).replaceAll("\\ir ../","\\ir "+root+"/supabase/");
const migration=read("supabase/migrations/20270101100000_account_deletion_confirmed_dm_retirement.sql");
const start=migration.indexOf("CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.complete_account_deletion_worker(");
const stop=migration.indexOf("$candidate$;",start);
if(start<0||stop<start) throw Error("Finalizer fixture changed");
const finalizer=migration.slice(start,stop+"$candidate$;".length);
const adjust=s=>{
 const needle="'7720368535670470033'";
 if(s.split(needle).length!==2) throw Error("Cluster guard changed");
 return s.replace(needle,"'"+process.argv[2]+"'");
};
console.log(base);
console.log("CREATE TABLE hoopcheck_deletion_private.config(singleton boolean primary key,request_enabled boolean not null);"+
 " INSERT INTO hoopcheck_deletion_private.config VALUES(true,false);"+
 " CREATE TABLE hoopcheck_deletion_private.ordinary_test_qualification_permit(closed_at timestamptz,expires_at timestamptz);"+
 " ALTER TABLE auth.users ADD COLUMN email text, ADD COLUMN raw_app_meta_data jsonb;"+
 " ALTER TABLE public.profiles ADD CONSTRAINT profiles_id_fkey FOREIGN KEY(id) REFERENCES auth.users(id) ON DELETE NO ACTION;"+
 " DO $schema$ BEGIN IF EXISTS(SELECT FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND NOT tgisinternal AND tgname='on_auth_user_created')"+
 " THEN RAISE EXCEPTION 'Fixture must match Test with no signup profile trigger'; END IF;"+
 " IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.profiles'::regclass AND confrelid='auth.users'::regclass"+
 " AND conname='profiles_id_fkey' AND confdeltype='a') THEN RAISE EXCEPTION 'Test profile FK must be NO ACTION'; END IF; END $schema$;"+
 " UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=false,policy_version='hoopcheck-deletion-v1-owner-approved' WHERE singleton;");
console.log("SET check_function_bodies=off;\n"+finalizer+
 "\nREVOKE ALL ON FUNCTION hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;"+
 " GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid) TO service_role; RESET check_function_bodies;");

const candidate=read("ops/account-deletion-ordinary-queue/signed-in/permit-review-only.sql");
if(!candidate.startsWith("-- This is a disconnected review candidate") || !candidate.endsWith("ROLLBACK;\n")) throw Error("Permit candidate changed");
// Materialize only in the disposable local PostgreSQL service.
console.log(candidate.replaceAll("'7720368535670470033'","'"+process.argv[2]+"'").replace(/ROLLBACK;\s*$/,"COMMIT;"));

console.log("ALTER TABLE auth.identities ADD COLUMN provider text NOT NULL DEFAULT 'email';"+
 " CREATE TABLE retirement_fixture.synthetic_reference(user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE);");
console.log("INSERT INTO hoopcheck_deletion_private.signed_queue_qualification_permit"+
 " (run_id,sha,browser_origin,fixture_id,owner_id,request_id,operator_id,expires_utc,claimed_at,claimed_session_id,state) VALUES("+
 "'"+p.run_id+"','"+p.sha+"','https://isolated-review-test.vercel.app','"+p.fixture_id+"','"+p.owner_id+"','"+p.request_id+"','"+p.operator_id+
 "',clock_timestamp()+interval '4 minutes',clock_timestamp(),'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','running');");

console.log("INSERT INTO auth.users(id) VALUES('"+p.operator_id+"');"+
 " INSERT INTO auth.sessions(id,user_id) VALUES('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','"+p.operator_id+"');"+
 " INSERT INTO public.admin_roles(user_id,role) VALUES('"+p.operator_id+"','admin');");
console.log(adjust(preflightSql(p)));
console.log("INSERT INTO auth.users(id,email,raw_app_meta_data) VALUES('"+p.owner_id+"','ordinary-queue+"+
 p.fixture_id+"@example.invalid',jsonb_build_object('hc_ordinary_queue_fixture','"+p.fixture_id+
 "','hc_ordinary_queue_run','"+p.run_id+"','hc_ordinary_queue_sha','"+p.sha+"'));");
console.log(adjust(seedSql(p)));
 // Claims are simulated only in this disconnected disposable PostgreSQL fixture.
console.log("SELECT set_config('request.jwt.claims',jsonb_build_object('sub','"+p.operator_id+
 "','role','authenticated','session_id','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',"+
 "'amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',extract(epoch from clock_timestamp())::bigint)))::text,false);"+
 " SET ROLE authenticated; DO $$ BEGIN IF public.approve_ordinary_account_deletion_for_queue('"+
 p.request_id+"') IS DISTINCT FROM true THEN RAISE EXCEPTION 'Fixture approval failed'; END IF; END $$; RESET ROLE;");
console.log(adjust(verifySql(p)));
console.log(adjust(cleanupSql(p)));

console.log("INSERT INTO auth.identities(user_id) VALUES('"+p.owner_id+"');"+
 " INSERT INTO retirement_fixture.financial_links VALUES('"+p.owner_id+"');"+
 " DO $test$ BEGIN BEGIN DELETE FROM auth.users WHERE id='"+p.owner_id+"';"+
 " RAISE EXCEPTION 'Financial deletion unexpectedly passed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $test$;"+
 " DELETE FROM retirement_fixture.financial_links WHERE owner_id='"+p.owner_id+"';"+
 " INSERT INTO retirement_fixture.synthetic_reference VALUES('"+p.owner_id+"');"+
 " DO $test$ BEGIN BEGIN DELETE FROM auth.users WHERE id='"+p.owner_id+"';"+
 " RAISE EXCEPTION 'Referenced deletion unexpectedly passed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $test$;"+
 " DELETE FROM retirement_fixture.synthetic_reference WHERE user_id='"+p.owner_id+"';");
console.log("DELETE FROM auth.users WHERE id='"+p.owner_id+"';");
console.log("SELECT set_config('request.jwt.claims','',false);");
console.log(adjust(preflightSql(p)));

emitSignedApprovalFixture(p,{preflightSql,seedSql,verifySql,cleanupSql},adjust);
