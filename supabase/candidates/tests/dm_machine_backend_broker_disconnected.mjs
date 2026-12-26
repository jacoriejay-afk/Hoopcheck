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
 create role anon; create role authenticated; create role service_role; create role supabase_auth_admin; create role supabase_storage_admin; create role authenticator;
 create schema auth; create schema hoopcheck_security; create schema hoopcheck_deletion_private;
 create schema storage; create schema realtime;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('dm.uid',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('dm.fixture.jwt',true),'')::jsonb,jsonb_build_object('role',coalesce(current_setting('dm.jwt_role',true),'')))$$;
 create function public.confirm_active_account_session() returns boolean language sql stable as $$select coalesce(current_setting('dm.session',true),'')='yes'$$;
 create function hoopcheck_security.mfa_satisfied() returns boolean language sql stable as $$select coalesce(current_setting('dm.mfa',true),'')='yes'$$;
 create function public.is_current_user_admin_or_moderator() returns boolean language sql stable as $$select false$$;
 grant usage on schema auth,hoopcheck_security to authenticated;
 create table auth.users(id uuid primary key,role text default 'authenticated', is_anonymous boolean default false, banned_until timestamptz, created_at timestamptz default now(), email_confirmed_at timestamptz, raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}');
 create table auth.sessions(id uuid primary key,user_id uuid references auth.users,not_after timestamptz,created_at timestamptz not null default clock_timestamp(),oauth_client_id uuid);
 create table auth.mfa_factors(user_id uuid references auth.users,status text);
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
const readerRole="hoopcheck_dm_immutable_storage_reader",brokerRole="hoopcheck_dm_storage_permit_broker";
const session="00000000-0000-4000-8000-000000000010";
const wrongSession="00000000-0000-4000-8000-000000000011";
const CID="00000000-0000-4000-8000-000000000020";
const attid="00000000-0000-4000-8000-000000000030";
const oid="00000000-0000-4000-8000-000000000040";
const path=CID+"/"+A+"/"+attid+"/tiny.png";
const fields=["bucket","attachment_id","scan_id","owner_id","object_id","version","path","slot","kind","expectedSize","maxBytes","expires"];
const role=r=>db.exec(r?"SET ROLE "+r:"RESET ROLE");
const scoped=async(r,fn)=>{await role(r);try{return await fn()}finally{await role(null)}};
await db.exec('update hoop_dm_private.config set media_enabled=false,media_video_enabled=false; update hoop_dm_private.machine_config set enabled=false');
const rd=async name=>readFile(new URL('../'+name,import.meta.url),'utf8');
const install=async name=>{const s=await rd(name);assert.match(s,/ROLLBACK;\s*$/);await db.exec(s);await db.exec(s.replace(/ROLLBACK;\s*$/,'COMMIT;'));};
await install('dm_machine_https_backend_broker_review_only.sql');
assert.equal(await value("select not enabled from hoop_dm_private.machine_https_backend_config"),true);
await install('dm_machine_backend_version_read_review_only.sql');
await install('dm_machine_https_backend_phases_review_only.sql');
assert.equal(await value("select to_regclass('hoop_dm_private.immutable_storage_reader_config') is null"),true);
assert.equal(await value("select to_regclass('hoopcheck_dm_reader_hook_private.issuer_config') is null"),true);
assert.equal(await value("select count(*)::int from pg_roles where rolname in ('hoopcheck_dm_immutable_storage_reader','hoopcheck_dm_storage_permit_broker')"),0);
console.log("PASS exact base, true rollback and fallback independent of reader/issuer role");
const fixtureSha='2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20';
const policySha='a'.repeat(64),modelSha='b'.repeat(64),keySha='c'.repeat(64),challenge='d'.repeat(64),proof='e'.repeat(64);
const claimHash='1'.repeat(64),confirmHash='2'.repeat(64),finishHash='3'.repeat(64);
const issue=Date.now(),expiry=issue+240000;
const permit='00000000-0000-4000-8000-000000000099';
await query("insert into hoop_dm_private.conversations(id,participant_a_id,participant_b_id,started_by,status,request_accepted_at,last_message_at) values($1,$2,$3,$2,'accepted',now(),now())",CID,A,B);
const message=mid();
await query("insert into hoop_dm_private.messages(id,conversation_id,sender_id,body,created_at) values($1,$2,$3,'fixture',now())",message,CID,A);
await query("insert into hoop_dm_private.message_attachments(id,message_id,conversation_id,sender_id,kind,storage_path,size_bytes) values($1,$2,$3,$4,'photo',$5,69)",attid,message,CID,A,path);
const meta=JSON.stringify({size:69,mimetype:'image/png',eTag:'"fixture"'});
await query("insert into storage.objects(id,bucket_id,name,owner_id,version,metadata) values($1,'hoop-dm-media',$2,$3,'v1',$4::jsonb)",oid,path,A,meta);
await query("insert into hoop_dm_private.machine_https_backend_capabilities(permit_id,attachment_id,provider_proof_sha256,claim_sha256,confirm_sha256,finish_sha256,challenge,policy_sha256,model_sha256,key_sha256,issued_at,expires_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,to_timestamp($11::double precision/1000),to_timestamp($12::double precision/1000))",permit,attid,proof,claimHash,confirmHash,finishHash,challenge,policySha,modelSha,keySha,issue,expiry);
const svc=fn=>scoped('service_role',fn);
await query("select set_config('request.jwt.claims',$1,false)",JSON.stringify({role:'service_role'}));
const claim=(hash=claimHash,exp=expiry)=>svc(()=>value("select public.hoop_dm_backend_machine_claim($1,$2,$3,$4,$5,$6)",permit,attid,hash,proof,issue,exp));
const confirm=scan=>svc(()=>value("select public.hoop_dm_backend_machine_confirm($1,$2,$3,$4,$5,$6,$7)",permit,attid,scan,confirmHash,proof,issue,expiry));
const begin=scan=>svc(()=>value("select public.hoop_dm_backend_machine_begin_finish($1,$2,$3,$4,$5,$6,$7)",permit,attid,scan,finishHash,proof,issue,expiry));
const finish=(scan,fence)=>svc(()=>value("select public.hoop_dm_backend_machine_complete_finish($1,$2,$3,$4,$5,$6,$7,'clean',$8)",permit,attid,scan,fence,proof,issue,expiry,SHA));
assert.equal(await claim(),null);
await denied(()=>scoped('anon',()=>value("select public.hoop_dm_backend_machine_claim($1,$2,$3,$4,$5,$6)",permit,attid,claimHash,proof,issue,expiry)));
await query("update hoop_dm_private.machine_https_backend_config set enabled=false,synthetic_attachment_id=$1,provider_proof_sha256=$2,policy_sha256=$3,model_sha256=$4,key_sha256=$5",attid,proof,policySha,modelSha,keySha);
await query("update hoop_dm_private.machine_backend_read_config set enabled=false,synthetic_attachment_id=$1,provider_version_proof_sha256=$2,synthetic_owner_id=$3,synthetic_peer_id=$4,synthetic_conversation_id=$5,synthetic_path=$6,synthetic_object_id=$7,synthetic_object_version='v1',synthetic_size_bytes=69,synthetic_sha256=$8",attid,proof,A,B,CID,path,oid,fixtureSha);
await db.exec("update hoop_dm_private.machine_https_backend_config set enabled=true;update hoop_dm_private.machine_backend_read_config set enabled=true;update hoop_dm_private.config set media_enabled=true;update hoop_dm_private.machine_config set enabled=true");
assert.equal(await claim('4'.repeat(64)),null);assert.equal(await claim(claimHash,expiry+1000),null);
const c=await claim();assert.equal(c.state,'claimed');assert.equal(await claim(),null);
const read=await svc(()=>value("select public.hoop_dm_backend_read_begin($1,$2,$3)",permit,attid,c.scan_id));
assert.equal(read.permit_state,'reserved');assert.equal(read.expires,expiry);assert.equal(await svc(()=>value("select public.hoop_dm_backend_read_begin($1,$2,$3)",permit,attid,c.scan_id)),null);
assert.equal(await svc(()=>value("select public.hoop_dm_backend_read_complete($1,$2,$3,$4,$5)",read.permit_id,wrongSession,read.epoch,fixtureSha,69)),null);
await db.exec("BEGIN");
try {
 assert.equal(await svc(()=>value("select public.hoop_dm_backend_read_complete($1,$2,$3,$4,$5)",read.permit_id,read.fence,read.epoch,SHA,69)),null);
 assert.equal(await value("select confirmed_at is null from hoop_dm_private.machine_backend_read_permits where permit_id=$1",read.permit_id),true);
}finally{await db.exec("ROLLBACK");}
const readProof=await svc(()=>value("select public.hoop_dm_backend_read_complete($1,$2,$3,$4,$5)",read.permit_id,read.fence,read.epoch,fixtureSha,69));assert.equal(readProof.permit_state,'confirmed');
assert.equal(await svc(()=>value("select public.hoop_dm_backend_read_complete($1,$2,$3,$4,$5)",read.permit_id,read.fence,read.epoch,fixtureSha,69)),null);
const normalized=await svc(()=>value("select public.hoop_dm_backend_machine_read_proof($1,$2,$3,$4,$5,$6)",permit,attid,c.scan_id,proof,issue,expiry));
assert.equal(normalized.sha256,fixtureSha);assert.equal(normalized.id,oid);assert.equal(normalized.read_epoch,read.epoch);
assert.equal(await confirm(c.scan_id),true);assert.equal(await confirm(c.scan_id),false);
const ctx=await begin(c.scan_id);assert.equal(ctx.objects[0].sha256,fixtureSha);assert.equal(ctx.objects[0].read_receipt_id,read.permit_id);
assert.equal(await begin(c.scan_id),null);
assert.equal(await finish(c.scan_id,wrongSession),null);
await db.exec('BEGIN');
try{
 // ABA mutation restores identical path/version but epoch is advanced.
 await query("update storage.objects set version='drift' where id=$1",oid);await query("update storage.objects set version='v1' where id=$1",oid);
 assert.equal(await finish(c.scan_id,ctx.fence),'held');
 assert.equal(await value("select decision from hoop_dm_private.machine_scans where scan_id=$1",c.scan_id),'claimed');
}finally{await db.exec('ROLLBACK');}
await db.exec('BEGIN');
try{
 await db.exec("update hoop_dm_private.machine_https_backend_config set enabled=false;update hoop_dm_private.machine_https_backend_config set enabled=true");
 assert.equal(await finish(c.scan_id,ctx.fence),'held');
 assert.equal(await value("select decision from hoop_dm_private.machine_scans where scan_id=$1",c.scan_id),'claimed');
}finally{await db.exec('ROLLBACK');}
assert.equal(await finish(c.scan_id,ctx.fence),'clean');assert.equal(await finish(c.scan_id,ctx.fence),null);
await denied(()=>query("update hoop_dm_private.machine_https_backend_capabilities set state='issued' where permit_id=$1",permit),'P0001');
assert.equal(await value("select decision from hoop_dm_private.machine_scans where scan_id=$1",c.scan_id),'clean');
console.log("PASS exact synthetic claim/read/consume/confirm/fence/finish, dark/role/hash/TTL/epoch ABA/replay denied");
}finally{await db.close();}
