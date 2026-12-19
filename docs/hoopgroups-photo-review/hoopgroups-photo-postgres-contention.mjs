import assert from "node:assert/strict";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";
const dir=await mkdtemp(join(tmpdir(),"hc-photo-two-conn-"));
const dbname="hoopcheck_photo_lock_fixture";
const port=59419;
const config={host:"127.0.0.1",port,user:"postgres",password:"fixture_only",database:dbname};
const local=new EmbeddedPostgres({databaseDir:dir,user:config.user,password:config.password,port,persistent:false,autoRehydrateSymlinks:true,initdbFlags:["--auth-local=trust","--auth-host=trust"],postgresFlags:["-h","127.0.0.1","-c","unix_socket_directories="],onLog:line=>process.stderr.write(line),onError:error=>process.stderr.write(String(error))});
const I=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const [A,B,O,S,C,P,P2,P3,Q,Q2,Q3]=Array.from({length:11},(_,i)=>I(i+1));
const clients=[];
const value=async(conn,sql,args=[])=>Object.values((await conn.query(sql,args)).rows[0])[0];
const reserve=(conn,post=P,request=Q,digest='a'.repeat(64))=>value(conn,"select hoopcheck_group_access.reserve_pending_photo($1,$2,$3,$4,$5,$6,$7)",[S,C,post,request,"image/jpeg",32000,digest]);
const signed=async(conn,actor)=>{await conn.query("select set_config('test.actor',$1,false)",[actor]);await conn.query("set role authenticated");};
async function waiting(admin,blocked,blocker){
 for(let i=0;i<100;i++){
  const ok=await value(admin,"select $2::int=ANY(pg_blocking_pids($1::int))",[blocked.processID,blocker.processID]);
  if(ok)return;
  await delay(20);
 }
 throw Error("Expected independent PostgreSQL transaction to be blocked");
}
try {
 await local.initialise();await local.start();await local.createDatabase(dbname);
 for(let i=0;i<3;i++){const c=new pg.Client(config);await c.connect();clients.push(c);}
 const [admin,a,b]=clients;
 assert.equal(await value(admin,"select current_database()"),dbname);
 assert.equal(await value(admin,"select inet_server_addr()::text"),"127.0.0.1/32");
 const pgVersion=await value(admin,"show server_version");
 // Reuse the prior fixture's literal DDL and exact vendored canonical helpers;
 // do not evaluate any JS or seed/call an existing database.
 const fixture=await readFile(new URL("./hoopgroups-photo-pending-scope-isolated.mjs",import.meta.url),"utf8");
 const setup=fixture.match(/await db\.exec\((\x60\s*create function auth\.uid\(\)[\s\S]*?\x60)\);/)?.[1]?.slice(1,-1);
 const helpers=fixture.match(/await db\.exec\(("(?:[^"\\]|\\.)*CREATE FUNCTION hoopcheck_group_access\.active(?:[^"\\]|\\.)*")\);/)?.[1];
 if(!setup||!helpers)throw Error("Missing local fixture DDL");
 await admin.query("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema hoopcheck_security;create schema hoopcheck_group_access;");
 await admin.query(setup);await admin.query(JSON.parse(helpers));
 await admin.query("create table auth.users(id uuid primary key);alter table public.hoop_group_posts enable row level security;create policy basic_post_read on public.hoop_group_posts for select to authenticated using(moderation_status='approved' or author_id=auth.uid());create policy group_access_post_read on public.hoop_group_posts as restrictive for select to authenticated using(hoopcheck_group_access.post_visible(channel_id,author_id));");
 for(const path of ["hoopgroups_photo_pending_scope_review_only.sql","hoopgroups_photo_reservation_review_only.sql"])await admin.query(await readFile(new URL("./"+path,import.meta.url),"utf8"));
 for(const role of ["anon","authenticated","service_role"]){
  assert.equal(await value(admin,"select has_function_privilege($1,'hoopcheck_group_access.reserve_pending_photo(uuid,uuid,uuid,uuid,text,integer,text)','execute')",[role]),false);
  assert.equal(await value(admin,"select has_function_privilege($1,'hoopcheck_group_access.lock_own_pending_photo_post(uuid,uuid,uuid)','execute')",[role]),false);
 }
 // Synthetic invocation of private functions only. Never grant update on posts.
 await admin.query("grant usage on schema auth,hoopcheck_security,hoopcheck_group_access to authenticated;grant select on public.hoop_group_spaces,public.hoop_group_channels,public.hoop_group_posts,public.profiles,hoopcheck_group_access.bans to authenticated;grant select,insert on hoopcheck_group_access.photo_reservations to authenticated;grant execute on function hoopcheck_group_access.photo_pending_scope(uuid,uuid,uuid),hoopcheck_group_access.lock_own_pending_photo_post(uuid,uuid,uuid),hoopcheck_group_access.reserve_pending_photo(uuid,uuid,uuid,uuid,text,integer,text) to authenticated;");
 for(const id of [A,B,O]){await admin.query("insert into auth.users values($1)",[id]);await admin.query("insert into profiles values($1,'normal')",[id]);}
 await admin.query("insert into hoop_group_spaces values($1,$2,'public')",[S,O]);
 await admin.query("insert into hoop_group_channels values($1,$2,'public')",[C,S]);
 await admin.query("insert into hoop_group_members values($1,$2),($1,$3)",[S,A,B]);
 await admin.query("insert into hoop_group_posts values($1,$4,$5,'pending'),($2,$4,$5,'pending'),($3,$4,$6,'pending')",[P,P2,P3,C,A,B]);

 await signed(a,A);await signed(b,A);
 assert.equal(await value(a,"select has_table_privilege(current_user,'public.hoop_group_posts','update')"),false);
 await a.query("begin");const first=await reserve(a);
 const retry=reserve(b); retry.catch(()=>{});
 await waiting(admin,b,a);
 await a.query("commit");
 assert.deepEqual(await retry,first);
 assert.equal(await value(admin,"select count(*)::int from hoopcheck_group_access.photo_reservations"),1);
 await assert.rejects(()=>reserve(b,P,Q,"b".repeat(64)),{code:"22023"});

 await admin.query("begin");
 await admin.query("update hoop_group_posts set moderation_status='approved' where id=$1",[P2]);
 const afterApproval=reserve(b,P2,Q2);afterApproval.catch(()=>{});
 await waiting(a,b,admin);
 await admin.query("commit");
 await assert.rejects(afterApproval,{code:"42501"});
 assert.equal(await value(admin,"select count(*)::int from hoopcheck_group_access.photo_reservations where post_id=$1",[P2]),0);

 await b.query("reset role");await signed(b,B);
 await assert.rejects(()=>reserve(b),{code:"42501"});
 assert.equal(await value(b,"select count(*)::int from hoopcheck_group_access.photo_reservations"),0);
 assert.equal((await reserve(b,P3,Q3)).state,"reserved");
 await admin.query("update hoopcheck_group_access.photo_reservations set created_at=statement_timestamp()-interval '16 minutes',expires_at=statement_timestamp()-interval '1 minute' where post_id=$1",[P]);
 assert.deepEqual(await reserve(a),{state:"expired"});
 console.log("PASS real PostgreSQL "+pgVersion+" separate connection contention, approval interlock, expiry, and no caller post UPDATE");
}catch(error){
 throw Error("Disposable PostgreSQL fixture failed",{cause:error});
}finally{
 await Promise.allSettled(clients.map(conn=>conn.end()));
 await local.stop().catch(()=>{});await rm(dir,{recursive:true,force:true});
}
