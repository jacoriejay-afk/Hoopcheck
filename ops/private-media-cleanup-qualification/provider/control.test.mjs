import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";

const owner="11111111-1111-4111-8111-111111111111";
const run="22222222-2222-4222-8222-222222222222";
const fence="33333333-3333-4333-8333-333333333333";
const revision="a".repeat(40), githubRun="123456";
const id1="44444444-4444-4444-8444-444444444441",id2="44444444-4444-4444-8444-444444444442";
const conv="55555555-5555-4555-8555-555555555555";
const media="66666666-6666-4666-8666-666666666666";
const path1=conv+"/"+owner+"/"+media+"/audio.m4a",path2=owner+"/"+media+".jpg";
async function fixtureSql(db){
 const sql=await readFile(new URL("../qualification-review-only.sql",import.meta.url),"utf8");
 assert.ok(sql.includes("SELECT system_identifier::text FROM pg_control_system()"));
 assert.ok(sql.includes("'7720368535670470033'"));
 return sql.replace("(SELECT system_identifier::text FROM pg_control_system())","'local-pglite-fixture'::text")
  .replace("7720368535670470033","local-pglite-fixture");
}
test("isolated SQL control enforces exact synthetic cleanup and retains the journal",async()=>{
 const db=new PGlite();
 try{
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
   CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);
   CREATE SCHEMA storage; CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text,
    owner_id text,version text,archived_at timestamptz,is_delete_marker boolean);
   ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
   CREATE SCHEMA hoop_dm_private;
   CREATE TABLE hoop_dm_private.message_attachments(sender_id uuid,storage_path text,rendition_path text);
   CREATE SCHEMA hoopcheck_private_group;
   CREATE TABLE hoopcheck_private_group.media(owner_id uuid,path text);`);
  const sql=await fixtureSql(db);
  assert.match(sql,/ROLLBACK;\s*$/);
  // The only commit is in this disposable in-memory PostgreSQL instance.
  await db.exec(sql.replace(/ROLLBACK;\s*$/,"COMMIT;"));
  await db.query("INSERT INTO auth.users VALUES ($1,$2)",[owner,"hc-private-media-"+run+"@example.test"]);
  await db.query("INSERT INTO storage.objects VALUES ($1,'hoop-dm-media',$2,$3,'v1',NULL,false),($4,'hoopchat-group-private',$5,$3,'v1',NULL,false)",[id1,path1,owner,id2,path2]);
  await db.query("INSERT INTO hc_media_qual_private.permit(run_id,fence,owner_id,revision,github_run,expires_at,exclusive_confirmed,phase) VALUES ($1,$2,$3,$4,$5,clock_timestamp()+interval '5 minutes',true,'prepared')",[run,fence,owner,revision,githubRun]);
  const call=async(action,b=null,p=null,id=null,v=null)=>{
   const r=await db.query("SELECT public.hc_private_media_qual_control($1,$2,$3,$4,$5,$6,$7,$8,$9) AS data",
    [action,run,fence,revision,githubRun,b,p,id,v]);return r.rows[0].data;
  };
  await assert.rejects(db.query("UPDATE storage.objects SET version='v2' WHERE id=$1",[id1]),/frozen/);
  await assert.rejects(db.query("INSERT INTO hoop_dm_private.message_attachments VALUES ($1,$2,NULL)",[owner,path1]),/frozen/);
  assert.equal(await call("consume"),null);
  await db.query("UPDATE hc_media_qual_private.permit SET phase='ready',drain_evidence=$1",["b".repeat(64)]);
  assert.equal(await call("consume",null,null,null,null).then(x=>x.synthetic),true);
  assert.equal(await call("consume"),null);
  const inv=await call("inventory");
  assert.equal(inv.objects.length,2);assert.equal(inv.includesOrphans,true);
  await assert.rejects(db.query("DELETE FROM storage.objects WHERE id=$1",[id1]),/frozen/);
  assert.equal(await call("prepare","hoop-dm-media",path1,id2,"v1"),null);
  for(const o of inv.objects){
   assert.equal((await call("read",o.bucket,o.path)).id,o.id);
   assert.equal((await call("prepare",o.bucket,o.path,o.id,o.version)).id,o.id);
   await db.query("DELETE FROM storage.objects WHERE id=$1",[o.id]);
   assert.equal((await call("absence",o.bucket,o.path,o.id,o.version)).absent,true);
  }
  assert.equal((await call("verify")).absent,true);
  assert.equal((await call("close")).retired,true);
  assert.equal((await db.query("SELECT has_function_privilege('service_role','public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)','EXECUTE') AS allowed")).rows[0].allowed,false);
  await db.query("INSERT INTO hoop_dm_private.message_attachments VALUES ($1,$2,NULL)",[owner,path1]);
  const state=await db.query("SELECT phase FROM hc_media_qual_private.permit");
  assert.equal(state.rows[0].phase,"retired");
 }finally{await db.close();}
});
test("rejects foreign inventory and keeps the freeze after expiry",async()=>{
 const db=new PGlite();
 try{
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
   CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);
   CREATE SCHEMA storage; CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text,
    owner_id text,version text,archived_at timestamptz,is_delete_marker boolean);
   ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
   CREATE SCHEMA hoop_dm_private;
   CREATE TABLE hoop_dm_private.message_attachments(sender_id uuid,storage_path text,rendition_path text);
   CREATE SCHEMA hoopcheck_private_group;
   CREATE TABLE hoopcheck_private_group.media(owner_id uuid,path text);`);
  const sql=await fixtureSql(db);
  await db.exec(sql.replace(/ROLLBACK;\s*$/,"COMMIT;"));
  await db.query("INSERT INTO auth.users VALUES ($1,$2)",[owner,"hc-private-media-"+run+"@example.test"]);
  await db.query("INSERT INTO storage.objects VALUES ($1,'hoop-dm-media',$2,'foreign','v1',NULL,false)",[id1,path1]);
  await db.query("INSERT INTO hc_media_qual_private.permit(run_id,fence,owner_id,revision,github_run,expires_at,exclusive_confirmed,phase) VALUES ($1,$2,$3,$4,$5,clock_timestamp()+interval '1 second',true,'prepared')",[run,fence,owner,revision,githubRun]);
  await db.query("UPDATE hc_media_qual_private.permit SET phase='ready',drain_evidence=$1",["b".repeat(64)]);
  await assert.rejects(db.query("SELECT public.hc_private_media_qual_control('consume',$1,$2,$3,$4)",[run,fence,revision,githubRun]),/inventory/);
  const r=await db.query("SELECT phase FROM hc_media_qual_private.permit");
  assert.equal(r.rows[0].phase,"ready");
  await new Promise(resolve=>setTimeout(resolve,1200));
  assert.equal((await db.query("SELECT public.hc_private_media_qual_control('consume',$1,$2,$3,$4) AS data",[run,fence,revision,githubRun])).rows[0].data,null);
  await assert.rejects(db.query("DELETE FROM storage.objects WHERE id=$1",[id1]),/frozen/);
  const closed=await db.query("SELECT public.hc_private_media_qual_control('close',$1,$2,$3,$4) AS data",[run,fence,revision,githubRun]);
  assert.deepEqual(closed.rows[0].data,{closed:true,retired:false});
  assert.equal((await db.query("SELECT phase FROM hc_media_qual_private.permit")).rows[0].phase,"held");
  assert.equal((await db.query("SELECT has_function_privilege('service_role','public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)','EXECUTE') AS allowed")).rows[0].allowed,false);
  await assert.rejects(db.query("DELETE FROM storage.objects WHERE id=$1",[id1]),/frozen/);
 }finally{await db.close();}
});
