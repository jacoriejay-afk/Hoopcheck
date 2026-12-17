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

test("v5 upgrades an enabled v4 service without losing a job or rewriting policy settings",async()=>{
 const db=new PGlite();
 try{
  await db.exec(cleanName(expand(before,fixture)));
  const original=await format(db);
  assert.equal(original.enabled,true);
  assert.equal(original.scope_version,"owned-records-v4-chat-attachments");
  const originalWorker=(await db.query("SELECT md5(prosrc) AS fingerprint FROM pg_proc WHERE oid='hoopcheck_export_private.work_one()'::regprocedure")).rows[0];
  await db.query("INSERT INTO hoopcheck_export_private.jobs(id,owner_id,scope_version,state) VALUES ($1,$2,$3,'queued')",[id,owner,original.scope_version]);
  for(const state of ["queued","ready"]){
   if(state==="ready")await db.query("UPDATE hoopcheck_export_private.jobs SET state='ready',expires_at=now()+interval '1 hour',finished_at=now() WHERE id=$1",[id]);
   await assert.rejects(db.exec(forward),/Queued or ready exports exist; no cutover performed/);
   await db.exec("ROLLBACK");
   assert.deepEqual(await format(db),original);
   assert.equal((await db.query("SELECT state FROM hoopcheck_export_private.jobs WHERE id=$1",[id])).rows[0].state,state);
   assert.deepEqual((await db.query("SELECT md5(prosrc) AS fingerprint FROM pg_proc WHERE oid='hoopcheck_export_private.work_one()'::regprocedure")).rows[0],originalWorker);
  }
  // Synthetic fixture cleanup only; the production upgrade never expires or cancels existing work.
  await db.query("DELETE FROM hoopcheck_export_private.jobs WHERE id=$1",[id]);
  await db.exec(forward);
  const upgraded={...original,scope_version:"owned-records-v5-comment-checks"};
  assert.deepEqual(await format(db),upgraded);
  await assert.rejects(db.exec(rollback),/Retained v5-owned records exist; keep v5 export active/);
  await db.exec("ROLLBACK");
  assert.deepEqual(await format(db),upgraded);
  await db.exec(cleanName(expand(after,fixture)));
  assert.deepEqual(await format(db),original);
 }finally{await db.close();}
});
