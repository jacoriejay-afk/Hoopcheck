import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??'@electric-sql/pglite');
const a=JSON.parse("[\"CREATE FUNCTION hoop_dm_private.archive_requires_original_removal()\\nRETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$\\nBEGIN\\n  IF EXISTS (SELECT 1 FROM hoop_dm_private.conversations c WHERE c.id=NEW.id) THEN\\n    RAISE EXCEPTION 'Archived DM must be removed in this transaction' USING ERRCODE='55000';\\n  END IF;\\n  RETURN NULL;\\nEND $f$;\",\"CREATE FUNCTION hoop_dm_private.report_archive_requires_removal()\\nRETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$\\nBEGIN\\n IF NEW.staged AND EXISTS(SELECT FROM public.profile_reports WHERE id=NEW.report_id)\\n THEN RAISE EXCEPTION 'Original report must be removed in this transaction' USING ERRCODE='55000'; END IF;\\n RETURN NULL;\\nEND $f$;\"]");
const path='../supabase/candidates/account_deletion_deferred_dm_archive_checks_review_only.sql';
test('actual deferred DM archive checks reject residual originals without granting private access',async()=>{
 const db=new PGlite(),exec=s=>db.exec(s),rows=async s=>(await db.query(s)).rows;
 try {
 await exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA hoop_dm_private;REVOKE ALL ON SCHEMA hoop_dm_private FROM PUBLIC;
 CREATE TABLE hoop_dm_private.conversations(id uuid PRIMARY KEY);CREATE TABLE hoop_dm_private.erasure_threads(id uuid PRIMARY KEY,owner_id uuid NOT NULL);
 CREATE TABLE public.profile_reports(id uuid PRIMARY KEY);CREATE TABLE hoop_dm_private.report_dispositions(report_id uuid PRIMARY KEY,staged boolean NOT NULL DEFAULT false);
 ALTER TABLE hoop_dm_private.erasure_threads ENABLE ROW LEVEL SECURITY;ALTER TABLE hoop_dm_private.report_dispositions ENABLE ROW LEVEL SECURITY;
 ${a[0]} ${a[1]}
 REVOKE ALL ON FUNCTION hoop_dm_private.archive_requires_original_removal(),hoop_dm_private.report_archive_requires_removal() FROM PUBLIC,anon,authenticated,service_role;
 CREATE CONSTRAINT TRIGGER erasure_archive_atomic AFTER INSERT ON hoop_dm_private.erasure_threads DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.archive_requires_original_removal();
 CREATE CONSTRAINT TRIGGER dm_report_archive_atomic AFTER UPDATE OF staged ON hoop_dm_private.report_dispositions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.report_archive_requires_removal();
 CREATE FUNCTION public.fixture_erasure(p_id uuid,p_remove boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$ BEGIN
 INSERT INTO hoop_dm_private.erasure_threads VALUES(p_id,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
 UPDATE hoop_dm_private.report_dispositions SET staged=true WHERE report_id=p_id;
 IF p_remove THEN DELETE FROM hoop_dm_private.conversations WHERE id=p_id;DELETE FROM public.profile_reports WHERE id=p_id;END IF;
 END $f$;REVOKE ALL ON FUNCTION public.fixture_erasure(uuid,boolean) FROM PUBLIC;GRANT EXECUTE ON FUNCTION public.fixture_erasure(uuid,boolean) TO service_role;
 INSERT INTO hoop_dm_private.conversations VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
 INSERT INTO public.profile_reports SELECT id FROM hoop_dm_private.conversations;INSERT INTO hoop_dm_private.report_dispositions(report_id) SELECT id FROM hoop_dm_private.conversations;`);
 const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',other='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 await exec('SET ROLE service_role');await exec('BEGIN');await exec(`SELECT public.fixture_erasure('${id}',true)`);
 await assert.rejects(exec('COMMIT'),/permission denied/);await exec('ROLLBACK');await exec('RESET ROLE');
 assert.equal((await rows('SELECT count(*)::int n FROM hoop_dm_private.erasure_threads'))[0].n,0);
 const source=readFileSync(new URL(path,import.meta.url),'utf8');assert.match(source,/ROLLBACK;\s*$/);await exec(source.replace(/ROLLBACK;\s*$/,'COMMIT;'));
 await exec('SET ROLE service_role');await assert.rejects(exec('SELECT * FROM hoop_dm_private.conversations'),/permission denied/);
 await assert.rejects(exec('SELECT hoop_dm_private.archive_requires_original_removal()'),/permission denied/);
 await exec('BEGIN');await exec(`SELECT public.fixture_erasure('${id}',true)`);await exec('COMMIT');
 await exec('BEGIN');await exec(`SELECT public.fixture_erasure('${other}',false)`);await assert.rejects(exec('COMMIT'),/Archived DM must be removed|Original report must be removed/);await exec('ROLLBACK');await exec('RESET ROLE');
 assert.equal((await rows('SELECT count(*)::int n FROM hoop_dm_private.erasure_threads'))[0].n,1);
 assert.equal((await rows(`SELECT count(*)::int n FROM hoop_dm_private.conversations WHERE id='${other}'`))[0].n,1);
 assert.equal((await rows(`SELECT count(*)::int n FROM hoop_dm_private.report_dispositions WHERE report_id='${other}' AND NOT staged`))[0].n,1);
 for(const f of await rows("SELECT prosecdef,proacl::text AS acl FROM pg_proc WHERE proname IN ('archive_requires_original_removal','report_archive_requires_removal')")){assert.equal(f.prosecdef,true);assert.equal(f.acl,'{postgres=X/postgres}');}
 await assert.rejects(exec(source.replace(/ROLLBACK;\s*$/,'COMMIT;')),/preimage unavailable/);await exec('ROLLBACK');
 }finally{await db.close();}
});
