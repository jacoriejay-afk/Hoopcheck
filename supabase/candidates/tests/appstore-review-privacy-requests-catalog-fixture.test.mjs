import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const read=p=>readFile(new URL(p,import.meta.url),"utf8");
const registry=await read("../appstore_review_cohort_registry_fixture_only.sql");
const recovery=await read("../appstore_review_privacy_requests_catalog_recovery_fixture_only.sql");
// Exact Test catalog function definitions, copied as metadata only, not a new
// authentication model. The disposable auth tables/claims below are fixtures.
const definitions=["CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.active_caller_session()\n RETURNS boolean\n LANGUAGE sql\n STABLE SECURITY DEFINER\n SET search_path TO ''\nAS $function$\n SELECT coalesce(\n  auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated'\n  AND coalesce(auth.jwt()->>'is_anonymous','false')='false'\n  AND NOT (auth.jwt() ? 'client_id')\n  AND hoopcheck_deletion_private.caller_not_frozen()\n  AND EXISTS(SELECT 1 FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id\n    WHERE s.id::text=auth.jwt()->>'session_id' AND s.user_id=auth.uid()\n      AND (s.not_after IS NULL OR s.not_after>now())\n      AND u.role='authenticated' AND (u.banned_until IS NULL OR u.banned_until<=now())),\n  false)\n$function$\n","CREATE OR REPLACE FUNCTION hoopcheck_security.mfa_satisfied()\n RETURNS boolean\n LANGUAGE sql\n STABLE SECURITY DEFINER\n SET search_path TO ''\nAS $function$\n  SELECT CASE\n    WHEN auth.uid() IS NULL THEN auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'\n    WHEN coalesce(auth.jwt()->>'aal', 'aal1') NOT IN ('aal1', 'aal2') THEN false\n    WHEN auth.jwt()->>'aal' = 'aal2' THEN true\n    ELSE NOT EXISTS (\n      SELECT 1 FROM auth.mfa_factors f\n      WHERE f.user_id = (SELECT auth.uid()) AND f.status = 'verified'\n    )\n  END;\n$function$\n","CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.caller_not_frozen()\n RETURNS boolean\n LANGUAGE sql\n STABLE SECURITY DEFINER\n SET search_path TO ''\nAS $function$\n SELECT auth.uid() IS NOT NULL\n AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=auth.uid())\n$function$\n","CREATE OR REPLACE FUNCTION auth.uid()\n RETURNS uuid\n LANGUAGE sql\n STABLE\nAS $function$\n  select \n  coalesce(\n    nullif(current_setting('request.jwt.claim.sub', true), ''),\n    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')\n  )::uuid\n$function$\n","CREATE OR REPLACE FUNCTION auth.jwt()\n RETURNS jsonb\n LANGUAGE sql\n STABLE\nAS $function$\n  select \n    coalesce(\n        nullif(current_setting('request.jwt.claim', true), ''),\n        nullif(current_setting('request.jwt.claims', true), '')\n    )::jsonb\n$function$\n","CREATE OR REPLACE FUNCTION public.confirm_active_account_session()\n RETURNS boolean\n LANGUAGE sql\n SET search_path TO ''\nAS $function$\n SELECT hoopcheck_deletion_private.active_caller_session()\n$function$\n","CREATE OR REPLACE FUNCTION public.get_current_user_admin_role()\n RETURNS text\n LANGUAGE sql\n STABLE\n SET search_path TO 'public', 'pg_catalog'\nAS $function$\n  select trim(lower(role))\n  from public.admin_roles\n  where user_id=(select auth.uid())\n    and trim(lower(role)) in ('admin','moderator')\n  order by case when trim(lower(role))='admin' then 0 else 1 end\n  limit 1;\n$function$\n","CREATE OR REPLACE FUNCTION public.is_current_user_admin_or_moderator()\n RETURNS boolean\n LANGUAGE sql\n STABLE\n SET search_path TO ''\nAS $function$ select false $function$\n"];
const u1="00000000-0000-4000-8000-000000000001",u2="00000000-0000-4000-8000-000000000002",reviewer="00000000-0000-4000-8000-000000000003";
const s1="00000000-0000-4000-8000-000000000011",s2="00000000-0000-4000-8000-000000000012",sr="00000000-0000-4000-8000-000000000013";
const localCommit=s=>{assert.match(s,/ROLLBACK;\s*$/);return s.replace(/ROLLBACK;\s*$/,"COMMIT;");};
test("exact catalog recovery, actual Test guards + canonical audit trigger, least privilege and Review tombstone deny",async()=>{
 const db=new PGlite(),q=(s,a=[])=>db.query(s,a),value=async(s,a=[])=>Object.values((await q(s,a)).rows[0])[0];
 const claim=async(uid,session,aal="aal1",role="authenticated")=>{
  await db.exec("RESET ROLE");
  const claims=uid?{sub:uid,session_id:session,role,aud:"authenticated",iss:"https://oibsppyngtbfaitlxlvl.supabase.co/auth/v1",is_anonymous:false,aal,exp:Math.floor(Date.now()/1000)+600}:{role};
  await q("SELECT set_config('request.jwt.claims',$1,false)",[JSON.stringify(claims)]);
  await db.exec("SET ROLE "+role);
 };
 const ownerRead=()=>q("SELECT id,requester_id,request_type,status,details,created_at FROM public.privacy_requests ORDER BY id");
 const insert=(uid,reason="synthetic owner privacy question")=>value("INSERT INTO public.privacy_requests(requester_id,request_type,details) VALUES($1,'privacy_question',$2) RETURNING id::text",[uid,reason]);
 try{
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE ROLE supabase_auth_admin;CREATE ROLE dashboard_user;
  CREATE SCHEMA auth;CREATE SCHEMA hoopcheck_deletion_private;CREATE SCHEMA hoopcheck_security;
  GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role,supabase_auth_admin,dashboard_user;
  GRANT USAGE ON SCHEMA hoopcheck_deletion_private,hoopcheck_security TO authenticated;
  CREATE TABLE auth.users(id uuid PRIMARY KEY,role text NOT NULL,banned_until timestamptz);
  CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL,not_after timestamptz);
  CREATE TABLE auth.mfa_factors(user_id uuid,status text);
  CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
  CREATE TABLE public.admin_roles(user_id uuid,role text);
  CREATE TABLE public.app_review_cohort_disconnected_fixture_marker(singleton boolean);
  `);
  for(const name of ["auth.uid()","auth.jwt()","hoopcheck_deletion_private.caller_not_frozen()","hoopcheck_deletion_private.active_caller_session()","hoopcheck_security.mfa_satisfied()","public.confirm_active_account_session()","public.get_current_user_admin_role()","public.is_current_user_admin_or_moderator()"]){const d=definitions.find(x=>x.includes("FUNCTION "+name));assert.ok(d);await db.exec(d);}
  await db.exec(`
  ALTER FUNCTION auth.uid() OWNER TO supabase_auth_admin;ALTER FUNCTION auth.jwt() OWNER TO supabase_auth_admin;
  GRANT EXECUTE ON FUNCTION auth.uid(),auth.jwt() TO PUBLIC;
  REVOKE ALL ON FUNCTION hoopcheck_deletion_private.active_caller_session(),hoopcheck_deletion_private.caller_not_frozen() FROM PUBLIC,anon,authenticated,service_role;
  GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.active_caller_session(),hoopcheck_deletion_private.caller_not_frozen() TO authenticated;
  REVOKE ALL ON FUNCTION hoopcheck_security.mfa_satisfied() FROM PUBLIC,anon,authenticated,service_role;
  GRANT EXECUTE ON FUNCTION hoopcheck_security.mfa_satisfied() TO anon,authenticated,service_role;
  REVOKE ALL ON FUNCTION public.is_current_user_admin_or_moderator() FROM PUBLIC,anon,authenticated,service_role;
  GRANT EXECUTE ON FUNCTION public.is_current_user_admin_or_moderator() TO authenticated,service_role;
  REVOKE ALL ON FUNCTION public.confirm_active_account_session() FROM PUBLIC,anon,authenticated,service_role;
  GRANT EXECUTE ON FUNCTION public.confirm_active_account_session() TO authenticated;
  REVOKE ALL ON FUNCTION public.get_current_user_admin_role() FROM PUBLIC,anon,authenticated,service_role;
  GRANT EXECUTE ON FUNCTION public.get_current_user_admin_role() TO authenticated,service_role;
  `);
  await db.exec(localCommit(registry));
  // Guard refuses any change to the intentionally false Test admin helper.
  await db.exec("CREATE OR REPLACE FUNCTION public.is_current_user_admin_or_moderator() RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$ SELECT true $$;");
  await assert.rejects(db.exec(recovery),/preimage held/);await db.exec("ROLLBACK");
  await db.exec(definitions.find(d=>d.includes("FUNCTION public.is_current_user_admin_or_moderator()")));
  await db.exec(recovery);assert.equal(await value("SELECT to_regclass('public.privacy_requests')::text"),null);
  await db.exec(localCommit(recovery));
  assert.equal(await value("SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.log_privacy_request_event()')"),"c8c2960441890777841768e585791b20");
  assert.equal(await value("SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('privacy_requests','privacy_request_events') AND c.relrowsecurity"),2);
  assert.equal(await value("SELECT has_table_privilege('authenticated','public.privacy_requests','SELECT')"),false);
  assert.equal(await value("SELECT has_column_privilege('authenticated','public.privacy_requests','details','SELECT')"),true);
  assert.equal(await value("SELECT has_column_privilege('authenticated','public.privacy_requests','admin_notes','SELECT')"),false);
  assert.equal(await value("SELECT has_column_privilege('authenticated','public.privacy_requests','assigned_to','SELECT')"),false);
  assert.equal(await value("SELECT has_column_privilege('authenticated','public.privacy_requests','admin_notes','INSERT')"),false);
  assert.equal(await value("SELECT has_column_privilege('authenticated','public.privacy_requests','admin_notes','UPDATE')"),true);
  for(const [u,s] of [[u1,s1],[u2,s2],[reviewer,sr]]){await q("INSERT INTO auth.users VALUES($1,'authenticated',NULL)",[u]);await q("INSERT INTO auth.sessions VALUES($1,$2,NULL)",[s,u]);}
  await claim(u1,s1);
  assert.equal(await value("SELECT public.is_current_user_admin_or_moderator()"),false);
  assert.equal(await value("SELECT public.confirm_active_account_session()"),true);
  const first=await insert(u1);assert.ok(first);
  const ownerRows=(await ownerRead()).rows;assert.equal(ownerRows.length,1);assert.equal(ownerRows[0].id,first);assert.equal(ownerRows[0].status,"open");
  await assert.rejects(q("SELECT admin_notes FROM public.privacy_requests"),/permission denied/);
  await assert.rejects(q("SELECT assigned_to FROM public.privacy_requests"),/permission denied/);
  await assert.rejects(q("SELECT * FROM public.privacy_requests"),/permission denied/);
  await assert.rejects(insert(u2),/row-level security/);
  await assert.rejects(q("INSERT INTO public.privacy_requests(requester_id,request_type,details,admin_notes) VALUES($1,'privacy_question','fixture','not allowed')",[u1]),/permission denied/);
  await assert.rejects(q("UPDATE public.privacy_requests SET details='not allowed' WHERE id=$1",[first]),/permission denied/);
  assert.equal((await q("UPDATE public.privacy_requests SET status='completed' WHERE id=$1 RETURNING id",[first])).rows.length,0);
  await assert.rejects(q("DELETE FROM public.privacy_requests WHERE id=$1",[first]),/permission denied/);
  assert.equal((await q("SELECT id FROM public.privacy_request_events")).rows.length,0);
  await assert.rejects(q("INSERT INTO public.privacy_request_events(request_id,event_type) VALUES($1,'created')",[first]),/permission denied/);
  await claim(u2,s2);assert.equal((await ownerRead()).rows.length,0);const second=await insert(u2);assert.ok(second);
  await claim(reviewer,sr);const demo=await insert(reviewer);assert.ok(demo);await db.exec("RESET ROLE");
  await q("INSERT INTO hoopcheck_app_review_private.subjects(owner_id) VALUES($1)",[reviewer]);
  await claim(reviewer,sr);assert.equal(await value("SELECT public.app_review_is_subject()"),true);assert.equal((await ownerRead()).rows.length,0);await assert.rejects(insert(reviewer),/row-level security/);
  await db.exec("RESET ROLE");await q("UPDATE hoopcheck_app_review_private.subjects SET retired_at=now() WHERE owner_id=$1",[reviewer]);await claim(reviewer,sr);assert.equal((await ownerRead()).rows.length,0);await assert.rejects(insert(reviewer),/row-level security/);
  await claim(u1,s1);assert.equal((await ownerRead()).rows.length,1);
  await db.exec("RESET ROLE");await q("INSERT INTO auth.mfa_factors VALUES($1,'verified')",[u1]);await claim(u1,s1);assert.equal((await ownerRead()).rows.length,0);await assert.rejects(insert(u1),/row-level security/);
  await claim(u1,s1,"aal2");assert.equal((await ownerRead()).rows.length,1);
  await db.exec("RESET ROLE");await q("INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES($1)",[u1]);await claim(u1,s1,"aal2");assert.equal((await ownerRead()).rows.length,0);await assert.rejects(insert(u1),/row-level security/);
  await db.exec("RESET ROLE");await q("DELETE FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=$1",[u1]);await q("UPDATE auth.sessions SET not_after=now()-interval '1 second' WHERE id=$1",[s1]);await claim(u1,s1,"aal2");assert.equal((await ownerRead()).rows.length,0);await assert.rejects(insert(u1),/row-level security/);
  await claim(null,null,"aal1","anon");await assert.rejects(ownerRead(),/permission denied/);
  // Existing trusted operator audit trigger behavior, disposable modeled only.
  await claim(null,null,"aal1","service_role");await q("UPDATE public.privacy_requests SET status='in_progress',assigned_to=$2,admin_notes='fixture private note' WHERE id=$1",[first,u2]);
  const events=(await q("SELECT event_type,old_status,new_status,admin_notes_changed FROM public.privacy_request_events WHERE request_id=$1 ORDER BY event_type",[first])).rows;
  assert.deepEqual(events.map(e=>e.event_type),["admin_notes_changed","assigned","created","status_changed"]);assert.equal(events.find(e=>e.event_type==="admin_notes_changed").admin_notes_changed,true);
  assert.equal(events.find(e=>e.event_type==="status_changed").new_status,"in_progress");
  assert.equal(await value("SELECT count(*)::int FROM public.privacy_requests"),3);
 }finally{await db.close();}
});
