// Real PostgreSQL planner/RLS with all 42 captured original Storage policy
// expressions, exact real provider fixture candidate and synthetic local data.
// Non-contact helper internals are test stubs; hosted provider auth not tested.
import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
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
 const next='cfc91b14-cb10-4d52-9e04-a159bd78928b',nextRun='777',nextRev='c'.repeat(40),nextProof='d'.repeat(64);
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

 // Second prior run stops with no catalog object, mirroring hosted failure.
 await service();assert.equal((await step(next,nextRun,nextRev,nextProof,'stop')).phase,'stopped');
 await admin();await q("DELETE FROM auth.sessions WHERE user_id IN($1,$2)",n1,n2);
 const secondReceipts=async()=>q("SELECT encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex') AS b,encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex') AS p FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id) WHERE b.permit_id=$1",next);
 const [second]=await secondReceipts();
 const candidate=await readFile(new URL('../supabase/candidates/dm_provider_write_once_review_only.sql',import.meta.url),'utf8');
 await assert.rejects(db.exec(candidate),/fixture baseline drift/);await db.exec('ROLLBACK');
 const localWrite=candidate.replaceAll('eb2ff3b31731782c0cd4997383f8849f02cefa4a0bf0dda86edbb4b6dbfed504',prior.b).replaceAll('662c114ad14adbc193a103854701a06a8a11f15bd91e373168866e8df0505f87',prior.p).replaceAll('88121b53753973409fd9c402ab742c61fce94670342088934403ec2ff509ffd0',second.b).replaceAll('6151166812d90f7590cdbfc9887b9e7aa0b7a6d115a8740bd0c896d98ff3f8b9',second.p);
 await db.exec(localWrite);assert.equal(await val("SELECT to_regclass('hoopcheck_dm_provider_fixture_private.write_once') IS NULL"),true);
 await db.exec(localWrite.replace(/ROLLBACK;\s*$/,'COMMIT;'));
 assert.deepEqual(await receipts(),[prior]);assert.deepEqual(await secondReceipts(),[second]);assert.equal(await digest(),'5400ed8683dc13c853d49462caccfe3f');
 await assert.rejects(q("UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='closed' WHERE permit_id=$1",next),/sealed second/);
 const third='24f85076-fa78-4682-b58a-decf86beff2b',thirdRun='999',thirdRev='e'.repeat(40),thirdProof='f'.repeat(64),t1=id(62),t2=id(63),ts1=id(64),ts2=id(65),tObject='107a8c42-8608-4657-b0e2-b4bf9f50ba86',tVersion='f3f6df3c-2fd9-418e-aca5-96f79f326f45',tPath='9'.repeat(64)+'/tiny.png';
 const arm3=await readFile(new URL('../docs/operator-arm-write-once-held.sql',import.meta.url),'utf8');
 const fixturePNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4z8AAAAMBAQD3A0FDAAAAAElFTkSuQmCC','base64');
 const exactETag='"'+createHash('md5').update(fixturePNG).digest('hex')+'"';fixturePNG.fill(0);
 const localArm3=arm3.replace("current_database()<>'postgres'","current_database()<>'template1'").replaceAll('eb2ff3b31731782c0cd4997383f8849f02cefa4a0bf0dda86edbb4b6dbfed504',prior.b).replaceAll('662c114ad14adbc193a103854701a06a8a11f15bd91e373168866e8df0505f87',prior.p).replaceAll('88121b53753973409fd9c402ab742c61fce94670342088934403ec2ff509ffd0',second.b).replaceAll('6151166812d90f7590cdbfc9887b9e7aa0b7a6d115a8740bd0c896d98ff3f8b9',second.p).replaceAll('__PERMIT__',third).replaceAll('__RUN__',thirdRun).replaceAll('__REVISION__',thirdRev).replaceAll('__DIGEST__',await digestProof(thirdProof));
 await db.exec(localArm3);await provision(third,thirdRun,thirdRev,thirdProof,t1,t2,ts1,ts2);
 const pathDigest=await digestProof(tPath);
 const wo=(action,obj=null,ver=null,h=null,proof=thirdProof,allocation=null)=>val("SELECT public.dm_provider_write_once_step($1,$2,$3,$4,$5,$6,$7,$8,$9)",third,thirdRun,thirdRev,proof,action,obj,ver,h,allocation);
 const ins=(name=tPath,own=t1,meta={size:69,mimetype:'image/png',eTag:exactETag})=>q("INSERT INTO storage.objects(id,bucket_id,name,owner_id,version,metadata) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",tObject,bucket,name,own,tVersion,JSON.stringify(meta));
 await signed(t1,ts1,'storage.object.upload');await assert.rejects(wo('begin'));
 await service();assert.equal(await wo('begin',null,null,null,'0'.repeat(64)),null);assert.equal((await wo('begin',null,null,null,thirdProof,tPath)).state,'uploading');assert.equal(await wo('begin',null,null,null,thirdProof,tPath),null);
 await signed(t1,ts1,'storage.object.upload');await assert.rejects(ins(third+'/tiny.png'));await assert.rejects(ins('8'.repeat(64)+'/tiny.png'));
 await signed(t1,ts1,'storage.object.sign_upload_url');await assert.rejects(ins());await signed(t1,ts1,'storage.object.upload');
 await assert.rejects(ins(tPath+'x'));await assert.rejects(ins(tPath,t2));await signed(t2,ts2,'storage.object.upload');await assert.rejects(ins());
 await admin();await db.exec('BEGIN');await signed(t1,ts1,'storage.object.upload');await ins(tPath,t1,{mimetype:'image/png',contentLength:69});await db.exec('ROLLBACK');await admin();
 assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id=$1",bucket),0);
 // Offline only: simulate actual provider committed metadata; new candidate has
 // no trigger demanding final caller role or metadata during the probe.
 await signed(t1,ts1,'storage.object.upload');await ins();
 await assert.rejects(ins());assert.equal((await q("UPDATE storage.objects SET version='v2' WHERE id=$1 RETURNING id",tObject)).length,0);
 await signed(t1,ts1,'storage.object.delete');assert.equal((await q("DELETE FROM storage.objects WHERE id=$1 RETURNING id",tObject)).length,0);
 await admin();await db.exec("INSERT INTO hoopcheck_deletion_private.worker_state VALUES(now()+interval '1 minute')");
 await service();assert.equal(await wo('fence',tObject),null);await admin();await db.exec("DELETE FROM hoopcheck_deletion_private.worker_state");
 await service();assert.equal(await wo('fence',id(99)),null);const fenced=await wo('fence',tObject);assert.equal(fenced.state,'fenced');assert.equal(fenced.object.version,tVersion);assert.equal(fenced.writers_fenced,true);
 await signed(t1,ts1,'storage.object.upload');await assert.rejects(ins());await service();
 assert.equal(await wo('verify',tObject,tVersion,'0'.repeat(64)),null);
 await admin();await q("UPDATE storage.objects SET metadata=$1 WHERE id=$2",JSON.stringify({size:69,mimetype:'image/png',eTag:'B'}),tObject);
 await service();assert.equal(await wo('verify',tObject,tVersion,'2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20'),null);
 await admin();await q("UPDATE storage.objects SET metadata=$1 WHERE id=$2",JSON.stringify({size:69,mimetype:'image/png',eTag:exactETag}),tObject);await service();
 assert.equal(await wo('verify',tObject,id(99),'2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20'),null);
 assert.equal((await wo('verify',tObject,tVersion,'2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20')).state,'verified');
 await signed(t2,ts2,'storage.object.get_authenticated');assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id=$1",bucket),0);
 await signed(t1,ts1,'storage.object.list');assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id=$1",bucket),0);
 await signed(t1,ts1,'storage.object.get_authenticated');assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id=$1",bucket),0);

 // Simulate the actual third terminal outcome: upload+known digest verified,
 // negative peer response failed; no deletion attempted. Local rows only.
 await service();assert.equal((await wo('hold')).state,'held');assert.equal((await step(third,thirdRun,thirdRev,thirdProof,'stop')).phase,'stopped');
 await admin();await q("DELETE FROM auth.sessions WHERE user_id IN($1,$2)",t1,t2);
 const thirdReceipts=async()=>q("SELECT encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex') AS b,encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex') AS p,encode(sha256(convert_to(to_jsonb(w)::text,'UTF8')),'hex') AS w FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id) JOIN hoopcheck_dm_provider_fixture_private.write_once w USING(permit_id) WHERE b.permit_id=$1",third);
 const [thirdReceipt]=await thirdReceipts();
 const recovery=await readFile(new URL('../supabase/candidates/dm_provider_held_recovery_review_only.sql',import.meta.url),'utf8');
 await assert.rejects(db.exec(recovery),/exact held recovery baseline/);await db.exec('ROLLBACK');
 const localRecovery=recovery.replaceAll('eb2ff3b31731782c0cd4997383f8849f02cefa4a0bf0dda86edbb4b6dbfed504',prior.b).replaceAll('662c114ad14adbc193a103854701a06a8a11f15bd91e373168866e8df0505f87',prior.p).replaceAll('88121b53753973409fd9c402ab742c61fce94670342088934403ec2ff509ffd0',second.b).replaceAll('6151166812d90f7590cdbfc9887b9e7aa0b7a6d115a8740bd0c896d98ff3f8b9',second.p).replaceAll('2be652ba241e173c1b6344d0cd085d0d351eb99cfe3931c640e5e5e12271d86e',thirdReceipt.b).replaceAll('d5e5dffc2edfec8b194e2195c0a524324793ec8e1614d3ac30a633ab671bf7d2',thirdReceipt.p).replaceAll('550977cf97f8a432ee911d873fbeb472d959f9139f9660366d9cc308c3915d58',thirdReceipt.w);
 await db.exec(localRecovery);assert.equal(await val("SELECT to_regclass('hoopcheck_dm_provider_fixture_private.held_recovery') IS NULL"),true);
 await db.exec(localRecovery.replace(/ROLLBACK;\s*$/,'COMMIT;'));assert.equal(await val("SELECT hoopcheck_dm_provider_fixture_private.recovery_original_exact(true)"),true);
 assert.equal(await val("SELECT count(*)::int FROM hoopcheck_dm_provider_fixture_private.held_recovery"),0);
 assert.deepEqual(await thirdReceipts(),[thirdReceipt]);
 const recoveryID=id(81),recoveryRun='1001',recoveryRev='2'.repeat(40),recoveryProof='3'.repeat(64);
 const armRec=await readFile(new URL('../docs/operator-arm-held-recovery-held.sql',import.meta.url),'utf8');
 const helperLocal=await val("SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_dm_provider_fixture_private.recovery_original_exact(boolean)'::regprocedure");
 const localArmRec=armRec.replace("current_database()<>'postgres'","current_database()<>'template1'").replaceAll('0bb584f8c379492baaab3efeca21fd9c',helperLocal).replaceAll('__RECOVERY__',recoveryID).replaceAll('__RUN__',recoveryRun).replaceAll('__REVISION__',recoveryRev).replaceAll('__DIGEST__',await digestProof(recoveryProof));
 await db.exec(localArmRec);
 const rec=(action,proof=recoveryProof,run=recoveryRun)=>val("SELECT public.dm_provider_held_recovery_step($1,$2,$3,$4,$5)",recoveryID,run,recoveryRev,proof,action);
 await signed(t1,ts1,'storage.object.upload');await assert.rejects(rec('claim'));
 await service();assert.equal(await rec('claim','0'.repeat(64)),null);assert.equal(await rec('claim',recoveryProof,'777'),null);assert.equal(await rec('beginDelete'),null);
 const scope=await rec('claim');assert.equal(scope.phase,'claimed');assert.equal(scope.path,tPath);assert.equal(scope.object_id,tObject);assert.equal(await rec('claim'),null);
 // A recovery marked held is irrevocable. Model this in a local savepoint and
 // roll back the test transaction only; no live retry or state reset exists.
 await admin();await db.exec('BEGIN');await service();assert.equal((await rec('hold')).phase,'held');assert.equal(await rec('beginDelete'),null);await db.exec('ROLLBACK');await admin();
 await db.exec("INSERT INTO hoopcheck_deletion_private.worker_state VALUES(now()+interval '1 minute')");await service();assert.equal(await rec('beginDelete'),null);
 await admin();await db.exec("DELETE FROM hoopcheck_deletion_private.worker_state");await q("UPDATE storage.objects SET metadata=$1 WHERE id=$2",JSON.stringify({size:69,mimetype:'image/png',eTag:'wrong'}),tObject);await service();assert.equal(await rec('beginDelete'),null);
 await admin();await q("UPDATE storage.objects SET metadata=$1 WHERE id=$2",JSON.stringify({size:69,mimetype:'image/png',eTag:exactETag}),tObject);await service();
 assert.equal((await rec('beginDelete')).phase,'delete_started');assert.equal(await rec('beginDelete'),null);assert.equal(await rec('finish'),null);
 // Simulated exact provider removal in disconnected SQL, never live catalog DML.
 await admin();await q("DELETE FROM storage.objects WHERE bucket_id=$1 AND id=$2 AND version=$3",bucket,tObject,tVersion);await service();
 const done=await rec('finish');assert.equal(done.phase,'finished');assert.equal(done.catalog_absent,true);assert.equal(Object.hasOwn(done,'path'),false);
 assert.equal(await rec('finish'),null);assert.equal(await rec('beginDelete'),null);assert.equal(await rec('hold'),null);await admin();
 await assert.rejects(db.exec("DELETE FROM hoopcheck_dm_provider_fixture_private.held_recovery"));await assert.rejects(db.exec("TRUNCATE hoopcheck_dm_provider_fixture_private.held_recovery"));
 assert.deepEqual(await thirdReceipts(),[thirdReceipt]);assert.deepEqual(await receipts(),[prior]);assert.deepEqual(await secondReceipts(),[second]);
 assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id=$1",bucket),0);
 assert.equal(await val("SELECT count(*)::int FROM hoopcheck_dm_provider_fixture_private.write_once"),1);
 assert.equal(await val("SELECT count(*)::int FROM hoopcheck_dm_provider_fixture_private.permit"),3);
 assert.equal(await val("SELECT count(*)::int FROM hoopcheck_dm_provider_fixture_private.bootstrap"),3);
 console.log('PASS exact held recovery rollback/arm, role/proof/state/drift/D5 negative, one reserved DELETE, independent catalog absence, no new actors/permits/allocations; all original receipts unchanged');
}finally{await db.close()}
