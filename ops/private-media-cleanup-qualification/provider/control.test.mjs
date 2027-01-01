import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {PGlite} from "@electric-sql/pglite";

const owner="11111111-1111-4111-8111-111111111111",run="22222222-2222-4222-8222-222222222222";
const peer="99999999-9999-4999-8999-999999999999";
const fence="33333333-3333-4333-8333-333333333333",revision="a".repeat(40),githubRun="123456";
const conv="55555555-5555-4555-8555-555555555555",group="55555555-5555-4555-8555-555555555556";
const msg="66666666-6666-4666-8666-666666666661",gmsg="66666666-6666-4666-8666-666666666662";
const media="77777777-7777-4777-8777-777777777771",gm="77777777-7777-4777-8777-777777777772";
const ids=[1,2,3,4].map(i=>"44444444-4444-4444-8444-44444444444"+i);
const paths=[conv+"/"+owner+"/"+media+"/audio.m4a",conv+"/"+owner+"/77777777-7777-4777-8777-777777777773/orphan.m4a",
 owner+"/"+gm+".jpg",owner+"/77777777-7777-4777-8777-777777777774.jpg"];
const buckets=["hoop-dm-media","hoop-dm-media","hoopchat-group-private","hoopchat-group-private"];
async function setup(mode="valid"){
 const db=new PGlite();
 try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
   CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);
   CREATE SCHEMA storage; CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text,
    owner_id text,version text,archived_at timestamptz,is_delete_marker boolean,is_versioned boolean);
   ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
   CREATE SCHEMA hoop_dm_private;
   CREATE TABLE hoop_dm_private.conversations(id uuid PRIMARY KEY,participant_a_id uuid,participant_b_id uuid);
   CREATE TABLE hoop_dm_private.messages(id uuid PRIMARY KEY,conversation_id uuid,sender_id uuid);
   CREATE TABLE hoop_dm_private.message_attachments(id uuid,message_id uuid,conversation_id uuid,
     sender_id uuid,storage_path text,rendition_path text);
   CREATE SCHEMA hoopcheck_private_group;
   CREATE TABLE hoopcheck_private_group.groups(id uuid PRIMARY KEY,creator_id uuid);
   CREATE TABLE hoopcheck_private_group.members(group_id uuid,user_id uuid);
   CREATE TABLE hoopcheck_private_group.messages(group_id uuid,id uuid,sender_id uuid);
   CREATE TABLE hoopcheck_private_group.media(id uuid,group_id uuid,message_id uuid,owner_id uuid,
    path text,state text,object_id uuid,sha256 text,mime text,${mode==="missing-version"?"old_version":"object_version"} text);`);
  const sql=await readFile(new URL("../qualification-review-only.sql",import.meta.url),"utf8");
  assert.ok(sql.includes("(SELECT system_identifier::text FROM pg_control_system())"));
  assert.match(sql,/ROLLBACK;\s*$/);
  const local=sql.replace("(SELECT system_identifier::text FROM pg_control_system())","'local-pglite-fixture'::text")
    .replace("7720368535670470033","local-pglite-fixture").replace(/ROLLBACK;\s*$/,"COMMIT;");
  await db.exec(local);
  await db.query("INSERT INTO auth.users VALUES ($1,$2)",[owner,"hc-private-media-"+run+"@example.test"]);
  await db.query("INSERT INTO auth.users VALUES ($1,$2)",[peer,mode==="wrong-peer"?"real@example.test":"hc-private-media-peer-"+run+"@example.test"]);
  await db.query("INSERT INTO hoop_dm_private.conversations VALUES ($1,$2,$3)",[conv,owner,peer]);
  await db.query("INSERT INTO hoopcheck_private_group.groups VALUES ($1,$2)",[group,owner]);
  await db.query("INSERT INTO hoopcheck_private_group.members VALUES ($1,$2),($1,$3)",[group,owner,peer]);
  for(let i=0;i<4;i++)await db.query("INSERT INTO storage.objects VALUES ($1,$2,$3,$4,'v1',NULL,false,false)",[ids[i],buckets[i],paths[i],owner]);
  await db.query("INSERT INTO hoop_dm_private.messages VALUES ($1,$2,$3)",[msg,conv,owner]);
  await db.query("INSERT INTO hoopcheck_private_group.messages VALUES ($1,$2,$3)",[group,gmsg,owner]);
  if(mode!=="orphans"&&mode!=="prepared-orphans"){
   await db.query("INSERT INTO hoop_dm_private.message_attachments VALUES ($1,$2,$3,$4,$5,NULL)",
    [media,msg,conv,owner,paths[0]]);
   await db.query("INSERT INTO hoopcheck_private_group.media VALUES ($1,$2,$3,$4,$5,'approved',$6,$7,'image/jpeg',$8)",
    [gm,group,gmsg,owner,paths[2],mode==="wrong-group"?ids[3]:ids[2],"b".repeat(64),mode==="wrong-version"?"v2":"v1"]);
   if(mode==="foreign-member")await db.query("INSERT INTO hoopcheck_private_group.members VALUES ($1,$2)",[group,"88888888-8888-4888-8888-888888888888"]);
   if(mode==="wrong-dm")await db.query("UPDATE hoop_dm_private.messages SET sender_id=$1",["99999999-9999-4999-8999-999999999999"]);
   if(mode==="extra-link")await db.query("INSERT INTO hoop_dm_private.message_attachments VALUES ($1,$2,$3,$4,$5,NULL)",
    ["77777777-7777-4777-8777-777777777773",msg,conv,owner,paths[1]]);
  }
  await db.query("INSERT INTO hc_media_qual_private.permit(run_id,fence,owner_id,revision,github_run,expires_at,exclusive_confirmed,phase) VALUES ($1,$2,$3,$4,$5,clock_timestamp()+interval '5 minutes',true,'prepared')",[run,fence,owner,revision,githubRun]);
  const call=async(action,b=null,p=null,id=null,v=null)=>(await db.query(
   "SELECT public.hc_private_media_qual_control($1,$2,$3,$4,$5,$6,$7,$8,$9) AS data",
   [action,run,fence,revision,githubRun,b,p,id,v])).rows[0].data;
  if(!mode.startsWith("prepared"))await db.query("UPDATE hc_media_qual_private.permit SET phase='ready',drain_evidence=$1",["b".repeat(64)]);
  return {db,call};
 }catch(e){await db.close();throw e;}
}
test("requires attached and orphan objects in both buckets and preserves exact receipts",async()=>{
 const {db,call}=await setup();
 try{
  await assert.rejects(db.query("UPDATE hoop_dm_private.messages SET sender_id=sender_id"),/frozen/);
  await assert.rejects(db.query("UPDATE hoopcheck_private_group.messages SET sender_id=sender_id"),/frozen/);
  await assert.rejects(db.query("UPDATE hoop_dm_private.conversations SET participant_b_id=participant_b_id"),/frozen/);
  await assert.rejects(db.query("UPDATE hoopcheck_private_group.groups SET creator_id=creator_id"),/frozen/);
  await assert.rejects(db.query("DELETE FROM hoopcheck_private_group.members"),/frozen/);
  assert.equal((await call("consume")).synthetic,true);assert.equal(await call("consume"),null);
  const inv=await call("inventory");assert.equal(inv.objects.length,4);
  for(const b of new Set(buckets))assert.deepEqual(inv.objects.filter(o=>o.bucket===b).map(o=>o.fixtureKind).sort(),["attached","orphan"]);
  await assert.rejects(db.query("DELETE FROM storage.objects WHERE id=$1",[ids[0]]),/frozen/);
  for(const o of inv.objects){
   assert.equal((await call("read",o.bucket,o.path)).fixtureKind,o.fixtureKind);
   assert.equal((await call("prepare",o.bucket,o.path,o.id,o.version)).id,o.id);
   await db.query("DELETE FROM storage.objects WHERE id=$1",[o.id]);
   assert.equal((await call("absence",o.bucket,o.path,o.id,o.version)).absent,true);
  }
  assert.equal((await call("verify")).absent,true);assert.equal((await call("close")).retired,true);
  assert.equal((await db.query("SELECT has_function_privilege('service_role','public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)','EXECUTE') AS allowed")).rows[0].allowed,false);
 }finally{await db.close();}
});
test("rejects all-orphan, invalid linked and no-orphan fixtures before any effects",async()=>{
 for(const mode of ["orphans","wrong-dm","wrong-group","wrong-version","extra-link","wrong-peer","foreign-member"]){
  const {db,call}=await setup(mode);
  try{
   await assert.rejects(call("consume"),/proof unavailable|inventory incomplete/);
   assert.equal((await db.query("SELECT count(*)::int AS n FROM hc_media_qual_private.objects")).rows[0].n,0);
   assert.equal((await db.query("SELECT phase FROM hc_media_qual_private.permit")).rows[0].phase,"ready");
   assert.equal((await db.query("SELECT count(*)::int AS n FROM storage.objects")).rows[0].n,4);
  }finally{await db.close();}
 }
});

test("operator SQL is pinned, installs without execution grant and holds exact recovery",async()=>{
 const generator=fileURLToPath(new URL("./prepare-operator-sql.mjs",import.meta.url));
 const emit=mode=>execFileSync(process.execPath,[generator,mode],{encoding:"utf8"});
 const install=emit("install");
 assert.match(install,/COMMIT;\s*$/);assert.doesNotMatch(install,/GRANT EXECUTE ON FUNCTION public.hc_private_media_qual_control/);
 const {db,call}=await setup();
 try{
  const values={run,fence,revision,github_run:githubRun};
  const recovery=emit("recover").replace("(SELECT system_identifier::text FROM pg_control_system())","'local'::text")
   .replace("7720368535670470033","local")
   .replace(/^SELECT set_config[^\n]*$/gm,line=>{
    const key=line.match(/hc_recovery\.(\w+)/)[1];
    return "SELECT set_config('hc_recovery."+key+"','"+values[key]+"',true);";
   });
  await db.exec(recovery);
  assert.equal((await db.query("SELECT phase FROM hc_media_qual_private.permit")).rows[0].phase,"held");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM storage.objects")).rows[0].n,4);
  assert.equal(await call("consume"),null);
  assert.equal((await db.query("SELECT has_function_privilege('service_role','public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)','EXECUTE') AS allowed")).rows[0].allowed,false);
 }finally{await db.close();}
});

test("arming requires a committed freeze and grants only the bound ready permit",async()=>{
 const generator=fileURLToPath(new URL("./prepare-operator-sql.mjs",import.meta.url));
 const emit=mode=>execFileSync(process.execPath,[generator,mode],{encoding:"utf8"});
 const bind=sql=>sql.replace("(SELECT system_identifier::text FROM pg_control_system())","'local'::text")
  .replace("7720368535670470033","local")
  .replace(/^SELECT set_config\('([^']+)', :'([^']+)', true\) AS ignored .*$/gm,(_,setting,key)=>{
   const values={run_id:run,fence,revision,github_run:githubRun,owner_id:owner,drain_sha256:"b".repeat(64)};
   if(!values[key])throw Error("Unknown binding");
   return "SELECT set_config('"+setting+"','"+values[key]+"',true);";
  });
 const {db,call}=await setup("prepared");
 try{
  await db.exec("REVOKE EXECUTE ON FUNCTION public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text) FROM service_role");
  await db.exec(bind(emit("ready")));
  assert.equal((await db.query("SELECT phase FROM hc_media_qual_private.permit")).rows[0].phase,"ready");
  assert.equal((await call("consume")).synthetic,true);
 }finally{await db.close();}
});

test("arming rejects orphan-only fixtures without granting execution",async()=>{
 const generator=fileURLToPath(new URL("./prepare-operator-sql.mjs",import.meta.url));
 const sql=execFileSync(process.execPath,[generator,"ready"],{encoding:"utf8"})
  .replace("(SELECT system_identifier::text FROM pg_control_system())","'local'::text")
  .replace("7720368535670470033","local")
  .replace(/^SELECT set_config\('([^']+)', :'([^']+)', true\) AS ignored .*$/gm,(_,setting,key)=>{
   const values={run_id:run,fence,revision,github_run:githubRun,drain_sha256:"b".repeat(64)};
   return "SELECT set_config('"+setting+"','"+values[key]+"',true);";
  });
 const {db}=await setup("prepared-orphans");
 try{
  await db.exec("REVOKE EXECUTE ON FUNCTION public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text) FROM service_role");
  await assert.rejects(db.exec(sql),/fixture preflight|attachment and orphan inventory/);
  await db.exec("ROLLBACK");
  assert.equal((await db.query("SELECT phase FROM hc_media_qual_private.permit")).rows[0].phase,"prepared");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM hc_media_qual_private.objects")).rows[0].n,0);
  assert.equal((await db.query("SELECT has_function_privilege('service_role','public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)','EXECUTE') AS allowed")).rows[0].allowed,false);
 }finally{await db.close();}
});

test("refuses installation without the reviewed group object version column",async()=>{
 await assert.rejects(setup("missing-version"),/Private media prerequisites unavailable/);
});
