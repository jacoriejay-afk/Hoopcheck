import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const dir = new URL("../signed-fixture/", import.meta.url);
const read = name => readFile(new URL(name, dir), "utf8");
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const binding = Object.fromEntries(["run","fence","owner","peer","session","conversation","dmMessage",
 "dmLink","dmOrphan","group","groupMessage","groupLink","groupOrphan"].map((k,i)=>[k,id(i+1)]));
Object.assign(binding,{revision:"a".repeat(40),githubRun:"123",scope:"private-media-four-v1"});
const sqlString = s => "'" + s.replaceAll("'","''") + "'";
const scalar = async (db,sql,params=[]) => Object.values((await db.query(sql,params)).rows[0])[0];
const localize = sql => sql.replaceAll("(SELECT system_identifier::text FROM pg_control_system())","'local'::text")
 .replaceAll("7720368535670470033","local").replace(/ROLLBACK;\s*$/,"COMMIT;");

const baseline = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA hoop_dm_private;
CREATE SCHEMA hoopcheck_private_group; CREATE SCHEMA hoopcheck_security; CREATE SCHEMA hoopcheck_deletion_private;
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid);
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_app_meta_data jsonb,email_confirmed_at timestamptz,created_at timestamptz,role text DEFAULT 'authenticated',deleted_at timestamptz,banned_until timestamptz,is_anonymous boolean DEFAULT false);
CREATE TABLE auth.identities(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users ON DELETE CASCADE,provider text,identity_data jsonb,email text);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users ON DELETE CASCADE,aal text DEFAULT 'aal1',factor_id uuid,oauth_client_id uuid,not_after timestamptz);
CREATE TABLE auth.mfa_factors(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users ON DELETE CASCADE,factor_type text,status text DEFAULT 'verified');
CREATE TABLE auth.one_time_tokens(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users ON DELETE CASCADE);
CREATE TABLE auth.refresh_tokens(id bigint PRIMARY KEY,session_id uuid REFERENCES auth.sessions ON DELETE CASCADE,user_id text,token text,parent text);
CREATE TABLE auth.mfa_recovery_code_sets(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users ON DELETE CASCADE,mfa_factor_id uuid REFERENCES auth.mfa_factors ON DELETE CASCADE);
CREATE TABLE auth.mfa_amr_claims(id uuid PRIMARY KEY,session_id uuid REFERENCES auth.sessions ON DELETE CASCADE,authentication_method text DEFAULT 'totp');
CREATE TABLE auth.mfa_challenges(id uuid PRIMARY KEY,factor_id uuid REFERENCES auth.mfa_factors ON DELETE CASCADE);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.jwt',true),'')::jsonb $$;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE FUNCTION public.hoopchat_may_upload_private_group_media(text,text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users,is_adult boolean,moderation_status text);
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
CREATE TABLE hoop_dm_private.config(singleton boolean PRIMARY KEY,media_enabled boolean);
INSERT INTO hoop_dm_private.config VALUES(true,false);
CREATE TABLE hoopcheck_private_group.media_switch(id boolean PRIMARY KEY,enabled boolean);
INSERT INTO hoopcheck_private_group.media_switch VALUES(true,false);
CREATE TABLE hoop_dm_private.conversations(id uuid PRIMARY KEY,participant_a_id uuid,participant_b_id uuid,started_by uuid,status text,request_accepted_at timestamptz);
CREATE TABLE hoop_dm_private.messages(id uuid PRIMARY KEY,conversation_id uuid REFERENCES hoop_dm_private.conversations,sender_id uuid,body text);
CREATE TABLE hoop_dm_private.message_attachments(id uuid PRIMARY KEY,message_id uuid REFERENCES hoop_dm_private.messages,conversation_id uuid REFERENCES hoop_dm_private.conversations,sender_id uuid,kind text,storage_path text,rendition_path text,size_bytes bigint);
CREATE TABLE hoopcheck_private_group.groups(id uuid PRIMARY KEY,name text,creator_id uuid);
CREATE TABLE hoopcheck_private_group.members(group_id uuid REFERENCES hoopcheck_private_group.groups,user_id uuid,role text,PRIMARY KEY(group_id,user_id));
CREATE TABLE hoopcheck_private_group.messages(group_id uuid REFERENCES hoopcheck_private_group.groups,id uuid, sender_id uuid,body text,PRIMARY KEY(group_id,id));
CREATE TABLE hoopcheck_private_group.media(id uuid PRIMARY KEY,group_id uuid REFERENCES hoopcheck_private_group.groups,message_id uuid,owner_id uuid,path text,mime text,bytes integer,state text DEFAULT 'pending',object_id uuid,object_version text,sha256 text,
 FOREIGN KEY(group_id,message_id) REFERENCES hoopcheck_private_group.messages);
CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text,owner_id text,version text,archived_at timestamptz,is_delete_marker boolean DEFAULT false,is_versioned boolean DEFAULT false,metadata jsonb);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE POLICY private_group_media_upload_gate ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK ((bucket_id <> 'hoopchat-group-private'::text) OR public.hoopchat_may_upload_private_group_media(name,owner_id));
CREATE POLICY hoop_dm_media_emergency_hold ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING (bucket_id IS DISTINCT FROM 'hoop-dm-media'::text) WITH CHECK (bucket_id IS DISTINCT FROM 'hoop-dm-media'::text);
`;

test("signed four-object fixture fences writes, binds identity, and restores the baseline",async()=>{
 const db = new PGlite({extensions:{pgcrypto}});
 try {
  await db.exec(baseline);
  await db.exec(localize(await read("permit-review-only.sql")));
  const prepare = b => scalar(db,"SELECT hc_fixture_private.prepare($1::jsonb)",[JSON.stringify(b)]);
  const account=(action,uid=null,role=null,profile=false)=>scalar(db,
   "SELECT hc_fixture_private.account_control($1,$2,$3,$4,$5,$6,$7,$8)",
   [action,binding.run,binding.fence,binding.revision,binding.githubRun,uid,role,profile]);
  await account("reserve");
  await db.query("SELECT hc_fixture_private.bind_coordinator($1,$2,$3,$4,'456','provision')",
   [binding.run,binding.fence,binding.revision,binding.githubRun]);
  const operator=async(action,coordinator="456",mode="provision")=>{
   await db.exec("SET ROLE service_role");
   try{return await scalar(db,"SELECT public.hc_private_fixture_operator($1,$2,$3,$4,$5,$6,$7)",
    [action,binding.run,binding.fence,binding.revision,binding.githubRun,coordinator,mode]);}
   finally{await db.exec("RESET ROLE");}
  };
  await assert.rejects(operator("start","457"));
  await assert.rejects(operator("start","456","recovery"));
  assert.equal((await operator("start")).started,true);
  await assert.rejects(operator("start"));
  for (const [user,role,email] of [[binding.owner,"owner",`hc-private-media-${binding.run}@example.test`],
    [binding.peer,"peer",`hc-private-media-peer-${binding.run}@example.test`]]) {
   await db.query("INSERT INTO auth.users(id,email,raw_app_meta_data,email_confirmed_at,created_at) VALUES($1,$2,$3,now(),now())",[user,email,JSON.stringify({hc_fixture_run:binding.run,hc_fixture_fence:binding.fence,hc_fixture_role:role})]);
   await account("adopt",user,role,true);
  }
  await db.query("INSERT INTO auth.sessions(id,user_id) VALUES($1,$2)",[binding.session,binding.owner]);
  await assert.rejects(prepare({...binding,owner:binding.peer}));
  await assert.rejects(prepare({...binding,extra:"bad"}));
  const signature=await prepare(binding);
  assert.match(signature,/^[a-f0-9]{64}$/);
  await assert.rejects(prepare(binding));
  const setSession = async (uid,session,aal="aal2") => {
   await db.query("SELECT set_config('test.uid',$1,false),set_config('test.jwt',$2,false)",
    [uid,JSON.stringify({role:"authenticated",aal,session_id:session})]);
  };
  const begin = sig => scalar(db,"SELECT public.hc_private_fixture_begin($1,$2,$3)",[binding.run,binding.fence,sig]);
  await setSession(binding.owner,binding.session,"aal1");
  await assert.rejects(begin(signature));
  await setSession(binding.owner,binding.session);
  await assert.rejects(begin("0".repeat(64)));
  assert.equal((await begin(signature)).started,true);
  await assert.rejects(begin(signature));
  const control=(action,slot=null,oid=null,version=null,digest=null)=>scalar(db,
   "SELECT public.hc_private_fixture_control($1,$2,$3,$4,$5,$6,$7)",
   [action,binding.run,binding.fence,slot,oid,version,digest]);
  const manifest=await control("manifest");
  assert.deepEqual(manifest.slots.map(s=>[s.bucket,s.kind]),[
   ["hoop-dm-media","linked"],["hoop-dm-media","orphan"],
   ["hoopchat-group-private","linked"],["hoopchat-group-private","orphan"]]);
  const ok=(b,p,o=binding.owner)=>scalar(db,"SELECT public.hc_private_fixture_upload_ok($1,$2,$3)",[b,p,o]);
  const insert=(s,n,meta={mimetype:"image/jpeg",size:633})=>db.query(
   "INSERT INTO storage.objects(id,bucket_id,name,owner_id,version,metadata) VALUES($1,$2,$3,$4,$5,$6)",
   [id(n),s.bucket,s.path,binding.owner,`v${n}`,JSON.stringify(meta)]);
  assert.equal(await ok(manifest.slots[0].bucket,manifest.slots[0].path),true);
  assert.equal(await ok(manifest.slots[0].bucket,manifest.slots[0].path,binding.peer),false);
  assert.equal(await ok(manifest.slots[0].bucket,manifest.slots[0].path+"x"),false);
  await assert.rejects(insert(manifest.slots[0],50,{mimetype:"image/jpeg",size:1}));
  await setSession(binding.peer,binding.session);
  await assert.rejects(insert(manifest.slots[0],50));
  await setSession(binding.owner,binding.session);
  // Model the final Storage write without caller JWT claims. The caller
  // probe is separately required by the reviewed upstream Storage source.
  await db.query("INSERT INTO auth.mfa_factors(id,user_id,factor_type) VALUES($1,$2,'totp')",[id(80),binding.owner]);
  await db.query("UPDATE auth.sessions SET aal='aal2',factor_id=$1 WHERE id=$2",[id(80),binding.session]);
  await db.query("INSERT INTO auth.mfa_amr_claims(id,session_id) VALUES($1,$2)",[id(81),binding.session]);
  await db.exec("SELECT set_config('test.uid','',false),set_config('test.jwt','',false),set_config('storage.operation','wrong',false)");
  assert.equal(await scalar(db,"SELECT hc_fixture_private.storage_writer(r) FROM hc_fixture_private.runs r"),false);
  await assert.rejects(insert(manifest.slots[0],90));
  await db.exec("SELECT set_config('storage.operation','storage.object.upload',false); SET ROLE postgres");
  assert.equal(await scalar(db,"SELECT hc_fixture_private.storage_writer(r) FROM hc_fixture_private.runs r"),true);
  await db.query("UPDATE auth.users SET banned_until=now()+interval '1 hour' WHERE id=$1",[binding.owner]);
  assert.equal(await scalar(db,"SELECT hc_fixture_private.storage_writer(r) FROM hc_fixture_private.runs r"),false);
  await db.query("UPDATE auth.users SET banned_until=NULL WHERE id=$1",[binding.owner]);
  await db.query("INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES($1)",[binding.owner]);
  assert.equal(await scalar(db,"SELECT hc_fixture_private.storage_writer(r) FROM hc_fixture_private.runs r"),false);
  await db.exec("DELETE FROM hoopcheck_deletion_private.frozen_accounts");
  await db.query("UPDATE auth.sessions SET oauth_client_id=$1 WHERE id=$2",[id(82),binding.session]);
  assert.equal(await scalar(db,"SELECT hc_fixture_private.storage_writer(r) FROM hc_fixture_private.runs r"),false);
  await db.query("UPDATE auth.sessions SET oauth_client_id=NULL WHERE id=$1",[binding.session]);

  // An incomplete durable insert must fail at commit; a rolled-back probe
  // must not consume the signed slot.
  await assert.rejects(insert(manifest.slots[0],90,{mimetype:"image/jpeg",size:1}));
  await db.exec("BEGIN");
  await insert(manifest.slots[0],90,{});
  await db.exec("ROLLBACK");
  assert.equal(await scalar(db,"SELECT state FROM hc_fixture_private.slots WHERE slot=1"),"pending");
  await db.exec("UPDATE auth.sessions SET aal='aal1' WHERE aal='aal2'");
  await assert.rejects(insert(manifest.slots[0],90));
  await db.exec("UPDATE auth.sessions SET aal='aal2' WHERE factor_id IS NOT NULL");
  await db.exec("SELECT set_config('storage.operation','',false)");
  await db.query("DELETE FROM auth.mfa_amr_claims WHERE id=$1",[id(81)]);
  await db.query("UPDATE auth.sessions SET factor_id=NULL,aal='aal1' WHERE id=$1",[binding.session]);
  await db.query("DELETE FROM auth.mfa_factors WHERE id=$1",[id(80)]);
  await setSession(binding.owner,binding.session);
  for(const s of manifest.slots) {
   await insert(s,50+s.slot);
   assert.equal(await ok(s.bucket,s.path),false);
   await assert.rejects(insert(s,70+s.slot));
   await assert.rejects(control("record",s.slot,id(50+s.slot),`v${50+s.slot}`,"bad"));
   await control("record",s.slot,id(50+s.slot),`v${50+s.slot}`,
    "d7b1230106239b464ccf7038d6b5a1142d9caaebbbc6b05db66fae80ee1c96e7");
  }
  assert.equal((await control("manifest")).phase,"sealed");
  assert.equal(await scalar(db,"SELECT state FROM hoopcheck_private_group.media"),"approved");
  assert.equal(await scalar(db,"SELECT media_enabled FROM hoop_dm_private.config"),false);
  assert.equal(await scalar(db,"SELECT enabled FROM hoopcheck_private_group.media_switch"),false);
  await assert.rejects(db.exec("DELETE FROM storage.objects"));
  await assert.rejects(db.query("UPDATE hoop_dm_private.messages SET body='changed' WHERE id=$1",[binding.dmMessage]));
  await assert.rejects(db.query("INSERT INTO hoopcheck_private_group.members VALUES($1,$2,'member')",[binding.group,binding.peer]));
  // Exercise the already reviewed #2071 cleanup against the four real links
  // in this local database, including its writer fence and absence receipts.
  const cleanupSql=await readFile(new URL("../qualification-review-only.sql",dir),"utf8");
  await db.exec(localize(cleanupSql));
  const q=await db.query("INSERT INTO hc_media_qual_private.permit(run_id,fence,owner_id,revision,github_run,expires_at,exclusive_confirmed,phase) VALUES($1,$2,$3,$4,$5,now()+interval '15 minutes',true,'prepared')",
   [binding.run,binding.fence,binding.owner,binding.revision,binding.githubRun]);
  await db.query("UPDATE hc_media_qual_private.permit SET phase='ready',drain_evidence=$1 WHERE run_id=$2",["b".repeat(64),binding.run]);
  const cleanup=(action,s=null)=>scalar(db,"SELECT public.hc_private_media_qual_control($1,$2,$3,$4,$5,$6,$7,$8,$9)",
   [action,binding.run,binding.fence,binding.revision,binding.githubRun,s?.bucket??null,s?.path??null,s?.id??null,s?.version??null]);
  assert.equal((await cleanup("consume")).synthetic,true);
  assert.equal((await cleanup("inventory")).objects.length,4);
  await assert.rejects(control("hold"));
  for (const s of (await control("manifest")).slots) {
   assert.equal((await cleanup("prepare",s)).id,s.id);
   await db.query("DELETE FROM storage.objects WHERE id=$1",[s.id]);
   assert.equal((await cleanup("absence",s)).independent,true);
  }
  assert.equal((await cleanup("verify")).includesOrphans,true);
  assert.equal((await cleanup("close")).retired,true);
  assert.equal((await operator("qualification")).complete,true);
  await control("hold");
  for (const s of (await control("manifest")).slots) {
   await assert.rejects(control("absent",s.slot,s.id,s.version,"bad"));
   await control("absent",s.slot,s.id,s.version,"independent-storage-absence");
  }
  await control("retire");
  assert.equal(await scalar(db,"SELECT has_function_privilege('service_role','public.hc_private_fixture_control(text,uuid,uuid,integer,uuid,text,text)','EXECUTE')"),false);
  assert.equal(await scalar(db,"SELECT phase FROM hc_fixture_private.runs"),"retired");
  assert.equal(await scalar(db,"SELECT signing_key IS NULL FROM hc_fixture_private.installation"),true);
  assert.equal(await scalar(db,"SELECT has_function_privilege('authenticated','public.hc_private_fixture_begin(uuid,uuid,text)','EXECUTE')"),false);
  assert.equal(await scalar(db,"SELECT count(*)::int FROM hoop_dm_private.conversations"),0);
  assert.equal(await scalar(db,"SELECT count(*)::int FROM hoopcheck_private_group.groups"),0);
  assert.equal(await scalar(db,"SELECT count(*)::int FROM auth.users"),2);
  await db.query("INSERT INTO auth.identities VALUES($1,$2,'email',$3,$4)",
   [id(70),binding.owner,JSON.stringify({email:`hc-private-media-${binding.run}@example.test`}),`hc-private-media-${binding.run}@example.test`]);
  await db.query("INSERT INTO auth.mfa_factors(id,user_id,factor_type) VALUES($1,$2,'totp')",[id(71),binding.owner]);
  await db.query("INSERT INTO auth.mfa_challenges VALUES($1,$2)",[id(72),id(71)]);
  await db.query("INSERT INTO auth.refresh_tokens(id,session_id,user_id,token) VALUES(73,$1,$2,'synthetic-linked')",[binding.session,binding.owner]);
  await db.query("INSERT INTO auth.mfa_amr_claims(id,session_id) VALUES($1,$2)",[id(74),binding.session]);
  await db.query("INSERT INTO auth.refresh_tokens(id,session_id,user_id,token) VALUES(75,NULL,$1,'synthetic-orphan')",[binding.owner]);
  await db.query("INSERT INTO auth.refresh_tokens(id,session_id,user_id,token,parent) VALUES(76,NULL,$1,'foreign','synthetic-orphan')",[id(999)]);
  await assert.rejects(account("arm-retirement"));
  await db.query("DELETE FROM auth.refresh_tokens WHERE id=76");
  await db.query("UPDATE auth.users SET email='changed@example.test' WHERE id=$1",[binding.owner]);
  await assert.rejects(account("arm-retirement"));
  await db.query("UPDATE auth.users SET email=$1 WHERE id=$2",[`hc-private-media-${binding.run}@example.test`,binding.owner]);
  await account("arm-retirement");
  assert.equal(await scalar(db,"SELECT count(*)::int FROM auth.refresh_tokens WHERE id=75"),0);
  await assert.rejects(db.query("INSERT INTO auth.refresh_tokens(id,user_id,token) VALUES(77,$1,'late')",[binding.owner]));
  await db.query("UPDATE auth.identities SET provider='unexpected' WHERE id=$1",[id(70)]);
  await assert.rejects(db.query("DELETE FROM auth.users WHERE id=$1",[binding.owner]));
  await db.query("UPDATE auth.identities SET provider='email' WHERE id=$1",[id(70)]);
  await db.exec("CREATE TABLE public.unexpected_auth_ref(id uuid REFERENCES auth.users(id) ON DELETE CASCADE)");
  await db.query("INSERT INTO public.unexpected_auth_ref VALUES($1)",[binding.owner]);
  await assert.rejects(db.query("DELETE FROM auth.users WHERE id=$1",[binding.owner]));
  await db.exec("DELETE FROM public.unexpected_auth_ref");
  await db.query("DELETE FROM auth.users WHERE id IN ($1,$2)",[binding.owner,binding.peer]);
  // Simulate a residual orphan without the session FK. Finish must read it back.
  await db.exec("ALTER TABLE auth.refresh_tokens DISABLE TRIGGER hc_fixture_refresh_guard");
  await db.query("INSERT INTO auth.refresh_tokens(id,user_id,token) VALUES(78,$1,'residual')",[binding.owner]);
  await db.exec("ALTER TABLE auth.refresh_tokens ENABLE TRIGGER hc_fixture_refresh_guard");
  await assert.rejects(operator("finish"));
  await db.query("DELETE FROM auth.refresh_tokens WHERE id=78");
  assert.equal((await operator("finish")).retired,true);
  assert.equal(await scalar(db,"SELECT has_function_privilege('service_role','public.hc_private_fixture_operator(text,uuid,uuid,text,text,text,text,uuid,text,boolean,jsonb)','EXECUTE')"),false);
  assert.equal(await scalar(db,"SELECT count(*)::int FROM auth.identities"),0);
  assert.equal(await scalar(db,"SELECT count(*)::int FROM auth.mfa_factors"),0);
  assert.equal(await scalar(db,"SELECT count(*)::int FROM auth.refresh_tokens"),0);
  const uninstall=(await read("uninstall-review-only.sql")).replace(
   /SELECT set_config\('hc_fixture.run', :'run_id', true\) AS ignored \\gset/,
   `SELECT set_config('hc_fixture.run', '${binding.run}', true);`).replace(
   /SELECT set_config\('hc_fixture.revision', :'revision', true\) AS ignored \\gset/,
   `SELECT set_config('hc_fixture.revision', '${binding.revision}', true);`);
  await db.exec(localize(uninstall));
  assert.equal(await scalar(db,"SELECT removed FROM hc_fixture_private.installation"),true);
  assert.equal(await scalar(db,"SELECT signing_key IS NULL FROM hc_fixture_private.installation"),true);
  assert.equal(await scalar(db,"SELECT to_regprocedure('public.hc_private_fixture_begin(uuid,uuid,text)') IS NULL"),true);
  // Exercise preservation, drift rejection and a fresh installation locally.
  let archive=await read("archive-retired-review-only.sql");
  const fingerprintQuery=archive.split("-- CATALOG_FINGERPRINT")[1].split(" ;")[0].replace(" INTO fp"," AS fingerprint").trim();
  await db.exec("SET search_path=public,extensions");
  const fingerprint=await scalar(db,fingerprintQuery);
  assert.match(fingerprint,/^[a-f0-9]{32}$/);
  for(const [variable,value] of [["run_id",binding.run],["fence",binding.fence],
    ["revision",binding.revision],["github_run",binding.githubRun]]) {
   archive=archive.replace(":'"+variable+"'",sqlString(value)).replace(/ AS ignored .gset/g," AS ignored;");
  }
  archive=localize(archive).replace("df42d5a522a41874eff6a4234f8f7880",fingerprint);
  await assert.rejects(db.exec(archive.replace(fingerprint,"0".repeat(32))));
  await db.exec("ROLLBACK");
  await assert.rejects(db.exec(archive.replace(binding.fence,"00000000-0000-4000-8000-999999999999")));
  await db.exec("ROLLBACK");
  await db.exec(archive);
  assert.equal(await scalar(db,"SELECT count(*)::int FROM hc_fixture_archive_v1.slots"),4);
  assert.equal(await scalar(db,"SELECT count(*)::int FROM hc_media_qual_archive_v1.objects"),4);
  await assert.rejects(db.exec("UPDATE hc_fixture_archive_v1.runs SET phase='active'"));
  await assert.rejects(db.exec("TRUNCATE hc_media_qual_archive_v1.objects"));
  await db.exec(localize(await read("permit-review-only.sql")));
  await db.exec(localize(cleanupSql));
  assert.equal(await scalar(db,"SELECT count(*)::int FROM hc_fixture_private.runs"),0);
  assert.equal(await scalar(db,"SELECT count(*)::int FROM hc_media_qual_private.permit"),0);
  assert.equal(await scalar(db,"SELECT count(*)::int FROM hc_media_qual_archive_v1.objects"),4);

 } finally {await db.close();}
});

test("partial fixture rollback refuses unexpected references and preserves unrelated rows",async()=>{
 const db=new PGlite({extensions:{pgcrypto}});
 try {
  await db.exec(baseline);
  await db.exec(localize(await read("permit-review-only.sql")));
  const account=(action,uid=null,role=null,profile=false)=>scalar(db,
   "SELECT hc_fixture_private.account_control($1,$2,$3,$4,$5,$6,$7,$8)",
   [action,binding.run,binding.fence,binding.revision,binding.githubRun,uid,role,profile]);
  await account("reserve");
  for(const [user,role,email] of [[binding.owner,"owner",`hc-private-media-${binding.run}@example.test`],
    [binding.peer,"peer",`hc-private-media-peer-${binding.run}@example.test`]]) {
   await db.query("INSERT INTO auth.users(id,email,raw_app_meta_data,email_confirmed_at,created_at) VALUES($1,$2,$3,now(),now())",[user,email,JSON.stringify({hc_fixture_run:binding.run,hc_fixture_fence:binding.fence,hc_fixture_role:role})]);
   await account("adopt",user,role,true);
  }
  await db.query("INSERT INTO auth.sessions(id,user_id) VALUES($1,$2)",[binding.session,binding.owner]);
  await db.query("SELECT set_config('test.uid',$1,false),set_config('test.jwt',$2,false)",
   [binding.owner,JSON.stringify({role:"authenticated",aal:"aal2",session_id:binding.session})]);
  const sig=await scalar(db,"SELECT hc_fixture_private.prepare($1)",[JSON.stringify(binding)]);
  await scalar(db,"SELECT public.hc_private_fixture_begin($1,$2,$3)",[binding.run,binding.fence,sig]);
  const control=(action,s=null,digest=null)=>scalar(db,
   "SELECT public.hc_private_fixture_control($1,$2,$3,$4,$5,$6,$7)",
   [action,binding.run,binding.fence,s?.slot??null,s?.id??null,s?.version??null,digest]);
  const s=(await control("manifest")).slots[0];
  // Storage's RLS probe inserts a provisional row and rolls its transaction
  // back. It must pass the fence without consuming the durable object slot.
  await db.exec("BEGIN");
  await db.query("INSERT INTO storage.objects(id,bucket_id,name,owner_id,version,metadata) VALUES($1,$2,$3,$4,'probe',NULL)",
   [id(49),s.bucket,s.path,binding.owner]);
  await db.exec("ROLLBACK");
  assert.equal((await control("manifest")).slots[0].state,"pending");
  // A durable row with incomplete metadata must still fail at commit.
  await assert.rejects(db.query("INSERT INTO storage.objects(id,bucket_id,name,owner_id,version,metadata) VALUES($1,$2,$3,$4,'bad',NULL)",
   [id(49),s.bucket,s.path,binding.owner]));
  await assert.rejects(db.query("INSERT INTO storage.objects(id,bucket_id,name,owner_id,version,metadata) VALUES($1,$2,$3,$4,'probe',NULL)",
   [id(49),s.bucket,s.path,binding.peer]));
  // Simulate Storage's elevated scope without retaining the caller's JWT.
  // The trusted writer still requires the exact bound, verified AAL2 session.
  await db.query("INSERT INTO auth.mfa_factors(id,user_id,factor_type) VALUES($1,$2,'totp')",[id(71),binding.owner]);
  await db.query("INSERT INTO auth.mfa_amr_claims(id,session_id) VALUES($1,$2)",[id(74),binding.session]);
  await db.query("UPDATE auth.sessions SET aal='aal2',factor_id=$1 WHERE id=$2",[id(71),binding.session]);
  await db.exec("SELECT set_config('test.uid','',false),set_config('test.jwt','{}',false); SET ROLE postgres");
  const writer=()=>scalar(db,"SELECT hc_fixture_private.storage_writer(r) FROM hc_fixture_private.runs r");
  await db.exec("SELECT set_config('storage.operation','wrong',false)");
  assert.equal(await writer(),false);
  await db.exec("SELECT set_config('storage.operation','storage.object.upload',false)");
  assert.equal(await writer(),true);
  await db.query("UPDATE auth.sessions SET aal='aal1' WHERE id=$1",[binding.session]);
  assert.equal(await writer(),false);
  await db.query("UPDATE auth.sessions SET aal='aal2' WHERE id=$1",[binding.session]);
  await db.query("INSERT INTO storage.objects(id,bucket_id,name,owner_id,version,metadata) VALUES($1,$2,$3,$4,'v1',$5)",
   [id(50),s.bucket,s.path,binding.owner,JSON.stringify({mimetype:"image/jpeg",size:633})]);
  await db.exec("RESET ROLE; SELECT set_config('storage.operation','',false)");
  await db.query("SELECT set_config('test.uid',$1,false),set_config('test.jwt',$2,false)",
   [binding.owner,JSON.stringify({role:"authenticated",aal:"aal2",session_id:binding.session})]);
  const uploaded=(await control("manifest")).slots[0];
  await control("hold");
  await assert.rejects(control("retire"));
  await control("intent",uploaded);
  await db.query("DELETE FROM storage.objects WHERE id=$1",[uploaded.id]);
  await control("absent",uploaded,"independent-storage-absence");
  await db.exec("CREATE TABLE public.unexpected_ref(id uuid REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE)");
  await db.query("INSERT INTO public.unexpected_ref VALUES($1)",[binding.conversation]);
  await assert.rejects(control("retire"));
  assert.equal(await scalar(db,"SELECT count(*)::int FROM public.unexpected_ref"),1);
  await db.exec("DELETE FROM public.unexpected_ref");
  await control("retire");
  assert.equal(await scalar(db,"SELECT count(*)::int FROM auth.users"),2);
  await account("arm-retirement");
  await db.query("DELETE FROM auth.users WHERE id IN ($1,$2)",[binding.owner,binding.peer]);
  await account("finish");
 } finally {await db.close();}
});

test("materialization pins both SQL files and rejects altered bindings",async()=>{
 const {execFile}=await import("node:child_process");
 const {promisify}=await import("node:util");
 const {mkdtemp,writeFile,rm}=await import("node:fs/promises");
 const {tmpdir}=await import("node:os");
 const {join}=await import("node:path");
 const {fileURLToPath}=await import("node:url");
 const run=promisify(execFile), script=fileURLToPath(new URL("materialize.mjs",dir));
 const temp=await mkdtemp(join(tmpdir(),"hc-fixture-materialize-"));
 try {
  const request=join(temp,"request.json"), full=join(temp,"binding.json");
  await writeFile(request,JSON.stringify({run:binding.run,fence:binding.fence,revision:binding.revision,githubRun:binding.githubRun}));
  await writeFile(full,JSON.stringify(binding));
  for(const [mode,file,coordinator] of [["install",null],["uninstall",request],["archive",request],["prepare",full],
    ["reserve",request],["bind-provision",request,"456"],["bind-recovery",request,"457"]]) {
   const {stdout}=await run(process.execPath,[script,mode,...(file?[file]:[]),...(coordinator?[coordinator]:[])],{maxBuffer:1024*1024});
   assert.match(stdout,/COMMIT;\s*$/);
   assert.doesNotMatch(stdout,/\\gset/);
   if(mode==="uninstall") {assert.ok(stdout.includes(binding.run)); assert.ok(stdout.includes(binding.revision));}
  }
  await writeFile(request,JSON.stringify({run:"invalid",fence:binding.fence,revision:binding.revision,githubRun:binding.githubRun}));
  await assert.rejects(run(process.execPath,[script,"uninstall",request]));
 } finally {await rm(temp,{recursive:true,force:true});}
});
test("writer fence precedes permit inspection and TOTP matches the RFC vector",async()=>{
 const sql=await read("permit-review-only.sql");
 for(const name of ["capture_upload","guard_context","guard_auth_delete"]) {
  const body=sql.split("CREATE FUNCTION hc_fixture_private."+name+"(")[1]?.split("END $f$;")[0];
  assert.ok(body, name);
  assert.ok(body.includes("PERFORM hc_fixture_private.lock_writer()"),name);
 }
 assert.match(sql,/pg_advisory_xact_lock_shared\(781240,92\)/);
 assert.match(sql,/pg_advisory_xact_lock\(781240,92\)/);
 const {totp}=await import("../signed-fixture/provision.mjs");
 assert.equal(totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",59000),"287082");
});

test("held cleanup can abort only under a fresh bound recovery and never qualifies",async()=>{
 const db=new PGlite({extensions:{pgcrypto}});
 try {
  await db.exec(baseline);
  await db.exec(localize(await read("permit-review-only.sql")));
  const account=(action,uid=null,role=null,profile=false)=>scalar(db,
   "SELECT hc_fixture_private.account_control($1,$2,$3,$4,$5,$6,$7,$8)",
   [action,binding.run,binding.fence,binding.revision,binding.githubRun,uid,role,profile]);
  const bind=async(id,mode)=>db.query("SELECT hc_fixture_private.bind_coordinator($1,$2,$3,$4,$5,$6)",
   [binding.run,binding.fence,binding.revision,binding.githubRun,id,mode]);
  const operator=(action,coordinator,mode)=>scalar(db,"SELECT public.hc_private_fixture_operator($1,$2,$3,$4,$5,$6,$7)",
   [action,binding.run,binding.fence,binding.revision,binding.githubRun,coordinator,mode]);
  await account("reserve");await bind("456","provision");
  await assert.rejects(operator("start","456","recovery"));
  await operator("start","456","provision");
  for(const [user,role,email] of [[binding.owner,"owner",`hc-private-media-${binding.run}@example.test`],
   [binding.peer,"peer",`hc-private-media-peer-${binding.run}@example.test`]]) {
   await db.query("INSERT INTO auth.users(id,email,raw_app_meta_data,email_confirmed_at,created_at) VALUES($1,$2,$3,now(),now())",
    [user,email,JSON.stringify({hc_fixture_run:binding.run,hc_fixture_fence:binding.fence,hc_fixture_role:role})]);
   await account("adopt",user,role,true);
  }
  await db.query("INSERT INTO auth.sessions(id,user_id) VALUES($1,$2)",[binding.session,binding.owner]);
  await db.query("SELECT set_config('test.uid',$1,false),set_config('test.jwt',$2,false)",
   [binding.owner,JSON.stringify({role:"authenticated",aal:"aal2",session_id:binding.session})]);
  const sig=await scalar(db,"SELECT hc_fixture_private.prepare($1)",[JSON.stringify(binding)]);
  await scalar(db,"SELECT public.hc_private_fixture_begin($1,$2,$3)",[binding.run,binding.fence,sig]);
  const fixture=(action,s=null,digest=null)=>scalar(db,"SELECT public.hc_private_fixture_control($1,$2,$3,$4,$5,$6,$7)",
   [action,binding.run,binding.fence,s?.slot??null,s?.id??null,s?.version??null,digest]);
  const digest="d7b1230106239b464ccf7038d6b5a1142d9caaebbbc6b05db66fae80ee1c96e7";
  for(const s of (await fixture("manifest")).slots) {
   await db.query("INSERT INTO storage.objects(id,bucket_id,name,owner_id,version,metadata) VALUES($1,$2,$3,$4,$5,$6)",
    [id(100+s.slot),s.bucket,s.path,binding.owner,`v${s.slot}`,JSON.stringify({mimetype:"image/jpeg",size:633})]);
   await fixture("record",{...s,id:id(100+s.slot),version:`v${s.slot}`},digest);
  }
  await db.exec(localize(await readFile(new URL("../qualification-review-only.sql",dir),"utf8")));
  await db.query("INSERT INTO hc_media_qual_private.permit(run_id,fence,owner_id,revision,github_run,expires_at,exclusive_confirmed,phase) VALUES($1,$2,$3,$4,$5,now()+interval '15 minutes',true,'prepared')",
   [binding.run,binding.fence,binding.owner,binding.revision,binding.githubRun]);
  await db.query("UPDATE hc_media_qual_private.permit SET phase='ready',drain_evidence=$1",["b".repeat(64)]);
  const cleanup=action=>scalar(db,"SELECT public.hc_private_media_qual_control($1,$2,$3,$4,$5)",
   [action,binding.run,binding.fence,binding.revision,binding.githubRun]);
  await cleanup("consume");
  const first=(await fixture("manifest")).slots[0];
  await scalar(db,"SELECT public.hc_private_media_qual_control('prepare',$1,$2,$3,$4,$5,$6,$7,$8)",
   [binding.run,binding.fence,binding.revision,binding.githubRun,first.bucket,first.path,first.id,first.version]);
  await db.query("DELETE FROM storage.objects WHERE id=$1",[first.id]);
  await scalar(db,"SELECT public.hc_private_media_qual_control('absence',$1,$2,$3,$4,$5,$6,$7,$8)",
   [binding.run,binding.fence,binding.revision,binding.githubRun,first.bucket,first.path,first.id,first.version]);
  assert.equal((await cleanup("close")).retired,false);
  await assert.rejects(fixture("hold"));
  await bind("457","recovery");
  await assert.rejects(operator("start","457","provision"));
  const {execFile}=await import("node:child_process"),{promisify}=await import("node:util");
  const {fileURLToPath}=await import("node:url");
  const {stdout}=await promisify(execFile)(process.execPath,[fileURLToPath(new URL("./prepare-operator-sql.mjs",import.meta.url)),"abort"]);
  const values={run:binding.run,fence:binding.fence,revision:binding.revision,github_run:binding.githubRun,coordinator:"457",drain:"c".repeat(64)};
  const sql=localize(stdout.replace(/SELECT set_config\('hc_abort\.(\w+)', :'[^']+', true\) AS ignored \\gset/g,
   (_,k)=>`SELECT set_config('hc_abort.${k}','${values[k]}',true);`));
  await assert.rejects(db.exec(sql.replace("c".repeat(64),"bad")));
  // An aborted SQL transaction must be cleared before continuing.
  await db.exec("ROLLBACK");
  await db.exec(sql);
  assert.equal(await scalar(db,"SELECT phase FROM hc_media_qual_private.permit"),"aborting");
  await operator("start","457","recovery");
  assert.equal((await operator("cleanup-state","457","recovery")).aborting,true);
  await assert.rejects(operator("qualification","457","recovery"));
  await assert.rejects(operator("abort-finish","457","recovery"));
  await fixture("hold");
  for(const s of (await fixture("manifest")).slots) {
   if(s.slot!==first.slot) {
    await fixture("intent",s);
    await db.query("DELETE FROM storage.objects WHERE id=$1",[s.id]);
   }
   await fixture("absent",s,"independent-storage-absence");
  }
  assert.equal((await operator("abort-finish","457","recovery")).aborted,true);
  assert.equal(await scalar(db,"SELECT phase FROM hc_media_qual_private.permit"),"aborted");
  assert.equal(await scalar(db,"SELECT count(*)::int FROM hc_media_qual_private.objects WHERE state='verified'"),1);
  assert.equal(await cleanup("consume"),null);
  await fixture("retire");
  assert.equal(await scalar(db,"SELECT phase FROM hc_fixture_private.runs"),"retired");
  await account("arm-retirement");
  await db.query("DELETE FROM auth.users WHERE id IN ($1,$2)",[binding.owner,binding.peer]);
  await operator("finish","457","recovery");
 } finally {await db.close();}
});
