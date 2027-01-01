import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "./provider/node_modules/@electric-sql/pglite/dist/index.js";
import {buildSql,bindingOf} from "./operator.mjs";
const uid=n=>"44444444-4444-4444-8444-"+String(n).padStart(12,"0");
const b={project:"oibsppyngtbfaitlxlvl",runId:uid(1),fence:uid(2),ownerId:uid(3),revision:"a".repeat(40),githubRun:"123456"};
const conv=uid(10),dm=uid(11),da=uid(12),group=uid(13),gm=uid(14),ga=uid(15);
const paths=[conv+"/"+b.ownerId+"/"+da+"/photo.jpg",conv+"/"+b.ownerId+"/"+uid(16)+"/orphan.jpg",
 b.ownerId+"/"+ga+".jpg",b.ownerId+"/"+uid(17)+".jpg"];
const local=sql=>sql.replaceAll("(SELECT system_identifier::text FROM pg_control_system())","'local-fixture'::text")
 .replaceAll("7720368535670470033","local-fixture");
const evidence=(extra={})=>JSON.stringify({...b,verifiedAt:new Date().toISOString(),...extra});
test("operator rejects invalid bindings, stale or mismatched evidence",()=>{
 assert.throws(()=>bindingOf({...b,project:"production"}));
 assert.throws(()=>buildSql("ready",b,evidence({providerWritersDrained:false})));
 assert.throws(()=>buildSql("ready",b,evidence({ownerId:uid(99),providerWritersDrained:true,reference:"proof"})));
 assert.throws(()=>buildSql("recover",b,evidence({providerWritersDrained:true,objects:[]})));
 assert.throws(()=>buildSql("ready",b,evidence({verifiedAt:"2020-01-01T00:00:00Z",providerWritersDrained:true,reference:"proof"})));
 assert.match(buildSql("install",b),/COMMIT;\s*$/);
 assert.doesNotMatch(buildSql("install",b),/GRANT EXECUTE ON FUNCTION public\.hc_private_media_qual_control/);
});
test("protected operator lifecycle on disposable PostgreSQL",async()=>{
 const db=new PGlite();
 try{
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
  await db.exec(local(buildSql("install",b)));
  const allowed=async()=> (await db.query("SELECT has_function_privilege('service_role','public.hc_private_media_qual_control(text,uuid,uuid,text,text,text,text,uuid,text)','EXECUTE') AS ok")).rows[0].ok;
  assert.equal(await allowed(),false);
  await db.query("INSERT INTO auth.users VALUES ($1,$2)",[b.ownerId,"hc-private-media-"+b.runId+"@example.test"]);
  await db.query("INSERT INTO auth.users VALUES ($1,$2)",[uid(99),"hc-private-media-peer-"+b.runId+"@example.test"]);
  await db.query("INSERT INTO hoopcheck_private_group.groups VALUES ($1,$2)",[group,b.ownerId]);
  await db.query("INSERT INTO hoopcheck_private_group.members VALUES ($1,$2)",[group,b.ownerId]);
  await db.query("INSERT INTO hoop_dm_private.conversations VALUES ($1,$2,$3)",[conv,b.ownerId,uid(99)]);
  await db.query("INSERT INTO hoop_dm_private.messages VALUES ($1,$2,$3)",[dm,conv,b.ownerId]);
  await db.query("INSERT INTO hoop_dm_private.message_attachments VALUES ($1,$2,$3,$4,$5,NULL)",[da,dm,conv,b.ownerId,paths[0]]);
  await db.query("INSERT INTO hoopcheck_private_group.messages VALUES ($1,$2,$3)",[group,gm,b.ownerId]);
  await db.query("INSERT INTO hoopcheck_private_group.media VALUES ($1,$2,$3,$4,$5,'approved',$6,$7)",
   [ga,group,gm,b.ownerId,paths[2],uid(23),"b".repeat(64)]);
  for(let i=0;i<4;i++)await db.query("INSERT INTO storage.objects VALUES ($1,$2,$3,$4,'v1',NULL,false)",
   [uid(21+i),i<2?"hoop-dm-media":"hoopchat-group-private",paths[i],b.ownerId]);
  await db.exec(local(buildSql("prepare",b)));
  assert.equal(await allowed(),false);
  assert.throws(()=>buildSql("ready",b,evidence({providerWritersDrained:true,reference:"fixture",verifiedAt:"2020-01-01T00:00:00Z"})));
  await db.exec(local(buildSql("ready",b,evidence({providerWritersDrained:true,reference:"local fixture only"}))));
  assert.equal(await allowed(),true);
  const call=async(action,bucket=null,path=null,id=null,version=null)=>{
   const q=await db.query("SELECT public.hc_private_media_qual_control($1,$2,$3,$4,$5,$6,$7,$8,$9) AS x",
    [action,b.runId,b.fence,b.revision,b.githubRun,bucket,path,id,version]);return q.rows[0].x;
  };
  await call("consume");const inv=await call("inventory");
  for(const o of inv.objects){
   await call("prepare",o.bucket,o.path,o.id,o.version);
   await db.query("DELETE FROM storage.objects WHERE id=$1",[o.id]);
   await call("absence",o.bucket,o.path,o.id,o.version);
  }
  await db.exec(local(buildSql("hold",b)));assert.equal(await allowed(),false);
  const proof=evidence({providerWritersDrained:true,objects:inv.objects.map(o=>({...o,independent_absent:true}))});
  await db.exec(local(buildSql("recover",b,proof)));
  await db.exec(local(buildSql("uninstall",b)));
  assert.equal((await db.query("SELECT phase FROM hc_media_qual_private.permit")).rows[0].phase,"retired");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM hc_media_qual_private.objects")).rows[0].n,4);
 }finally{await db.close();}
});

