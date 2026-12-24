import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const candidate=readFileSync(new URL("../supabase/candidates/hoopfeed_comment_attachment_v9_installed_wrapper_reconciliation_review_only.sql",import.meta.url),"utf8");
const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",job="33333333-3333-4333-8333-333333333333",foreign="44444444-4444-4444-8444-444444444444",newJob="55555555-5555-4555-8555-555555555555";
const v5="owned-records-v5-comment-checks",v9="owned-records-v9-comment-media";
const originalBody="\nDECLARE uid uuid; old_job uuid;\nBEGIN\n IF p_supported_scope IS DISTINCT FROM 'owned-records-v9-comment-media'\n THEN RAISE EXCEPTION 'Compatible export client required' USING ERRCODE='42501'; END IF;\n uid:=hoopcheck_export_private.verified_owner();\n -- Match the legacy lock order: shared policy, then per-owner request lock.\n PERFORM FROM hoopcheck_export_private.policy WHERE singleton AND enabled AND scope_version='owned-records-v5-comment-checks' FOR SHARE;\n IF NOT FOUND OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND enabled FOR SHARE)\n THEN RAISE EXCEPTION 'Export disabled' USING ERRCODE='42501'; END IF;\n PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,771));\n IF hoopcheck_export_private.verified_owner() IS DISTINCT FROM uid\n THEN RAISE EXCEPTION 'Export unavailable' USING ERRCODE='42501'; END IF;\n IF p_job IS NULL OR p_after IS NULL OR p_after<0 OR p_action IS NULL OR p_action NOT IN ('request','status','cancel','download') OR (p_action<>'download' AND p_after<>0)\n THEN RAISE EXCEPTION 'Invalid export action'; END IF;\n SELECT j.id INTO old_job FROM hoopcheck_export_private.jobs j\n WHERE j.owner_id=uid AND j.scope_version='owned-records-v5-comment-checks' AND\n  ((p_action='request' AND (j.state='queued' OR (j.state='ready' AND j.expires_at>clock_timestamp())))\n    OR (p_action<>'request' AND j.id=p_job))\n LIMIT 1;\n IF FOUND THEN\n  -- Return the actual existing job ID, never the unadmitted request UUID.\n  RETURN hoopcheck_export_private.owner_action(p_action,old_job,p_after);\n END IF;\n RETURN hoopcheck_export_private.comment_v9_owner_action(p_action,p_job,p_after);\nEND ";
test("exact held installed V9 wrapper can be reconciled without grants or V9 admission",async()=>{
 const db=new PGlite();
 const rows=async (s,a=[]) => (await db.query(s,a)).rows;
 const run=async(action,id,after=0,scope=v9)=>(await rows("select public.account_export_job_v9($1,$2,$3,$4) r",[action,id,after,scope]))[0].r;
 try{
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
   CREATE SCHEMA hoopcheck_export_private;
   CREATE TABLE hoopcheck_export_private.policy(singleton boolean primary key,enabled boolean,scope_version text);
   INSERT INTO hoopcheck_export_private.policy VALUES(true,true,'${v5}');
   CREATE TABLE hoopcheck_export_private.comment_v9_worker_policy(singleton boolean primary key,enabled boolean);
   INSERT INTO hoopcheck_export_private.comment_v9_worker_policy VALUES(true,false);
   CREATE TABLE hoopcheck_export_private.jobs(id uuid primary key,owner_id uuid,scope_version text,state text,expires_at timestamptz);
   INSERT INTO hoopcheck_export_private.jobs VALUES('${job}','${owner}','${v5}','ready',now()+interval '1 day'),('${foreign}','${other}','${v5}','ready',now()+interval '1 day');
   CREATE FUNCTION hoopcheck_export_private.verified_owner() RETURNS uuid LANGUAGE sql AS $$ SELECT '${owner}'::uuid $$;
   CREATE FUNCTION hoopcheck_export_private.owner_action(a text,j uuid,n bigint) RETURNS jsonb LANGUAGE sql AS $$
    SELECT jsonb_build_object('job',j,'scope','${v5}','action',a,'after',n) $$;
   CREATE FUNCTION public.account_export_job(a text,j uuid,n bigint) RETURNS jsonb LANGUAGE sql AS $$ SELECT hoopcheck_export_private.owner_action(a,j,n) $$;
   CREATE FUNCTION public.run_account_export_worker() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
   CREATE FUNCTION hoopcheck_export_private.comment_v9_owner_action(a text,j uuid,n bigint) RETURNS jsonb LANGUAGE plpgsql AS $$
    BEGIN IF j='${foreign}'::uuid THEN RAISE EXCEPTION 'foreign job'; END IF; RETURN jsonb_build_object('job',j,'scope','${v9}'); END $$;`);
  await db.exec("CREATE FUNCTION public.account_export_job_v9(p_action text,p_job uuid,p_after bigint,p_supported_scope text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $old$"+originalBody+"$old$; REVOKE ALL ON FUNCTION public.account_export_job_v9(text,uuid,bigint,text) FROM PUBLIC,anon,authenticated,service_role;");
  const fingerprint=async()=>(await rows("select md5(prosrc) md5,proacl::text acl from pg_proc where oid=to_regprocedure('public.account_export_job_v9(text,uuid,bigint,text)')"))[0];
  assert.equal((await fingerprint()).md5,"efc7ce501b118a0595b48eb3abc2048f");
  await assert.rejects(run("status",job),/Export disabled/);
  // Actual candidate remains pinned to reviewed hosted dependency bodies.
  // The disconnected fixture deliberately substitutes only the five known
  // synthetic helper MD5s, never the exact old/corrected wrapper MD5s.
  await assert.rejects(db.exec(candidate),/Unreviewed export dependency drift/);
  await db.exec("ROLLBACK;");
  let synthetic=candidate;
  for(const [signature,pin] of [
   ["hoopcheck_export_private.verified_owner()","3eebcb373696fc7e202bad329c647d68"],
   ["hoopcheck_export_private.owner_action(text,uuid,bigint)","81485c8022914260ed76c429b8cd5af1"],
   ["hoopcheck_export_private.comment_v9_owner_action(text,uuid,bigint)","6d816686de99ce5202c8f148c88a1c20"],
   ["public.account_export_job(text,uuid,bigint)","822550b4020f83483bc780fe041bd401"],
   ["public.run_account_export_worker()","331d590b8d2f1a09b730acc77af018e5"]
  ]){
   const found=(await rows("select md5(prosrc) body from pg_proc where oid=to_regprocedure($1)",[signature]))[0].body;
   synthetic=synthetic.replaceAll(pin,found);
  }
  // Test refusal on a direct reference and an unexpected execution grant.
  await db.exec("CREATE FUNCTION public.unexpected_v9_caller() RETURNS text LANGUAGE sql AS $$ SELECT 'account_export_job_v9'::text $$;");
  await assert.rejects(db.exec(synthetic),/Unexpected held V9 wrapper caller/);
  await db.exec("ROLLBACK; DROP FUNCTION public.unexpected_v9_caller();");
  await db.exec("GRANT EXECUTE ON FUNCTION public.account_export_job_v9(text,uuid,bigint,text) TO authenticated;");
  await assert.rejects(db.exec(synthetic),/Exact held pre-1734 V9 wrapper required/);
  await db.exec("ROLLBACK; REVOKE EXECUTE ON FUNCTION public.account_export_job_v9(text,uuid,bigint,text) FROM authenticated;");
  await db.exec("UPDATE hoopcheck_export_private.comment_v9_worker_policy SET enabled=true");
  await assert.rejects(db.exec(synthetic),/Existing V5 active, V9 dark required/);
  await db.exec("ROLLBACK; UPDATE hoopcheck_export_private.comment_v9_worker_policy SET enabled=false");
  const existingJobs=await rows("select id,state,expires_at from hoopcheck_export_private.jobs order by id");
  // Rehearse rollback then commit only in the sealed disconnected fixture.
  await db.exec(synthetic.replace(/COMMIT;\s*$/,"ROLLBACK;"));
  assert.equal((await fingerprint()).md5,"efc7ce501b118a0595b48eb3abc2048f");
  await db.exec(synthetic);
  assert.deepEqual(await rows("select id,state,expires_at from hoopcheck_export_private.jobs order by id"),existingJobs);
  assert.equal((await fingerprint()).md5,"3ddc1c410dc6f2bdbdc915b1d8f54beb");
  assert.equal((await fingerprint()).acl,"{postgres=X/postgres}");
  for(const role of ["anon","authenticated","service_role"]){
   assert.equal((await rows("select has_function_privilege($1,'public.account_export_job_v9(text,uuid,bigint,text)','EXECUTE') r",[role]))[0].r,false);
  }
  for(const action of ["status","cancel","download"]){
   const r=await run(action,job,action==="download"?3:0);assert.equal(r.job,job);assert.equal(r.scope,v5);assert.equal(r.action,action);
  }
  assert.equal((await run("request",newJob)).job,job);
  await assert.rejects(run("status",foreign),/Export disabled/);
  await assert.rejects(run("status",newJob),/Export disabled/);
  await assert.rejects(run("status",job,1),/Invalid export action/);
  await assert.rejects(run("status",job,0,v5),/Compatible export client required/);
  assert.equal((await rows("select enabled from hoopcheck_export_private.comment_v9_worker_policy"))[0].enabled,false);
  assert.deepEqual(await rows("select id::text,state from hoopcheck_export_private.jobs order by id"),[{id:job,state:"ready"},{id:foreign,state:"ready"}]);
  // A second application cannot pass the exact-old-body guard.
  await assert.rejects(db.exec(synthetic),/Exact held pre-1734 V9 wrapper required/);
  await db.exec("ROLLBACK;");
  assert.equal((await fingerprint()).md5,"3ddc1c410dc6f2bdbdc915b1d8f54beb");
 } finally{await db.close();}
});

