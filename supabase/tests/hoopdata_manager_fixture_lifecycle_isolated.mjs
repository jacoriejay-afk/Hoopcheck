// Disposable Postgres WASM fixture. Install @electric-sql/pglite in this scratch
// directory only; no connection string, network calls, production records or writes.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
const db = new PGlite();
const sql = (text,values) => values ? db.query(text,values) : db.exec(text);
const val = async (query,values) => (await db.query(query,values)).rows[0]?.value;
const id = (n) => `${String(n).padStart(8,"0")}-0000-4000-8000-000000000000`;
const [owner,legacy,home,away,league,game,otherGame,fan] = Array.from({length:8},(_,i)=>id(i+1));
const tip = "2090-01-01T00:00:00Z";
const nowBase = new Date(Date.now()+7*86400000).toISOString();
const later = new Date(Date.now()+8*86400000).toISOString();
const futureTime = nowBase;
const role = async (who) => { await sql("RESET ROLE; SET ROLE authenticated");await sql("select set_config('fixture.actor',$1,false)",[who]); };
const issue = (kind,next,request=id(10),fixture=game,previous=futureTime) => val(
 "SELECT public.hoopdata_submit_manager_fixture_change($1,$2,$3,$4,$5,$6) AS value", [fixture,previous,kind,next,"official notice",request]);
try{
 await sql(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE SCHEMA auth; CREATE SCHEMA hoopcheck_security;
 GRANT USAGE ON SCHEMA auth,hoopcheck_security TO authenticated;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('fixture.actor',true),'')::uuid $$;
 CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('fixture.session',true) IS DISTINCT FROM 'denied' $$;
 CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('fixture.mfa',true) IS DISTINCT FROM 'denied' $$;
 CREATE TABLE public.profiles (id uuid PRIMARY KEY,account_type text);
 CREATE TABLE public.leagues (id uuid PRIMARY KEY,active boolean,basketball_type text);
 CREATE TABLE public.teams (id uuid PRIMARY KEY,league_id uuid,active boolean,basketball_type text);
 CREATE TABLE public.profile_claim_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entity_type text,entity_id uuid,requester_id uuid,status text);
 CREATE TABLE public.fan_live_games (id uuid PRIMARY KEY,team_id uuid,opponent_team_id uuid,league_id uuid,scheduled_at timestamptz,status text);
 GRANT SELECT ON public.leagues,public.teams,public.profiles,public.profile_claim_requests,public.fan_live_games TO authenticated;
 GRANT INSERT ON public.profile_claim_requests TO authenticated;
 ALTER TABLE public.profile_claim_requests ENABLE ROW LEVEL SECURITY;
 CREATE POLICY own_read ON public.profile_claim_requests FOR SELECT TO authenticated USING(requester_id=auth.uid());
 CREATE POLICY own_pending ON public.profile_claim_requests FOR INSERT TO authenticated WITH CHECK(requester_id=auth.uid() AND status='pending');
 `);
 await sql("INSERT INTO public.profiles VALUES($1,'manager'),($2,'manager'),($3,'fan')",[owner,legacy,fan]);
 await sql("INSERT INTO public.leagues VALUES($1,true,'mens')",[league]);
 await sql("INSERT INTO public.teams VALUES($1,$3,true,'mens'),($2,$3,true,'mens')",[home,away,league]);
 await sql("INSERT INTO public.fan_live_games VALUES($1,$2,$3,$4,$5,'scheduled'),($6,$3,$2,$4,$5,'scheduled')",[game,home,away,league,futureTime,otherGame]);
 await sql("INSERT INTO public.profile_claim_requests(entity_type,entity_id,requester_id,status) VALUES('team',$1,$2,'approved')",[home,legacy]);
 for(const f of ["team_hq_fixture_claim_scope_review_only.sql","hoopdata_manager_submissions_review_only.sql","hoopdata_manager_intake_review_only.sql","hoopdata_manager_fixture_lifecycle_review_only.sql"]){
   await sql(readFileSync(new URL("../candidates/"+f,import.meta.url),"utf8"));
 }
 assert.equal(await val("SELECT team_directory AS value FROM public.profile_claim_requests WHERE requester_id=$1",[legacy]),null);
 await assert.rejects(sql("UPDATE public.profile_claim_requests SET team_directory='men' WHERE requester_id=$1",[legacy]),/immutable/);
 await assert.rejects(sql("INSERT INTO public.profile_claim_requests(entity_type,entity_id,requester_id,status,team_directory) VALUES('team',$1,$2,'approved','men')",[home,owner]),/review queue/);
 await role(owner);
 await sql("INSERT INTO public.profile_claim_requests(entity_type,entity_id,requester_id,status,team_directory) VALUES('team',$1,$2,'pending','men')",[home,owner]);
 await assert.rejects(issue("postpone",null),/row-level security/);
 await sql("RESET ROLE");
 await sql("UPDATE public.profile_claim_requests SET status='approved' WHERE requester_id=$1",[owner]);
 await role(legacy);
 await assert.rejects(issue("postpone",null),/row-level security/);
 await role(owner);
 await assert.rejects(issue("cancel",null,id(11),otherGame),/row-level security/);
 assert.equal(await issue("reschedule",later,id(12),game,tip),null);
 assert.equal(await issue("postpone",later,id(13)),null);
 const postpone=await issue("postpone",null);
 assert.equal(postpone.status,"pending");
 assert.deepEqual(await issue("postpone",null),postpone);
 assert.equal(await issue("cancel",null),null);
 assert.equal((await issue("cancel",null,id(14))).status,"pending");
 assert.equal((await issue("reschedule",later,id(15))).status,"pending");
 await sql("select set_config('fixture.mfa','denied',false)");
 assert.equal(await issue("cancel",null,id(16)),null);
 await sql("select set_config('fixture.mfa','allowed',false); select set_config('fixture.session','denied',false)");
 assert.equal(await issue("cancel",null,id(17)),null);
 await sql("select set_config('fixture.session','allowed',false); RESET ROLE");
 assert.equal(await val("SELECT count(*)::int AS value FROM public.hoopdata_manager_submissions"),3);
 assert.equal(await val("SELECT status AS value FROM public.fan_live_games WHERE id=$1",[game]),"scheduled");
 assert.equal(await val("SELECT has_function_privilege('anon','public.hoopdata_submit_manager_fixture_change(uuid,timestamptz,text,timestamptz,text,uuid)','EXECUTE') AS value"),false);
 await sql("UPDATE public.teams SET active=false WHERE id=$1",[home]);
 await sql("UPDATE public.profile_claim_requests SET status='rejected' WHERE requester_id=$1",[owner]);
 await role(owner);
 await assert.rejects(issue("cancel",null,id(18)),/row-level security/);
 await sql("RESET ROLE");
 const rollback=readFileSync(new URL("../candidates/team_hq_fixture_lifecycle_unused_rollback_review_only.sql",import.meta.url),"utf8");
 await assert.rejects(sql(rollback),/preserve records/);
 await sql("ROLLBACK");
 assert.equal(await val("SELECT count(*)::int AS value FROM public.hoopdata_manager_submissions"),3);
 // Fixture cleanup only, before verifying the unused installation rollback.
 await sql("DELETE FROM public.hoopdata_manager_submissions; DELETE FROM public.profile_claim_requests WHERE team_directory IS NOT NULL");
 await sql(rollback);
 assert.equal(await val("SELECT to_regclass('public.hoopdata_manager_submissions') AS value"),null);
 assert.equal(await val("SELECT count(*)::int AS value FROM public.profile_claim_requests WHERE requester_id=$1",[legacy]),1);
 console.log("PASS: explicit claim review, no legacy inference, match scope, stale snapshots, three lifecycle actions, idempotency, private session/MFA, revocation, no canonical writes, and record-preserving unused rollback.");
}finally{await db.close();}
