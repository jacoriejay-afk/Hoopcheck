// Disposable Postgres via PGlite. Set DM_PGLITE to an installed package entry,
// or run where @electric-sql/pglite is installed. Never points at production.
// HoopChat perfection (DM-2): requests, routing, privacy, receipts, checks.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.DM_PGLITE || '@electric-sql/pglite');
const db = new PGlite();
const FAN='00000000-0000-4000-8000-000000000001';
const PLAYER='00000000-0000-4000-8000-000000000002';
const PLAYER2='00000000-0000-4000-8000-000000000003';
const CLUB='00000000-0000-4000-8000-000000000004';
const AGENTU='00000000-0000-4000-8000-000000000005';
const AGENTV='00000000-0000-4000-8000-000000000006';
const COACH='00000000-0000-4000-8000-000000000007';
let seq=0; const mid=()=>'10000000-0000-4000-8000-'+String(++seq).padStart(12,'0');
const query = async (sql,...args)=>(await db.query(sql,args)).rows;
const value = async (sql,...args)=>Object.values((await query(sql,...args))[0])[0];
const actor = id=>query("select set_config('dm.uid',$1,false)",id);
const denied = (fn,code='42501')=>assert.rejects(fn,{code});
const open = id=>value('select public.hoop_dm_open($1)',id);
const send = (cid,m,b,r=null)=>value('select public.hoop_dm_send($1,$2,$3,$4)',cid,m,b,r);
const inbox2 = (limit=30,sec=null,rank=null,at=null,id=null)=>query('select * from public.hoop_dm_inbox_v2($1,$2,$3,$4,$5)',limit,sec,rank,at,id);
const requests = ()=>query('select * from public.hoop_dm_pending_conversations()');
const legacyRequests = ()=>query('select * from public.hoop_dm_requests()');
const history = cid=>query('select * from public.hoop_dm_history($1)',cid);
const follow = (a,t,b)=>query('insert into public.follow_relationships values ($1,$2,$3)',a,t,b);
try {
await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema auth; create schema hoopcheck_security; create schema hoopcheck_deletion_private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('dm.uid',true),'')::uuid$$;
 create function public.confirm_active_account_session() returns boolean language sql stable as $$select coalesce(current_setting('dm.session',true),'')='yes'$$;
 create function hoopcheck_security.mfa_satisfied() returns boolean language sql stable as $$select coalesce(current_setting('dm.mfa',true),'')='yes'$$;
 create function public.is_current_user_admin_or_moderator() returns boolean language sql stable as $$select false$$;
 grant usage on schema auth,hoopcheck_security to authenticated;
 create table auth.users(id uuid primary key,role text default 'authenticated', is_anonymous boolean default false, banned_until timestamptz, created_at timestamptz default now());
 create table hoopcheck_deletion_private.frozen_accounts(owner_id uuid primary key);
 create table public.profiles(id uuid primary key references auth.users on delete cascade, account_type text, display_name text, username text, avatar_url text, avatar_moderation_status text default 'approved', profile_visibility text default 'public', moderation_status text default 'normal', is_adult boolean default true, player_verified boolean default false, coach_verified boolean default false, identity_verification_status text default 'not_started', current_team text, selected_team_id uuid, last_seen_at timestamptz);
 create table public.follow_relationships(follower_id uuid references auth.users, target_type text, target_id uuid);
 grant insert,select on public.follow_relationships to authenticated;
 create table public.user_blocks(blocker_id uuid references auth.users,blocked_id uuid references auth.users,primary key(blocker_id,blocked_id));
 alter table public.user_blocks enable row level security;
 grant insert,delete,select on public.user_blocks to authenticated;
 create policy blocks_own on public.user_blocks for all to authenticated using (blocker_id=auth.uid()) with check(blocker_id=auth.uid());
 create table public.player_contact_requests(id uuid primary key,requester_id uuid,player_id uuid,status text,responded_at timestamptz);
 create table public.profile_reports(id uuid primary key default gen_random_uuid(),profile_id uuid not null references public.profiles(id) on delete cascade,reporter_id uuid not null references public.profiles(id) on delete cascade,reason text check (char_length(reason) <= 500),status text);
 create publication supabase_realtime;
 insert into auth.users(id) values ('${FAN}'),('${PLAYER}'),('${PLAYER2}'),('${CLUB}'),('${AGENTU}'),('${AGENTV}'),('${COACH}');
 insert into public.profiles(id,account_type,display_name,username,avatar_url,player_verified,coach_verified,identity_verification_status,current_team,last_seen_at) values
 ('${FAN}','fan','Club Insider','fanone','fan.png',false,false,'not_started',null,null),
 ('${PLAYER}','player','Pro Hooper','prohooper','player.png',true,false,'not_started','Baku Flames','2026-12-20T01:00:00Z'),
 ('${PLAYER2}','player','Second Pro','secondpro','p2.png',false,false,'not_started',null,null),
 ('${CLUB}','manager','Club Desk','clubdesk','club.png',false,false,'not_started','Front Office',null),
 ('${AGENTU}','agent','Unverified Agent','agentu','au.png',false,false,'not_started',null,null),
 ('${AGENTV}','agent','Verified Agent','agentv','av.png',false,false,'verified',null,null),
 ('${COACH}','coach','Coach Carter','coachc','coach.png',false,true,'not_started',null,null);
 select set_config('dm.session','yes',false),set_config('dm.mfa','yes',false);
`);
for (const f of ['20261219090000_dm1_basic_direct_messages.sql','20261219090100_dm1_account_privacy.sql','20261219090200_dm1_report_retention.sql'])
 await db.exec(await readFile(new URL('../../migrations/'+f,import.meta.url),'utf8'));
// Production has the standalone DM-1 requests RPC; model coexistence, not only
// a fresh install where PostgREST’s two defaulted signatures would go unnoticed.
await db.exec(await readFile(new URL('../dm_requests_across_roles_review_only.sql',import.meta.url),'utf8'));
for (const f of ['20261220090000_dm_hoopchat_requests_privacy.sql','20261220090100_dm_hoopchat_message_actions.sql'])
 await db.exec(await readFile(new URL('../../migrations/'+f,import.meta.url),'utf8'));
await db.exec(await readFile(new URL('../dm_request_privacy_guard_review_only.sql',import.meta.url),'utf8'));
for (const name of ['hoop_dm_requests','hoop_dm_pending_conversations'])
 assert.equal(Number(await value(`select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname=$1 and p.pronargs-p.pronargdefaults=0`,name)),1,'one callable empty payload per RPC');
// Verify the shipped switch and RPC grants before enabling the disposable fixture.
assert.equal(await value('select enabled from hoop_dm_private.config'),false,'migration must remain disabled');
assert.equal(await value('select requests_enabled from hoop_dm_private.config'),false,'requests gate must remain disabled');
for(const signature of [
 'public.hoop_dm_inbox_v2(integer,integer,integer,timestamptz,uuid)',
 'public.hoop_dm_peer_state(uuid)',
 'public.hoop_dm_requests()',
 'public.hoop_dm_pending_conversations(integer,timestamptz,uuid)',
 'public.hoop_dm_send(uuid,uuid,text,uuid)',
 'public.hoop_dm_check(uuid,boolean)',
 'public.hoop_dm_hide_message(uuid)',
 'public.hoop_dm_report_message(uuid,text)'
]){
 assert.equal(await value("select has_function_privilege('anon',$1::text,'EXECUTE')",signature),false);
 assert.equal(await value("select has_function_privilege('service_role',$1::text,'EXECUTE')",signature),false);
 assert.equal(await value("select has_function_privilege('authenticated',$1::text,'EXECUTE')",signature),true);
}
await db.exec('set role authenticated');
await actor(FAN); await denied(()=>open(PLAYER));
await db.exec('reset role');
await db.exec('update hoop_dm_private.config set enabled=true, requests_enabled=true, send_burst=1000, send_hour=10000, starts_hour=1000, new_starts_hour=1000');
await db.exec('set role authenticated');
await actor(FAN);
await query("select set_config('dm.mfa','no',false)");
await denied(()=>open(PLAYER));
await query("select set_config('dm.mfa','yes',false),set_config('dm.session','no',false)");
await denied(()=>open(PLAYER));
await query("select set_config('dm.session','yes',false)");

// Separate legacy request RPC must honor the same new-contact privacy and verification.
const requestOpen=(peer,send=false)=>value('select public.hoop_dm_request_open($1,$2)',peer,send);
await actor(PLAYER2); await value("select public.hoop_dm_privacy_set('no_one',null,null,null)");
await actor(FAN); await denied(()=>requestOpen(PLAYER2)); await denied(()=>requestOpen(PLAYER2,true));
await actor(PLAYER2); await value("select public.hoop_dm_privacy_set('everyone',null,null,null)");
await actor(AGENTU); await denied(()=>requestOpen(PLAYER2)); await denied(()=>requestOpen(PLAYER2,true));
await actor(AGENTV); assert.equal((await requestOpen(COACH)).kind,'available');
assert.equal((await requestOpen(COACH,true)).kind,'sent');
await actor(COACH); const separateReq=(await legacyRequests()).find(r=>r.member_id===AGENTV);
assert.ok(separateReq); const separateAccepted=await value("select public.hoop_dm_request_respond($1,'accept')",separateReq.request_id);
assert.equal(separateAccepted.kind,'direct'); await send(separateAccepted.conversation_id,mid(),'Recipient can reply after explicit acceptance');
await actor(AGENTV); await send(separateAccepted.conversation_id,mid(),'Sender can reply after explicit acceptance');
// --- Routing: fan -> player is a request even when mutual -------------------
await follow(FAN,'player',PLAYER); await follow(PLAYER,'fan',FAN);
await actor(FAN);
const fpOpen=await open(PLAYER);
assert.equal(fpOpen.status,'pending'); assert.equal(fpOpen.route,'request');
const FP=fpOpen.conversation_id;
await actor(PLAYER);
assert.equal(Number(await value('select public.hoop_dm_request_count()')),0,'unopened request is not listed');
await denied(()=>history(FP));
await denied(()=>value('select public.hoop_dm_accept($1)',FP));
await denied(()=>value('select public.hoop_dm_decline($1)',FP));
await denied(()=>send(FP,mid(),'Recipient cannot send first'));
await actor(FAN);
const m1=mid(); await send(FP,m1,'First hello');
// A third account cannot access the conversation or mutate its messages.
await actor(PLAYER2);
await denied(()=>history(FP));
await denied(()=>value('select public.hoop_dm_peer_state($1)',FP));
await denied(()=>value('select public.hoop_dm_check($1,true)',m1));
await denied(()=>value('select public.hoop_dm_hide_message($1)',m1));
await denied(()=>send(FP,mid(),'Cross-account attempt'));
await actor(FAN);
await actor(PLAYER);
assert.ok(!(await inbox2()).some(r=>r.conversation_id===FP),'inbound pending excluded from inbox_v2');
assert.deepEqual(await legacyRequests(),[],'DM-2 pending conversations must not appear as DM-1 request metadata');
const reqs=await requests();
assert.equal(reqs.length,1); assert.equal(reqs[0].conversation_id,FP);
assert.equal(reqs[0].member_id,FAN); assert.equal(reqs[0].display_name,'Club Insider');
assert.equal(reqs[0].preview,'First hello'); assert.equal(String(reqs[0].message_count),'1');
assert.equal(String(await value('select public.hoop_dm_request_count()')),'1');
// --- Decline silence ---------------------------------------------------------
await actor(FAN);
const beforeInbox=await inbox2(); const beforeHist=await history(FP);
const beforeUnread=String(await value('select public.hoop_dm_unread()'));
await actor(PLAYER); assert.equal(await value('select public.hoop_dm_decline($1)',FP),true);
assert.deepEqual(await requests(),[]);
await actor(FAN);
assert.deepEqual(await inbox2(),beforeInbox,'decline must not change sender inbox');
assert.deepEqual(await history(FP),beforeHist,'decline must not change sender history');
assert.equal(String(await value('select public.hoop_dm_unread()')),beforeUnread,'decline must not change sender unread');
const m2=mid(); await send(FP,m2,'Second try');
await actor(PLAYER);
assert.equal((await requests()).length,1,'sender writing again re-pends the request');
assert.equal(await value('select public.hoop_dm_accept($1)',FP),true);
await actor(FAN); await send(FP,mid(),'After accept fan');
await actor(PLAYER); await send(FP,mid(),'After accept player');
// --- Routing: player -> player non-mutual is a request; accept flow ----------
await actor(PLAYER2);
const ppOpen=await open(PLAYER); assert.equal(ppOpen.route,'request');
const PP=ppOpen.conversation_id;
await actor(PLAYER);
await denied(()=>send(PP,mid(),'Too soon'),'42501');
await actor(PLAYER2); await send(PP,mid(),'Request from second');
await actor(PLAYER); assert.equal(await value('select public.hoop_dm_accept($1)',PP),true);
await send(PP,mid(),'Accepted reply');
// --- Routing: mutual player <-> coach is direct -------------------------------
await follow(PLAYER,'player',COACH); await follow(COACH,'player',PLAYER);
await actor(PLAYER);
const pcOpen=await open(COACH); assert.equal(pcOpen.route,'direct'); assert.equal(pcOpen.status,'accepted');
const PC=pcOpen.conversation_id;
await actor(COACH); await send(PC,mid(),'Accepted direct peer can send first');
await actor(PLAYER); await send(PC,mid(),'Coach hello');
const pcRow=(await inbox2()).find(r=>r.conversation_id===PC);
assert.equal(pcRow.role_class,'other'); assert.equal(pcRow.verified,true); assert.equal(pcRow.is_club,false);
// --- Club: direct, identity card, daily first-contact limit -------------------
await db.exec('reset role; update hoop_dm_private.role_policy set club_first_contacts_per_day=2; set role authenticated;');
await actor(CLUB);
const cpOpen=await open(PLAYER); assert.equal(cpOpen.route,'direct');
const CP=cpOpen.conversation_id;
await send(CP,mid(),'Club intro');
await actor(PLAYER);
const cpRow=(await inbox2()).find(r=>r.conversation_id===CP);
assert.equal(cpRow.is_club,true); assert.equal(cpRow.role_class,'club'); assert.equal(cpRow.team_label,'Front Office');
await actor(FAN); await value("select public.hoop_dm_privacy_set('following',null,null,null)");
await actor(CLUB);
const cfOpen=await open(FAN); assert.equal(cfOpen.route,'request','following privacy downgrades club direct when target does not follow back');
const CF=cfOpen.conversation_id;
await denied(()=>open(COACH),'54000');
await db.exec('reset role; update hoop_dm_private.role_policy set club_first_contacts_per_day=10; set role authenticated;');
await actor(COACH); await value("select public.hoop_dm_privacy_set('verified',null,null,null)");
await actor(CLUB);
const cgOpen=await open(COACH); assert.equal(cgOpen.route,'request','verified privacy downgrades unverified club');
await actor(PLAYER2); await value("select public.hoop_dm_privacy_set('following',null,null,null)");
await follow(PLAYER2,'team',CLUB);
await actor(CLUB);
const cp2Open=await open(PLAYER2); assert.equal(cp2Open.route,'direct','following privacy keeps direct when target follows sender');
// --- Agents ---------------------------------------------------------------------
await actor(AGENTU); await denied(()=>open(PLAYER),'42501');
await actor(AGENTV);
const apOpen=await open(PLAYER); assert.equal(apOpen.route,'request','verified agent non-mutual is a request');
const AP=apOpen.conversation_id;
const agentMsg=mid(); await send(AP,agentMsg,'Agent intro');
// --- Coach -> player2 non-mutual is a request ------------------------------------
await actor(COACH);
const gpOpen=await open(PLAYER2); assert.equal(gpOpen.route,'request');
// --- Privacy: verified downgrade on a mutual pair ---------------------------------
await follow(FAN,'player',COACH); await follow(COACH,'fan',FAN);
await actor(FAN);
const fgOpen=await open(COACH); assert.equal(fgOpen.route,'request','mutual direct downgraded by verified-only privacy');
// --- Privacy: no_one ---------------------------------------------------------------
await actor(FAN); await value("select public.hoop_dm_privacy_set('no_one',null,null,null)");
await actor(PLAYER2); await denied(()=>open(FAN),'42501');
await actor(PLAYER); await send(FP,mid(),'Existing accepted still sends');
await actor(FAN); await value("select public.hoop_dm_privacy_set('everyone',null,null,null)");
// --- Receipts / presence / typing ----------------------------------------------------
await actor(FAN); const rMsg=mid(); const rSent=await send(FP,rMsg,'Receipt check');
await actor(PLAYER); assert.ok(await value('select public.hoop_dm_read($1,$2,$3)',FP,rSent.created_at,rSent.id)>=1,'read-through marks the fan messages');
await actor(FAN);
let peer=await value('select public.hoop_dm_peer_state($1)',FP);
assert.equal(peer.receipts_allowed,true); assert.equal(peer.peer_read_through_id,rMsg);
assert.equal(peer.presence_allowed,true); assert.ok(String(peer.peer_last_seen_at).startsWith('2026-12-20T01:00:00'));
assert.equal(peer.typing_allowed,true);
await actor(PLAYER); await value('select public.hoop_dm_privacy_set(null,null,null,false)');
await actor(FAN); peer=await value('select public.hoop_dm_peer_state($1)',FP);
assert.equal(peer.receipts_allowed,false); assert.equal(peer.peer_read_through_at,null);
await actor(AGENTV); peer=await value('select public.hoop_dm_peer_state($1)',AP);
assert.equal(peer.receipts_allowed,false,'pending conversation withholds receipts');
await actor(PLAYER); await value('select public.hoop_dm_privacy_set(null,false,false,true)');
await actor(FAN); peer=await value('select public.hoop_dm_peer_state($1)',FP);
assert.equal(peer.peer_last_seen_at,null); assert.equal(peer.typing_allowed,false);
await actor(PLAYER); await value('select public.hoop_dm_privacy_set(null,true,true,true)');
// --- Idempotency + reply_to -------------------------------------------------------------
await actor(CLUB); const xMsg=mid(); await send(CP,xMsg,'Base message');
const zMsg=mid(); await send(CP,zMsg,'Other message');
await actor(PLAYER); const yMsg=mid();
const ySent=await send(CP,yMsg,'Replying',xMsg); assert.equal(ySent.reply_to_id,xMsg);
assert.deepEqual(await send(CP,yMsg,'Replying',xMsg),ySent,'idempotent retry returns the same row');
await denied(()=>send(CP,yMsg,'Changed body',xMsg),'22023');
await denied(()=>send(CP,yMsg,'Replying',zMsg),'22023');
await denied(()=>send(CP,mid(),'Bad reply',rMsg),'22023');
const cpHist=await history(CP); assert.equal(cpHist.find(r=>r.id===yMsg).reply_to_id,xMsg);
// --- Checks ------------------------------------------------------------------------------
await actor(PLAYER);
assert.equal(String(await value('select public.hoop_dm_check($1,true)',rMsg)),'1');
const fpHistP=await history(FP); const rRow=fpHistP.find(r=>r.id===rMsg);
assert.equal(String(rRow.check_count),'1'); assert.equal(rRow.checked_by_me,true);
assert.equal(String(await value('select public.hoop_dm_check($1,false)',rMsg)),'0');
await actor(COACH); await denied(()=>value('select public.hoop_dm_check($1,true)',rMsg),'42501');
await actor(AGENTV); await denied(()=>value('select public.hoop_dm_check($1,true)',agentMsg),'42501');
// --- Hide message ---------------------------------------------------------------------------
await actor(PLAYER); assert.equal(await value('select public.hoop_dm_hide_message($1)',rMsg),true);
assert.ok(!(await history(FP)).some(r=>r.id===rMsg),'hidden for the hider');
await actor(FAN); assert.ok((await history(FP)).some(r=>r.id===rMsg),'peer still sees it');
// --- Report message ----------------------------------------------------------------------------
await actor(PLAYER);
const rid=await value('select public.hoop_dm_report_message($1,$2)',m2,'Spam message');
assert.match(rid,/^[\da-f-]{36}$/);
await db.exec('reset role');
assert.equal(await value('select count(*)::int from public.profile_reports where profile_id=$1 and reason=$2',FAN,'[DM '+FP+'] Spam message'),1);
await db.exec('set role authenticated');
// --- Block reset ---------------------------------------------------------------------------------
await db.exec('reset role');
await query('insert into public.user_blocks values ($1,$2)',PLAYER,CLUB);
await db.exec('set role authenticated'); await actor(PLAYER);
await denied(()=>value('select public.hoop_dm_accept($1)',CP),'42501');
await db.exec('reset role');
await query('delete from public.user_blocks where blocker_id=$1 and blocked_id=$2',PLAYER,CLUB);
assert.equal(await value('select status from hoop_dm_private.conversations where id=$1',CP),'pending','block demotes accepted conversation; unblock does not restore it');
await db.exec('set role authenticated');
await actor(PLAYER); await denied(()=>send(CP,mid(),'Not yet'),'42501');
assert.equal(await value('select public.hoop_dm_accept($1)',CP),true);
await send(CP,mid(),'Re-accepted');
// --- Pins / archive / hide ---------------------------------------------------------------------------
await actor(PLAYER);
await value('select public.hoop_dm_conversation_state($1,true,null,null,null)',CP);
await value('select public.hoop_dm_conversation_state($1,true,null,null,null)',FP);
const page1=await inbox2(2);
assert.deepEqual(page1.map(r=>r.member_id),[CLUB,FAN]); assert.deepEqual(page1.map(r=>r.pin_rank),[1,2]);
const last=page1[page1.length-1];
const page2=await inbox2(2,last.pinned?0:1,last.pin_rank,last.last_message_at,last.conversation_id);
assert.ok(page2.length>=1); assert.ok(!page2.some(r=>page1.some(p=>p.conversation_id===r.conversation_id)),'cursor pages do not overlap');
await value('select public.hoop_dm_conversation_state($1,null,null,true,null)',FP);
assert.ok(!(await inbox2()).some(r=>r.conversation_id===FP),'archived hidden from inbox_v2');
await value('select public.hoop_dm_conversation_state($1,null,null,false,null)',FP);
await value('select public.hoop_dm_conversation_state($1,null,null,null,true)',CP);
assert.ok(!(await inbox2()).some(r=>r.conversation_id===CP),'hidden until a newer message arrives');
await actor(CLUB); await send(CP,mid(),'Fresh message');
await actor(PLAYER); assert.ok((await inbox2()).some(r=>r.conversation_id===CP),'newer message unhides');
// --- Unread: pending excluded, accepted counted ---------------------------------------------------------
const baseUnread=Number(await value('select public.hoop_dm_unread()'));
await actor(AGENTV); await send(AP,mid(),'More agent');
await actor(PLAYER); assert.equal(Number(await value('select public.hoop_dm_unread()')),baseUnread,'inbound pending not counted');
await actor(FAN); const uMsg=mid(); const uSent=await send(FP,uMsg,'Unread check');
await actor(PLAYER); assert.equal(Number(await value('select public.hoop_dm_unread()')),baseUnread+1,'accepted unread counted');
assert.equal(await value('select public.hoop_dm_read($1,$2,$3)',FP,uSent.created_at,uSent.id),1);
assert.equal(Number(await value('select public.hoop_dm_unread()')),baseUnread,'read clears');
// --- Search identity columns -----------------------------------------------------------------------------
await actor(PLAYER);
const found=await query('select * from public.hoop_dm_search($1)','@agentv');
assert.equal(found.length,1); assert.equal(found[0].role_class,'agent_scout'); assert.equal(found[0].verified,true);
console.log('DM-2 disposable Postgres: routing matrix, privacy downgrades, requests separation, decline silence, accept flow, idempotency + reply_to, receipts/presence gating, checks, hide, message report, block reset, pins/archive/hide, unread, search identity passed');
} finally { await db.close(); }
