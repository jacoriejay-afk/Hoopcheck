import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
const {PGlite}=await import(process.env.REVIEW_COHORT_PGLITE||"@electric-sql/pglite");
const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",session="33333333-3333-4333-8333-333333333333",foreign="44444444-4444-4444-8444-444444444444";
const issuer="https://oibsppyngtbfaitlxlvl.supabase.co/auth/v1",gen="fixture-generation-001";
test("fixture registry remains dark, enforces exact live session and row ownership, preserves ordinary RLS, and revokes fail-closed",async()=>{
 const db=new PGlite();
 try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
   CREATE SCHEMA auth;
   CREATE TABLE auth.mfa_factors(user_id uuid,status text);
   CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT COALESCE(NULLIF(current_setting('fixture.jwt',true),''),'{}')::jsonb$$;
   CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT (auth.jwt()->>'sub')::uuid$$;
   GRANT USAGE ON SCHEMA auth TO authenticated;
   GRANT EXECUTE ON FUNCTION auth.jwt(),auth.uid() TO authenticated;
   CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.active',true)='true'$$;
   CREATE FUNCTION public.get_current_user_admin_role() RETURNS text LANGUAGE sql STABLE AS $$SELECT NULLIF(current_setting('fixture.admin',true),'')$$;
   CREATE TABLE public.app_review_cohort_disconnected_fixture_marker(marker boolean);
   CREATE TABLE public.fixture_profiles(id uuid PRIMARY KEY,owner_id uuid NOT NULL);
   ALTER TABLE public.fixture_profiles ENABLE ROW LEVEL SECURITY;
   GRANT SELECT ON public.fixture_profiles TO authenticated;
   CREATE POLICY owner_existing ON public.fixture_profiles TO authenticated USING(owner_id=auth.uid());
   INSERT INTO public.fixture_profiles VALUES ('${owner}','${owner}'),('${other}','${other}'),('${foreign}','${owner}');`);
  const sql=await readFile(new URL("../appstore_review_cohort_registry_fixture_only.sql",import.meta.url),"utf8");
  assert.match(sql,/ROLLBACK;\s*$/);assert.match(sql,/BEGIN;/);
  // Only this disposable engine holds the transaction past the final rollback
  // marker for assertions. No remote DB, credentials, or actual schema used.
  await db.exec(sql.replace(/ROLLBACK;\s*$/,""));
  await db.exec(`CREATE POLICY review_overlay ON public.fixture_profiles AS RESTRICTIVE FOR SELECT TO authenticated
     USING(NOT public.app_review_is_subject() OR public.app_review_resource_authorized('own-profile',id,owner_id));`);
  const claims=(override={})=>({sub:owner,iss:issuer,role:"authenticated",aud:"authenticated",is_anonymous:false,aal:"aal1",session_id:session,exp:Math.floor(Date.now()/1000)+600,...override});
  const ctx=async(c=claims(),active=true,admin="")=>{
    await db.exec("RESET ROLE;");
    await db.query("SELECT set_config('fixture.jwt',$1,false),set_config('fixture.active',$2,false),set_config('fixture.admin',$3,false)",[JSON.stringify(c),String(active),admin]);
    await db.exec("SET ROLE authenticated;");
  };
  const get=async()=> (await db.query("SELECT id FROM public.fixture_profiles ORDER BY id")).rows.map(x=>x.id);
  const allowed=async(kind="own-profile",id=owner,rowOwner=owner)=>(await db.query("SELECT public.app_review_resource_authorized($1,$2,$3) v",[kind,id,rowOwner])).rows[0].v;
  const denied=async statement=>{
    await db.exec("RESET ROLE; SAVEPOINT terminal_deny;");
    await assert.rejects(db.exec(statement),/terminal/);
    await db.exec("ROLLBACK TO SAVEPOINT terminal_deny; RELEASE SAVEPOINT terminal_deny;");
  };
  await ctx();assert.deepEqual(await get(),[owner,foreign]);assert.equal(await allowed(),false); // ordinary existing policy, not a grant
  await db.exec("RESET ROLE;");
  await db.query("INSERT INTO hoopcheck_app_review_private.subjects(owner_id) VALUES($1)",[owner]);
  await denied("DELETE FROM hoopcheck_app_review_private.subjects");
  await denied("UPDATE hoopcheck_app_review_private.subjects SET designated_at=now()-interval '1 day'");
  await ctx();assert.deepEqual(await get(),[]);assert.equal(await allowed(),false); // registered reviewer held even when disabled
  await db.exec("RESET ROLE;");
  await db.query("INSERT INTO hoopcheck_app_review_private.enrollments(owner_id,generation,issuer,created_at,expires_at) VALUES($1,$2,$3,now(),now()+interval '1 day')",[owner,gen,issuer]);
  await db.query("INSERT INTO hoopcheck_app_review_private.sessions(owner_id,generation,session_id,bound_at,expires_at) VALUES($1,$2,$3,now(),now()+interval '5 minutes')",[owner,gen,session]);
  await db.query("INSERT INTO hoopcheck_app_review_private.resources(owner_id,generation,kind,resource_id,resource_owner,expires_at) VALUES($1,$2,'own-profile',$1,$1,now()+interval '1 day')",[owner,gen]);
  await ctx();assert.equal(await allowed(),false);assert.deepEqual(await get(),[]); // settings still off
  await db.exec("RESET ROLE; UPDATE hoopcheck_app_review_private.settings SET enabled=true;");
  await ctx();assert.equal(await allowed(),true);assert.deepEqual(await get(),[owner]);
  for(const [kind,id,rowOwner] of [["own-membership",owner,owner],["own-profile",other,other],["own-profile",owner,other],["own-profile",foreign,owner],["feed-post",owner,owner]])assert.equal(await allowed(kind,id,rowOwner),false);
  for(const change of [{iss:"https://ucbdceaieyenljcwlhnj.supabase.co/auth/v1"},{session_id:foreign},{role:"service_role"},{aud:"service_role"},{is_anonymous:true},{aal:"aal3"},{client_id:"foreign"},{exp:"bad"},{exp:0}]) {
   await ctx(claims(change));assert.deepEqual(await get(),[]);assert.equal(await allowed(),false);
  }
  await ctx(claims(),false);assert.deepEqual(await get(),[]);await ctx(claims(),true,"admin");assert.deepEqual(await get(),[]);
  await db.exec("RESET ROLE;");await db.query("INSERT INTO auth.mfa_factors VALUES($1,'verified')",[owner]);
  await ctx();assert.deepEqual(await get(),[]);await ctx(claims({aal:"aal2"}));assert.deepEqual(await get(),[owner]);
  await db.exec("RESET ROLE; DELETE FROM auth.mfa_factors;");
  await ctx(claims({sub:other}));assert.deepEqual(await get(),[other]);assert.equal(await allowed(),false); // ordinary peer unaffected
  await ctx();assert.equal(await allowed(),true);
  // Independently exercise expiry and each terminal action; never undo a
  // revocation by reactivating the same row. Savepoints are fixture-only.
  await db.exec("RESET ROLE; SAVEPOINT expiry_fixture;");
  await db.query("INSERT INTO hoopcheck_app_review_private.sessions(owner_id,generation,session_id,bound_at,expires_at) VALUES($1,$2,$3,now()-interval '10 minutes',now()-interval '5 minutes')",[owner,gen,foreign]);
  await ctx(claims({session_id:foreign}));assert.deepEqual(await get(),[]);
  await db.exec("RESET ROLE; ROLLBACK TO SAVEPOINT expiry_fixture; RELEASE SAVEPOINT expiry_fixture;");
  await denied("UPDATE hoopcheck_app_review_private.sessions SET expires_at=expires_at-interval '1 second'");
  await denied("UPDATE hoopcheck_app_review_private.enrollments SET expires_at=expires_at+interval '1 day'");
  await denied("UPDATE hoopcheck_app_review_private.resources SET expires_at=expires_at+interval '1 day'");
  await denied("DELETE FROM hoopcheck_app_review_private.resources");
  await denied("TRUNCATE hoopcheck_app_review_private.resources");
  await db.exec("RESET ROLE; SAVEPOINT terminal_resource; UPDATE hoopcheck_app_review_private.resources SET revoked_at=now();");
  await ctx();assert.deepEqual(await get(),[]);assert.equal(await allowed(),false);
  await denied("UPDATE hoopcheck_app_review_private.resources SET revoked_at=NULL");
  await db.exec("RESET ROLE; ROLLBACK TO SAVEPOINT terminal_resource; RELEASE SAVEPOINT terminal_resource;");
  await db.exec("RESET ROLE; SAVEPOINT terminal_session; UPDATE hoopcheck_app_review_private.sessions SET revoked_at=now();");
  await ctx();assert.deepEqual(await get(),[]);assert.equal(await allowed(),false);
  await denied("UPDATE hoopcheck_app_review_private.sessions SET revoked_at=NULL");
  await denied("DELETE FROM hoopcheck_app_review_private.sessions");
  await db.exec("RESET ROLE; ROLLBACK TO SAVEPOINT terminal_session; RELEASE SAVEPOINT terminal_session;");
  await db.exec("RESET ROLE; SAVEPOINT terminal_enrollment; UPDATE hoopcheck_app_review_private.enrollments SET revoked_at=now();");
  await ctx();assert.deepEqual(await get(),[]);
  await denied("UPDATE hoopcheck_app_review_private.enrollments SET revoked_at=NULL");
  await db.exec("RESET ROLE; ROLLBACK TO SAVEPOINT terminal_enrollment; RELEASE SAVEPOINT terminal_enrollment;");
  await db.exec("RESET ROLE; UPDATE hoopcheck_app_review_private.subjects SET retired_at=now();");
  await ctx();assert.deepEqual(await get(),[]);assert.equal(await allowed(),false);
  await denied("UPDATE hoopcheck_app_review_private.subjects SET retired_at=NULL");
  // Catalog-only direct grants: no registry table privilege and no private
  // generation execution. No service role or anon public grant.
  await db.exec("RESET ROLE;");
  const priv=(await db.query("SELECT has_table_privilege('authenticated','hoopcheck_app_review_private.resources','SELECT') a,has_table_privilege('service_role','hoopcheck_app_review_private.resources','INSERT') b,has_function_privilege('anon','public.app_review_resource_authorized(text,uuid,uuid)','EXECUTE') c,has_function_privilege('authenticated','hoopcheck_app_review_private.current_generation()','EXECUTE') d")).rows[0];
  assert.deepEqual(priv,{a:false,b:false,c:false,d:false});
  await db.exec("ROLLBACK;");
 }finally{await db.close()}
});
