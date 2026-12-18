import assert from "node:assert/strict";
import {readInlineCommentExportReview} from "../lib/server/comment-media-inline-export-review.ts";

export async function exerciseLiveCommentExport({db,exec,read,setting,u,c,approved,media}){
 // All changes are isolated fixture role/config only. Auth, publication and
 // export-function SQL are exact; v9 ready is a deliberately synthetic job.
 const val=async(sql,params=[]) => (await exec(sql,params))[0]?.val;
 const role=async name=>db.exec(name==="postgres"?"RESET ROLE":"RESET ROLE; SET ROLE "+name);
 const p="hoopcheck_export_private.";
 await db.exec(`
 ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz;
 UPDATE auth.users SET email_confirmed_at=now();
 CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $jwt$
 SELECT jsonb_build_object('session_id',current_setting('fixture.session',true),'role',current_setting('fixture.export_role',true))
     || CASE WHEN current_setting('fixture.using_oauth',true)='yes' THEN '{"client_id":"wrong-client"}'::jsonb ELSE '{}'::jsonb END
 $jwt$;
 `);
 await db.exec(read("supabase/candidates/account_export_fulfillment_review_only.sql"));
 await db.exec(read("supabase/candidates/hoopfeed_comment_attachment_inline_export_review_only.sql"));
 await db.exec(read("supabase/candidates/hoopfeed_comment_attachment_inline_export_rpc_review_only.sql"));
 const oldWorker=await val("SELECT pg_get_functiondef('hoopcheck_export_private.work_one()'::regprocedure) AS val");
 await exec("UPDATE "+p+"policy SET enabled=true, scope_version='owned-records-v1',download_ttl=interval '1 hour',max_attempts=2,retry_delay=interval '1 second',request_interval=interval '1 second',max_rows=100");
 const user=u(1),other=u(3),legacyJob=u(189),job=u(190),attachment=approved.object_id;
 await setting("fixture.export_role","authenticated");await role("authenticated");
 const legacy=await val("SELECT public.account_export_job('request',$1) AS val",[legacyJob]);
 assert.equal(legacy.scope,"owned-records-v1");assert.equal(legacy.state,"queued");
 await role("postgres");
 assert.equal(await val("SELECT "+p+"record_inline_comment_approval($1,$2,$3) AS val",[user,legacyJob,attachment]),null);
 await db.exec(`
 -- Only this isolated test lets a synthetic future v9 job pass the old
 -- policy's version membership. No proposed migration changes old scopes.
 ALTER TABLE hoopcheck_export_private.policy DROP CONSTRAINT policy_check;
 ALTER TABLE hoopcheck_export_private.policy ADD CHECK(NOT enabled OR (scope_version IN ('owned-records-v1','owned-records-v9-comment-media') AND max_rows IS NOT NULL));
 UPDATE hoopcheck_export_private.jobs SET state='failed' WHERE scope_version='owned-records-v1';
 UPDATE hoopcheck_export_private.policy SET scope_version='owned-records-v9-comment-media';
 UPDATE hoopcheck_export_private.inline_comment_policy SET enabled=true,accepted_scope='owned-records-v9-comment-media',max_objects=5;
 `);
 await exec("INSERT INTO "+p+"jobs(id,owner_id,scope_version,state,expires_at) VALUES ($1,$2,'owned-records-v9-comment-media','ready',now()+interval '1 hour')",[job,user]);
 const item=await val("SELECT "+p+"record_inline_comment_approval($1,$2,$3) AS val",[user,job,attachment]);
 assert.match(item,/^[a-f0-9-]{36}$/);
 assert.equal(await val("SELECT "+p+"record_inline_comment_approval($1,$2,$3) AS val",[other,job,attachment]),null);
 const resolveSql="SELECT "+p+"resolve_inline_comment_export($1,$2,$3) AS val";
 const signed=(key=job)=>val("SELECT public.account_export_inline_comment_manifest($1) AS val",[key]);
 const download=(key=job,id=item)=>val("SELECT public.account_export_inline_comment_download($1,$2) AS val",[key,id]);
 for(const notOwnerRole of ["anon","service_role"]){
  await role(notOwnerRole);await assert.rejects(signed());await assert.rejects(download());
 }
 await role("authenticated");
 await assert.rejects(val("SELECT "+p+"inline_comment_manifest($1) AS val",[job]));
 await assert.rejects(signed(legacyJob));await assert.rejects(download(legacyJob));await assert.rejects(download(job,u(200)));
 assert.deepEqual(await signed(),{version:"inline-comment-media-v1",job_id:job,complete:false,items:[{id:item,media_type:"image/png",bytes:Buffer.from(media,"base64").length}],next_after:null});
 await assert.rejects(val(resolveSql,[user,job,item]));
 await setting("fixture.mfa","no");await assert.rejects(signed(),/Verified active owner/);await setting("fixture.mfa","yes");
 await setting("fixture.active","no");await assert.rejects(signed(),/Verified active owner/);await setting("fixture.active","yes");
 await setting("fixture.using_oauth","yes");await assert.rejects(signed(),/Verified active owner/);await setting("fixture.using_oauth","no");
 await setting("fixture.actor",other);await assert.rejects(signed());await assert.rejects(download());await setting("fixture.actor",user);
 assert.equal(Buffer.from((await download()).media_base64,"base64").toString("base64"),media);
 await role("postgres");
 const verify=async()=>{
  await role("authenticated");
  try{await signed();return true;}catch{return false;}finally{await role("postgres");}
 };
 const verified=await readInlineCommentExportReview({ownerId:user,jobId:job,itemId:item},
   async()=>{await role("authenticated");try{return await download();}finally{await role("postgres");}},verify,new AbortController().signal);
 assert.equal(verified.bytes.toString("base64"),media);
 assert.equal(verified.mediaType,"image/png");
 // Real live journal/receipt erasure can remove bytes. No ghost manifest.
 await db.exec("BEGIN");
 await exec("DELETE FROM public.feed_post_comments WHERE id=$1",[c]);
 assert.equal(await val(resolveSql,[user,job,item]),null);
 await role("authenticated");assert.deepEqual((await signed()).items,[]);
 await db.exec("SAVEPOINT deny_erased_download");await assert.rejects(download());
 await db.exec("ROLLBACK TO SAVEPOINT deny_erased_download");await role("postgres");
 await db.exec("ROLLBACK");
 await db.exec("BEGIN");
 await exec("INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES($1)",[user]);
 await role("authenticated");
 await db.exec("SAVEPOINT deny_frozen");await assert.rejects(download());
 await db.exec("ROLLBACK TO SAVEPOINT deny_frozen");await assert.rejects(signed());
 await db.exec("ROLLBACK");await role("postgres");
 await db.exec("BEGIN");
 await exec("UPDATE "+p+"jobs SET expires_at=now()-interval '1 second' WHERE id=$1",[job]);
 await role("authenticated");
 await db.exec("SAVEPOINT deny_expired");await assert.rejects(download());
 await db.exec("ROLLBACK TO SAVEPOINT deny_expired");await assert.rejects(signed());
 await db.exec("ROLLBACK");await role("postgres");
 // Existing owner-authorized cancellation retains the job row but must
 // now scrub the appended sidecar. Exact existing legacy function unchanged.
 await role("authenticated");assert.equal((await val("SELECT public.account_export_job('cancel',$1) AS val",[job])).state,"cancelled");
 await role("postgres");
 assert.equal(await val("SELECT count(*)::int AS val FROM "+p+"inline_comment_items WHERE job_id=$1",[job]),0);
 assert.equal(await val(resolveSql,[user,job,item]),null);
 assert.equal(await val("SELECT pg_get_functiondef('hoopcheck_export_private.work_one()'::regprocedure) AS val"),oldWorker);
 await role("authenticated");await assert.rejects(signed());await assert.rejects(download());await role("postgres");
 // Restore the producer fixture's clean scoped auth posture.
 await setting("fixture.export_role","");await setting("fixture.using_oauth","");
}
