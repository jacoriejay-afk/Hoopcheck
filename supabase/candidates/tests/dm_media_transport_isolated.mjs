// Disposable Postgres via PGlite. Set DM_PGLITE to an installed package entry,
// or run where @electric-sql/pglite is installed. Never points at production.
// DM media transport (20261223120000): attachments, private bucket policies,
// machine moderation, signed-delivery access RPC, cleanup, typing, presence.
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
 create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb);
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
console.log('PASS migrations load (dm1, dm1 privacy, dm1 retention, dm2 requests, dm2 actions, dm media)');

// Ships disabled.
assert.equal(await value('select media_enabled from hoop_dm_private.config'),false);
assert.equal(await value('select media_video_enabled from hoop_dm_private.config'),false);
assert.equal(await value('select enabled from hoop_dm_private.machine_config'),false);
assert.equal(await value("select public from storage.buckets where id='hoop-dm-media'"),false);
console.log('PASS ships disabled: media_enabled=false, media_video_enabled=false, machine_config.enabled=false, bucket private');

// Fixture conversation A<->B (accepted) and A<->C (accepted), inserted directly.
const CID='30000000-0000-4000-8000-000000000001';
const CID2='30000000-0000-4000-8000-000000000002';
await query(`insert into hoop_dm_private.conversations(id,participant_a_id,participant_b_id,started_by,status,request_accepted_at,last_message_at)
 values ($1,$2,$3,$2,'accepted',now(),now()),($4,$2,$5,$2,'accepted',now(),now())`,CID,A,B,CID2,C);
await db.exec('update hoop_dm_private.config set enabled=true, send_burst=1000, send_hour=10000, starts_hour=1000, new_starts_hour=1000');
await db.exec('set role authenticated');
await actor(A);
const att=(cid,id,kind,extra={})=>({id,kind,storage_path:`${cid}/${A}/${id}/${kind==='voice'?'voice.m4a':kind==='video'?'clip.mp4':'photo.jpg'}`,...extra});
const sendMedia=(cid,m,body,atts)=>value('select public.hoop_dm_send_media($1,$2,$3,null,$4::jsonb)',cid,m,body,JSON.stringify(atts));

// Media refused while config disabled.
await denied(()=>sendMedia(CID,mid(),'', [att(CID,aid(),'photo')]));
console.log('PASS media refused while config.media_enabled=false (42501)');
await db.exec('reset role');
await db.exec('update hoop_dm_private.config set media_enabled=true');
await db.exec('set role authenticated'); await actor(A);

// Video refused while video flag off; voice >300 refused; photo rendition >2048 refused.
await denied(()=>sendMedia(CID,mid(),'', [att(CID,aid(),'video')]));
await denied(()=>sendMedia(CID,mid(),'', [att(CID,aid(),'voice',{duration_seconds:301})]),'22023');
await denied(()=>sendMedia(CID,mid(),'', [att(CID,aid(),'photo',{rendition_path:`${CID}/${A}/x/r.jpg`,width:4000,height:1000})]),'22023');
console.log('PASS video refused while media_video_enabled=false (42501); voice 301s refused (22023); rendition long edge >2048 refused (22023)');

// Media-only message (empty body) succeeds; text+media succeeds; voice 120s succeeds.
const P1=aid(), M1=mid();
await sendMedia(CID,M1,'', [att(CID,P1,'photo',{width:1600,height:900,size_bytes:12345})]);
const P2=aid(), M2=mid();
await sendMedia(CID,M2,'caption', [att(CID,P2,'voice',{duration_seconds:120})]);
await db.exec('reset role');
assert.equal(await value('select moderation_state from hoop_dm_private.message_attachments where id=$1',P1),'pending');
await db.exec('set role authenticated'); await actor(A);
console.log('PASS media-only message with empty body sends; attachments start pending');

// Access RPC denied while pending, and for non-participants.
await denied(()=>value('select storage_path from public.hoop_dm_media_access($1)',P1));
await actor(C);
await denied(()=>value('select storage_path from public.hoop_dm_media_access($1)',P1));
await actor(A);
console.log('PASS access RPC denied for pending media and for non-participant (42501)');

// Machine moderation: clients cannot claim; machine role claims and finishes clean.
await assert.rejects(()=>query('select hoop_dm_private.claim_dm_media_scan($1)',P1));
await db.exec('reset role');
await db.exec('update hoop_dm_private.machine_config set enabled=true');
await db.exec('set role hoopcheck_dm_machine_moderator');
const claim=await value('select hoop_dm_private.claim_dm_media_scan($1)',P1);
assert.equal(claim.state,'claimed');
assert.equal(await value('select hoop_dm_private.finish_dm_media_scan($1,$2,$3,$4)',P1,claim.scan_id,SHA,'clean'),true);
await db.exec('reset role'); await db.exec('set role authenticated'); await actor(A);
console.log('PASS machine claim/finish pair (role-gated) marks media clean');

// Signed delivery: participant gets paths only, after clean.
const acc=await query('select * from public.hoop_dm_media_access($1)',P1);
assert.equal(acc[0].storage_path,`${CID}/${A}/${P1}/photo.jpg`);
await actor(B);
const accB=await query('select * from public.hoop_dm_media_access($1)',P1);
assert.equal(accB.length,1);
console.log('PASS hoop_dm_media_access returns paths to both participants once clean');

// Storage policies: participant SELECT sees the clean object; non-participant sees none;
// upload path must name the caller as sender segment.
await db.exec('reset role');
await query(`insert into storage.objects(bucket_id,name) values ('hoop-dm-media',$1)`,`${CID}/${A}/${P1}/photo.jpg`);
await db.exec('set role authenticated'); await actor(B);
assert.equal((await query("select name from storage.objects where bucket_id='hoop-dm-media'")).length,1);
await actor(C);
assert.equal((await query("select name from storage.objects where bucket_id='hoop-dm-media'")).length,0);
await actor(A);
await query(`insert into storage.objects(bucket_id,name) values ('hoop-dm-media',$1)`,`${CID}/${A}/${aid()}/photo.jpg`);
await assert.rejects(()=>query(`insert into storage.objects(bucket_id,name) values ('hoop-dm-media',$1)`,`${CID}/${B}/${aid()}/photo.jpg`));
console.log('PASS storage.objects policies: clean+participant SELECT only; INSERT sender-segment bound');

// Held media is never accessible.
const P3=aid(); await sendMedia(CID,mid(),'', [att(CID,P3,'photo')]);
await db.exec('reset role'); await db.exec('set role hoopcheck_dm_machine_moderator');
const claim3=await value('select hoop_dm_private.claim_dm_media_scan($1)',P3);
assert.equal(await value('select hoop_dm_private.finish_dm_media_scan($1,$2,$3,$4)',P3,claim3.scan_id,SHA,'held'),true);
await db.exec('reset role'); await db.exec('set role authenticated'); await actor(B);
await denied(()=>value('select storage_path from public.hoop_dm_media_access($1)',P3));
console.log('PASS held media inaccessible via access RPC');

// Blocked user cannot send media or access existing media.
await actor(A);
await query('select public.hoop_dm_block($1)',CID);
await actor(B);
await denied(()=>sendMedia(CID,mid(),'', [att(CID,aid(),'photo')]));
await denied(()=>value('select storage_path from public.hoop_dm_media_access($1)',P1));
await db.exec('reset role');
await query('delete from public.user_blocks where blocker_id=$1 and blocked_id=$2',A,B);
// The DM-2 block trigger demoted the conversation to 'pending' on block;
// restore the fixture's accepted state directly (re-acceptance flow is DM-2's).
await query("update hoop_dm_private.conversations set status='accepted' where id=$1",CID);
await db.exec('set role authenticated'); await actor(B);
assert.equal((await query('select * from public.hoop_dm_media_access($1)',P1)).length,1);
console.log('PASS blocked user cannot send media or access existing media; unblock restores access');

// Typing realtime policies.
const topic=`hoop-dm-typing:${CID}`;
await actor(A);
await query(`insert into realtime.messages(topic,extension,payload) values ($1,'broadcast','{}'::jsonb)`,topic);
assert.ok((await query('select topic from realtime.messages where topic=$1',topic)).length>=1);
await actor(C);
await assert.rejects(()=>query(`insert into realtime.messages(topic,extension,payload) values ($1,'broadcast','{}'::jsonb)`,topic));
assert.equal((await query('select topic from realtime.messages where topic=$1',topic)).length,0);
console.log('PASS realtime typing policies: participant insert/select, non-participant denied');
// Peer typing_visible=false hides typing from the peer.
await actor(B); await query('select public.hoop_dm_privacy_set(null,null,false,null)');
await actor(A);
assert.equal((await query('select topic from realtime.messages where topic=$1',topic)).length,0);
await actor(B); await query('select public.hoop_dm_privacy_set(null,null,true,null)');
console.log('PASS typing hidden when peer typing_visible=false');

// Presence: touch writes, throttles within 30s, peer_state hides when presence_visible=false.
await actor(A);
assert.equal(await value('select public.hoop_dm_touch_presence()'),true);
await db.exec('reset role');
assert.ok(await value('select last_seen_at from public.profiles where id=$1',A));
await db.exec('set role authenticated'); await actor(A);
assert.equal(await value('select public.hoop_dm_touch_presence()'),false);
await db.exec('reset role');
await query("update public.profiles set last_seen_at=now()-interval '1 hour' where id=$1",A);
await db.exec('set role authenticated'); await actor(A);
assert.equal(await value('select public.hoop_dm_touch_presence()'),true);
await actor(B);
const ps1=await value('select public.hoop_dm_peer_state($1)',CID);
assert.ok(ps1.peer_last_seen_at,'peer sees presence when visible');
await actor(A); await query('select public.hoop_dm_privacy_set(null,false,null,null)');
await actor(B);
const ps2=await value('select public.hoop_dm_peer_state($1)',CID);
assert.equal(ps2.peer_last_seen_at,null);
await actor(A); await query('select public.hoop_dm_privacy_set(null,true,null,null)');
console.log('PASS presence touch + 30s throttle; peer_state hides last_seen when presence_visible=false');

// Message delete-for-everyone returns exact paths and cascades rows.
await actor(A);
const del=await value('select public.hoop_dm_delete_message($1,true)',M2);
assert.deepEqual(del.storage_paths,[`${CID}/${A}/${P2}/voice.m4a`]);
await db.exec('reset role');
assert.equal(await value('select count(*) from hoop_dm_private.message_attachments where id=$1',P2),0);
await db.exec('set role authenticated'); await actor(A);
console.log('PASS delete-for-everyone returns exact storage paths and cascades attachment rows');

// Account purge returns exactly that account's authored paths and removes rows.
const P4=aid(); await sendMedia(CID2,mid(),'', [att(CID2,P4,'photo')]);
await actor(B);
const PB=aid(); await sendMedia(CID,mid(),'', [{id:PB,kind:'photo',storage_path:`${CID}/${B}/${PB}/photo.jpg`}]);
await db.exec('reset role');
const purged=(await query('select storage_path from hoop_dm_private.purge_account_media($1)',A)).map(r=>r.storage_path).sort();
const expected=[`${CID}/${A}/${P1}/photo.jpg`,`${CID}/${A}/${P3}/photo.jpg`,`${CID2}/${A}/${P4}/photo.jpg`].sort();
assert.deepEqual(purged,expected);
assert.equal(await value('select count(*) from hoop_dm_private.message_attachments where sender_id=$1',A),0);
assert.equal(await value('select count(*) from hoop_dm_private.message_attachments where sender_id=$1',B),1);
console.log('PASS purge_account_media returns exactly the account-authored paths and removes only its rows');

console.log('ALL DM MEDIA TRANSPORT TESTS PASS');
} finally { await db.close(); }
