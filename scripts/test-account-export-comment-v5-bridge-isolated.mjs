import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import test from "node:test";

const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const root=new URL("../",import.meta.url);
const fixture=new URL("supabase/tests/account_export_comment_checks_v5_isolated.sql",root);
function expand(text,source){
 return text.split("\n").map(line=>line.startsWith("\\ir ")
   ?load(new URL(line.slice(4).trim(),source)):line.startsWith("\\")?"":line).join("\n");
}
function load(url){return expand(readFileSync(fileURLToPath(url),"utf8"),url);}
const file=readFileSync(fileURLToPath(fixture),"utf8");
const forwardLine="\\ir ../candidates/account_export_comment_checks_v5_review_only.sql";
const [before,after]=file.split(forwardLine);
assert.ok(before&&after);
const cleanName=(text)=>text.replace("current_database()<>'hoopcheck_arena_export_v2_test'","current_database()<>'template1'");
const forward=load(new URL("supabase/candidates/account_export_comment_checks_v5_review_only.sql",root));
const rollback=load(new URL("supabase/candidates/account_export_comment_checks_v5_rollback_review_only.sql",root));
const policy="SELECT enabled,scope_version,download_ttl::text,retry_delay::text,max_attempts,request_interval::text,max_rows FROM hoopcheck_export_private.policy WHERE singleton";
const owner="11111111-1111-4111-8111-111111111111";
const id="aaaaaaaa-aaaa-4aaa-8aaa-000000000099";
const format=async db=>(await db.query(policy)).rows[0];
// The V9 cutover statements live in exactly one reviewed artifact; this
// rehearsal executes that artifact section by section at the points where
// the statements were formerly inline, so the rehearsal proves the
// artifact itself, not a copy. Only the artifact's transaction wrapper
// lines (BEGIN;/COMMIT;/SET LOCAL) are stripped per section.
const cutoverRaw=readFileSync(fileURLToPath(new URL("supabase/candidates/hoopfeed_comment_attachment_v9_cutover_review_only.sql",root)),"utf8");
const cutoverParts=cutoverRaw.split(/^-- ==== CUTOVER SECTION \d+:.*$/m);
assert.equal(cutoverParts.length,4,"cutover artifact must carry exactly three sections");
const stripTx=text=>text.split("\n")
 .filter(line=>!/^\s*(BEGIN;|COMMIT;|SET LOCAL .*;)\s*$/.test(line)).join("\n");
const cutoverSection=n=>stripTx(n===1?cutoverParts[0]+cutoverParts[1]:cutoverParts[n]);

test("v9 routes from real v5 with older ready artifacts preserved and no dormant dependencies",async()=>{
 const db=new PGlite();
 const foreign="22222222-2222-4222-8222-222222222222";
 const loadSql=name=>load(new URL("supabase/candidates/"+name+".sql",root));
 const read=async sql=>(await db.query(sql)).rows[0]?.value;
 const jwt=async (actor,overrides={})=>{
  await db.exec("RESET ROLE; SET ROLE authenticated");
  await db.query("SELECT set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:actor,role:"authenticated",session_active:"true",mfa:"true",...overrides})]);
 };
 const job="aaaaaaaa-aaaa-4aaa-8aaa-000000000088";
 try{
  await db.exec(cleanName(expand(before,fixture)));
  await db.exec(forward);
  const proofSetup=after.split("-- A deployment with no scoped tables")[0];
  assert.ok(proofSetup&&proofSetup!==after);
  await db.exec(cleanName(expand(proofSetup,fixture)));
  await db.query('DELETE FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=$1',[foreign]);
  // Fixtures model only the detached additions; the exact old v5 worker,
  // controls and projections are installed by the existing regression setup.
  await db.exec(`
   CREATE SCHEMA hoopcheck_comment_attachment_private;
   CREATE TABLE hoopcheck_comment_attachment_private.policy(singleton boolean primary key,enabled boolean,lifecycle_accepted boolean);
   INSERT INTO hoopcheck_comment_attachment_private.policy VALUES(true,true,false);
   CREATE TABLE hoopcheck_comment_attachment_private.inline_limits(singleton boolean primary key,accepted boolean);
   INSERT INTO hoopcheck_comment_attachment_private.inline_limits VALUES(true,true);
   CREATE TABLE hoopcheck_comment_attachment_private.journal(
    admission_id uuid, owner uuid, post_id uuid, comment_id uuid, stage text, inline_transport boolean,
    media_type text, canonical_sha text,object_id uuid,expires_at timestamptz NOT NULL DEFAULT (now()+interval '20 minutes')
   );
   CREATE TABLE hoopcheck_comment_attachment_private.inline_media(
    admission_id uuid, owner uuid, post_id uuid, comment_id uuid, parent_id uuid, media_type text, canonical_sha text, media bytea
   );
   INSERT INTO public.feed_post_comments(id,post_id,body,created_at,parent_id,author_id) VALUES
    ('aaaaaaaa-aaaa-4aaa-8aaa-000000000201','aaaaaaaa-aaaa-4aaa-8aaa-000000000101','own attachment','2026-12-18T10:00:00Z',NULL,'${owner}'),
    ('aaaaaaaa-aaaa-4aaa-8aaa-000000000202','aaaaaaaa-aaaa-4aaa-8aaa-000000000101','FOREIGN_ATTACHMENT','2026-12-18T10:00:00Z',NULL,'${foreign}');
   INSERT INTO hoopcheck_comment_attachment_private.inline_media(admission_id,owner,post_id,comment_id,parent_id,media_type,canonical_sha,media)
    SELECT gen_random_uuid(),c.author_id,c.post_id,c.id,c.parent_id,'image/png',repeat('a',64),decode('414243','hex')
    FROM public.feed_post_comments c WHERE c.id IN ('aaaaaaaa-aaaa-4aaa-8aaa-000000000201','aaaaaaaa-aaaa-4aaa-8aaa-000000000202');
   INSERT INTO hoopcheck_comment_attachment_private.journal(admission_id,owner,post_id,comment_id,stage,inline_transport,media_type,canonical_sha,object_id)
    SELECT m.admission_id,m.owner,m.post_id,m.comment_id,'committed',true,m.media_type,m.canonical_sha,gen_random_uuid()
    FROM hoopcheck_comment_attachment_private.inline_media m;
   CREATE FUNCTION hoopcheck_comment_attachment_private.inline_owned_export(p_owner uuid,p_attachment uuid)
   RETURNS TABLE(attachment_id uuid,post_id uuid,comment_id uuid,media_type text,canonical_sha text,media_base64 text)
   LANGUAGE sql AS $f$SELECT j.object_id,m.post_id,m.comment_id,m.media_type,m.canonical_sha,encode(m.media,'base64')
   FROM hoopcheck_comment_attachment_private.inline_media m JOIN hoopcheck_comment_attachment_private.journal j USING(admission_id)
   WHERE m.owner=p_owner AND j.object_id=p_attachment AND j.stage='committed'$f$;
  `);
  const storageFixture=readFileSync(new URL("supabase/tests/account_export_media_isolated.sql",root),"utf8").split("\\ir ")[0].replace(/^\\set .*\n/m,"");
  await db.exec(storageFixture);
  await db.exec(loadSql("account_export_media_review_only"));
  await db.exec(loadSql("hoopfeed_comment_attachment_inline_export_review_only"));
  await db.exec(loadSql("hoopfeed_comment_attachment_inline_export_rpc_review_only"));
  await db.exec("UPDATE hoopcheck_export_private.jobs SET created_at=now()-interval '1 day';");
  await jwt(owner);
  await db.query("SELECT public.account_export_job('request',$1)",[job]);
  await db.exec("RESET ROLE; SET ROLE service_role; SELECT set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);");
  assert.equal(await read("SELECT public.run_account_export_worker() AS value"),"ready");
  await db.exec("RESET ROLE;");
  for (const section of ["comment_checks","career_claims","historical_club_requests","player_achievement_claims","chat_attachment_scope_receipt"]){
   assert.ok((await db.query("SELECT 1 FROM hoopcheck_export_private.records WHERE job_id=$1 AND section=$2 LIMIT 1",[job,section])).rows.length,section);
  }

  const priorRows=(await db.query("SELECT section,payload FROM hoopcheck_export_private.records WHERE job_id=$1 ORDER BY ordinal",[job])).rows;
  const priorWorker=await read("SELECT pg_get_functiondef('hoopcheck_export_private.work_one()'::regprocedure) AS value");
  const priorPolicy=await format(db);
  assert.equal(priorPolicy.scope_version,"owned-records-v5-comment-checks");
  await db.exec(loadSql("hoopfeed_comment_attachment_v5_bridge_review_only"));
  assert.equal(await read("SELECT pg_get_functiondef('hoopcheck_export_private.work_one()'::regprocedure) AS value"),priorWorker.replace("WHERE state='queued' AND next_attempt","WHERE scope_version IS DISTINCT FROM 'owned-records-v9-comment-media' AND state='queued' AND next_attempt"));
  assert.deepEqual(await format(db),priorPolicy);
  await db.exec(loadSql("hoopfeed_comment_attachment_v9_legacy_media_review_only"));
  await db.exec(loadSql("hoopfeed_comment_attachment_v9_scheduler_review_only"));
  assert.equal(await read("SELECT hoopcheck_comment_attachment_private.inline_allowed() AS value"),false);
  const testWorker=()=>read("SELECT hoopcheck_export_private.work_one_comment_v9() AS value");
  await db.exec("SELECT set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);");
  assert.equal(await testWorker(),"disabled");
  await db.exec("SET ROLE service_role");await assert.rejects(testWorker(),/permission denied/);await db.exec("RESET ROLE;");
  // Before the lane fence, enabling the shared media flag admits the old
  // V5 record job (even with no approved bucket); prove the actual defect
  // inside a synthetic rolled-back transaction, never against hosted data.
  await db.exec("BEGIN; UPDATE hoopcheck_export_private.media_policy SET enabled=true,max_objects=100,max_file_bytes=1000000; SET LOCAL ROLE service_role;");
  assert.equal((await db.query("SELECT public.prepare_account_export_media($1) AS value",[job])).rows[0].value.status,"prepared");
  await db.exec("ROLLBACK; RESET ROLE;");
  assert.equal((await db.query("SELECT count(*)::int n FROM hoopcheck_export_private.media_inventory WHERE job_id=$1",[job])).rows[0].n,0);
  await assert.rejects(db.exec(cutoverSection(1)),/V9-only legacy media lane fence not installed/);
  await db.exec(loadSql("hoopfeed_comment_attachment_v9_legacy_media_lane_fence_review_only"));
  await db.exec(cutoverSection(1));
  const call=(action,id,idx=0,scope="owned-records-v9-comment-media")=>db.query("SELECT public.account_export_job_v9($1,$2,$3,$4) AS value",[action,id,idx,scope]).then(r=>r.rows[0].value);
  await jwt(owner);
  assert.equal((await db.query("SELECT public.account_export_job('download',$1) AS value",[job])).rows[0].value.scope,"owned-records-v5-comment-checks");
  await assert.rejects(call("request",id,0,"owned-records-v5-comment-checks"),/Compatible export client required/);
  // Existing v5 artifacts still work through a V9-aware client while V9 is held.
  assert.equal((await call("request",id)).id,job);
  assert.equal((await call("status",job)).scope,"owned-records-v5-comment-checks");
  assert.equal((await call("download",job)).scope,"owned-records-v5-comment-checks");
  await jwt(foreign);
  await assert.rejects(call("status",job),/Export disabled/);
  await jwt(owner);
  // Execute cancel only at the end of the old-lane sequence, below.
  // max_attempts=2 is a fixture-only retry tweak of the main policy; the
  // lane admission policies come from cutover section 2 of the artifact.
  await db.exec("RESET ROLE; UPDATE hoopcheck_export_private.policy SET max_attempts=2;");
  await db.exec(cutoverSection(2));
  await jwt(owner);
  assert.equal((await call("request",id)).id,job);
  assert.equal((await call("status",job)).scope,"owned-records-v5-comment-checks");
  assert.equal((await call("download",job)).scope,"owned-records-v5-comment-checks");
  await db.exec("RESET ROLE; UPDATE hoopcheck_export_private.comment_v9_worker_policy SET enabled=false;");
  await jwt(owner);
  assert.equal((await call("cancel",job)).state,"cancelled");
  await assert.rejects(call("request",id),/Export disabled/);
  await db.exec("RESET ROLE; UPDATE hoopcheck_export_private.comment_v9_worker_policy SET enabled=true;");
  await db.exec("RESET ROLE;");
  await jwt(owner);
  await assert.rejects(call("request",id),/Export disabled/,"new jobs fail closed before signed and legacy media proof");
  await db.exec("RESET ROLE;");
  await db.exec(cutoverSection(3));
  assert.equal(await read("SELECT hoopcheck_comment_attachment_private.inline_allowed() AS value"),true);
  // A separate V5 record artifact is still downloadable after V9 cutover,
  // but none of the generic original-media RPCs may target that V5 job.
  const olderRecord="aaaaaaaa-aaaa-4aaa-8aaa-000000000092";
  await db.query("INSERT INTO hoopcheck_export_private.jobs(id,owner_id,scope_version,state,expires_at,row_count,created_at) VALUES($1,$2,'owned-records-v5-comment-checks','ready',now()+interval '1 hour',1,now()-interval '2 days')",[olderRecord,foreign]);
  await db.query("INSERT INTO hoopcheck_export_private.records(job_id,ordinal,section,payload) VALUES($1,1,'profile','{\"synthetic\":true}')",[olderRecord]);
  const v5Expiry=await read("SELECT expires_at::text AS value FROM hoopcheck_export_private.jobs WHERE id='"+olderRecord+"'");
  await jwt(foreign);
  const oldRecordDownload=(await db.query("SELECT public.account_export_job('download',$1) AS value",[olderRecord])).rows[0].value;
  assert.equal(oldRecordDownload.scope,"owned-records-v5-comment-checks");
  assert.deepEqual(oldRecordDownload.rows,[{ordinal:1,section:"profile",data:{synthetic:true}}]);
  await assert.rejects(db.query("SELECT public.account_export_media_manifest($1)",[olderRecord]),/Export media unavailable/);
  await db.exec("RESET ROLE; SET ROLE service_role; SELECT set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);");
  await assert.rejects(db.query("SELECT public.prepare_account_export_media($1)",[olderRecord]),/Export media unavailable/);
  assert.equal((await db.query("SELECT public.prepare_next_account_export_media() AS value")).rows[0].value.status,"idle");
  await db.exec("RESET ROLE;");
  assert.equal((await db.query("SELECT count(*)::int n FROM hoopcheck_export_private.media_inventory WHERE job_id=$1",[olderRecord])).rows[0].n,0);

  // An expired abandoned attempt may be removed; an equally old retained
  // attachment remains bound and eligible for an exact ready owner export.
  await db.exec("UPDATE hoopcheck_comment_attachment_private.journal SET expires_at=now()-interval '1 minute';");
  const abandoned="aaaaaaaa-aaaa-4aaa-8aaa-0000000002ff";
  await db.query("INSERT INTO hoopcheck_comment_attachment_private.journal(admission_id,owner,stage,inline_transport,expires_at) VALUES($1,$2,'admitted',true,now()-interval '1 minute')",[abandoned,owner]);
  await jwt(owner);
  await assert.rejects(call("request",id),/Export request unavailable/);
  await db.exec("RESET ROLE; UPDATE hoopcheck_export_private.jobs SET created_at=now()-interval '1 day';");
  const next="aaaaaaaa-aaaa-4aaa-8aaa-000000000090";
  await jwt(owner);
  assert.equal((await call("request",next)).scope,"owned-records-v9-comment-media");
  await db.exec("RESET ROLE; SELECT set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);");
  await db.exec("SET ROLE service_role");
  assert.equal(await read("SELECT hoopcheck_export_private.work_one() AS value"),"idle");
  await db.exec("RESET ROLE");
  // Reject a changed source before anyone can download an incomplete artifact.
  await db.exec("UPDATE hoopcheck_comment_attachment_private.inline_media SET media=decode('','hex') WHERE owner='"+owner+"';");
  await db.exec("SET ROLE service_role");
  assert.equal(await read("SELECT public.run_account_export_worker() AS value"),"retry");
  await db.exec("RESET ROLE");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM hoopcheck_export_private.records WHERE job_id=$1",[next])).rows[0].n,0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM hoopcheck_export_private.inline_comment_items WHERE job_id=$1",[next])).rows[0].n,0);
  await db.exec("UPDATE hoopcheck_comment_attachment_private.inline_media SET media=decode('414243','hex') WHERE owner='"+owner+"'; UPDATE hoopcheck_export_private.jobs SET next_attempt=clock_timestamp();");
  await db.exec("SET ROLE service_role");
  assert.equal(await read("SELECT public.run_account_export_worker() AS value"),"ready");
  await db.exec("RESET ROLE");
  const receipt=(await db.query("SELECT id,attachment_id FROM hoopcheck_export_private.inline_comment_items WHERE job_id=$1",[next])).rows;
  assert.equal(receipt.length,1);
  assert.equal((await db.query("SELECT count(*)::int n FROM hoopcheck_comment_attachment_private.journal WHERE admission_id=$1",[abandoned])).rows[0].n,0);
  assert.equal((await db.query("SELECT count(*)::int n FROM hoopcheck_comment_attachment_private.journal WHERE owner=$1",[owner])).rows[0].n,1);

  const resolve=(who)=>db.query("SELECT hoopcheck_export_private.resolve_inline_comment_export($1,$2,$3) AS value",[who,next,receipt[0].id]).then(x=>x.rows[0].value);
  assert.equal(await resolve(foreign),null);
  assert.equal((await resolve(owner)).media_base64,"QUJD");
  await jwt(foreign);
  await assert.rejects(call("download",next),/Export unavailable/);
  await jwt(owner,{mfa:"false"});
  await assert.rejects(call("download",next),/Verified active owner required/);
  await jwt(owner);
  const bytes=(await db.query("SELECT public.account_export_inline_comment_download($1,$2) AS value",[next,receipt[0].id])).rows[0].value;
  assert.equal(bytes.media_base64,"QUJD");
  const rows=[];let afterId=0;for(let i=0;i<80;i++){
   const data=await call("download",next,afterId);
   assert.equal(data.scope,"owned-records-v9-comment-media");assert.equal(data.complete,false);
   rows.push(...data.rows.map(r=>({section:r.section,payload:r.data})));
   if(data.next_after===null)break;afterId=data.next_after;
  }
  const additions=new Set(["own_comment_attachments"]);
  assert.deepEqual(rows.filter(r=>!additions.has(r.section)),priorRows,"All prior v5 sections and owned payloads remain exact");
  const own=rows.filter(r=>r.section==="own_comment_attachments");
  assert.equal(own.length,1);assert.equal(own[0].payload.comment_id,"aaaaaaaa-aaaa-4aaa-8aaa-000000000201");
  assert.deepEqual(Object.keys(own[0].payload).sort(),["attachment_id","comment_id","media_type","post_id"]);
  assert.ok(!JSON.stringify(rows).includes("FOREIGN_"));

  // Legacy-original media is available only for ready V9 jobs after the
  // separate release gate. Discovery never approves; exact per-item,
  // bucket, owner, version checks are retained even when flags are enabled.
  await db.exec("RESET ROLE;");
  await db.exec("INSERT INTO hoopcheck_export_private.media_bucket_policy VALUES('feed-images',true)");
  const legacyObject="aaaaaaaa-aaaa-4aaa-8aaa-0000000002fe";
  await db.query("INSERT INTO storage.objects(id,bucket_id,name,owner,owner_id,version,metadata) VALUES($1,'feed-images',$3,$2::uuid,($2::uuid)::text,'fixture-v1',$4)",[legacyObject,owner,owner+"/synthetic.jpg",JSON.stringify({size:8})]);
  await db.exec("SET ROLE service_role; SELECT set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);");
  assert.equal((await db.query("SELECT public.prepare_next_account_export_media() AS value")).rows[0].value.status,"prepared");
  await db.exec("RESET ROLE;");
  const legacyItem=(await db.query("SELECT id FROM hoopcheck_export_private.media_items WHERE job_id=$1 AND object_id=$2",[next,legacyObject])).rows[0].id;
  assert.equal((await db.query("SELECT count(*)::int n FROM hoopcheck_export_private.media_inventory WHERE job_id=$1",[olderRecord])).rows[0].n,0);
  await jwt(owner);
  const readManifest=jobId=>db.query("SELECT public.account_export_media_manifest($1) AS value",[jobId]).then(r=>r.rows[0].value);
  assert.deepEqual((await readManifest(next)).items,[]);
  await db.exec("RESET ROLE;");
  await db.query("UPDATE hoopcheck_export_private.media_items SET decision='approved',reviewed_at=now() WHERE id=$1",[legacyItem]);
  await jwt(owner);
  assert.deepEqual((await readManifest(next)).items,[{id:legacyItem,bytes:8}]);
  await jwt(foreign);
  await assert.rejects(readManifest(next),/Export media unavailable/);
  assert.deepEqual((await db.query("SELECT public.account_export_job('download',$1) AS value",[olderRecord])).rows[0].value,oldRecordDownload);
  await db.exec("RESET ROLE;");
  assert.equal(await read("SELECT expires_at::text AS value FROM hoopcheck_export_private.jobs WHERE id='"+olderRecord+"'"),v5Expiry);
  await db.exec("SET ROLE service_role; SELECT set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);");
  const legacyResolve=who=>db.query("SELECT public.resolve_account_export_media($1,$2,$3) AS value",[who,next,legacyItem]).then(r=>r.rows[0].value);
  assert.equal((await legacyResolve(owner)).version,"fixture-v1");
  await assert.rejects(legacyResolve(foreign),/Export media unavailable/);
  // Even a synthetically injected, exact approved V5 locator cannot be
  // resolved by a V9-only release. This proves denial independently of an
  // empty inventory, and independent of the V9 release switch.
  await db.exec("RESET ROLE;");
  const olderItem="aaaaaaaa-aaaa-4aaa-8aaa-0000000002fd";
  await db.query("INSERT INTO hoopcheck_export_private.media_inventory(job_id,discovered_count,state) VALUES($1,1,'prepared')",[olderRecord]);
  await db.query("INSERT INTO hoopcheck_export_private.media_items(id,job_id,object_id,bucket_id,object_path,object_version,byte_count,decision,reviewed_at) SELECT $1,$2,o.id,o.bucket_id,o.name,o.version,(o.metadata->>'size')::bigint,'approved',now() FROM storage.objects o WHERE o.name='other/private.jpg'",[olderItem,olderRecord]);
  await jwt(foreign);await assert.rejects(readManifest(olderRecord),/Export media unavailable/);
  await db.exec("RESET ROLE; SET ROLE service_role; SELECT set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);");
  const olderResolve=()=>db.query("SELECT public.resolve_account_export_media($1,$2,$3)",[foreign,olderRecord,olderItem]);
  await assert.rejects(olderResolve(),/Export media unavailable/);
  await db.exec("RESET ROLE; UPDATE hoopcheck_export_private.comment_v9_release_policy SET enabled=false;");
  await jwt(foreign);
  await assert.rejects(readManifest(olderRecord),/Export media unavailable/);
  assert.deepEqual((await db.query("SELECT public.account_export_job('download',$1) AS value",[olderRecord])).rows[0].value,oldRecordDownload);
  await db.exec("RESET ROLE; SET ROLE service_role; SELECT set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);");
  await assert.rejects(olderResolve(),/Export media unavailable/);

  await jwt(owner);await assert.rejects(readManifest(next),/Export media unavailable/);
  await db.exec("RESET ROLE; UPDATE hoopcheck_export_private.comment_v9_release_policy SET enabled=true; UPDATE hoopcheck_export_private.media_bucket_policy SET enabled=false;");
  await jwt(owner);assert.deepEqual((await readManifest(next)).items,[]);
  await db.exec("RESET ROLE; UPDATE hoopcheck_export_private.media_bucket_policy SET enabled=true;");
  await db.query("UPDATE storage.objects SET version='changed' WHERE id=$1",[legacyObject]);
  await jwt(owner);assert.deepEqual((await readManifest(next)).items,[]);
  await db.exec("RESET ROLE; SET ROLE service_role; SELECT set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);");
  await assert.rejects(legacyResolve(owner),/Export media unavailable/);
  await jwt(owner);
  assert.equal((await call("cancel",next)).state,"cancelled");
  await db.exec("RESET ROLE");
  assert.equal(await resolve(owner),null);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM hoopcheck_export_private.inline_comment_items WHERE job_id=$1",[next])).rows[0].n,0);
  // V5 natural expiry remains the original owner-action mechanism. Move only
  // the disconnected synthetic expiry clock; no production expiry change.
  await db.query("UPDATE hoopcheck_export_private.jobs SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",[olderRecord]);
  await jwt(foreign);
  assert.equal((await db.query("SELECT public.account_export_job('status',$1) AS value",[olderRecord])).rows[0].value.state,"expired");
  await db.exec("RESET ROLE;");
  assert.equal((await db.query("SELECT count(*)::int n FROM hoopcheck_export_private.records WHERE job_id=$1",[olderRecord])).rows[0].n,0);
  assert.equal((await db.query("SELECT count(*)::int n FROM hoopcheck_export_private.media_inventory WHERE job_id=$1",[olderRecord])).rows[0].n,0);
 }finally{await db.close();}
});
