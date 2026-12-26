// Disposable Postgres via PGlite. Set DM_PGLITE to an installed package entry,
// or run where @electric-sql/pglite is installed. Never points at production.
// DM media transport (20261223120000): attachments, private bucket policies,
// machine moderation, signed-delivery access RPC, cleanup, typing, presence.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {DM_IMMUTABLE_LOGIN_CHECK_SQL} from '../../../lib/hoopchat/private-dm-machine-worker.mjs';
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
 create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('role',coalesce(current_setting('dm.jwt_role',true),''))$$;
 create function public.confirm_active_account_session() returns boolean language sql stable as $$select coalesce(current_setting('dm.session',true),'')='yes'$$;
 create function hoopcheck_security.mfa_satisfied() returns boolean language sql stable as $$select coalesce(current_setting('dm.mfa',true),'')='yes'$$;
 create function public.is_current_user_admin_or_moderator() returns boolean language sql stable as $$select false$$;
 grant usage on schema auth,hoopcheck_security to authenticated;
 create table auth.users(id uuid primary key,role text default 'authenticated', is_anonymous boolean default false, banned_until timestamptz, created_at timestamptz default now());
 create table hoopcheck_deletion_private.frozen_accounts(owner_id uuid primary key);
 create table public.profiles(id uuid primary key references auth.users on delete cascade, account_type text, display_name text, username text, avatar_url text, avatar_moderation_status text default 'approved', profile_visibility text default 'public', moderation_status text default 'normal', is_adult boolean default true, player_verified boolean default false, coach_verified boolean default false, identity_verification_status text default 'not_started', current_team text, selected_team_id uuid, last_seen_at timestamptz);
 create table public.follow_relationships(follower_id uuid references auth.users, target_type text, target_id uuid);
 create table public.user_blocks(blocker_id uuid references auth.users,blocked_id uuid references auth.users,primary key(blocker_id,blocked_id));
 alter table public.user_blocks enable row level security;
 grant insert,delete,select on public.user_blocks to authenticated;
 create policy blocks_own on public.user_blocks for all to authenticated using (blocker_id=auth.uid()) with check(blocker_id=auth.uid());
 create table public.player_contact_requests(id uuid primary key,requester_id uuid,player_id uuid,status text,responded_at timestamptz);
 create table public.profile_reports(id uuid primary key default gen_random_uuid(),profile_id uuid not null references public.profiles(id) on delete cascade,reporter_id uuid not null references public.profiles(id) on delete cascade,reason text check (char_length(reason) <= 500),status text);
 create table storage.buckets(id text primary key, name text, public boolean not null default false, file_size_limit bigint, allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb, owner_id text, version text, archived_at timestamptz, is_delete_marker boolean NOT NULL DEFAULT false, is_versioned boolean NOT NULL DEFAULT false);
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
assert.equal(await value("select media_enabled from hoop_dm_private.config where singleton"),false);
assert.equal(await value("select count(*)::int from pg_policies where policyname='hoop_dm_media_emergency_hold' and permissive='RESTRICTIVE'"),1);
// Disposable fixture only — no hosted role creation/password. Prove role and
// grants with real PostgreSQL 17 session semantics, not a mocked role row.
await db.exec(`CREATE ROLE hoopcheck_dm_immutable_scan_login LOGIN NOINHERIT;
 CREATE ROLE dm_extra_fixture NOLOGIN;
 GRANT hoopcheck_dm_immutable_moderator TO hoopcheck_dm_immutable_scan_login WITH INHERIT FALSE, SET TRUE, ADMIN FALSE;`);
// PGlite exposes one embedded session; SET SESSION AUTHORIZATION permanently
// changes its internal session identity even on rollback. Exercise the exact
// privilege predicate with the fixture's effective login via SET LOCAL ROLE.
// Mock transport separately checks real session_user/effective identity echoes.
const loginCheck=async()=>(await query(DM_IMMUTABLE_LOGIN_CHECK_SQL.replace(/\bsession_user\b/g,'current_user')))[0];
const expectedLogin={login_role:'hoopcheck_dm_immutable_scan_login',effective_role:'hoopcheck_dm_immutable_scan_login',
 limited_login:true,exact_membership:true,no_direct_rpc:true,no_direct_rows:true,no_extra_application_access:false,exact_executor_rpcs:true};
const asLogin=async fn=>{
 await db.exec('BEGIN; SET LOCAL ROLE hoopcheck_dm_immutable_scan_login');
 try{await fn();}finally{await db.exec('ROLLBACK');}
};
const deniedInTransaction=async fn=>{
 await db.exec('SAVEPOINT check_denial');
 await denied(fn);
 await db.exec('ROLLBACK TO SAVEPOINT check_denial; RELEASE SAVEPOINT check_denial');
};
await asLogin(async()=>{
 assert.deepEqual(await loginCheck(),expectedLogin);
 await deniedInTransaction(()=>query("select * from storage.objects"));
 await deniedInTransaction(()=>value("select hoop_dm_private.claim_dm_media_scan_v2($1)",aid()));
 await db.exec('SET LOCAL ROLE hoopcheck_dm_immutable_moderator');
 await deniedInTransaction(()=>query("select * from hoop_dm_private.message_attachments"));
 await deniedInTransaction(()=>query("select * from storage.objects"));
 await deniedInTransaction(()=>value("select hoop_dm_private.claim_dm_media_scan($1)",aid()));
});
await db.exec('GRANT dm_extra_fixture TO hoopcheck_dm_immutable_scan_login WITH INHERIT FALSE, SET TRUE, ADMIN FALSE');
await asLogin(async()=>assert.equal((await loginCheck()).exact_membership,false));
await db.exec('REVOKE dm_extra_fixture FROM hoopcheck_dm_immutable_scan_login; GRANT SELECT(id) ON storage.objects TO hoopcheck_dm_immutable_scan_login;');
await asLogin(async()=>assert.equal((await loginCheck()).no_direct_rows,false));
await db.exec('REVOKE SELECT(id) ON storage.objects FROM hoopcheck_dm_immutable_scan_login; GRANT MAINTAIN ON storage.objects TO hoopcheck_dm_immutable_scan_login;');
await asLogin(async()=>assert.equal((await loginCheck()).no_direct_rows,false));
await db.exec('REVOKE MAINTAIN ON storage.objects FROM hoopcheck_dm_immutable_scan_login; GRANT EXECUTE ON FUNCTION hoop_dm_private.claim_dm_media_scan(uuid) TO hoopcheck_dm_immutable_moderator;');
await asLogin(async()=>assert.equal((await loginCheck()).exact_executor_rpcs,false));
await db.exec('REVOKE EXECUTE ON FUNCTION hoop_dm_private.claim_dm_media_scan(uuid) FROM hoopcheck_dm_immutable_moderator');
await asLogin(async()=>assert.deepEqual(await loginCheck(),expectedLogin));
console.log('PASS isolated custom LOGIN/SET-only role and DM-specific grants; broader PUBLIC privileges remain held.');
// The baseline fixture intentionally keeps PUBLIC app helpers, matching a
// real hosted overgrant. Broader callable/data/CREATE privileges must hold the
// runtime even when the legacy DM-specific predicates pass. In this isolated
// transaction only, with no provider and no hosted database, narrow the public
// namespace and prove the global guard independently, then restore everything.
await db.exec(`BEGIN;
 REVOKE USAGE ON SCHEMA public FROM PUBLIC;
 CREATE SCHEMA dm_egress_guard_fixture;
 CREATE FUNCTION dm_egress_guard_fixture.unrelated_rpc() RETURNS bool LANGUAGE sql SECURITY DEFINER AS $$select true$$;
 CREATE TABLE dm_egress_guard_fixture.queue(id int);
 CREATE SEQUENCE dm_egress_guard_fixture.counter;
 SET LOCAL ROLE hoopcheck_dm_immutable_scan_login;`);
try{
 assert.equal((await loginCheck()).no_extra_application_access,true);
 await db.exec('RESET ROLE; GRANT USAGE ON SCHEMA dm_egress_guard_fixture TO PUBLIC; SET LOCAL ROLE hoopcheck_dm_immutable_scan_login');
 const extraRpc=await loginCheck();
 assert.equal(extraRpc.no_extra_application_access,false);
 assert.equal(extraRpc.exact_executor_rpcs,true);
 assert.equal(extraRpc.no_direct_rows,true);
 await db.exec('RESET ROLE; REVOKE EXECUTE ON FUNCTION dm_egress_guard_fixture.unrelated_rpc() FROM PUBLIC; GRANT SELECT(id) ON dm_egress_guard_fixture.queue TO hoopcheck_dm_immutable_scan_login; SET LOCAL ROLE hoopcheck_dm_immutable_scan_login');
 assert.equal((await loginCheck()).no_extra_application_access,false);
 await db.exec('RESET ROLE; REVOKE SELECT(id) ON dm_egress_guard_fixture.queue FROM hoopcheck_dm_immutable_scan_login; GRANT USAGE ON SEQUENCE dm_egress_guard_fixture.counter TO hoopcheck_dm_immutable_moderator; SET LOCAL ROLE hoopcheck_dm_immutable_scan_login');
 assert.equal((await loginCheck()).no_extra_application_access,false);
 await db.exec('RESET ROLE; REVOKE USAGE ON SEQUENCE dm_egress_guard_fixture.counter FROM hoopcheck_dm_immutable_moderator; GRANT CREATE ON SCHEMA dm_egress_guard_fixture TO hoopcheck_dm_immutable_moderator; SET LOCAL ROLE hoopcheck_dm_immutable_scan_login');
 assert.equal((await loginCheck()).no_extra_application_access,false);
 await db.exec('RESET ROLE; REVOKE CREATE ON SCHEMA dm_egress_guard_fixture FROM hoopcheck_dm_immutable_moderator; SET LOCAL ROLE hoopcheck_dm_immutable_scan_login');
 assert.equal((await loginCheck()).no_extra_application_access,true);

 // PostgreSQL 17 MAINTAIN permits consequential relation maintenance/locks
 // without granting any of the older row/table privileges. Check both roles.
 for(const granted of ['hoopcheck_dm_immutable_scan_login','hoopcheck_dm_immutable_moderator']){
  await db.exec('RESET ROLE; GRANT MAINTAIN ON dm_egress_guard_fixture.queue TO '+granted+'; SET LOCAL ROLE hoopcheck_dm_immutable_scan_login');
  const maintain=await loginCheck();
  assert.equal(await value("select has_table_privilege($1,'dm_egress_guard_fixture.queue','MAINTAIN')",granted),true);
  assert.equal(maintain.no_direct_rows,true);
  assert.equal(maintain.exact_executor_rpcs,true);
  assert.equal(maintain.no_extra_application_access,false);
  await db.exec('RESET ROLE; REVOKE MAINTAIN ON dm_egress_guard_fixture.queue FROM '+granted+'; SET LOCAL ROLE hoopcheck_dm_immutable_scan_login');
  assert.equal((await loginCheck()).no_extra_application_access,true);
 }
}finally{await db.exec('ROLLBACK');}
await asLogin(async()=>assert.deepEqual(await loginCheck(),expectedLogin));
console.log('PASS exact all-application-schema guard refuses PUBLIC routines/column/sequence/CREATE and PG17 MAINTAIN; rollback preserved fixture ACLs.');


// Disposable fixture only: simulate future explicitly approved release of the hold
// so corrected positive and negative media boundaries are exercised independently.
// This statement is never in the candidate; do not execute against hosted DB.
await db.exec('DROP POLICY hoop_dm_media_emergency_hold ON storage.objects;');


const CID='30000000-0000-4000-8000-000000000001';
await query("insert into hoop_dm_private.conversations(id,participant_a_id,participant_b_id,started_by,status,request_accepted_at,last_message_at) values ($1,$2,$3,$2,'accepted',now(),now())",CID,A,B);
await db.exec('update hoop_dm_private.config set enabled=true,media_enabled=true,media_video_enabled=true,send_burst=1000,send_hour=10000;update hoop_dm_private.machine_config set enabled=true');
const attid=aid(),m=mid(),path=`${CID}/${A}/${attid}/photo.jpg`,rendition=`${CID}/${A}/${attid}/rendition.jpg`;
const obj=async (name,owner=A,version='v1',size=42)=>query("insert into storage.objects(bucket_id,name,metadata,owner_id,version) values('hoop-dm-media',$1,jsonb_build_object('size',$4::bigint,'mimetype','image/jpeg'),$2,$3)",name,owner,version,size);
await db.exec('set role authenticated');await actor(A);
await denied(()=>obj(path,B));await obj(path);await obj(rendition,A,'v2',24);
await db.exec('reset role');
await query("insert into hoop_dm_private.messages(id,conversation_id,sender_id,body,created_at) values($1,$2,$3,'caption',now())",m,CID,A);
await query("insert into hoop_dm_private.message_attachments(id,message_id,conversation_id,sender_id,kind,storage_path,rendition_path,size_bytes) values($1,$2,$3,$4,'photo',$5,$6,42)",attid,m,CID,A,path,rendition);
await db.exec('set role hoopcheck_dm_machine_moderator');
await denied(()=>value('select hoop_dm_private.claim_dm_media_scan($1)',attid));
await denied(()=>value('select hoop_dm_private.claim_dm_media_scan_v2($1)',attid));
await denied(()=>value('select hoop_dm_private.finish_dm_media_scan($1,$2,$3,$4)',attid,aid(),SHA,'clean'));
await denied(()=>value('select hoop_dm_private.finish_dm_media_scan_v2($1,$2,$3,$4,$5)',attid,aid(),SHA,'clean','immutable-dm-v2'));
await db.exec('reset role');
await db.exec('set role hoopcheck_dm_immutable_moderator');
const claim=await value('select hoop_dm_private.claim_dm_media_scan_v2($1)',attid);
assert.equal(claim.state,'claimed');assert.equal(claim.owner_id,A);assert.equal(claim.source_version,'v1');assert.equal(claim.rendition_version,'v2');assert.ok(claim.source_id&&claim.rendition_id);
assert.equal(claim.evidence_contract,'immutable-dm-v2');
assert.equal((await value('select hoop_dm_private.claim_dm_media_scan_v2($1)',attid)).state,'held');
assert.equal(await value('select hoop_dm_private.finish_dm_media_scan_v2($1,$2,$3,$4,$5)',attid,claim.scan_id,SHA,'clean','legacy'),false);
await db.exec('reset role');
await query('update storage.objects set version=\'v3\' where name=$1',rendition);
await db.exec('set role hoopcheck_dm_immutable_moderator');
assert.equal(await value('select hoop_dm_private.finish_dm_media_scan_v2($1,$2,$3,$4,$5)',attid,claim.scan_id,SHA,'clean','immutable-dm-v2'),false);
await db.exec('reset role');
await query('update storage.objects set version=\'v2\' where name=$1',rendition);
await db.exec('set role hoopcheck_dm_immutable_moderator');
assert.equal(await value('select hoop_dm_private.finish_dm_media_scan_v2($1,$2,$3,$4,$5)',attid,claim.scan_id,SHA,'clean','immutable-dm-v2'),true);
assert.equal(await value('select hoop_dm_private.finish_dm_media_scan_v2($1,$2,$3,$4,$5)',attid,claim.scan_id,SHA,'clean','immutable-dm-v2'),false);
await db.exec('reset role');
await db.exec('set role authenticated');await actor(B);
assert.equal((await query('select * from public.hoop_dm_media_access($1)',attid)).length,1);
assert.equal((await query("select * from storage.objects where bucket_id='hoop-dm-media'")).length,2);
await query("select set_config('dm.mfa','no',false)");
await denied(()=>query('select * from public.hoop_dm_media_access($1)',attid));
assert.equal((await query("select * from storage.objects where bucket_id='hoop-dm-media'")).length,0);
await query("select set_config('dm.mfa','yes',false),set_config('dm.session','no',false)");
await denied(()=>query('select * from public.hoop_dm_media_access($1)',attid));assert.equal((await query("select * from storage.objects where bucket_id='hoop-dm-media'")).length,0);
await query("select set_config('dm.session','yes',false)");
await actor(C);await denied(()=>query('select * from public.hoop_dm_media_access($1)',attid));assert.equal((await query("select * from storage.objects where bucket_id='hoop-dm-media'")).length,0);
await actor(A);assert.equal((await query("delete from storage.objects where name=$1 returning id",path)).length,0);
await denied(()=>obj(path));
await db.exec('reset role');
await query("insert into public.user_blocks(blocker_id,blocked_id) values($1,$2)",A,B);
await db.exec('set role authenticated');await actor(B);await denied(()=>query('select * from public.hoop_dm_media_access($1)',attid));assert.equal((await query("select * from storage.objects where bucket_id='hoop-dm-media'")).length,0);
await db.exec('reset role');await query("delete from public.user_blocks where blocker_id=$1 and blocked_id=$2",A,B);
await query('insert into hoopcheck_deletion_private.frozen_accounts values($1)',A);
await db.exec('set role authenticated');await actor(B);await denied(()=>query('select * from public.hoop_dm_media_access($1)',attid));assert.equal((await query("select * from storage.objects where bucket_id='hoop-dm-media'")).length,0);
await db.exec('reset role');await query('delete from hoopcheck_deletion_private.frozen_accounts where owner_id=$1',A);
await query("update storage.objects set version='replacement' where name=$1",path);
await db.exec('set role authenticated');await actor(B);await denied(()=>query('select * from public.hoop_dm_media_access($1)',attid));assert.equal((await query("select * from storage.objects where bucket_id='hoop-dm-media'")).length,0);
await db.exec('reset role');await query("update storage.objects set version='v1' where name=$1",path);
await query('update hoop_dm_private.config set media_enabled=false');
await db.exec('set role authenticated');await actor(B);await denied(()=>query('select * from public.hoop_dm_media_access($1)',attid));assert.equal((await query("select * from storage.objects where bucket_id='hoop-dm-media'")).length,0);
await actor(A);await denied(()=>obj(`${CID}/${A}/${aid()}/new.jpg`));
const textId=mid();await value('select public.hoop_dm_send($1,$2,$3,null)',CID,textId,'text still works');
await db.exec('reset role');
assert.equal(await value('select enabled from hoop_dm_private.config'),true);
console.log('PASS immutable owner/source/rendition metadata binding, replacement denied, exact clean access, replay denied, nonparticipant, MFA, expired session, block/frozen, media-off denial, DM master preserved.');
}finally{await db.close();}
