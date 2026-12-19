import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const db=new PGlite();
const q=(sql)=>db.exec(sql);
const s='hoopcheck_reel_submission_private';
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const file=(path)=>readFile(new URL(path,import.meta.url),'utf8');
const fixture=await file('../../supabase/tests/hoopreels_user_submission_isolated.sql');
const first=fixture.indexOf('BEGIN;');
await q(fixture.slice(first,fixture.indexOf('\\ir')).replace(/^BEGIN;\s*/, ''));
await q('create table auth.users (id uuid primary key);');
await q(await file('../../supabase/candidates/hoopreels_user_submission_review_only.sql'));
await q(`alter table ${s}.config
 add worker_enabled boolean not null default false, add review_enabled boolean not null default false,
 add publication_enabled boolean not null default false, add cleanup_enabled boolean not null default false,
 add lifetime_budget integer not null default 0, add lifetime_used integer not null default 0;
 create table public.creator_profiles(profile_id uuid primary key,is_published boolean not null);
 grant usage on schema auth to authenticated;`);
await q(await file('./before.sql'));
await q(await file('../../supabase/candidates/reel_production_intake_fence_review_only.sql'));
await q(await file('../../supabase/candidates/hoopreels_creator_intake_review_only.sql'));
await q(`insert into public.profiles
 select id,account_type,adult,moderation from (values
 ('${id(1)}'::uuid,'player',true,'normal'),('${id(2)}','coach',true,'normal'),
 ('${id(3)}','fan',true,'normal'),('${id(4)}','agent',false,'normal'),('${id(5)}','fan',true,'restricted'),
 ('${id(6)}','team_manager',true,'normal'),('${id(7)}','fan',true,'normal')) p(id,account_type,adult,moderation);
 insert into auth.users values ('${id(1)}');
 insert into public.creator_profiles select id,id<>'${id(6)}' from public.profiles where id<>'${id(1)}';
 insert into public.feed_posts select gen_random_uuid(),id,'Pro Hooper',now(),'approved',null,null,'post',
  'hoopfeed-private-videos/'||id||'/'||gen_random_uuid()||'.mp4' from public.profiles;
 insert into storage.objects select gen_random_uuid(),'hoopfeed-private-videos',substring(video_url from 25),'v1',now(),'{"size":100}',null,false from public.feed_posts;
 update ${s}.config set enabled=true;
 update ${s}.owner_pilot_intake set enabled=true,owner_id='${id(1)}';`);
const post=async(n)=>(await db.query('select id from public.feed_posts where author_id=$1',[id(n)])).rows[0].id;
const posts=await Promise.all(Array.from({length:7},(_,i)=>post(i+1)));
const actor=(n,extra='')=>q(`reset role; set test.owner='${id(n)}';set test.role='authenticated';
 set test.paid='true';set test.active='true';set test.mfa='true'; ${extra} set role authenticated;`);
const root=(sql)=>q('reset role; '+sql);
const allowed=async()=>(await db.query('select public.my_creator_reel_workspace_enabled() as v')).rows[0].v;
const rpc=async(a,p=null,c=false)=>(await db.query('select public.reel_submission_execute($1,$2,$3) as v',[a,p,c])).rows[0].v;
const denied=(p)=>assert.rejects(p,e=>e.code==='42501');

try{
  await actor(2);assert.equal(await allowed(),false);await denied(rpc('submit',posts[1],true));
  await actor(1);assert.equal((await rpc('get',posts[0]))[0]?.state,'eligible');
  assert.equal((await rpc('submit',posts[0],true)).state,'pending_review');
  await root(`update ${s}.creator_intake set enabled=true,intake_limit=2`);
  for(const [n,extra] of [[4,''],[5,''],[6,''],[2,"set test.paid='false';"],[2,"set test.mfa='false';"],[2,"set test.active='false';"]]){
    await actor(n,extra);assert.equal(await allowed(),false);await denied(rpc('submit',posts[n-1],true));
  }
  await root(`insert into hoopcheck_deletion_private.frozen_accounts(owner_id) values ('${id(7)}')`);
  await actor(7);assert.equal(await allowed(),false);await denied(rpc('submit',posts[6],true));
  await root(`update ${s}.config set worker_enabled=true`);
  await actor(2);assert.equal(await allowed(),false);await denied(rpc('submit',posts[1],true));
  await root(`update ${s}.config set worker_enabled=false`);
  for(const n of [2,3]){
    await actor(n);assert.equal(await allowed(),true);
    assert.deepEqual(await rpc('get',posts[0]),[]);
    await denied(rpc('submit',posts[0],true));
    await assert.rejects(rpc('submit',posts[n-1],false),e=>e.code==='22023');
    assert.equal((await rpc('get',posts[n-1]))[0]?.state,'eligible');
    assert.equal((await rpc('submit',posts[n-1],true)).state,'pending_review');
  }
  await root(`update public.creator_profiles set is_published=false where profile_id='${id(2)}';
    delete from hoopcheck_deletion_private.frozen_accounts where owner_id='${id(7)}'`);
  await actor(2,"set test.paid='false';");
  assert.equal(await allowed(),true);assert.equal((await rpc('withdraw',posts[1])).state,'withdrawn');
  await actor(7);assert.equal(await allowed(),false);await denied(rpc('submit',posts[6],true));
  await denied(q(`update ${s}.creator_intake set accepted_count=0`));
  await root('set role anon');
  await denied(db.query('select public.my_creator_reel_workspace_enabled()'));
  await root('');
  const count=await db.query(`select accepted_count from ${s}.creator_intake`);
  assert.equal(count.rows[0].accepted_count,2);
  console.log('PASS: adult creator roles, pilot preserved, owner/consent/MFA/paid restrictions, worker hold, cap and withdrawal.');
} finally {await db.close();}
