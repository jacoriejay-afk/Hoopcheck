import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const modulePath=process.env.HOOPCHECK_PGLITE_MODULE;
if(!modulePath?.startsWith("/"))throw Error("Use local PGlite; hosted databases are not accepted.");
const {PGlite}=await import(pathToFileURL(modulePath).href);
const db=new PGlite();
const program=readFileSync(new URL("../supabase/candidates/support_staff_queue_stage_repair_review_only.sql",import.meta.url),"utf8");
const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",staff="33333333-3333-4333-8333-333333333333",ticket="44444444-4444-4444-8444-444444444444";
const identity=async actor=>db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub',$1,false)",[actor]);
const status=async value=>(await db.query("SELECT public.admin_update_support_ticket($1,$2) AS applied",[ticket,value])).rows[0].applied;
const read=async()=> (await db.query("SELECT status,resolved_at FROM public.support_tickets WHERE id=$1",[ticket])).rows[0];
try{
 await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
  CREATE SCHEMA private; CREATE SCHEMA auth; CREATE SCHEMA hoopcheck_deletion_private; CREATE SCHEMA hoopcheck_security;
  GRANT USAGE ON SCHEMA private,auth,hoopcheck_deletion_private,hoopcheck_security TO authenticated;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  CREATE FUNCTION hoopcheck_deletion_private.active_caller_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.account_active',true)='true'$$;
  CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.aal',true)='aal2'$$;
  CREATE TABLE public.admin_roles(user_id uuid primary key,role text not null);
  GRANT SELECT ON public.admin_roles TO authenticated;
  CREATE FUNCTION public.is_current_user_admin_or_moderator() RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
   SELECT EXISTS(SELECT 1 FROM public.admin_roles WHERE user_id=(SELECT auth.uid()) AND trim(lower(role)) IN ('admin','moderator'))
  $$;
  CREATE TABLE public.support_tickets(id uuid primary key,requester_id uuid not null,status text not null default 'open',updated_at timestamptz default now(),resolved_at timestamptz);
  ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
  GRANT SELECT,INSERT ON public.support_tickets TO authenticated;
  CREATE POLICY "ticket owner read" ON public.support_tickets FOR SELECT TO authenticated USING (requester_id=(SELECT auth.uid()));
  CREATE POLICY "ticket session active" ON public.support_tickets AS RESTRICTIVE FOR SELECT TO authenticated USING ((SELECT hoopcheck_deletion_private.active_caller_session()));
  CREATE POLICY "ticket session mfa" ON public.support_tickets AS RESTRICTIVE FOR SELECT TO authenticated USING ((SELECT hoopcheck_security.mfa_satisfied()));
  CREATE FUNCTION private.admin_update_support_ticket(p_ticket_id uuid,p_status text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$select null::boolean;$$;
  CREATE FUNCTION public.admin_update_support_ticket(p_ticket_id uuid,p_status text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$select private.admin_update_support_ticket($1,$2)$$;
  REVOKE ALL ON FUNCTION private.admin_update_support_ticket(uuid,text),public.admin_update_support_ticket(uuid,text) FROM PUBLIC,anon,authenticated;
  GRANT EXECUTE ON FUNCTION private.admin_update_support_ticket(uuid,text),public.admin_update_support_ticket(uuid,text) TO authenticated,service_role;
 `);
 await db.query("INSERT INTO public.admin_roles VALUES ($1,' moderator ')",[staff]);
 await db.query("INSERT INTO public.support_tickets(id,requester_id) VALUES($1,$2)",[ticket,owner]);
 await db.exec("SET ROLE authenticated; SET fixture.account_active TO 'true'; SET fixture.aal TO 'aal2'");await identity(staff);
 assert.equal(await status("resolved"),null);assert.equal(await read(),undefined);
 await db.exec("RESET ROLE");
 const privileges=()=>db.query("SELECT p.oid::regprocedure::text AS name,p.proowner,p.proacl,p.prosecdef FROM pg_proc p WHERE p.proname='admin_update_support_ticket' ORDER BY name");
 const before=(await privileges()).rows;
 await db.exec(program);
 assert.deepEqual((await privileges()).rows,before);
 await db.exec("SET ROLE authenticated");await identity(staff);
 assert.equal((await read()).status,"open");
 await assert.rejects(status(null),/Invalid support ticket status/);
 await assert.rejects(status("forced"),/Invalid support ticket status/);
 assert.equal(await status("resolved"),true);assert.equal((await read()).status,"resolved");assert.ok((await read()).resolved_at instanceof Date);
 assert.equal(await status("waiting_on_user"),true);assert.equal((await read()).resolved_at,null);
 assert.equal(await status("closed"),true);
 for(const denied of ["SET fixture.account_active TO 'false'","SET fixture.aal TO 'aal1'"]){
  await db.exec(denied);
  await assert.rejects(status("in_progress"),/Not authorized/);
  assert.equal(await read(),undefined);
  await db.exec("SET fixture.account_active TO 'true'; SET fixture.aal TO 'aal2'");
 }
 assert.equal((await read()).status,"closed");
 for(const actor of [owner,other,""]){
  await identity(actor);
  await assert.rejects(status("in_progress"),/Not authorized/);
  assert.equal((await read())?.status,actor===owner?"closed":undefined);
 }
 await db.exec("RESET ROLE; SET ROLE anon");
 await assert.rejects(status("closed"),/permission denied/);
 await db.exec("RESET ROLE");
 await assert.rejects(db.exec(program),/Unexpected Support status RPC catalog/);
 await db.exec("ROLLBACK");
 console.log("PASS disposable Support rehearsal: stub rejected before repair; staff read/update/status readback, resolve/reopen timestamps, ACL unchanged, owner+guest/frozen/AAL1 denied, non-stub refusal");
}finally{await db.close();}
