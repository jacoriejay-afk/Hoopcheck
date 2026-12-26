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
const policyCatalog=JSON.parse(await readFile(new URL('../supabase/candidates/tests/fixtures/storage-legacy-policy-catalog.json',import.meta.url),'utf8'));
const provider=await readFile(process.env.DM_PROVIDER_FIXTURE_SQL||new URL('../supabase/candidates/dm_provider_fixture_review_only.sql',import.meta.url),'utf8');
const bootstrap=await readFile(process.env.DM_PROVIDER_BOOTSTRAP_SQL||new URL('../supabase/candidates/dm_provider_fixture_oidc_bootstrap_review_only.sql',import.meta.url),'utf8');
const correction=await readFile(new URL('../supabase/candidates/storage_legacy_contact_acl_hold_review_only.sql',import.meta.url),'utf8');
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
 // Reproduce permission-denial on exact unrelated provider bucket before fix.
 await db.exec('BEGIN;');await setupPermit();await signed(owner,sa,'storage.object.upload');assert.equal((await phase('upload_ready')).phase,'upload_ready');
 await assert.rejects(insertFixture(),/permission denied for table player_contact_requests/);
 await db.exec('ROLLBACK; RESET ROLE');
 // SELECT planner also checks both legacy relations regardless bucket filter.
 await signed(owner,sa);await assert.rejects(q("SELECT id FROM storage.objects WHERE bucket_id='profile-avatars'"),/permission denied for table player_contact_(requests|messages)/);
 await db.exec('RESET ROLE');
 console.log('PASS exact 42 original policy deparse digest; reproduced actual cross-bucket planner ACL error on signed fixture INSERT and unrelated SELECT');
 // First run exact correction rollback; then local commit only.
 await db.exec(correction);assert.equal(await digest(),'82de8e35f66e258d1bcd07399af18eb6');
 await db.exec(correction.replace(/ROLLBACK;\s*$/,'COMMIT;'));
 assert.equal(await digest(),'5400ed8683dc13c853d49462caccfe3f');
 assert.equal(await val("select count(*)::int FROM pg_depend d JOIN pg_policy p ON d.classid='pg_policy'::regclass AND d.objid=p.oid AND d.refclassid='pg_class'::regclass WHERE p.polrelid='storage.objects'::regclass AND d.refobjid IN('public.player_contact_requests'::regclass,'public.player_contact_messages'::regclass)"),0);
 // Existing profile-avatar owner access, negative peer and caller freeze.
 await signed(owner,sa);await q("INSERT INTO storage.objects(id,bucket_id,name,owner_id,version) VALUES($1,'profile-avatars',$2,$3,$4)",id(10),avatar,owner,v1);
 assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id='profile-avatars'"),1);
 await signed(peer,sb);assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id='profile-avatars'"),0);
 await signed(owner,sa,'storage.object.get_authenticated',false);assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id='profile-avatars'"),0);
 await signed(owner,sa);await q("DELETE FROM storage.objects WHERE bucket_id='profile-avatars' AND name=$1",avatar);
 // Legacy bucket stays denied even an accepted participant, no table ACL change.
 await assert.rejects(q("INSERT INTO storage.objects(id,bucket_id,name,owner_id,version) VALUES($1,'hoopchat-attachments',$2,$3,$4)",legacyObj,request+'/tiny.png',owner,v1),/row-level security/);
 assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id='hoopchat-attachments'"),0);
 // Disposable historical row simulation only; actual hosted legacy bucket/rows are empty.
 await db.exec('RESET ROLE');
 await q("INSERT INTO storage.objects(id,bucket_id,name,owner_id,version) VALUES($1,'hoopchat-attachments',$2,$3,$4)",legacyObj,request+'/tiny.png',owner,v1);
 await q("INSERT INTO public.player_contact_messages(id,request_id,sender_id,attachment_path,moderation_status) VALUES($1,$2,$3,$4,'approved')",id(12),request,owner,request+'/tiny.png');
 await signed(owner,sa);assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id='hoopchat-attachments'"),0);
 await assert.rejects(q("SELECT * FROM public.player_contact_requests"),/permission denied/);
 await assert.rejects(q("INSERT INTO storage.objects(id,bucket_id,name,owner_id,version) VALUES($1,'hoop-dm-media',$2,$3,$4)",legacyObj,request+'/tiny.png',owner,v1),/row-level security/);
 await db.exec('RESET ROLE');
 console.log('PASS exact rollback/other40+fixture policy pins, legacy/DM held, no table grant, unrelated existing avatar owner positive + peer/freeze denial');
 // Actual fixture new exact local scope positive after correction, no broad grant.
 await setupPermit();await signed(peer,sb,'storage.object.upload');assert.equal(await phase('upload_ready'),null);
 await signed(owner,sa,'storage.object.upload');assert.equal((await phase('upload_ready')).phase,'upload_ready');
 await assert.rejects(q("INSERT INTO storage.objects(id,bucket_id,name,owner_id,version,metadata) VALUES($1,$2,$3,$4,$5,$6)",obj,bucket,path+'x',owner,v1,JSON.stringify({size:69,mimetype:'image/png',eTag:'A'})),/row-level security/);
 await insertFixture();assert.equal((await phase('a_observed')).object.version,v1);
 await signed(peer,sb);assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id=$1",bucket),0);
 await signed(owner,sa);assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id=$1",bucket),1);
 await assert.rejects(insertFixture(),/row-level security/);
 await db.exec('RESET ROLE');await q("select set_config('request.jwt.claims',$1,false)",JSON.stringify({role:'anon'}));await db.exec('SET ROLE anon');assert.equal(await val("SELECT count(*)::int FROM storage.objects WHERE bucket_id=$1",bucket),0);
 await signed(owner,sa,'storage.object.upload');assert.equal((await phase('replace_ready')).phase,'replace_ready');
 await q("UPDATE storage.objects SET version=$1,metadata=$2 WHERE id=$3 RETURNING id",v2,JSON.stringify({size:69,mimetype:'image/png',eTag:'B'}),obj);
 assert.equal((await phase('b_observed')).object.version,v2);
 await signed(owner,sa,'storage.object.delete');assert.equal((await phase('delete_ready')).writers_fenced,true);
 await q("DELETE FROM storage.objects WHERE id=$1 AND version=$2 RETURNING id",obj,v2);
 assert.equal((await phase('absence_observed')).all_versions_absent,true);assert.equal((await phase('finished')).all_versions_absent,true);
 console.log('PASS exact provider fixture signed owner local INSERT/UPDATE/DELETE RETURNING + GET RLS + absence, unrelated path/peer/anon/replay denied under all 42 original policy scopes');
}finally{await db.close()}
