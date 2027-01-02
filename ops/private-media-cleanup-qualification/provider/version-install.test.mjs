import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {PGlite} from "@electric-sql/pglite";
const generator=fileURLToPath(new URL("../fixture-version/prepare.mjs",import.meta.url));
const emit=mode=>execFileSync(process.execPath,[generator,mode],{encoding:"utf8"});
const definitions=[
 ["public.hoopchat_may_upload_private_group_media(text,text)","hoopchat_may_upload_private_group_media(p_path text,p_owner text)","boolean","authenticated"],
 ["public.hoopchat_private_group_media_index(uuid,uuid[])","hoopchat_private_group_media_index(p_group uuid,p_messages uuid[])","jsonb","authenticated"],
 ["public.hoopchat_reserve_private_group_media(uuid,uuid,uuid,text,integer)","hoopchat_reserve_private_group_media(p_group uuid,p_message uuid,p_media uuid,p_mime text,p_bytes integer)","jsonb","authenticated"],
 ["public.hoopchat_resolve_private_group_media(uuid,uuid)","hoopchat_resolve_private_group_media(p_group uuid,p_media uuid)","jsonb","authenticated"],
 ["public.hoopchat_review_private_group_media(uuid,uuid,text,boolean)","hoopchat_review_private_group_media(p_media uuid,p_object uuid,p_digest text,p_approved boolean)","boolean","service_role"]
];
const pins=["2eccee637aed2d63edf224732cdb06bd","783f4640ef3af1f8d221b94205fe2a2c","76900835794d0dcf929e3c9faf88c674","cd500a660ccf767c5aefeaa5bfbecad8","e1693a57e5665d140df415bd0e0ebce4"];
async function setup(){
 const db=new PGlite();
 try{
 await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;"+
  "CREATE SCHEMA hoopcheck_private_group; CREATE SCHEMA storage;"+
  "CREATE TABLE hoopcheck_private_group.media_switch(id boolean primary key,enabled boolean);"+
  "INSERT INTO hoopcheck_private_group.media_switch VALUES(true,false);"+
  "CREATE TABLE hoopcheck_private_group.media(id uuid,group_id uuid,message_id uuid,owner_id uuid,path text,mime text,bytes integer,state text,object_id uuid,sha256 text);"+
  "CREATE TABLE hoopcheck_private_group.members(group_id uuid,user_id uuid,joined_at timestamptz);"+
  "CREATE TABLE hoopcheck_private_group.messages(group_id uuid,id uuid,sender_id uuid,created_at timestamptz);"+
  "CREATE TABLE storage.objects(id uuid,version text,bucket_id text,name text,owner_id text,archived_at timestamptz,is_delete_marker boolean,is_versioned boolean,metadata jsonb);");
 for(const [sig,name,ret,role] of definitions){
  await db.exec("CREATE FUNCTION public."+name+" RETURNS "+ret+" LANGUAGE sql SECURITY DEFINER SET search_path='' AS 'SELECT NULL::"+ret+"';"+
   "REVOKE ALL ON FUNCTION "+sig+" FROM PUBLIC,anon,authenticated,service_role; GRANT EXECUTE ON FUNCTION "+sig+" TO "+role+";");
 }
 let install=emit("install");
 for(let i=0;i<definitions.length;i++){
  const row=(await db.query("SELECT md5(pg_get_functiondef(to_regprocedure($1))) AS hash",[definitions[i][0]])).rows[0];
  install=install.replace(pins[i],row.hash);
 }
 const local=s=>s.replaceAll("(SELECT system_identifier::text FROM pg_control_system())","'local-test'::text")
  .replaceAll("7720368535670470033","local-test")
  .replace(/^SELECT set_config\('hc_version.run', :'run_id', true\) AS ignored .*$/gm,"SELECT set_config('hc_version.run','22222222-2222-4222-8222-222222222222',true);")
  .replace(/^SELECT set_config\('hc_version.revision', :'revision', true\) AS ignored .*$/gm,"SELECT set_config('hc_version.revision','"+ "a".repeat(40)+"',true);");
 return {db,install:local(install),restore:local(emit("restore"))};
 }catch(e){await db.close();throw e;}
}
test("version installation and restoration preserve the disabled baseline",async()=>{
 const {db,install,restore}=await setup();
 try{
  await db.exec(install);
  assert.equal((await db.query("SELECT enabled FROM hoopcheck_private_group.media_switch")).rows[0].enabled,false);
  assert.equal((await db.query("SELECT count(*)::int n FROM information_schema.columns WHERE table_schema='hoopcheck_private_group' AND table_name='media' AND column_name='object_version'")).rows[0].n,1);
  await db.exec(restore);
  assert.equal((await db.query("SELECT to_regnamespace('hc_group_version_install') AS schema")).rows[0].schema,null);
  assert.equal((await db.query("SELECT count(*)::int n FROM information_schema.columns WHERE table_schema='hoopcheck_private_group' AND table_name='media' AND column_name='object_version'")).rows[0].n,0);
 }finally{await db.close();}
});
test("rejects changed baseline and refuses restoration with media or changed routines",async()=>{
 const {db,install,restore}=await setup();
 try{
  await db.exec("UPDATE hoopcheck_private_group.media_switch SET enabled=true");
  await assert.rejects(db.exec(install),/Empty disabled group media/);
  await db.exec("ROLLBACK; UPDATE hoopcheck_private_group.media_switch SET enabled=false");
  await db.exec(install);
  await db.exec("INSERT INTO hoopcheck_private_group.media(id) VALUES ('11111111-1111-4111-8111-111111111111')");
  await assert.rejects(db.exec(restore),/empty disabled group media/);
  await db.exec("ROLLBACK; DELETE FROM hoopcheck_private_group.media; ALTER FUNCTION public.hoopchat_private_group_media_object(uuid) COST 42");
  // Function cost is part of pg_get_functiondef when non-default.
  await assert.rejects(db.exec(restore),/Installed routine changed/);
  await db.exec("ROLLBACK");
 }finally{await db.close();}
});

