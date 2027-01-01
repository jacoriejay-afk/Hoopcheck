import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
const owner="11111111-1111-4111-8111-111111111111";
const run="22222222-2222-4222-8222-222222222222";
const fence="33333333-3333-4333-8333-333333333333";
const revision="a".repeat(40),githubRun="123456";
const uid=n=>"44444444-4444-4444-8444-"+String(n).padStart(12,"0");
const conv=uid(10),dm=uid(11),dmAtt=uid(12),group=uid(13),gm=uid(14),ga=uid(15);
const paths=[conv+"/"+owner+"/"+dmAtt+"/photo.jpg",conv+"/"+owner+"/"+uid(16)+"/orphan.jpg",
 owner+"/"+ga+".jpg",owner+"/"+uid(17)+".jpg"];
async function fixture(){
 const db=new PGlite();
 await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;"+
  "CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);"+
  "CREATE SCHEMA storage; CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text,owner_id text,version text,archived_at timestamptz,is_delete_marker boolean);"+
  "ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY; CREATE SCHEMA hoop_dm_private;"+
  "CREATE TABLE hoop_dm_private.conversations(id uuid,participant_a_id uuid,participant_b_id uuid);"+
  "CREATE TABLE hoop_dm_private.messages(id uuid,conversation_id uuid,sender_id uuid);"+
  "CREATE TABLE hoop_dm_private.message_attachments(id uuid,message_id uuid,conversation_id uuid,sender_id uuid,storage_path text,rendition_path text);"+
  "CREATE SCHEMA hoopcheck_private_group; CREATE TABLE hoopcheck_private_group.groups(id uuid,creator_id uuid);"+
  "CREATE TABLE hoopcheck_private_group.members(group_id uuid,user_id uuid); CREATE TABLE hoopcheck_private_group.messages(group_id uuid,id uuid,sender_id uuid);"+
  "CREATE TABLE hoopcheck_private_group.media(id uuid,group_id uuid,message_id uuid,owner_id uuid,path text,state text,object_id uuid,sha256 text);");
 const sql=await readFile(new URL("../qualification-review-only.sql",import.meta.url),"utf8");
 assert.ok(sql.includes("SELECT system_identifier::text FROM pg_control_system()"));
 await db.exec(sql.replace("(SELECT system_identifier::text FROM pg_control_system())","'local-fixture'::text")
  .replace("7720368535670470033","local-fixture").replace(/ROLLBACK;\s*$/,"COMMIT;"));
 await db.query("INSERT INTO auth.users VALUES ($1,$2)",[owner,"hc-private-media-"+run+"@example.test"]);
 await db.query("INSERT INTO auth.users VALUES ($1,$2)",[uid(99),"hc-private-media-peer-"+run+"@example.test"]);
 await db.query("INSERT INTO hoopcheck_private_group.groups VALUES ($1,$2)",[group,owner]);
 await db.query("INSERT INTO hoopcheck_private_group.members VALUES ($1,$2)",[group,owner]);
 await db.query("INSERT INTO hoop_dm_private.conversations VALUES ($1,$2,$3)",[conv,owner,uid(99)]);
 await db.query("INSERT INTO hoop_dm_private.messages VALUES ($1,$2,$3)",[dm,conv,owner]);
 await db.query("INSERT INTO hoop_dm_private.message_attachments VALUES ($1,$2,$3,$4,$5,NULL)",[dmAtt,dm,conv,owner,paths[0]]);
 await db.query("INSERT INTO hoopcheck_private_group.messages VALUES ($1,$2,$3)",[group,gm,owner]);
 await db.query("INSERT INTO hoopcheck_private_group.media VALUES ($1,$2,$3,$4,$5,'approved',$6,$7)",
  [ga,group,gm,owner,paths[2],uid(3),"b".repeat(64)]);
 for(let i=0;i<4;i++)await db.query("INSERT INTO storage.objects VALUES ($1,$2,$3,$4,'v1',NULL,false)",
  [uid(i+1),i<2?"hoop-dm-media":"hoopchat-group-private",paths[i],owner]);
 const prepare=async()=>{
  await db.query("INSERT INTO hc_media_qual_private.permit(run_id,fence,owner_id,revision,github_run,expires_at,exclusive_confirmed,phase) VALUES ($1,$2,$3,$4,$5,clock_timestamp()+interval '5 minutes',true,'prepared')",
   [run,fence,owner,revision,githubRun]);
  await db.query("UPDATE hc_media_qual_private.permit SET phase='ready',drain_evidence=$1",["b".repeat(64)]);
 };
 const call=async(action,b=null,p=null,id=null,v=null)=>{
  const r=await db.query("SELECT public.hc_private_media_qual_control($1,$2,$3,$4,$5,$6,$7,$8,$9) AS data",
   [action,run,fence,revision,githubRun,b,p,id,v]);return r.rows[0].data;
 };
 return {db,prepare,call};
}
test("SQL requires exact linked and orphan fixtures in both buckets and preserves the journal",async()=>{
 const {db,prepare,call}=await fixture();
 try{
  await prepare();
  await assert.rejects(db.query("UPDATE hoop_dm_private.messages SET sender_id=sender_id WHERE id=$1",[dm]),/frozen/);
  await assert.rejects(db.query("DELETE FROM hoopcheck_private_group.messages WHERE id=$1",[gm]),/frozen/);
  await assert.rejects(db.query("INSERT INTO hoopcheck_private_group.members VALUES ($1,$2)",[group,uid(99)]),/frozen/);
  await assert.rejects(db.query("UPDATE storage.objects SET version='v2' WHERE id=$1",[uid(1)]),/frozen/);
  assert.equal((await call("consume")).synthetic,true);
  assert.equal(await call("consume"),null);
  const inv=await call("inventory");
  assert.equal(inv.objects.length,4);
  assert.equal(new Set(inv.objects.map(o=>o.bucket+":"+o.kind)).size,4);
  assert.equal(await call("prepare","hoop-dm-media",paths[0],uid(2),"v1"),null);
  for(const o of inv.objects){
   assert.equal((await call("read",o.bucket,o.path)).kind,o.kind);
   assert.equal((await call("prepare",o.bucket,o.path,o.id,o.version)).id,o.id);
   await db.query("DELETE FROM storage.objects WHERE id=$1",[o.id]);
   assert.equal((await call("absence",o.bucket,o.path,o.id,o.version)).absent,true);
  }
  assert.equal((await call("verify")).absent,true);
  assert.equal((await call("close")).retired,true);
  assert.equal((await db.query("SELECT has_function_privilege('service_role','public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)','EXECUTE') AS allowed")).rows[0].allowed,false);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM hc_media_qual_private.objects WHERE state='verified'")).rows[0].n,4);
 }finally{await db.close();}
});
test("rejects orphan-only and mismatched attachment identities before consuming",async()=>{
 for(const change of [
  "DELETE FROM hoop_dm_private.message_attachments",
  "UPDATE hoopcheck_private_group.media SET object_id='"+uid(4)+"'",
  "UPDATE hoop_dm_private.messages SET sender_id='"+uid(99)+"'",
  "UPDATE auth.users SET email='real@example.test' WHERE id='"+uid(99)+"'",
  "INSERT INTO hoopcheck_private_group.members VALUES ('"+group+"','"+uid(98)+"')",
  "UPDATE storage.objects SET owner_id='foreign' WHERE id='"+uid(1)+"'"
 ]){
  const {db,prepare,call}=await fixture();
  try{
   await db.exec(change);await prepare();
   assert.equal(await call("consume"),null);
   assert.equal((await db.query("SELECT phase FROM hc_media_qual_private.permit")).rows[0].phase,"ready");
   assert.equal((await db.query("SELECT count(*)::int AS n FROM hc_media_qual_private.objects")).rows[0].n,0);
  }finally{await db.close();}
 }
});
test("holds and revokes on uncertain close",async()=>{
 const {db,prepare,call}=await fixture();
 try{
  await prepare();
  assert.deepEqual(await call("close"),{closed:true,retired:false});
  assert.equal((await db.query("SELECT phase FROM hc_media_qual_private.permit")).rows[0].phase,"held");
  await assert.rejects(db.query("DELETE FROM storage.objects WHERE id=$1",[uid(1)]),/frozen/);
  assert.equal((await db.query("SELECT has_function_privilege('service_role','public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)','EXECUTE') AS allowed")).rows[0].allowed,false);
 }finally{await db.close();}
});

