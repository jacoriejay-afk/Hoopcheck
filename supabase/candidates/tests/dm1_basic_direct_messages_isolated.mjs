// Disposable Postgres via PGlite. Set DM_PGLITE to an installed package entry,
// or run where @electric-sql/pglite is installed. Never points at production.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.DM_PGLITE || '@electric-sql/pglite');
const db = new PGlite();
const A='00000000-0000-4000-8000-000000000001';
const B='00000000-0000-4000-8000-000000000002';
const C='00000000-0000-4000-8000-000000000003';
const D='00000000-0000-4000-8000-000000000004';
const E='00000000-0000-4000-8000-000000000005';
const M='00000000-0000-4000-8000-000000000011';
const N='00000000-0000-4000-8000-000000000012';
const LEG='00000000-0000-4000-8000-000000000013';
const query = async (sql,...args)=>(await db.query(sql,args)).rows;
const value = async (sql,...args)=>Object.values((await query(sql,...args))[0])[0];
const actor = id=>query("select set_config('dm.uid',$1,false)",id);
const denied = (fn,code='42501')=>assert.rejects(fn,{code});
try {
await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema auth; create schema hoopcheck_security; create schema hoopcheck_deletion_private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('dm.uid',true),'')::uuid$$;
 create function public.confirm_active_account_session() returns boolean language sql stable as $$select coalesce(current_setting('dm.session',true),'')='yes'$$;
 create function hoopcheck_security.mfa_satisfied() returns boolean language sql stable as $$select coalesce(current_setting('dm.mfa',true),'')='yes'$$;
 grant usage on schema auth,hoopcheck_security to authenticated;
 create table auth.users(id uuid primary key,role text default 'authenticated', is_anonymous boolean default false, banned_until timestamptz, created_at timestamptz default now());
 create table hoopcheck_deletion_private.frozen_accounts(owner_id uuid primary key);
 create table public.profiles(id uuid primary key references auth.users on delete cascade, account_type text, display_name text, username text, avatar_url text, avatar_moderation_status text default 'approved', profile_visibility text default 'public', moderation_status text default 'normal',is_adult boolean default true);
 create table public.user_blocks(blocker_id uuid references auth.users,blocked_id uuid references auth.users,primary key(blocker_id,blocked_id));
 alter table public.user_blocks enable row level security;
 grant insert,delete,select on public.user_blocks to authenticated;
 create policy blocks_own on public.user_blocks for all to authenticated using (blocker_id=auth.uid()) with check(blocker_id=auth.uid());
 create table public.player_contact_requests(id uuid primary key,requester_id uuid,player_id uuid,status text,responded_at timestamptz);
 create table public.profile_reports(id uuid primary key default gen_random_uuid(),profile_id uuid not null references public.profiles(id) on delete cascade,reporter_id uuid not null references public.profiles(id) on delete cascade,reason text,status text);
 create publication supabase_realtime;
 insert into auth.users(id) values ('${A}'),('${B}'),('${C}'),('${D}'),('${E}');
 insert into public.profiles(id,account_type,display_name,username) values
 ('${A}','fan','Club Insider','clubinsider'),('${B}','player','Pro Hooper','prohooper'),
 ('${C}','coach','Club Insider','clubinsider2'),('${D}','team_manager','Club Insider','clubinsider3'),
 ('${E}','agent','Club Insider','clubinsider4');
 update public.profiles set profile_visibility='private',avatar_url='private-url' where id='${D}';
 insert into public.player_contact_requests values ('${LEG}','${A}','${B}','pending',null),
 (gen_random_uuid(),'${A}','${E}','accepted',now());
 select set_config('dm.session','yes',false),set_config('dm.mfa','yes',false);
`);
await db.exec(await readFile(new URL('../../migrations/20261219090000_dm1_basic_direct_messages.sql',import.meta.url),'utf8'));
await db.exec(await readFile(new URL('../../migrations/20261219090100_dm1_account_privacy.sql',import.meta.url),'utf8'));
assert.equal(await value("select count(*)::int from pg_publication_tables where tablename='hoop_dm_signals'"),1);
await db.exec('set role anon');
await denied(()=>query('select public.hoop_dm_inbox()'));
await db.exec('set role authenticated');
await actor(A);
await denied(()=>query('select public.hoop_dm_inbox()'));
await db.exec('reset role; update hoop_dm_private.config set enabled=true; set role authenticated;');
assert.deepEqual((await query('select * from public.hoop_dm_search($1)','Pro Hoop')).map(r=>r.member_id),[B]);
assert.ok(!(await query('select * from public.hoop_dm_search($1)','clubinsider3')).length);
await denied(()=>value('select public.hoop_dm_open($1)',D));
assert.equal((await value('select public.hoop_dm_open($1)',E)).kind,'legacy');
const direct=await value('select public.hoop_dm_open($1)',B);
assert.equal(direct.kind,'direct');
const cid=direct.conversation_id;
assert.deepEqual(await query('select * from public.hoop_dm_inbox()'),[]);
await denied(()=>value('select public.hoop_dm_send($1,$2,$3)',cid,M,' '.repeat(40)),'22023');
await denied(()=>value('select public.hoop_dm_send($1,$2,$3)',cid,M,'x'.repeat(2001)),'22023');
const sent=await value('select public.hoop_dm_send($1,$2,$3)',cid,M,'Hi! 🏀');
assert.deepEqual(await value('select public.hoop_dm_send($1,$2,$3)',cid,M,'Hi! 🏀'),sent);
await denied(()=>value('select public.hoop_dm_send($1,$2,$3)',cid,M,'changed retry'),'22023');
assert.equal((await query('select * from public.hoop_dm_history($1)',cid)).length,1);
assert.ok((await query('select * from public.hoop_dm_signals')).every(r=>r.member_id===A));
await denied(()=>query('select * from hoop_dm_private.messages'));
await actor(B);
assert.equal((await value('select public.hoop_dm_open($1)',A)).conversation_id,cid);
assert.equal(String(await value('select public.hoop_dm_unread()')),'1');
const inbox=(await query('select * from public.hoop_dm_inbox()'))[0];
assert.equal(inbox.member_id,A);
assert.equal(String(inbox.unread_count),'1');
assert.equal(inbox.last_message_preview,'Hi! 🏀');
assert.equal(await value('select public.hoop_dm_read($1,$2,$3)',cid,sent.created_at,sent.id),1);
assert.equal(String(await value('select public.hoop_dm_unread()')),'0');
const reply=await value('select public.hoop_dm_send($1,$2,$3)',cid,N,'Good game');
assert.deepEqual((await query('select * from public.hoop_dm_history($1)',cid)).map(r=>r.id),[N,M]);
assert.deepEqual((await query('select * from public.hoop_dm_history($1,50,null,null,$2,$3)',cid,sent.created_at,sent.id)).map(r=>r.id),[N]);
assert.deepEqual((await query('select * from public.hoop_dm_history($1,50,$2,$3)',cid,reply.created_at,reply.id)).map(r=>r.id),[M]);
await actor(C);
await denied(()=>query('select * from public.hoop_dm_history($1)',cid));
await denied(()=>value('select public.hoop_dm_block($1)',cid));
await denied(()=>value('select public.hoop_dm_report($1,$2)',cid,'Test report'));
assert.equal((await query('select * from public.hoop_dm_signals')).length,0);
await actor(B);
assert.equal(await value('select public.hoop_dm_block($1)',cid),true);
assert.match(await value('select public.hoop_dm_report($1,$2)',cid,'Test report'),/^[\da-f-]{36}$/);
await denied(()=>query('select * from public.hoop_dm_history($1)',cid));
await actor(A);
await denied(()=>query('select * from public.hoop_dm_history($1)',cid));
await denied(()=>value('select public.hoop_dm_open($1)',B));
await denied(()=>value('select public.hoop_dm_send($1,$2,$3)',cid,M,'Hi! 🏀'));
assert.deepEqual(await query('select * from public.hoop_dm_inbox()'),[]);
await db.exec("select set_config('dm.mfa','no',false)");
assert.deepEqual(await query('select * from public.hoop_dm_signals'),[]);
await denied(()=>query('select public.hoop_dm_inbox()'));
await db.exec("select set_config('dm.mfa','yes',false),set_config('dm.session','no',false)");
await denied(()=>query('select public.hoop_dm_inbox()'));
await db.exec('reset role');
assert.equal(await value('select status from public.player_contact_requests where id=$1',LEG),'pending');
assert.equal(await value('select count(*)::int from public.profile_reports where reason=$1','[DM '+cid+'] Test report'),1);
await db.exec("select set_config('dm.session','yes',false)");
await query('delete from public.user_blocks where blocker_id=$1 and blocked_id=$2',B,A);
await query("update public.profiles set moderation_status='warned' where id=$1",A);
await db.exec('set role authenticated');
await denied(()=>value('select public.hoop_dm_send($1,$2,$3)',cid,M,'Hi! 🏀'));
await db.exec('reset role');
await query("update public.profiles set moderation_status='normal' where id=$1",A);
await query('update hoop_dm_private.config set send_burst=1');
await db.exec('set role authenticated');
await denied(()=>value('select public.hoop_dm_send($1,$2,$3)',cid,LEG,'burst'),'54000');
await db.exec('reset role');
const own = await query("select * from hoop_dm_private.export_owned('owned-records-v7-basic-dm',$1)",A);
assert.equal(own.length,1);
assert.equal(own[0].section,'basic_dm_sent_messages');
assert.deepEqual(Object.keys(own[0].payload).sort(),['body','created_at','id']);
assert.equal(own[0].payload.body,'Hi! 🏀');
assert.equal(own[0].payload.id,M);
assert.deepEqual(await query("select * from hoop_dm_private.export_owned('owned-records-v6-premium-badges',$1)",A),[]);
assert.deepEqual(await query("select * from hoop_dm_private.export_owned('owned-records-v7-basic-dm',$1)",C),[]);
await denied(()=>query('select hoop_dm_private.erasure_preflight($1)',A));
await query('insert into hoopcheck_deletion_private.frozen_accounts values ($1),($2),($3)',A,B,C);
await denied(()=>query("select * from hoop_dm_private.export_owned('owned-records-v7-basic-dm',$1)",A));
for (const owner of [A,B]) assert.deepEqual(await value('select hoop_dm_private.erasure_preflight($1)',owner),
 {profile_report_count:1,shared_thread_count:1,requires_retention_review:true});
assert.deepEqual(await value('select hoop_dm_private.erasure_preflight($1)',C),
 {profile_report_count:0,shared_thread_count:0,requires_retention_review:false});
for (const role of ['anon','authenticated','service_role']) {
 await db.exec('set role '+role);
 await denied(()=>query("select * from hoop_dm_private.export_owned('owned-records-v7-basic-dm',$1)",A));
 await denied(()=>query('select hoop_dm_private.erasure_preflight($1)',A));
 await denied(()=>query('select hoop_dm_private.assert_unencumbered_erasure($1)',A));
 await db.exec('reset role');
}
assert.equal(await value('select count(*)::int from public.profile_reports'),1,'preflight must not mutate reports');
await denied(()=>db.transaction(async tx=>{
 await tx.query('select hoop_dm_private.assert_unencumbered_erasure($1)',[B]);
 await tx.query('delete from public.profiles where id=$1',[B]);
}),'55000');
assert.equal(await value('select count(*)::int from public.profiles where id=$1',B),1);
assert.equal(await value('select count(*)::int from public.profile_reports'),1);
assert.equal(await value('select count(*)::int from hoop_dm_private.messages'),2);
await db.transaction(async tx=>{
 await tx.query('select hoop_dm_private.assert_unencumbered_erasure($1)',[C]);
 await tx.query('delete from public.profiles where id=$1',[C]);
});
assert.equal(await value('select count(*)::int from public.profiles where id=$1',C),0);
assert.equal(await value('select count(*)::int from public.profile_reports'),1);
assert.equal(await value('select count(*)::int from hoop_dm_private.messages'),2);
// Demonstrate why an unchecked profile delete is not a retention adapter.
// The fixture uses the checked-in FK disposition, and the deletion is rolled back.
await db.exec('begin');
await query('delete from public.profiles where id=$1',B);
assert.equal(await value('select count(*)::int from hoop_dm_private.messages'),0);
assert.equal(await value('select count(*)::int from public.hoop_dm_signals'),0);
assert.equal(await value('select count(*)::int from public.profile_reports'),0);
await db.exec('rollback');
assert.equal(await value('select count(*)::int from public.profile_reports'),1);
assert.equal(await value('select count(*)::int from hoop_dm_private.messages'),2);
// The reported pair is still blocked and its evidence remains untouched.
await denied(()=>value('select hoop_dm_private.prepare_survivor_history($1)',A),'55000');
assert.equal(await value('select count(*)::int from public.profile_reports'),1);
assert.equal(await value('select count(*)::int from hoop_dm_private.erasure_threads'),0);

// A separate unreported pair drives the approved erase/archive transaction.
const clean=(await query('insert into hoop_dm_private.conversations(participant_a_id,participant_b_id,started_by) values ($1,$2,$2) returning id',D,E))[0].id;
await query('insert into hoop_dm_private.messages(id,conversation_id,sender_id,body) values (gen_random_uuid(),$1,$2,$3),(gen_random_uuid(),$1,$4,$5)',clean,D,'removed author',E,'own message');
await denied(()=>value('select hoop_dm_private.prepare_survivor_history($1)',D));
await query('insert into hoopcheck_deletion_private.frozen_accounts values ($1)',D);
await denied(()=>db.transaction(async tx=>{
 await tx.query('select hoop_dm_private.prepare_survivor_history($1)',[D]);
}),'55000');
assert.equal(await value('select count(*)::int from hoop_dm_private.erasure_threads'),0);
assert.equal(await value('select count(*)::int from hoop_dm_private.messages where conversation_id=$1',clean),2);
await db.transaction(async tx=>{
 const result=await tx.query('select hoop_dm_private.prepare_survivor_history($1) as copied',[D]);
 assert.equal(Number(result.rows[0].copied),1);
 const held=await tx.query("select count(*)::int as n from pg_locks where pid=pg_backend_pid() and mode='ShareRowExclusiveLock' and granted and relation in ('public.profile_reports'::regclass,'hoop_dm_private.messages'::regclass,'hoop_dm_private.conversations'::regclass,'hoopcheck_deletion_private.frozen_accounts'::regclass)");
 assert.equal(held.rows[0].n,4);
 await tx.query('delete from public.profiles where id=$1',[D]);
});
assert.equal(await value('select count(*)::int from hoop_dm_private.conversations where id=$1',clean),0);
assert.equal(await value('select count(*)::int from hoop_dm_private.messages where conversation_id=$1',clean),0);
assert.equal(await value('select count(*)::int from public.profile_reports'),1);
await actor(E);
let history=await query('select * from hoop_dm_private.read_erasure_history($1)',clean);
assert.deepEqual(history.map(x=>[x.sender_id,x.body]),[[E,'own message']]);
const survivorExport=await query("select payload from hoop_dm_private.export_owned('owned-records-v7-basic-dm',$1)",E);
assert.deepEqual(survivorExport.map(x=>[x.payload.id,x.payload.body]),[[history[0].id,'own message']]);
assert.deepEqual(Object.keys(survivorExport[0].payload).sort(),['body','created_at','id']);
await db.exec('set role authenticated');
await denied(()=>query('select * from hoop_dm_private.read_erasure_history($1)',clean));
await denied(()=>query('select * from hoop_dm_private.erasure_messages'));
await denied(()=>value('select public.hoop_dm_send($1,$2,$3)',clean,M,'Not writable'));
await denied(()=>value('select public.hoop_dm_report($1,$2)',clean,'No report route'));
await db.exec('reset role');
await query('delete from hoopcheck_deletion_private.frozen_accounts where owner_id=$1',A);
await actor(A);
assert.deepEqual(await query('select * from hoop_dm_private.read_erasure_history($1)',clean),[]);
await actor(E);
await db.exec("select set_config('dm.mfa','no',false)");
await denied(()=>query('select * from hoop_dm_private.read_erasure_history($1)',clean));
await db.exec("select set_config('dm.mfa','yes',false)");
await query('delete from public.profiles where id=$1',E);
assert.equal(await value('select count(*)::int from hoop_dm_private.erasure_threads'),0);
assert.equal(await value('select count(*)::int from hoop_dm_private.erasure_messages'),0);
console.log('DM-1 disposable Postgres: RPC auth, consent isolation, pair uniqueness, search privacy, idempotency, limits, cursor, unread, signals, block/report, MFA/session, private author-only export, read-only survivor archive, and retention preflight passed');
} finally { await db.close(); }
