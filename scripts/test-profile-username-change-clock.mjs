import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";

const runtime = process.env.HOOP_USERNAME_PGLITE;
if (!runtime) throw Error("Set HOOP_USERNAME_PGLITE to an installed PGlite entry point. No network database is used.");
const {PGlite} = await import(pathToFileURL(runtime).href);
const db = new PGlite();
const user="44000000-0000-4000-8000-000000000001";
const admin="44000000-0000-4000-8000-000000000002";
const moderator="44000000-0000-4000-8000-000000000003";
const run=sql=>db.exec(sql);
const deny=(sql,code)=>assert.rejects(()=>run(sql),error=>error.code===code);
const actor=(id,extras={})=>db.query("select set_config('request.jwt.claims',\$1,false)",
  [JSON.stringify({sub:id,role:"authenticated",...extras})]);
const migrations=new URL("../supabase/migrations/",import.meta.url);

try {
 await run(`
   create role anon; create role authenticated; create role service_role bypassrls;
   create schema auth; create schema private;
   create function auth.uid() returns uuid language sql stable as $$
     select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
   $$;
   create function auth.role() returns text language sql stable as $$
     select nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role'
   $$;
   grant usage on schema auth,private to authenticated,service_role,anon;
   create table public.profiles(id uuid primary key, username text unique, updated_at timestamptz,bio text);
   create table public.admin_roles(user_id uuid not null,role text not null);
   alter table public.profiles enable row level security;
   create policy own_profile on public.profiles for all to authenticated
     using(id=auth.uid()) with check(id=auth.uid());
   grant select, update on public.profiles to authenticated;
   insert into public.profiles(id,username) values ('${user}',null),('${admin}','clubinsider'),
     ('${moderator}','clubinsider_mod');
   insert into public.admin_roles values ('${admin}','admin'), ('${moderator}','moderator');
 `);
 for(const file of ["20261106170000_user_1_username_availability_and_recovery.sql","20261219120010_profile_username_change_clock.sql"])
   await run(await readFile(new URL(file,migrations),"utf8"));
 await run("set role authenticated");
 await actor(user,{user_metadata:{role:"admin"},app_metadata:{role:"admin"}});
 await run("select public.save_my_username('ProHooper')");
 await run("select public.save_my_username('ProHooper2')");
 await deny("select public.save_my_username('ProHooper3')","HC060");
 await deny("update public.profiles set username='prohooper3' where id=auth.uid()","HC060");
 await deny("update public.profiles set username=null where id=auth.uid()","22023");
 await deny("delete from private.profile_username_change_clock","42501");
 await run("update public.profiles set username='PROHOOPER2',bio='profile change' where id=auth.uid()");
 await actor(admin);
 await run("select public.save_my_username('clubinsider2')");
 await run("select public.save_my_username('clubinsider3')");
 await actor(moderator);
 await run("select public.save_my_username('clubinsider_mod2')");
 await deny("select public.save_my_username('clubinsider_mod3')","HC060");

 await run("reset role");
 await run(`update private.profile_username_change_clock
   set changed_at = clock_timestamp()-interval '1439 hours'
   where profile_id='${user}'`);
 await run("set role authenticated"); await actor(user);
 await deny("select public.save_my_username('prohooper3')","HC060");
 await run("reset role");
 await run(`update private.profile_username_change_clock
   set changed_at = clock_timestamp()-interval '1440 hours'
   where profile_id='${user}'`);
 await run("set role authenticated"); await actor(user);
 await deny("select public.save_my_username('clubinsider3')","23505");
 await run("select public.save_my_username('prohooper3')");
 await deny("select public.save_my_username('prohooper4')","HC060");

 await run("reset role"); await run("set role service_role");
 await deny("select * from private.profile_username_change_clock","42501");
 await run("reset role");
 await run(`delete from public.profiles where id='${user}'`);
 assert.equal((await db.query("select * from private.profile_username_change_clock where profile_id=\$1",[user])).rows.length,0);
 console.log("PASS initial setup, both write paths, 60-day boundary, trusted admin only, privacy, uniqueness, erasure");
}finally{await db.close();}

