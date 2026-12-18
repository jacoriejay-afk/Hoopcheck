import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const {PGlite}=await import(process.env.STORY_CHECK_PGLITE||"@electric-sql/pglite");
const db=new PGlite();
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const [author,viewer,other,outsider,photo,expired,held,reshared,wrongPhoto,video,community]=Array.from({length:11},(_,i)=>id(i+1));
const value=async(q,...a)=>Object.values((await db.query(q,a)).rows[0])[0];
const check=(post=photo,state=null)=>value("select private.story_check_viewer($1,$2)",post,state);
const total=(post=photo)=>value("select private.story_check_author_count($1)",post);
const deny=fn=>assert.rejects(fn,{code:"42501"});
const signIn=async who=>{await db.exec("reset role");await db.query("select set_config('test.actor',$1,false)",[who]);await db.exec("set role authenticated");};
const owner=()=>db.exec("reset role");
try {
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls; create schema auth;create schema private;create schema hoopcheck_security;");
 await db.exec("create table auth.users(id uuid primary key);\ncreate function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.actor',true),'')::uuid $$;\ncreate table public.profiles(id uuid primary key,account_type text);\ncreate table public.follow_relationships(follower_id uuid,target_id uuid,target_type text);\ncreate table public.user_blocks(blocker_id uuid,blocked_id uuid);\ncreate table public.feed_post_archives(user_id uuid,post_id uuid);\nalter table public.feed_post_archives enable row level security;\ncreate policy archive_own on public.feed_post_archives for select to authenticated using (user_id=auth.uid());\ncreate table public.feed_posts(id uuid primary key,author_id uuid,post_kind text,status text,community_visible boolean,expires_at timestamptz,shared_post_id uuid,video_url text,image_url text,image_urls jsonb);\ncreate function public.confirm_active_account_session() returns boolean language sql stable as $$select auth.uid() is not null and coalesce(current_setting('test.session',true),'yes')='yes'$$;\ncreate function hoopcheck_security.mfa_satisfied() returns boolean language sql stable as $$select coalesce(current_setting('test.mfa',true),'yes')='yes'$$;\ncreate function public.can_use_unified_hoopfeed() returns boolean language sql stable as $$select coalesce(current_setting('test.entitled',true),'yes')='yes'$$;\ncreate function public.is_current_user_admin_or_moderator() returns boolean language sql stable as $$select false$$;");
 await db.exec("create or replace function private.hoopfeed_can_read_author(p_author_id uuid)\nreturns boolean language sql stable security definer set search_path = ''\nas $$\n  select auth.uid() is not null\n    and not exists (\n      select 1 from public.user_blocks block\n      where (block.blocker_id = auth.uid() and block.blocked_id = p_author_id)\n         or (block.blocker_id = p_author_id and block.blocked_id = auth.uid())\n    )\n    and (\n      p_author_id = auth.uid()\n      or public.is_current_user_admin_or_moderator()\n      or exists (\n        select 1 from public.follow_relationships follow\n        join public.profiles author on author.id = follow.target_id\n        where follow.follower_id = auth.uid()\n          and follow.target_id = p_author_id\n          and follow.target_type in ('player', 'fan')\n          and follow.target_type = author.account_type\n      )\n    );\n$$;\nrevoke all on function private.hoopfeed_can_read_author(uuid) from public, anon;\ngrant execute on function private.hoopfeed_can_read_author(uuid) to authenticated;\n\n");
 await db.exec("alter table public.feed_posts enable row level security; create policy \"unified hoopfeed approved posts read\" on public.feed_posts for select to authenticated using (status='approved' and public.can_use_unified_hoopfeed() and private.hoopfeed_can_read_author(author_id));");
 const setup=await readFile(new URL("../supabase/candidates/hoop_story_private_checks_review_only.sql",import.meta.url),"utf8");await db.exec(setup);
 assert.doesNotMatch(setup,/^\s*GRANT\s/im);
 for(const role of ["anon","authenticated","service_role"]){
  assert.equal(await value("select has_function_privilege($1,'private.story_check_viewer(uuid,boolean)','execute')",role),false);
  assert.equal(await value("select has_function_privilege($1,'private.story_check_author_count(uuid)','execute')",role),false);
  assert.equal(await value("select has_table_privilege($1,'private.story_checks','select')",role),false);
 }
 await db.exec("grant usage on schema private,auth,hoopcheck_security to authenticated; grant select on public.feed_posts,public.feed_post_archives to authenticated; grant select,insert,delete on private.story_checks to authenticated; grant execute on function private.story_check_post_ok(public.feed_posts),private.story_check_viewer(uuid,boolean),private.story_check_author_count(uuid) to authenticated;");
 for(const profile of [author,viewer,other,outsider]){
  await db.query("insert into auth.users values($1)",[profile]);await db.query("insert into public.profiles values($1,'player')",[profile]);
 }
 for(const follower of [viewer,other])await db.query("insert into follow_relationships values($1,$2,'player')",[follower,author]);
 for(const post of [photo,expired,held,reshared,wrongPhoto,video,community]){
  const ref="hoopfeed-private-images/"+(post===wrongPhoto?viewer:author)+"/"+id(100)+".jpg";
  await db.query("insert into feed_posts values($1,$2,'story',$3,$4, now()+$5::interval,$6,$7,$8,jsonb_build_array($8::text))",[post,author,post===held?"held":"approved",post===community,post===expired?"-1 day":"1 day",post===reshared?photo:null,post===video?"protected-video-ref":null,ref]);
 }
 await signIn(viewer);
 assert.deepEqual(await check(),{checked:false});
 assert.deepEqual(await check(photo,true),{checked:true});
 assert.deepEqual(await check(photo,true),{checked:true});
 for(const post of [expired,held,reshared,wrongPhoto,video,community,id(900)])await deny(()=>check(post,true));
 await deny(()=>total());
 await signIn(other);assert.deepEqual(await check(),{checked:false});
 assert.equal(await value("select count(*)::int from private.story_checks"),0); // Hypothetical fixture grants still scope viewer rows.
 await signIn(outsider);await deny(()=>check(photo,true));await deny(()=>total());
 await signIn(author);await deny(()=>check(photo,true));assert.deepEqual(await total(),{count:1});await deny(()=>total(expired));
 await owner();await db.query("insert into user_blocks values($1,$2)",[author,viewer]);
 await signIn(viewer);await deny(()=>check());
 await signIn(author);assert.deepEqual(await total(),{count:0});
 await owner();await db.exec("delete from user_blocks");await db.query("insert into user_blocks values($1,$2)",[viewer,author]);
 await signIn(viewer);await deny(()=>check());
 await owner();await db.exec("delete from user_blocks");await db.query("insert into feed_post_archives values($1,$2)",[viewer,photo]);
 await signIn(viewer);await deny(()=>check(photo,false));
 await signIn(author);assert.deepEqual(await total(),{count:0});
 await owner();await db.exec("delete from feed_post_archives");
 await signIn(viewer);for(const setting of ["test.session","test.mfa","test.entitled"]){
  await db.query("select set_config($1,'no',false)",[setting]);await deny(()=>check(photo,true));await db.query("select set_config($1,'yes',false)",[setting]);
 }
 assert.deepEqual(await check(photo,false),{checked:false});assert.deepEqual(await check(photo,true),{checked:true});
 await owner();await db.query("delete from auth.users where id=$1",[viewer]);assert.equal(await value("select count(*)::int from private.story_checks"),0);
 await signIn(other);assert.deepEqual(await check(photo,true),{checked:true});
 await owner();await db.query("delete from feed_posts where id=$1",[photo]);assert.equal(await value("select count(*)::int from private.story_checks"),0);
 console.log("PASS private Story Check: signed fixture, exact original membership/audience, no identity list, denies and cascades");
}finally{await db.close();}
