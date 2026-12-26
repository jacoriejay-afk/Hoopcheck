// Disposable Postgres via PGlite. Set DM_PGLITE to an installed package entry,
// or run where @electric-sql/pglite is installed. Never points at production.
// Exact canonical DM base + immutable-v2. Provider signature and operation
// context are simulated in embedded PostgreSQL only; no signed/hosted proof.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.DM_PGLITE || '@electric-sql/pglite');
const db = new PGlite();
const A='00000000-0000-4000-8000-000000000001';
const B='00000000-0000-4000-8000-000000000002';
const C='00000000-0000-4000-8000-000000000003';
let seq=0; const mid=()=>'10000000-0000-4000-8000-'+String(++seq).padStart(12,'0');
let aseq=0; const aid=()=>'20000000-0000-4000-8000-'+String(++aseq).padStart(12,'0');
const query = async (sql,...args)=>(await db.query(sql,args)).rows;
const value = async (sql,...args)=>Object.values((await query(sql,...args))[0])[0];
const actor = id=>query("select set_config('dm.uid',$1,false)",id);
const denied = (fn,code='42501')=>assert.rejects(fn,{code});
const SHA='a'.repeat(64);
try {
await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema auth; create schema hoopcheck_security; create schema hoopcheck_deletion_private;
 create schema storage; create schema realtime;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('dm.uid',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('dm.fixture.jwt',true),'')::jsonb,jsonb_build_object('role',coalesce(current_setting('dm.jwt_role',true),'')))$$;
 create function public.confirm_active_account_session() returns boolean language sql stable as $$select coalesce(current_setting('dm.session',true),'')='yes'$$;
 create function hoopcheck_security.mfa_satisfied() returns boolean language sql stable as $$select coalesce(current_setting('dm.mfa',true),'')='yes'$$;
 create function public.is_current_user_admin_or_moderator() returns boolean language sql stable as $$select false$$;
 grant usage on schema auth,hoopcheck_security to authenticated;
 create table auth.users(id uuid primary key,role text default 'authenticated', is_anonymous boolean default false, banned_until timestamptz, created_at timestamptz default now());
 create table auth.sessions(id uuid primary key,user_id uuid references auth.users,not_after timestamptz);
 create table hoopcheck_deletion_private.frozen_accounts(owner_id uuid primary key);
 create table public.profiles(id uuid primary key references auth.users on delete cascade, account_type text, display_name text, username text, avatar_url text, avatar_moderation_status text default 'approved', profile_visibility text default 'public', moderation_status text default 'normal', is_adult boolean default true, player_verified boolean default false, coach_verified boolean default false, identity_verification_status text default 'not_started', current_team text, selected_team_id uuid, last_seen_at timestamptz);
 create table public.follow_relationships(follower_id uuid references auth.users, target_type text, target_id uuid);
 create table public.user_blocks(blocker_id uuid references auth.users,blocked_id uuid references auth.users,primary key(blocker_id,blocked_id));
 alter table public.user_blocks enable row level security;
 grant insert,delete,select on public.user_blocks to authenticated;
 create policy blocks_own on public.user_blocks for all to authenticated using (blocker_id=auth.uid()) with check(blocker_id=auth.uid());
 create table public.player_contact_requests(id uuid primary key,requester_id uuid,player_id uuid,status text,responded_at timestamptz);
 create table public.profile_reports(id uuid primary key default gen_random_uuid(),profile_id uuid not null references public.profiles(id) on delete cascade,reporter_id uuid not null references public.profiles(id) on delete cascade,reason text check (char_length(reason) <= 500),status text);
 create table storage.buckets(id text primary key, name text, public boolean not null default false, file_size_limit bigint, allowed_mime_types text[], versioning_status text NOT NULL DEFAULT 'DISABLED');
 create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb, owner_id text, version text, archived_at timestamptz, is_delete_marker boolean NOT NULL DEFAULT false, is_versioned boolean NOT NULL DEFAULT false);
 create function storage.allow_any_operation(text[]) returns boolean language sql stable as $$select coalesce(current_setting('dm.fixture.operation',true)=ANY($1),false)$$;
 alter table storage.objects enable row level security;
 grant usage on schema storage to authenticated, anon;
 grant select,insert,delete on storage.objects to authenticated;
 create table realtime.messages(id bigint generated always as identity, topic text, extension text, payload jsonb);
 grant usage on schema realtime to authenticated;
 grant select,insert on realtime.messages to authenticated;
 create publication supabase_realtime;
 insert into auth.users(id) values ('${A}'),('${B}'),('${C}');
 insert into public.profiles(id,account_type,display_name,username) values
 ('${A}','player','Pro Hooper','prohooper'),
 ('${B}','player','Second Pro','secondpro'),
 ('${C}','fan','Fan Three','fanthree');
 select set_config('dm.session','yes',false),set_config('dm.mfa','yes',false);
`);
for (const f of ['20261219090000_dm1_basic_direct_messages.sql','20261219090100_dm1_account_privacy.sql','20261219090200_dm1_report_retention.sql','20261220090000_dm_hoopchat_requests_privacy.sql','20261220090100_dm_hoopchat_message_actions.sql','20261223120000_dm_media_transport.sql'])
 await db.exec(await readFile(new URL('../../migrations/'+f,import.meta.url),'utf8'));
console.log('PASS exact base DM migrations loaded');
await db.exec('ALTER FUNCTION hoop_dm_private.assert_message_content() SECURITY DEFINER');
// Rehearse with the actual already-installed #1798 hold first.
await db.exec('update hoop_dm_private.config set enabled=true,media_enabled=true,media_video_enabled=true; update hoop_dm_private.machine_config set enabled=true');
const hold=await readFile(new URL('../dm_media_emergency_storage_hold_review_only.sql',import.meta.url),'utf8');
await db.exec(hold);
const policy=await readFile(new URL('../dm_media_immutable_access_review_only.sql',import.meta.url),'utf8');
await db.exec(policy.replace(/COMMIT;/,'ROLLBACK;'));
assert.equal(await value("select count(*)::int from information_schema.columns where table_schema='hoop_dm_private' and table_name='machine_scans' and column_name='source_id'"),0);
await db.exec(policy);
// This fixture tests actual base immutable-v2 and fallback scope/epoch. The
// separate HTTPS capability helper is a narrow local stand-in with pinned
// identifiers/state/expiry, NOT a true stub; the other source fixture proves
// the real broker integration. No managed provider read or auth occurs.
const cap="00000000-0000-4000-8000-000000000090";
await db.exec('update hoop_dm_private.config set media_enabled=false,media_video_enabled=false; update hoop_dm_private.machine_config set enabled=false');
await db.exec(`
 CREATE TABLE hoop_dm_private.machine_https_backend_config(singleton boolean primary key,enabled boolean not null);
 INSERT INTO hoop_dm_private.machine_https_backend_config VALUES(true,false);
 CREATE TABLE hoop_dm_private.machine_https_backend_capabilities(permit_id uuid primary key,attachment_id uuid NOT NULL,scan_id uuid NOT NULL,state text NOT NULL,fence uuid,expires_at timestamptz NOT NULL);
 CREATE FUNCTION hoop_dm_private.machine_https_backend_current(p_cap uuid,p_att uuid,p_scan uuid) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $f$
 BEGIN
 IF to_regclass('hoop_dm_private.machine_https_config') IS NOT NULL THEN
  IF NOT EXISTS(SELECT FROM hoop_dm_private.machine_https_config WHERE singleton AND NOT enabled) THEN RETURN false; END IF;
 END IF;
 IF to_regclass('hoop_dm_private.machine_https_capabilities') IS NOT NULL THEN
  IF EXISTS(SELECT FROM hoop_dm_private.machine_https_capabilities WHERE state IN('issued','claimed','confirmed','finalizing')) THEN RETURN false; END IF;
 END IF;
 IF to_regclass('hoop_dm_private.immutable_storage_reader_config') IS NOT NULL THEN
  IF NOT EXISTS(SELECT FROM hoop_dm_private.immutable_storage_reader_config WHERE singleton AND NOT enabled) THEN RETURN false; END IF;
 END IF;
 IF to_regclass('hoopcheck_dm_reader_hook_private.issuer_config') IS NOT NULL THEN
  IF NOT EXISTS(SELECT FROM hoopcheck_dm_reader_hook_private.issuer_config WHERE singleton AND NOT enabled) THEN RETURN false; END IF;
 END IF;
 RETURN EXISTS(SELECT FROM hoop_dm_private.machine_https_backend_capabilities WHERE permit_id=p_cap AND attachment_id=p_att AND scan_id=p_scan AND state IN('claimed','confirmed','finalizing') AND expires_at>clock_timestamp())
 AND EXISTS(SELECT FROM hoop_dm_private.machine_https_backend_config WHERE singleton AND enabled );
 END $f$;
 REVOKE ALL ON FUNCTION hoop_dm_private.machine_https_backend_current(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
`);
const optional=process.env.DM_BACKEND_OPTIONAL_LANES_FIXTURE==='1';
if(optional) await db.exec(`
 CREATE TABLE hoop_dm_private.machine_https_config(singleton boolean primary key,enabled boolean not null);
 INSERT INTO hoop_dm_private.machine_https_config VALUES(true,false);
 CREATE TABLE hoop_dm_private.machine_https_capabilities(id uuid primary key,state text not null);
 CREATE TABLE hoop_dm_private.immutable_storage_reader_config(singleton boolean primary key,enabled boolean not null);
 INSERT INTO hoop_dm_private.immutable_storage_reader_config VALUES(true,false);
 CREATE SCHEMA hoopcheck_dm_reader_hook_private;
 CREATE TABLE hoopcheck_dm_reader_hook_private.issuer_config(singleton boolean primary key,enabled boolean not null);
 INSERT INTO hoopcheck_dm_reader_hook_private.issuer_config VALUES(true,false);
`);
const candidate=await readFile(new URL('../dm_machine_backend_version_read_review_only.sql',import.meta.url),'utf8');
assert.match(candidate,/ROLLBACK;\s*$/);
await db.exec(candidate); // actual true rollback
assert.equal(await value("select to_regclass('hoop_dm_private.machine_backend_read_config') is null"),true);
assert.equal(await value("select count(*)::int from pg_trigger where tgname='dm_backend_read_epoch_row'"),0);
await db.exec(candidate.replace(/ROLLBACK;\s*$/,'COMMIT;')); // disposable-only
assert.equal(await value("select not enabled and synthetic_attachment_id is null from hoop_dm_private.machine_backend_read_config"),true);
assert.equal(await value("select generation::text from hoop_dm_private.machine_backend_read_epoch"),'0');
assert.equal(await value("select count(*)::int from hoop_dm_private.machine_backend_read_permits"),0);
assert.equal(await value("select to_regclass('hoop_dm_private.immutable_storage_reader_config') is null and to_regnamespace('hoopcheck_dm_reader_hook_private') is null"),!optional);
assert.equal(await value("select count(*)::int from pg_policies where schemaname='storage' and tablename='objects' and policyname='hoop_dm_media_emergency_hold' and permissive='RESTRICTIVE' and cmd='ALL'"),1);
console.log("PASS true rollback, dark, no custom reader/issuer dependency, emergency hold intact");
const CID="00000000-0000-4000-8000-000000000020",attid="00000000-0000-4000-8000-000000000030",oid="00000000-0000-4000-8000-000000000040";
const path=CID+"/"+A+"/"+attid+"/tiny.png",sourceSize=69,sha="2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20";
const m=mid();
await query("insert into hoop_dm_private.conversations(id,participant_a_id,participant_b_id,started_by,status,request_accepted_at,last_message_at) values($1,$2,$3,$2,'accepted',now(),now())",CID,A,B);
await query("insert into hoop_dm_private.messages(id,conversation_id,sender_id,body,created_at) values($1,$2,$3,'fixture',now())",m,CID,A);
await query("insert into hoop_dm_private.message_attachments(id,message_id,conversation_id,sender_id,kind,storage_path,size_bytes) values($1,$2,$3,$4,'photo',$5,$6)",attid,m,CID,A,path,sourceSize);
await query("insert into storage.objects(id,bucket_id,name,owner_id,version,metadata) values($1,'hoop-dm-media',$2,$3,'v1',$4::jsonb)",oid,path,A,JSON.stringify({size:sourceSize,mimetype:'image/png',eTag:'"fixture"'}));
assert.equal(await value("select generation::text from hoop_dm_private.machine_backend_read_epoch"),'0'); // no global writes before pin
const pin="update hoop_dm_private.machine_backend_read_config set provider_version_proof_sha256=$1,synthetic_owner_id=$2,synthetic_peer_id=$3,synthetic_conversation_id=$4,synthetic_attachment_id=$5,synthetic_path=$6,synthetic_object_id=$7,synthetic_object_version='v1',synthetic_size_bytes=$8,synthetic_sha256=$9";
await denied(()=>query(pin,'a'.repeat(64),A,B,CID,attid,path,oid,sourceSize,'b'.repeat(64)),'23514');
await denied(()=>query(pin,'a'.repeat(64),A,B,CID,attid,path,oid,70,sha),'23514');
await query(pin,'a'.repeat(64),A,B,CID,attid,path,oid,sourceSize,sha);
await db.exec("update hoop_dm_private.config set media_enabled=true; update hoop_dm_private.machine_config set enabled=true");
await db.exec("set role hoopcheck_dm_immutable_moderator");
const claim=await value("select hoop_dm_private.claim_dm_media_scan_v2($1)",attid);
await db.exec("reset role");assert.equal(claim.state,'claimed');
await query("insert into hoop_dm_private.machine_https_backend_capabilities(permit_id,attachment_id,scan_id,state,expires_at) values($1,$2,$3,'claimed',clock_timestamp()+interval '20 seconds')",cap,attid,claim.scan_id);
const begin=()=>value("select hoop_dm_private.begin_machine_backend_read($1,$2,$3)",cap,attid,claim.scan_id);
const complete=(p,patch={})=>value("select hoop_dm_private.complete_machine_backend_read($1,$2,$3,$4,$5)",p.permit_id,patch.fence??p.fence,patch.epoch??p.epoch,patch.sha??sha,patch.size??sourceSize);
const proof=()=>value("select hoop_dm_private.read_machine_backend_proof($1,$2,$3)",cap,attid,claim.scan_id);
const retire=()=>value("select hoop_dm_private.retire_machine_backend_read($1,$2,$3)",cap,attid,claim.scan_id);
const epoch=()=>value("select generation::text from hoop_dm_private.machine_backend_read_epoch");
assert.equal(await begin(),null); // fallback gate dark despite DM fixture claim
await query("update hoop_dm_private.machine_backend_read_config set enabled=true");
await query("update hoop_dm_private.machine_https_backend_config set enabled=true");
assert.equal(await value("select hoop_dm_private.begin_machine_backend_read($1,$2,$3)",cap,attid,"00000000-0000-4000-8000-000000000099"),null);
const locked=await begin();assert.equal(locked.permit_state,'reserved');assert.equal(locked.sha256,null);assert.equal(locked.expected_sha256,sha);assert.equal(locked.owner_id,A);assert.equal(locked.peer_id,B);assert.equal(locked.path,path);assert.equal(locked.version,'v1');assert.equal(locked.epoch,await epoch());assert.equal(locked.size,sourceSize);assert.equal(locked.expires,locked.permit_expires_at);assert.equal(locked.expires,Number(await value("select floor(extract(epoch FROM expires_at)*1000)::bigint::text from hoop_dm_private.machine_https_backend_capabilities")));assert.equal(await begin(),null);assert.equal(await proof(),null);
assert.equal(await complete(locked,{fence:"00000000-0000-4000-8000-000000000099"}),null);
assert.equal(await value("select retired_at is null and confirmed_at is null from hoop_dm_private.machine_backend_read_permits"),true);
await denied(()=>query("update hoop_dm_private.machine_backend_read_config set synthetic_owner_id=$1",C),'P0001');
await denied(()=>query("update hoop_dm_private.machine_backend_read_epoch set generation=0"),'P0001');
console.log("PASS exact backend capability/claim, one-use scope/fence, monotonic config/epoch and no digest before confirmation");
const relevantCases=[
 () => db.exec("update hoop_dm_private.config set media_enabled=false; update hoop_dm_private.config set media_enabled=true"),
 () => db.exec("update hoop_dm_private.machine_config set enabled=false; update hoop_dm_private.machine_config set enabled=true"),
 () => db.exec("update hoop_dm_private.machine_backend_read_config set enabled=false; update hoop_dm_private.machine_backend_read_config set enabled=true"),
 () => db.exec("update hoop_dm_private.machine_https_backend_config set enabled=false; update hoop_dm_private.machine_https_backend_config set enabled=true"),
 async()=>{await query("update hoop_dm_private.machine_https_backend_capabilities set state='held' where permit_id=$1",cap);await query("update hoop_dm_private.machine_https_backend_capabilities set state='claimed' where permit_id=$1",cap)},
 async()=>{await query("insert into public.user_blocks(blocker_id,blocked_id) values($1,$2)",A,B);await query("delete from public.user_blocks where blocker_id=$1 and blocked_id=$2",A,B)},
 async()=>{await query("insert into hoopcheck_deletion_private.frozen_accounts(owner_id) values($1)",B);await query("delete from hoopcheck_deletion_private.frozen_accounts where owner_id=$1",B)},
 async()=>{await query("update public.profiles set moderation_status='suspended' where id=$1",B);await query("update public.profiles set moderation_status='normal' where id=$1",B)},
 async()=>{await query("update auth.users set banned_until=now()+interval '10 minutes' where id=$1",A);await query("update auth.users set banned_until=null where id=$1",A)},
 async()=>{const old=await value("select last_message_at::text from hoop_dm_private.conversations where id=$1",CID);await query("update hoop_dm_private.conversations set last_message_at=clock_timestamp() where id=$1",CID);await query("update hoop_dm_private.conversations set last_message_at=$2::timestamptz where id=$1",CID,old)},
 async()=>{await query("update hoop_dm_private.message_attachments set size_bytes=70 where id=$1",attid);await query("update hoop_dm_private.message_attachments set size_bytes=69 where id=$1",attid)},
 async()=>{const old=await value("select expires_at::text from hoop_dm_private.machine_scans where attachment_id=$1",attid);await query("update hoop_dm_private.machine_scans set expires_at=expires_at+interval '1 second' where attachment_id=$1",attid);await query("update hoop_dm_private.machine_scans set expires_at=$2::timestamptz where attachment_id=$1",attid,old)},
 async()=>{await query("update storage.objects set version='replacement' where id=$1",oid);await query("update storage.objects set version='v1' where id=$1",oid)},
 async()=>{await query("update storage.objects set owner_id=$2 where id=$1",oid,C);await query("update storage.objects set owner_id=$2 where id=$1",oid,A)},
 () => db.exec("update storage.buckets set public=true where id='hoop-dm-media';update storage.buckets set public=false where id='hoop-dm-media'")
];
if(optional) relevantCases.push(
 () => db.exec("update hoop_dm_private.machine_https_config set enabled=true;update hoop_dm_private.machine_https_config set enabled=false"),
 () => db.exec("update hoop_dm_private.immutable_storage_reader_config set enabled=true;update hoop_dm_private.immutable_storage_reader_config set enabled=false"),
 () => db.exec("update hoopcheck_dm_reader_hook_private.issuer_config set enabled=true;update hoopcheck_dm_reader_hook_private.issuer_config set enabled=false"),
 async()=>{await query("insert into hoop_dm_private.machine_https_capabilities values($1,'issued')",cap);await query("delete from hoop_dm_private.machine_https_capabilities where id=$1",cap)}
);
for(const mutate of relevantCases){
 await db.exec("BEGIN");
 try{
  await mutate();
  assert.notEqual(await epoch(),locked.epoch);
  // Snapshot restored before confirmation, but a monotonic epoch cannot be restored.
  assert.ok(await value("select hoop_dm_private.machine_backend_read_snapshot($1,$2,$3) is not null",cap,attid,claim.scan_id));
  assert.equal(await complete(locked),null);
  assert.equal(await value("select retired_at is not null and confirmed_at is null and sha256 is null from hoop_dm_private.machine_backend_read_permits"),true);
  assert.equal(await complete(locked),null);
 }finally{await db.exec("ROLLBACK")}
 assert.equal(await epoch(),locked.epoch);
}
console.log("PASS "+relevantCases.length+" restored ABA mutations incl own/alternate gates as present, privacy/block/freeze, auth/profile, conversation/scan and physical Storage epoch burn even if final snapshot matches");
await db.exec("BEGIN");
try{
 await query("update public.profiles set moderation_status='suspended' where id=$1",C);
 await query("insert into storage.buckets(id,name) values('unrelated','unrelated')");
 await query("insert into storage.objects(bucket_id,name,owner_id,version,metadata) values('unrelated','other.png',$1,'foreign','{}')",C);
 assert.equal(await epoch(),locked.epoch);
 const result=await complete(locked);assert.equal(result.sha256,sha);assert.equal(result.permit_state,'confirmed');
 assert.deepEqual(await proof(),result);
 assert.equal(await complete(locked),null);assert.equal(await retire(),false);assert.equal(await begin(),null);
 // Valid consumed proof still requires active scope and epoch before finish.
 await query("update storage.objects set version='replacement' where id=$1",oid);
 await query("update storage.objects set version='v1' where id=$1",oid);
 assert.equal(await proof(),null);
}finally{await db.exec("ROLLBACK")}
for(const patch of [{epoch:"999"},{sha:"bad"},{sha:"b".repeat(64)},{size:sourceSize+1}]){
 await db.exec("BEGIN");try{assert.equal(await complete(locked,patch),null);assert.equal(await value("select retired_at is not null from hoop_dm_private.machine_backend_read_permits"),true)}finally{await db.exec("ROLLBACK")}
}
await db.exec("BEGIN");try{assert.equal(await retire(),true);assert.equal(await complete(locked),null);assert.equal(await begin(),null)}finally{await db.exec("ROLLBACK")}
const done=await complete(locked);assert.equal(done.permit_state,'confirmed');assert.equal(done.sha256,sha);assert.equal(done.epoch,locked.epoch);assert.deepEqual(await proof(),done);
await query("update hoop_dm_private.machine_https_backend_capabilities set state='confirmed' where permit_id=$1",cap);assert.equal(await epoch(),locked.epoch);assert.deepEqual(await proof(),done);
await query("update hoop_dm_private.machine_https_backend_capabilities set state='finalizing',fence=gen_random_uuid() where permit_id=$1",cap);assert.equal(await epoch(),locked.epoch);assert.deepEqual(await proof(),done);
for(const r of ['anon','authenticated','service_role','hoopcheck_dm_immutable_moderator']){
 for(const sig of ['begin_machine_backend_read(uuid,uuid,uuid)','complete_machine_backend_read(uuid,uuid,text,text,integer)','read_machine_backend_proof(uuid,uuid,uuid)','retire_machine_backend_read(uuid,uuid,uuid)','bump_machine_backend_read_epoch()']){
  assert.equal(await value("select has_function_privilege($1,$2,'EXECUTE')",r,"hoop_dm_private."+sig),false);
 }
 assert.equal(await value("select has_table_privilege($1,'hoop_dm_private.machine_backend_read_permits','SELECT')",r),false);
}
console.log("PASS unrelated events preserved, exact server digest receipt atomic, confirmed proof later epoch drift denied, bad size/hash/epoch and explicit retirement terminal, private ACL");
} finally { await db.close(); }
