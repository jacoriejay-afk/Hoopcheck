import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const {PGlite}=await import(process.env.GROUP_PHOTO_PGLITE||"@electric-sql/pglite");
const db=new PGlite();
const I=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [A,B,O,S,C,P,SP,CP,PP,C2,P2]=Array.from({length:11},(_,i)=>I(i+1));
const val=async(q,...p)=>Object.values((await db.query(q,p)).rows[0])[0];
const scope=(s=S,c=C,p=P)=>val("select hoopcheck_group_access.photo_pending_scope($1,$2,$3)",s,c,p);
const as=async id=>{await db.exec("reset role");await db.query("select set_config('test.actor',$1,false)",[id]);await db.exec("set role authenticated");};
try {
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema hoopcheck_security;create schema hoopcheck_group_access;");
 await db.exec(`
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
  create function public.confirm_active_account_session() returns boolean language sql stable as $$select coalesce(current_setting('test.session',true),'yes')='yes'$$;
  create function hoopcheck_security.mfa_satisfied() returns boolean language sql stable as $$select coalesce(current_setting('test.mfa',true),'yes')='yes'$$;
  create table public.profiles(id uuid primary key,moderation_status text);
  create table public.user_blocks(blocker_id uuid,blocked_id uuid);
  create table public.hoop_group_blocks(blocker_id uuid,blocked_id uuid);
  create table public.hoop_group_spaces(id uuid primary key,owner_id uuid,visibility text);
  create table public.hoop_group_channels(id uuid primary key,space_id uuid,visibility text);
  create table public.hoop_group_members(space_id uuid,user_id uuid);
  create table public.hoop_group_posts(id uuid primary key,channel_id uuid,author_id uuid,moderation_status text);
  create table hoopcheck_group_access.channel_grants(channel_id uuid,user_id uuid);
  create table hoopcheck_group_access.bans(space_id uuid,user_id uuid);`);
 await db.exec("CREATE FUNCTION hoopcheck_group_access.active() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$\n SELECT auth.uid() IS NOT NULL AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE\n$f$;\nCREATE FUNCTION hoopcheck_group_access.bilateral_block(p_a uuid,p_b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$\n SELECT EXISTS(SELECT FROM public.user_blocks WHERE (blocker_id=p_a AND blocked_id=p_b) OR (blocker_id=p_b AND blocked_id=p_a))\n OR EXISTS(SELECT FROM public.hoop_group_blocks WHERE (blocker_id=p_a AND blocked_id=p_b) OR (blocker_id=p_b AND blocked_id=p_a))\n$f$;\nCREATE FUNCTION hoopcheck_group_access.see_space(p_space uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$\n SELECT hoopcheck_group_access.active() AND EXISTS(SELECT FROM public.hoop_group_spaces s WHERE s.id=p_space AND\n (s.visibility='public' OR s.owner_id=auth.uid() OR EXISTS(SELECT FROM public.hoop_group_members m WHERE m.space_id=s.id AND m.user_id=auth.uid())))\n$f$;\nCREATE FUNCTION hoopcheck_group_access.see_channel(p_channel uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$\n SELECT hoopcheck_group_access.active() AND EXISTS(SELECT FROM public.hoop_group_channels c JOIN public.hoop_group_spaces s ON s.id=c.space_id\n WHERE c.id=p_channel AND hoopcheck_group_access.see_space(s.id) AND\n (c.visibility='public' OR s.owner_id=auth.uid() OR EXISTS(SELECT FROM hoopcheck_group_access.channel_grants g WHERE g.channel_id=c.id AND g.user_id=auth.uid())))\n$f$;\nCREATE FUNCTION hoopcheck_group_access.post_visible(p_channel uuid,p_author uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$\n SELECT hoopcheck_group_access.see_channel(p_channel) AND NOT hoopcheck_group_access.bilateral_block(auth.uid(),p_author)\n AND EXISTS(SELECT FROM public.hoop_group_channels c JOIN public.hoop_group_members m ON m.space_id=c.space_id\n WHERE c.id=p_channel AND m.user_id=auth.uid())\n$f$;");
 await db.exec("alter table public.hoop_group_posts enable row level security; create policy basic_post_read on public.hoop_group_posts for select to authenticated using(moderation_status='approved' or author_id=auth.uid()); create policy group_access_post_read on public.hoop_group_posts as restrictive for select to authenticated using(hoopcheck_group_access.post_visible(channel_id,author_id));");
 const sql=await readFile(new URL("./hoopgroups_photo_pending_scope_review_only.sql",import.meta.url),"utf8");
 assert.doesNotMatch(sql,/^\s*GRANT\s/im);await db.exec(sql);
 for(const role of ["anon","authenticated","service_role"])assert.equal(await val("select has_function_privilege($1,'hoopcheck_group_access.photo_pending_scope(uuid,uuid,uuid)','execute')",role),false);
 // Hypothetical fixture-only grants allow the signed invoker path to execute.
 await db.exec("grant usage on schema auth,hoopcheck_security,hoopcheck_group_access to authenticated;grant select on public.hoop_group_spaces,public.hoop_group_channels,public.hoop_group_posts,public.profiles,hoopcheck_group_access.bans to authenticated;grant execute on function hoopcheck_group_access.photo_pending_scope(uuid,uuid,uuid) to authenticated;");
 for(const id of [A,B,O])await db.query("insert into profiles values($1,'normal')",[id]);
 await db.query("insert into hoop_group_spaces values($1,$3,'public'),($2,$4,'private')",[S,SP,O,A]);
 await db.query("insert into hoop_group_channels values($1,$3,'public'),($2,$4,'private'),($5,$3,'private')",[C,CP,S,SP,C2]);
 await db.query("insert into hoop_group_posts values($1,$4,$6,'pending'),($2,$5,$6,'pending'),($3,$7,$6,'pending')",[P,PP,P2,C,CP,A,C2]);
 await db.query("insert into hoop_group_members values($1,$3),($1,$4),($2,$3)",[S,SP,A,B]);
 // Even a directly granted private channel member cannot use this first lane.
 await db.query("insert into hoopcheck_group_access.channel_grants values($1,$2)",[C2,A]);
 assert.equal(await scope(),false); // Owner/bypass role cannot pass effective-RLS check.
 await as(A);assert.equal(await scope(),true);
 for(const tuple of [[SP,C,P],[S,C2,P],[SP,CP,PP],[S,C2,P2],[S,C,PP],[S,C,I(100)]])assert.equal(await scope(...tuple),false);
 await as(B);assert.equal(await scope(),false);
 await as(O);assert.equal(await scope(),false);
 await as(A);
 await db.exec("select set_config('test.mfa','no',false)");assert.equal(await scope(),false);
 await db.exec("select set_config('test.mfa','yes',false),set_config('test.session','no',false)");assert.equal(await scope(),false);
 await db.exec("select set_config('test.session','yes',false)");
 await db.exec("reset role");await db.query("insert into hoopcheck_group_access.bans values($1,$2)",[S,A]);
 await as(A);assert.equal(await scope(),false);
 await db.exec("reset role");await db.exec("delete from hoopcheck_group_access.bans");await db.query("insert into user_blocks values($1,$2)",[O,A]);
 await as(A);assert.equal(await scope(),false);
 await db.exec("reset role");await db.exec("delete from user_blocks");await db.query("update profiles set moderation_status='suspended' where id=$1",[A]);
 await as(A);assert.equal(await scope(),false);
 await db.exec("reset role");await db.query("update profiles set moderation_status='normal' where id=$1",[A]);await db.query("delete from hoop_group_members where space_id=$1 and user_id=$2",[S,A]);
 await as(A);assert.equal(await scope(),false);
 for(const status of ["approved","rejected","removed"]){
  await db.exec("reset role");await db.query("insert into hoop_group_members values($1,$2)",[S,A]);await db.query("update hoop_group_posts set moderation_status=$1 where id=$2",[status,P]);
  await as(A);assert.equal(await scope(),false);
 }
 console.log("PASS HoopGroups photo contract: only exact signed pending author; held private/approved/rejected/removed and no default grants");

 await db.exec("reset role;create table auth.users(id uuid primary key);");
 await db.query("insert into auth.users values($1),($2),($3)",[A,B,O]);
 const reservationSql=await readFile(new URL("./hoopgroups_photo_reservation_review_only.sql",import.meta.url),"utf8");
 assert.doesNotMatch(reservationSql,/^\s*GRANT\s/im);
 await db.exec(reservationSql);
 for(const role of ["anon","authenticated","service_role"]){
  assert.equal(await val("select has_function_privilege($1,'hoopcheck_group_access.reserve_pending_photo(uuid,uuid,uuid,uuid,text,integer,text)','execute')",role),false);
  assert.equal(await val("select has_table_privilege($1,'hoopcheck_group_access.photo_reservations','select')",role),false);
  assert.equal(await val("select has_table_privilege($1,'hoopcheck_group_access.photo_reservations','insert')",role),false);
 }
 // Synthetic execute grants only. The caller has no post UPDATE privilege.
 await db.exec("grant select,insert on hoopcheck_group_access.photo_reservations to authenticated;grant execute on function hoopcheck_group_access.lock_own_pending_photo_post(uuid,uuid,uuid) to authenticated;grant execute on function hoopcheck_group_access.reserve_pending_photo(uuid,uuid,uuid,uuid,text,integer,text) to authenticated;");
 await db.query("update hoop_group_posts set moderation_status='pending' where id=$1",[P]);
 for(let i=0;i<14;i++)await db.query("insert into hoop_group_posts values($1,$2,$3,'pending')",[I(100+i),C,A]);
 const reserve=(post=P,request=I(300),bytes=4194304,digest='a'.repeat(64),space=S,channel=C,mime='image/jpeg')=>
  val("select hoopcheck_group_access.reserve_pending_photo($1,$2,$3,$4,$5,$6,$7)",space,channel,post,request,mime,bytes,digest);
 const bad=(task,code='42501')=>assert.rejects(task,{code});
 await as(A);
 assert.equal(await val("select has_table_privilege(current_user,'public.hoop_group_posts','update')"),false);
 const [first,again]=await Promise.all([reserve(),reserve()]);
 assert.deepEqual(again,first);assert.equal(first.state,"reserved");
 assert.deepEqual(Object.keys(first).sort(),["expiresAt","reservationId","state"]);
 assert.equal(await val("select count(*)::int from hoopcheck_group_access.photo_reservations"),1);
 await bad(()=>reserve(P,I(300),4194304,'b'.repeat(64)),'22023');
 await bad(()=>reserve(P,I(301)),'22023');
 await bad(()=>reserve(I(100),I(300)),'22023');
 await bad(()=>reserve(P,I(300),4194305),'22023');
 await bad(()=>reserve(P,I(300),4194304,'a'.repeat(64),S,C,'image/gif'),'22023');
 await bad(()=>reserve(P,I(300),4194304,'a'.repeat(64),SP,C));
 await bad(()=>reserve(P,I(300),4194304,'a'.repeat(64),S,C2));
 await as(B);await bad(()=>reserve());assert.equal(await val("select count(*)::int from hoopcheck_group_access.photo_reservations"),0);
 await as(A);
 for(const setting of ['test.mfa','test.session']){
  await db.query("select set_config($1,'no',false)",[setting]);await bad(()=>reserve());await db.query("select set_config($1,'yes',false)",[setting]);
 }
 const second=await reserve(I(100),I(301));assert.equal(second.state,"reserved");
 await bad(()=>reserve(I(101),I(302),12),'54000');
 const expireAll=async()=>{await db.exec("reset role; update hoopcheck_group_access.photo_reservations set created_at=statement_timestamp()-interval '16 minutes',expires_at=statement_timestamp()-interval '1 minute' where expires_at>clock_timestamp();");await as(A);};
 await expireAll();
 assert.deepEqual(await reserve(),{state:"expired"});await bad(()=>reserve(P,I(399)),'22023');
 const byCount=await Promise.allSettled([101,102,103,104,105].map(x=>reserve(I(x),I(x+201),12)));
 assert.equal(byCount.filter(result=>result.status==="fulfilled").length,4);
 assert.equal(byCount.find(result=>result.status==="rejected").reason.code,'54000');
 await expireAll();
 for(const x of [105,106,107,108,109,110]){assert.equal((await reserve(I(x),I(x+250),12)).state,"reserved");await expireAll();}
 await bad(()=>reserve(I(111),I(361),12),'54000');
 await db.exec("reset role");await db.query("update hoop_group_posts set moderation_status='approved' where id=$1",[P]);
 await as(A);await bad(()=>reserve());await bad(()=>reserve(P,I(400)));
 await db.exec("reset role");await db.query("delete from hoop_group_posts where id=$1",[P]);assert.equal(await val("select count(*)::int from hoopcheck_group_access.photo_reservations where post_id=$1",P),0);
 await db.query("delete from auth.users where id=$1",[A]);assert.equal(await val("select count(*)::int from hoopcheck_group_access.photo_reservations"),0);
 console.log("PASS HoopGroups photo reservation: ACL, exact signed scope, overlap convergence, conflict, expiry, active/byte/daily quotas, and FK cleanup");

}finally{await db.close();}
