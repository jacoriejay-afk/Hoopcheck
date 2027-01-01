import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {operatorGuardFixture,assertReviewedFinalizer} from "./fixtures/account-deletion-operator-guard.mjs";
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const writer=read("../supabase/migrations/20261222110200_deletion_completion_receipt_writer.sql");
const bridge=read("../supabase/migrations/20261223130000_deletion_dm_media_cleanup_bridge.sql");
const candidate=read("../supabase/candidates/account_deletion_confirmed_dm_path_retirement_review_only.sql");
const migration=read("../supabase/migrations/20270101100000_account_deletion_confirmed_dm_retirement.sql");
const req="11111111-1111-4111-8111-111111111111",foreignReq="22222222-2222-4222-8222-222222222222",
 owner="33333333-3333-4333-8333-333333333333",other="44444444-4444-4444-8444-444444444444",
 fence="55555555-5555-4555-8555-555555555555",policy="hoopcheck-deletion-v1-owner-approved";
const path="synthetic/owner-confirmed-path",foreignPath="synthetic/unrelated-path";
test("exact installed finalizer independently verifies and atomically retires only confirmed DM path metadata",async()=>{
 const db=new PGlite();const exec=s=>db.exec(s),query=async(s,args=[]) => (await db.query(s,args)).rows;
 const run=async(who=owner,f=fence)=>(await query("select public.complete_account_deletion_worker($1,$2,$3) result",[req,who,f]))[0].result;
 const setRole=async(role)=>{await exec("RESET ROLE; SET ROLE "+role);await query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({role})]);};
 const confirm=async()=>(await query("select public.deletion_dm_media_cleanup_bridge($1,$2,$3,$4,'confirm') r",[req,owner,fence,policy]))[0].r;
 const count=async(t)=>Number((await query("select count(*) n from "+t))[0].n);
 const assertNoCompletion=async()=>{await exec("RESET ROLE");assert.equal(await count("hoopcheck_deletion_private.minimized_completion_receipts"),0);assert.equal((await query("select status from public.account_deletion_requests where id=$1",[req]))[0].status,"processing");};
 try{
  // Disconnected synthetic schema. The complete writer and DM bridge
  // definitions themselves are copied verbatim from merged source; only
  // unrelated dependencies are fixture-shaped.
  await exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
   CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA hoop_dm_private;CREATE SCHEMA hoopcheck_deletion_private;
   CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
   CREATE TABLE auth.users(id uuid primary key);CREATE TABLE auth.sessions(user_id uuid);CREATE TABLE auth.refresh_tokens(user_id text);
   CREATE TABLE public.account_deletion_requests(id uuid primary key,user_id uuid,status text,completed_at timestamptz,updated_at timestamptz);
   CREATE TABLE hoopcheck_deletion_private.worker_state(request_id uuid primary key references public.account_deletion_requests(id),policy_version text,fence uuid,lease_until timestamptz,next_step int);
   CREATE TABLE hoopcheck_deletion_private.worker_receipts(request_id uuid,step_number int,receipt text,primary key(request_id,step_number));
   CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid primary key,request_id uuid);
   CREATE TABLE hoopcheck_deletion_private.completion_delivery(request_id uuid primary key,envelope text,first_attempt_at timestamptz,provider_id uuid,delivered_at timestamptz,scrubbed_at timestamptz);
   CREATE TABLE hoopcheck_deletion_private.minimized_completion_receipts(receipt_id uuid primary key default gen_random_uuid(),completed_at timestamptz,policy_version text);
   REVOKE ALL ON hoopcheck_deletion_private.minimized_completion_receipts FROM PUBLIC,anon,authenticated,service_role;
   CREATE TABLE hoop_dm_private.message_attachments(sender_id uuid,storage_path text,rendition_path text);
   CREATE TABLE storage.objects(bucket_id text,name text,primary key(bucket_id,name));
   CREATE FUNCTION hoop_dm_private.deletion_media_cleanup(uuid) RETURNS TABLE(storage_path text) LANGUAGE sql AS $$ SELECT NULL::text WHERE false $$;
   CREATE FUNCTION public.assert_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql AS $$
    SELECT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
    WHERE r.id=p_request AND r.user_id=p_owner AND r.status='processing' AND w.fence=p_fence AND w.lease_until>clock_timestamp()
      AND (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts v WHERE v.request_id=p_request)=w.next_step-1)
   $$;
   GRANT USAGE ON SCHEMA hoopcheck_deletion_private TO service_role;`);
  await exec(writer.slice(writer.indexOf("CREATE FUNCTION hoopcheck_deletion_private.write_minimized_completion_receipt")).replace(/COMMIT;\s*$/,""));
  await exec(bridge.slice(bridge.indexOf("CREATE TABLE hoopcheck_deletion_private.dm_media_cleanup_paths")).replace(/COMMIT;\s*$/,""));
  await exec(`CREATE FUNCTION public.complete_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT hoopcheck_deletion_private.complete_account_deletion_worker(p_request,p_owner,p_fence) $$;
   REVOKE ALL ON FUNCTION public.complete_account_deletion_worker(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
   GRANT EXECUTE ON FUNCTION public.complete_account_deletion_worker(uuid,uuid,uuid) TO service_role;`);
  const hash=async()=>(await query("select md5(prosrc) hash from pg_proc where oid='hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid)'::regprocedure"))[0].hash;
  assert.equal(await hash(),"4725af30d08d827727eaa92aecaddd82");
  // Rehearsal must roll back by default.
  await exec(candidate);
  assert.equal(await hash(),"4725af30d08d827727eaa92aecaddd82");
  // The real migration must hold on open gates or operator-catalog drift.
  assertReviewedFinalizer();
  await exec(operatorGuardFixture());
  const held=async(pattern)=>{await assert.rejects(()=>exec(migration),pattern);await exec("ROLLBACK");};
  await exec("UPDATE hoopcheck_deletion_private.config SET request_enabled=true");
  await held(/Deletion intake or worker is not held/);
  await exec("UPDATE hoopcheck_deletion_private.config SET request_enabled=false; UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=true");
  await held(/Deletion intake or worker is not held/);
  await exec("UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=false; REVOKE EXECUTE ON FUNCTION hoopcheck_deletion_private.claim_account_deletion_worker() FROM service_role");
  await held(/Exact deletion operator safeguard held/);
  await exec("GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.claim_account_deletion_worker() TO service_role");
  await exec(`INSERT INTO public.account_deletion_requests VALUES ('${req}','${owner}','processing',null,now());
    INSERT INTO hoopcheck_deletion_private.worker_state VALUES ('${req}','${policy}','${fence}',now()+interval '1 hour',1);`);
  await held(/Deletion intake or worker is not held/);
  await exec(`DELETE FROM hoopcheck_deletion_private.worker_state WHERE request_id='${req}'; DELETE FROM public.account_deletion_requests WHERE id='${req}';`);
  assert.equal(await hash(),"4725af30d08d827727eaa92aecaddd82");
  await exec(migration);
  assert.notEqual(await hash(),"4725af30d08d827727eaa92aecaddd82");
  assert.equal((await query("select has_function_privilege('anon','hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid)','execute') anon,has_function_privilege('authenticated','hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid)','execute') authenticated,has_function_privilege('service_role','hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid)','execute') service"))[0].anon,false);
  assert.equal((await query("select has_function_privilege('authenticated','hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid)','execute') ok"))[0].ok,false);
  assert.equal((await query("select has_function_privilege('service_role','hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid)','execute') ok"))[0].ok,true);
  await exec(`INSERT INTO public.account_deletion_requests VALUES ('${req}','${owner}','processing',null,now()),('${foreignReq}','${other}','pending',null,now());
   INSERT INTO hoopcheck_deletion_private.worker_state VALUES ('${req}','${policy}','${fence}',now()+interval '1 hour',7),('${foreignReq}','${policy}',null,null,1);
   INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES ('${owner}','${req}');
   INSERT INTO hoopcheck_deletion_private.worker_receipts SELECT '${req}',n,'fixture_'||n FROM generate_series(1,6) n;
   INSERT INTO hoopcheck_deletion_private.dm_media_cleanup_paths(request_id,owner_id,storage_path) VALUES ('${req}','${owner}','${path}'),('${foreignReq}','${other}','${foreignPath}');
   INSERT INTO storage.objects VALUES ('hoop-dm-media','${path}'),('other-bucket','${path}'),('hoop-dm-media','${foreignPath}');`);
  // The real bridge refuses until exact synthetic Storage absence.
  await setRole("service_role");await assert.rejects(confirm);
  await exec("RESET ROLE");await query("delete from storage.objects where bucket_id='hoop-dm-media' and name=$1",[path]);
  await setRole("service_role");assert.deepEqual(await confirm(),{confirmed:true,paths:[path]});
  await exec("RESET ROLE");
  await exec(`INSERT INTO hoopcheck_deletion_private.worker_receipts SELECT '${req}',n,CASE WHEN n=7 THEN 'approved_storage_and_provider_media_absent' ELSE 'fixture_'||n END FROM generate_series(7,12) n;
   UPDATE hoopcheck_deletion_private.worker_state SET next_step=13 WHERE request_id='${req}';
   INSERT INTO hoopcheck_deletion_private.completion_delivery VALUES ('${req}',null,null,null,now(),now());`);
  const deny=async()=>{await setRole("service_role");assert.equal(await run(),false);await assertNoCompletion();assert.equal(await count("hoopcheck_deletion_private.dm_media_cleanup_paths"),2);};
  await setRole("service_role");assert.equal(await run(other),false);await assertNoCompletion();
  await query("update hoopcheck_deletion_private.worker_receipts set receipt='forged_generic_receipt' where request_id=$1 and step_number=7",[req]);await deny();
  await query("update hoopcheck_deletion_private.worker_receipts set receipt='approved_storage_and_provider_media_absent' where request_id=$1 and step_number=7",[req]);
  await query("update hoopcheck_deletion_private.dm_media_cleanup_paths set confirmed_at=null where request_id=$1",[req]);await deny();
  await query("update hoopcheck_deletion_private.dm_media_cleanup_paths set confirmed_at=purged_at-interval '1 second' where request_id=$1",[req]);await deny();
  await query("update hoopcheck_deletion_private.dm_media_cleanup_paths set confirmed_at=now(),owner_id=$2 where request_id=$1",[req,other]);await deny();
  await query("update hoopcheck_deletion_private.dm_media_cleanup_paths set owner_id=$2 where request_id=$1",[req,owner]);
  await query("update hoopcheck_deletion_private.dm_media_cleanup_paths set owner_id=$2 where request_id=$1",[foreignReq,owner]);await deny();
  await query("update hoopcheck_deletion_private.dm_media_cleanup_paths set owner_id=$2 where request_id=$1",[foreignReq,other]);
  await query("insert into storage.objects values('hoop-dm-media',$1)",[path]);await deny();
  await query("delete from storage.objects where bucket_id='hoop-dm-media' and name=$1",[path]);
  await query("insert into hoop_dm_private.message_attachments values($1,$2,null)",[owner,"synthetic/new-path"]);await deny();
  await exec("delete from hoop_dm_private.message_attachments");
  await query("insert into hoop_dm_private.message_attachments values($1,$2,null)",[other,path]);await deny();
  await exec("delete from hoop_dm_private.message_attachments");
  await query("delete from hoopcheck_deletion_private.frozen_accounts where request_id=$1",[req]);await deny();
  await query("insert into hoopcheck_deletion_private.frozen_accounts values($1,$2)",[owner,req]);
  await query("insert into auth.sessions values($1)",[owner]);await deny();
  await exec("delete from auth.sessions");
  await query("update hoopcheck_deletion_private.completion_delivery set scrubbed_at=null where request_id=$1",[req]);await deny();
  await query("update hoopcheck_deletion_private.completion_delivery set scrubbed_at=now() where request_id=$1",[req]);
  // A late receipt writer failure must not leave partial path retirement.
  await exec(`CREATE FUNCTION public.fail_fixture_writer() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture writer failure'; END $$; CREATE TRIGGER fail_fixture_writer BEFORE INSERT ON hoopcheck_deletion_private.minimized_completion_receipts FOR EACH ROW EXECUTE FUNCTION public.fail_fixture_writer();`);
  await setRole("service_role");await assert.rejects(()=>run());await assertNoCompletion();assert.equal(await count("hoopcheck_deletion_private.dm_media_cleanup_paths"),2);
  await exec("DROP TRIGGER fail_fixture_writer ON hoopcheck_deletion_private.minimized_completion_receipts");
  await setRole("service_role");assert.equal(await run(),true);assert.equal(await run(),false);await exec("RESET ROLE");
  assert.equal(await count("hoopcheck_deletion_private.minimized_completion_receipts"),1);
  assert.equal((await query("select status from public.account_deletion_requests where id=$1",[req]))[0].status,"completed");
  assert.equal(await count("hoopcheck_deletion_private.dm_media_cleanup_paths"),1);
  assert.equal((await query("select owner_id from hoopcheck_deletion_private.dm_media_cleanup_paths"))[0].owner_id,other);
  assert.equal(await count("storage.objects"),2); // unrelated objects untouched
  assert.equal(await count("hoopcheck_deletion_private.frozen_accounts"),1); // retirement not expanded
  assert.equal((await query("select count(*) n from hoopcheck_deletion_private.minimized_completion_receipts m join public.account_deletion_requests r on m.completed_at=r.completed_at where r.id=$1",[req]))[0].n,1);
  // A legitimate zero-media request still requires the real empty bridge
  // confirmation and exact composed receipt, then completes once.
  const emptyReq="66666666-6666-4666-8666-666666666666",emptyOwner="77777777-7777-4777-8777-777777777777",emptyFence="88888888-8888-4888-8888-888888888888";
  await exec(`INSERT INTO public.account_deletion_requests VALUES ('${emptyReq}','${emptyOwner}','processing',null,now());
   INSERT INTO hoopcheck_deletion_private.worker_state VALUES ('${emptyReq}','${policy}','${emptyFence}',now()+interval '1 hour',7);
   INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES ('${emptyOwner}','${emptyReq}');
   INSERT INTO hoopcheck_deletion_private.worker_receipts SELECT '${emptyReq}',n,'fixture_'||n FROM generate_series(1,6) n;`);
  await setRole("service_role");
  assert.deepEqual((await query("select public.deletion_dm_media_cleanup_bridge($1,$2,$3,$4,'confirm') r",[emptyReq,emptyOwner,emptyFence,policy]))[0].r,{confirmed:true,paths:[]});
  await exec("RESET ROLE");
  await exec(`INSERT INTO hoopcheck_deletion_private.worker_receipts SELECT '${emptyReq}',n,CASE WHEN n=7 THEN 'approved_storage_and_provider_media_absent' ELSE 'fixture_'||n END FROM generate_series(7,12) n;
   UPDATE hoopcheck_deletion_private.worker_state SET next_step=13 WHERE request_id='${emptyReq}';
   INSERT INTO hoopcheck_deletion_private.completion_delivery VALUES ('${emptyReq}',null,null,null,now(),now());`);
  await setRole("service_role");
  assert.equal((await query("select public.complete_account_deletion_worker($1,$2,$3) r",[emptyReq,emptyOwner,emptyFence]))[0].r,true);
  await exec("RESET ROLE");assert.equal(await count("hoopcheck_deletion_private.minimized_completion_receipts"),2);
  assert.equal(await count("hoopcheck_deletion_private.dm_media_cleanup_paths"),1);
  // New guard refuses duplicate installation of a changed body.
  await assert.rejects(()=>exec(candidate));await exec("ROLLBACK").catch(()=>{});
 }finally{await db.close();}
});

