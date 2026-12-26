// Real PostgreSQL planner/RLS with all 42 captured original Storage policy
// expressions, exact real provider fixture candidate and synthetic local data.
// Non-contact helper internals are test stubs; hosted provider auth not tested.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.DM_PGLITE||'@electric-sql/pglite');
const db=new PGlite();
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),owner=id(1),peer=id(2),sa=id(3),sb=id(4),permit=id(5),obj=id(6),v1=id(7),v2=id(11),request=id(8),legacyObj=id(9);
const bucket='hoopcheck-dm-version-proof',path=owner+'/'+permit+'/tiny.png',rev='a'.repeat(40),avatar=owner+'/avatar.png';
const q=async(sql,...args)=>(await db.query(sql,args)).rows;
const val=async(sql,...args)=>Object.values((await q(sql,...args))[0])[0];
const signed=async(who,session,operation='storage.object.get_authenticated',active=true)=>{
 await db.exec('RESET ROLE');await q("select set_config('request.jwt.claims',$1,false),set_config('fixture.operation',$2,false),set_config('fixture.active',$3,false)",JSON.stringify({role:'authenticated',aud:'authenticated',iss:'https://oibsppyngtbfaitlxlvl.supabase.co/auth/v1',aal:'aal2',is_anonymous:false,exp:Math.floor(Date.now()/1000)+3600,sub:who,session_id:session}),operation,active?'yes':'no');await db.exec('SET ROLE authenticated');
};
const phase=p=>val("select public.dm_provider_fixture_advance($1,'123',$2,$3)",permit,rev,p);
const setupPermit=()=>q("INSERT INTO hoopcheck_dm_provider_fixture_private.permit(permit_id,run_id,revision,owner_id,peer_id,owner_session_id,peer_session_id,expires_at) VALUES($1,'123',$2,$3,$4,$5,$6,now()+interval '2 minutes')",permit,rev,owner,peer,sa,sb);
const insertFixture=()=>q("INSERT INTO storage.objects(id,bucket_id,name,owner_id,version,metadata) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",obj,bucket,path,owner,v1,JSON.stringify({size:69,mimetype:'image/png',eTag:'A'}));
const digest=async()=>val("select md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%'");
const policyCatalog=JSON.parse(await readFile(process.env.DM_STORAGE_POLICY_CATALOG||new URL('../supabase/candidates/tests/fixtures/storage-legacy-policy-catalog.json',import.meta.url),'utf8'));
const provider=await readFile(process.env.DM_PROVIDER_FIXTURE_SQL||new URL('../supabase/candidates/dm_provider_fixture_review_only.sql',import.meta.url),'utf8');
const bootstrap=await readFile(process.env.DM_PROVIDER_BOOTSTRAP_SQL||new URL('../supabase/candidates/dm_provider_fixture_oidc_bootstrap_review_only.sql',import.meta.url),'utf8');
const correction=await readFile(process.env.DM_STORAGE_ACL_CORRECTION||new URL('../supabase/candidates/storage_legacy_contact_acl_hold_review_only.sql',import.meta.url),'utf8');
const multirun=await readFile(new URL('../supabase/candidates/dm_provider_fixture_multirun_review_only.sql',import.meta.url),'utf8');
const armTemplate=await readFile(new URL('../docs/operator-arm-fresh-retry-held.sql',import.meta.url),'utf8');
try{
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA hoopcheck_deletion_private; CREATE SCHEMA hoop_dm_private; CREATE SCHEMA hoopcheck_reel_submission_private; CREATE SCHEMA hoopcheck_security; CREATE TABLE hoopcheck_security.owner_accounts(user_id uuid PRIMARY KEY); CREATE TABLE public.admin_roles(user_id uuid PRIMARY KEY);
 CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
 CREATE TABLE hoopcheck_deletion_private.worker_state(lease_until timestamptz);
 CREATE TABLE hoopcheck_deletion_private.worker_config(singleton boolean PRIMARY KEY,worker_enabled boolean); INSERT INTO hoopcheck_deletion_private.worker_config VALUES(true,true);
 CREATE TABLE hoop_dm_private.config(singleton boolean PRIMARY KEY,enabled boolean,media_enabled boolean,media_video_enabled boolean);INSERT INTO hoop_dm_private.config VALUES(true,true,false,false);
 CREATE TABLE hoop_dm_private.machine_config(singleton boolean PRIMARY KEY,enabled boolean);INSERT INTO hoop_dm_private.machine_config VALUES(true,false);
 CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT current_setting('request.jwt.claims',true)::jsonb$$;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub'))::uuid$$;
 CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$SELECT (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'),1)-1]$$;
 CREATE FUNCTION storage.allow_any_operation(text[]) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.operation',true)=ANY($1)$$;
 CREATE FUNCTION public.is_current_user_admin_or_moderator() RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$select false$$;
 CREATE FUNCTION public.is_team_fan_group_member(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$select false$$;
 CREATE FUNCTION public.hoopchat_may_upload_private_group_media(text,text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$select false$$;
 CREATE FUNCTION hoop_dm_private.media_delete_ok(text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$select false$$;
 CREATE FUNCTION hoop_dm_private.media_upload_ok(text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$select false$$;
 CREATE FUNCTION hoop_dm_private.media_read_bound_ok(text,uuid,text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$select false$$;
 CREATE FUNCTION hoopcheck_reel_submission_private.direct_draft_upload_allowed(text) RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$select false$$;
 CREATE FUNCTION hoopcheck_reel_submission_private.fresh_stage_storage_scope(text,text) RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$select false$$;
 CREATE FUNCTION hoopcheck_deletion_private.active_caller_session() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$select current_setting('fixture.active',true)='yes'$$;
 CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_app_meta_data jsonb,email_confirmed_at timestamptz DEFAULT now(),created_at timestamptz DEFAULT now(),banned_until timestamptz,deleted_at timestamptz,role text DEFAULT 'authenticated',aud text DEFAULT 'authenticated',is_anonymous boolean DEFAULT false,confirmed_at timestamptz DEFAULT now());
 CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz,aal text DEFAULT 'aal2');
 INSERT INTO auth.users(id) VALUES('${owner}'),('${peer}');
 INSERT INTO auth.sessions(id,user_id,not_after) VALUES('${sa}','${owner}',now()+interval '1 hour'),('${sb}','${peer}',now()+interval '1 hour');
 CREATE TABLE public.player_contact_requests(id uuid PRIMARY KEY,requester_id uuid,player_id uuid,status text);
 CREATE TABLE public.player_contact_messages(id uuid PRIMARY KEY,request_id uuid,sender_id uuid,attachment_path text,moderation_status text,attachment_mime text,attachment_size_bytes integer,attachment_kind text,attachment_duration_ms integer);
 ALTER TABLE public.player_contact_requests ENABLE ROW LEVEL SECURITY;
 ALTER TABLE public.player_contact_messages ENABLE ROW LEVEL SECURITY;
 REVOKE ALL ON public.player_contact_requests,public.player_contact_messages FROM PUBLIC,anon,authenticated,service_role;
 CREATE POLICY build25_dm_attachment_hold_insert ON public.player_contact_messages AS RESTRICTIVE FOR INSERT TO anon,authenticated WITH CHECK(attachment_path IS NULL AND attachment_mime IS NULL AND attachment_size_bytes IS NULL AND attachment_kind IS NULL AND attachment_duration_ms IS NULL AND moderation_status='approved');
 CREATE POLICY build25_dm_attachment_hold_update ON public.player_contact_messages AS RESTRICTIVE FOR UPDATE TO anon,authenticated USING(attachment_path IS NULL) WITH CHECK(attachment_path IS NULL AND attachment_mime IS NULL AND attachment_size_bytes IS NULL AND attachment_kind IS NULL AND attachment_duration_ms IS NULL AND moderation_status='approved');
 INSERT INTO public.player_contact_requests VALUES('${request}','${owner}','${peer}','accepted');
 CREATE TABLE storage.buckets(id text PRIMARY KEY,public boolean,versioning_status text,file_size_limit bigint,allowed_mime_types text[]);
 CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text,owner_id text,version text,archived_at timestamptz,is_delete_marker boolean NOT NULL DEFAULT false,is_versioned boolean NOT NULL DEFAULT false,metadata jsonb,UNIQUE(bucket_id,name));
 ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
 GRANT USAGE ON SCHEMA storage TO anon,authenticated;
 GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO anon,authenticated;
 INSERT INTO storage.buckets VALUES('${bucket}',false,'DISABLED',69,ARRAY['image/png']),('hoopchat-attachments',false,'DISABLED',NULL,NULL),('hoop-dm-media',false,'DISABLED',NULL,NULL),('profile-avatars',false,'DISABLED',NULL,NULL);
 `);
 for(const p of policyCatalog){
  const roles=p.roles.slice(1,-1).split(',').join(',');
  await db.exec(`CREATE POLICY "${p.policyname.replaceAll('"','""')}" ON storage.objects AS ${p.permissive} FOR ${p.cmd} TO ${roles}${p.qual?' USING ('+p.qual+')':''}${p.with_check?' WITH CHECK ('+p.with_check+')':''};`);
 }
 assert.equal(await digest(),'82de8e35f66e258d1bcd07399af18eb6');
 await db.exec(provider.replace(/ROLLBACK;\s*$/,'COMMIT;'));
 await db.exec(bootstrap.replace(/ROLLBACK;\s*$/,'COMMIT;'));
 // Offline synthetic setup of terminal first run via actual coordinator.
 const old='aed307a3-5e97-4c89-baa4-13a103807e24',oldRun='51979857441',oldRev='d84dd9fc34ab489c7674fdb198447a5af4d67443',proof='b'.repeat(64);
 const next=id(21),nextRun='777',nextRev='c'.repeat(40),nextProof='d'.repeat(64);
 const a1=id(31),a2=id(32),s1=id(33),s2=id(34),n1=id(41),n2=id(42),ns1=id(43),ns2=id(44);
 const digestProof=p=>val("select encode(sha256(convert_to($1,'UTF8')),'hex')",p);
 const service=()=>db.exec('RESET ROLE; SET ROLE service_role;');
 const admin=()=>db.exec('RESET ROLE');
 const step=(p,run,rev,proof,action,slot=null,user=null,sess=null,peerSess=null,exp=null)=>val("select public.dm_provider_fixture_bootstrap_step($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",p,run,rev,proof,action,slot,user,sess,peerSess,exp);
 const arm=async(p,run,rev,proof)=>q("INSERT INTO hoopcheck_dm_provider_fixture_private.bootstrap(permit_id,run_id,revision,proof_sha256,expires_at) VALUES($1,$2,$3,$4,now()+interval '10 minutes')",p,run,rev,await digestProof(proof));
 async function actor(p,slot,user,sess){
  await admin();await q("INSERT INTO auth.users(id,email,raw_app_meta_data) VALUES($1,$2,$3)",user,'dm-provider-'+p+'-'+slot+'@example.invalid',JSON.stringify({dm_provider_fixture_permit:p,dm_provider_fixture_slot:slot}));
 }
 async function provision(p,run,rev,proof,u1,u2,ss1,ss2){
  await service();assert.equal((await step(p,run,rev,proof,'claim')).phase,'claimed');
  for(const [slot,u,s] of [['uploader',u1,ss1],['peer',u2,ss2]]){
   assert.equal((await step(p,run,rev,proof,'reserve',slot)).phase,slot+'_reserved');
   await actor(p,slot,u,s);await service();assert.equal((await step(p,run,rev,proof,'bind',slot,u)).phase,slot+'_bound');
  }
  await admin();await q("INSERT INTO auth.sessions(id,user_id,not_after) VALUES($1,$2,now()+interval '1 hour'),($3,$4,now()+interval '1 hour')",ss1,u1,ss2,u2);
  await service();assert.equal((await step(p,run,rev,proof,'activate',null,null,ss1,ss2,Math.floor(Date.now()/1000)+3600)).phase,'active');
 }
 await admin();await arm(old,oldRun,oldRev,proof);await provision(old,oldRun,oldRev,proof,a1,a2,s1,s2);
 assert.equal((await step(old,oldRun,oldRev,proof,'stop')).phase,'stopped');
 await admin();await q("DELETE FROM auth.sessions WHERE user_id IN($1,$2)",a1,a2);
 await db.exec(correction.replace(/ROLLBACK;\s*$/,'COMMIT;'));
 const receipts=async()=>q("SELECT encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex') AS b,encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex') AS p FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id) WHERE b.permit_id=$1",old);
 await db.exec("SET timezone='UTC'");const [prior]=await receipts();
 assert.equal(await val("SELECT count(*)::int FROM auth.users WHERE raw_app_meta_data->>'dm_provider_fixture_permit'=$1",old),2);
 // Exact live receipt guard rejects this intentionally different local receipt.
 await assert.rejects(db.exec(multirun),/prior sealed fixture or ACL/);await db.exec('ROLLBACK;');
 const local=multirun.replaceAll('eb2ff3b31731782c0cd4997383f8849f02cefa4a0bf0dda86edbb4b6dbfed504',prior.b).replaceAll('662c114ad14adbc193a103854701a06a8a11f15bd91e373168866e8df0505f87',prior.p);
 await db.exec(local);assert.deepEqual(await receipts(),[prior]);assert.equal(await val("select count(*)::int from pg_constraint where conrelid='hoopcheck_dm_provider_fixture_private.permit'::regclass and contype='p' and pg_get_constraintdef(oid)='PRIMARY KEY (singleton)'"),1);
 await db.exec(local.replace(/ROLLBACK;\s*$/,'COMMIT;'));assert.deepEqual(await receipts(),[prior]);
 await assert.rejects(q("UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='closed' WHERE permit_id=$1",old),/sealed prior bootstrap/);
 await assert.rejects(q("UPDATE hoopcheck_dm_provider_fixture_private.permit SET phase='prepared' WHERE permit_id=$1",old),/sealed prior provider/);
 await assert.rejects(q("DELETE FROM hoopcheck_dm_provider_fixture_private.permit WHERE permit_id=$1",old));
 await assert.rejects(db.exec("TRUNCATE hoopcheck_dm_provider_fixture_private.bootstrap"));
 console.log('PASS old terminal receipt seal, wrong preimage fails, true rollback, prior row bytes unchanged, no reset/delete/truncate');
 const fresh=armTemplate.replace("current_database()<>'postgres'","current_database()<>'template1'").replaceAll('eb2ff3b31731782c0cd4997383f8849f02cefa4a0bf0dda86edbb4b6dbfed504',prior.b).replaceAll('662c114ad14adbc193a103854701a06a8a11f15bd91e373168866e8df0505f87',prior.p).replaceAll('__PERMIT__',next).replaceAll('__RUN__',nextRun).replaceAll('__REVISION__',nextRev).replaceAll('__DIGEST__',await digestProof(nextProof));
 await db.exec(fresh);assert.deepEqual(await receipts(),[prior]);
 await assert.rejects(arm(id(99),'888',nextRev,nextProof),/duplicate key/);
 await service();assert.equal(await step(old,oldRun,oldRev,proof,'claim'),null);
 await provision(next,nextRun,nextRev,nextProof,n1,n2,ns1,ns2);
 await admin();assert.equal(await val('SELECT count(*)::int FROM hoopcheck_dm_provider_fixture_private.permit'),2);
 assert.equal(await val('SELECT count(*)::int FROM hoopcheck_dm_provider_fixture_private.bootstrap'),2);
 await assert.rejects(q("INSERT INTO hoopcheck_dm_provider_fixture_private.permit(permit_id,run_id,revision,owner_id,peer_id,owner_session_id,peer_session_id,expires_at) VALUES($1,'888',$2,$3,$4,$5,$6,now()+interval '2 minutes')",id(99),nextRev,n1,n2,ns1,ns2),/duplicate key/);
 const phase2=p=>val("select public.dm_provider_fixture_advance($1,$2,$3,$4)",next,nextRun,nextRev,p);
 const newPath=n1+'/'+next+'/tiny.png',newObj=id(51),newV1=id(52),newV2=id(53);
 await signed(a1,s1,'storage.object.upload');assert.equal(await phase2('upload_ready'),null);
 await signed(n1,ns1,'storage.object.upload');assert.equal((await phase2('upload_ready')).phase,'upload_ready');
 await assert.rejects(q("INSERT INTO storage.objects(id,bucket_id,name,owner_id,version,metadata) VALUES($1,$2,$3,$4,$5,$6)",newObj,bucket,a1+'/'+old+'/tiny.png',n1,newV1,JSON.stringify({size:69,mimetype:'image/png',eTag:'A'})));
 await q("INSERT INTO storage.objects(id,bucket_id,name,owner_id,version,metadata) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",newObj,bucket,newPath,n1,newV1,JSON.stringify({size:69,mimetype:'image/png',eTag:'A'}));assert.equal((await phase2('a_observed')).object.version,newV1);
 await signed(n2,ns2);assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id=$1",bucket),0);
 await signed(n1,ns1,'storage.object.upload');assert.equal((await phase2('replace_ready')).phase,'replace_ready');
 await q("UPDATE storage.objects SET version=$1,metadata=$2 WHERE id=$3 RETURNING id",newV2,JSON.stringify({size:69,mimetype:'image/png',eTag:'B'}),newObj);assert.equal((await phase2('b_observed')).object.version,newV2);
 await signed(n1,ns1,'storage.object.delete');assert.equal((await phase2('delete_ready')).writers_fenced,true);
 await q("DELETE FROM storage.objects WHERE id=$1 AND version=$2 RETURNING id",newObj,newV2);assert.equal((await phase2('absence_observed')).all_versions_absent,true);assert.equal((await phase2('finished')).phase,'finished');
 await service();assert.equal((await step(next,nextRun,nextRev,nextProof,'stop')).phase,'stopped');await admin();await q("DELETE FROM auth.sessions WHERE user_id IN($1,$2)",n1,n2);
 await service();assert.equal((await step(next,nextRun,nextRev,nextProof,'close')).phase,'closed');await admin();
 assert.deepEqual(await receipts(),[prior]);
 assert.equal(await val("SELECT count(*)::int FROM auth.users WHERE raw_app_meta_data->>'dm_provider_fixture_permit'=$1",old),2);
 assert.equal(await val("SELECT count(*)::int FROM auth.users WHERE raw_app_meta_data->>'dm_provider_fixture_permit'=$1",next),2);
 assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id=$1",bucket),0);
 assert.equal(await digest(),'5400ed8683dc13c853d49462caccfe3f');
 console.log('PASS one concurrent active bootstrap/permit only, old replay/actor denied, new exact fixture A→B→delete→absence and closed state, old receipts/identities unchanged');
}finally{await db.close()}
