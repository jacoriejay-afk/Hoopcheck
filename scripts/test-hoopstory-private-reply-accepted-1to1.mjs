import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db=new PGlite();
const ids=Array.from({length:18},(_,n)=>'00000000-0000-4000-8000-'+String(n+1).padStart(12,'0'));
const [viewer,author,third,valid,expired,unlisted,pending,reshared,archived,self,offlineStory,accepted,waiting,wrongPair,first,outgoing,otherAuthorStory,wrongKind]=ids;
const setup=`
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private; create schema hoopcheck_security;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.viewer',true),'')::uuid$$;
create function public.confirm_active_account_session() returns boolean language sql stable as $$select current_setting('test.session',true)='on'$$;
create function hoopcheck_security.mfa_satisfied() returns boolean language sql stable as $$select current_setting('test.mfa',true)='on'$$;
create function public.can_use_unified_hoopfeed() returns boolean language sql stable as $$select current_setting('test.paid',true)='on'$$;
create table public.fixture_blocks(actor uuid,target uuid);
create function private.post16_account_interaction_allowed(p uuid) returns boolean language sql stable security definer set search_path='' as
$$select not exists(select from public.fixture_blocks b where (b.actor=auth.uid() and b.target=p) or (b.actor=p and b.target=auth.uid()))$$;
create table public.feed_posts(id uuid primary key,author_id uuid,status text,post_kind text,shared_post_id uuid,created_at timestamptz,expires_at timestamptz);
create table public.fixture_visibility(post_id uuid,viewer_id uuid);
create table public.feed_post_archives(user_id uuid,post_id uuid);
create table public.player_contact_requests(id uuid primary key,requester_id uuid,player_id uuid,status text);
create table public.player_contact_messages(id uuid primary key,request_id uuid references public.player_contact_requests,sender_id uuid,body text,attachment_path text,moderation_status text);
create table public.fixture_alert(user_id uuid,message_id uuid,notice text);
create function private.fixture_alert() returns trigger language plpgsql security definer set search_path='' as $$begin
 insert into public.fixture_alert select case when r.requester_id=new.sender_id then r.player_id else r.requester_id end,new.id,'New HoopChat message' from public.player_contact_requests r where r.id=new.request_id;
 return new;
end$$;
create trigger fixture_alert after insert on public.player_contact_messages for each row execute function private.fixture_alert();
alter table public.feed_posts enable row level security;
alter table public.feed_post_archives enable row level security;
alter table public.player_contact_requests enable row level security;
alter table public.player_contact_messages enable row level security;
create policy fixture_feed on public.feed_posts for select to authenticated using (exists (select from public.fixture_visibility v where v.post_id=feed_posts.id and v.viewer_id=auth.uid()));
create policy fixture_archive on public.feed_post_archives for select to authenticated using (user_id=auth.uid());
create policy fixture_pair on public.player_contact_requests for select to authenticated using (auth.uid() in(requester_id,player_id));
create policy fixture_message_read on public.player_contact_messages for select to authenticated using (exists (select from public.player_contact_requests r where r.id=player_contact_messages.request_id and r.status='accepted'));
create policy fixture_message_write on public.player_contact_messages for insert to authenticated with check (sender_id=auth.uid() and moderation_status='approved' and attachment_path is null and exists(select from public.player_contact_requests r where r.id=player_contact_messages.request_id and r.status='accepted' and auth.uid() in(r.requester_id,r.player_id)));
grant usage on schema auth,private,hoopcheck_security to authenticated;
grant select on public.feed_posts,public.fixture_visibility,public.feed_post_archives,public.player_contact_requests,public.player_contact_messages to authenticated;
grant insert on public.player_contact_messages to authenticated;
insert into public.player_contact_requests values ('${accepted}','${viewer}','${author}','accepted'),('${waiting}','${viewer}','${author}','pending'),('${wrongPair}','${viewer}','${third}','accepted');
insert into public.feed_posts values
 ('${valid}','${author}','approved','story',null,now()-interval '1 hour',now()+interval '23 hours'),
 ('${expired}','${author}','approved','story',null,now()-interval '25 hours',now()-interval '1 hour'),
 ('${unlisted}','${author}','approved','story',null,now()-interval '1 hour',now()+interval '23 hours'),
 ('${pending}','${author}','pending','story',null,now()-interval '1 hour',now()+interval '23 hours'),
 ('${reshared}','${author}','approved','story','${valid}',now()-interval '1 hour',now()+interval '23 hours'),
 ('${archived}','${author}','approved','story',null,now()-interval '1 hour',now()+interval '23 hours'),
 ('${self}','${viewer}','approved','story',null,now()-interval '1 hour',now()+interval '23 hours'),
 ('${offlineStory}','${author}','approved','story',null,now()-interval '1 hour',now()+interval '22 hours'),
 ('${otherAuthorStory}','${third}','approved','story',null,now()-interval '1 hour',now()+interval '23 hours'),
 ('${wrongKind}','${author}','approved','discussion',null,now()-interval '1 hour',now()+interval '23 hours');
insert into public.fixture_visibility select id,'${viewer}' from public.feed_posts where id<>'${unlisted}';
insert into public.feed_post_archives values ('${viewer}','${archived}');
`;
const path=new URL('../supabase/candidates/hoopstory_private_reply_accepted_hoopchat_review_only.sql',import.meta.url);
try {
 await db.exec(setup);
 await db.exec(await readFile(path,'utf8'));
 assert.equal((await db.query("select has_function_privilege('authenticated','public.reply_to_story_via_accepted_hoopchat(uuid,uuid,uuid,text)','EXECUTE') as allowed")).rows[0].allowed,false,'candidate grants nothing');
 await db.exec("grant execute on function public.reply_to_story_via_accepted_hoopchat(uuid,uuid,uuid,text) to authenticated");
 const setting=(k,v)=>db.query(`select set_config('test.${k}',$1,false)`,[v]);
 await setting('viewer',viewer); await setting('session','on'); await setting('mfa','on'); await setting('paid','on');
 const asMember=()=>db.exec('set role authenticated'),admin=()=>db.exec('reset role');
 const reply=async (story=valid,pair=accepted,id=outgoing,body='Good game')=>(await db.query('select public.reply_to_story_via_accepted_hoopchat($1,$2,$3,$4) as receipt',[story,pair,id,body])).rows[0].receipt;
 await asMember();
 for(const bad of [expired,unlisted,pending,reshared,archived,self,offlineStory,otherAuthorStory,wrongKind])assert.equal(await reply(bad),null,bad);
 assert.equal(await reply(valid,waiting),null,'request must be accepted');
 assert.equal(await reply(valid,wrongPair),null,'request must match exact author');
 assert.equal(await reply(valid,accepted,outgoing,' '.repeat(2)),null,'no blank/private media payload');
 assert.equal(await reply(valid,accepted,outgoing,'x'.repeat(2001)),null,'bounded text');
 assert.equal(await reply(valid,accepted,null),null,'explicit request ID necessary');
 for(const key of ['mfa','session','paid']){await setting(key,'off');assert.equal(await reply(),null,key);await setting(key,'on');}
 for(const pair of [[viewer,author],[author,viewer]]){
  await admin(); await db.query('insert into public.fixture_blocks values($1,$2)',pair);await asMember();
  assert.equal(await reply(),null,'both block directions');await admin();await db.exec('delete from public.fixture_blocks');await asMember();
 }
 assert.equal(await reply(valid,accepted,first,'  Good game  '),first);
 assert.equal(await reply(valid,accepted,first),first,'idempotent same text');
 assert.equal(await reply(valid,accepted,first,'Different text'),null,'no false retry success');
 assert.equal(await reply(expired,accepted,first),null,'a receipt is also Story-scoped and expiry checked');
 await admin();
 assert.deepEqual((await db.query('select request_id,sender_id,body,attachment_path from public.player_contact_messages')).rows,[{request_id:accepted,sender_id:viewer,body:'Good game',attachment_path:null}]);
 assert.deepEqual((await db.query('select * from public.fixture_alert')).rows,[{user_id:author,message_id:first,notice:'New HoopChat message'}]);
 await setting('viewer',third); await asMember(); assert.equal(await reply(),null,'inadmissible caller');
 assert.equal((await db.query('select count(*)::int as n from public.player_contact_messages')).rows[0].n,0,'third party does not see reply');
 console.log('PASS 28 review-only private Story reply checks (no production connection)');
} finally {await db.close();}
