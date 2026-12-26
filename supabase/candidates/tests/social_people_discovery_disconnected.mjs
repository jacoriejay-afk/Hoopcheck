// Disconnected, synthetic PostgreSQL fixture. Never connect to a hosted project.
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const {PGlite}=await import(process.env.PEOPLE_PGLITE||"@electric-sql/pglite");
const db=new PGlite(),q=(sql,args)=>db.query(sql,args);
const source=await fs.readFile(process.env.PEOPLE_SQL||new URL("../social_people_discovery_review_only.sql",import.meta.url),"utf8");
const core=await fs.readFile(process.env.PEOPLE_CORE_SQL||new URL("../follow_account_privacy_review_only.sql",import.meta.url),"utf8");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),viewer=id(1),session=id(101);
const definition=name=>{const signature="CREATE FUNCTION "+name+"(";const start=core.indexOf(signature);assert.ok(start>=0,name);const end=core.indexOf("$$;",core.indexOf("AS $$",start)+5);assert.ok(end>start,name);return core.slice(start,end+3);};
const liveSession=`CREATE FUNCTION hoopcheck_deletion_private.active_caller_session() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(
  auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated'
  AND coalesce(auth.jwt()->>'is_anonymous','false')='false'
  AND NOT (auth.jwt() ? 'client_id')
  AND hoopcheck_deletion_private.caller_not_frozen()
  AND EXISTS(SELECT 1 FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id
    WHERE s.id::text=auth.jwt()->>'session_id' AND s.user_id=auth.uid()
      AND (s.not_after IS NULL OR s.not_after>now())
      AND u.role='authenticated' AND (u.banned_until IS NULL OR u.banned_until<=now())),
  false)
$$;`;
const liveMfa=`CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
    WHEN coalesce(auth.jwt()->>'aal', 'aal1') NOT IN ('aal1', 'aal2') THEN false
    WHEN auth.jwt()->>'aal' = 'aal2' THEN true
    ELSE NOT EXISTS (
      SELECT 1 FROM auth.mfa_factors f
      WHERE f.user_id = (SELECT auth.uid()) AND f.status = 'verified'
    )
  END;
$$;`;
const liveDeletion=`CREATE FUNCTION hoopcheck_player_market.deletion_blocked(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT p_id IS NULL OR EXISTS (SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p_id AND d.status IN ('pending','processing','failed','completed')) $$;`;
const admin=()=>db.exec("RESET ROLE");
const actor=async(role="authenticated",uid=viewer,aal="aal1",sid=session)=>{
 await admin();await q("select set_config('fixture.uid',$1,false),set_config('fixture.role',$2,false),set_config('fixture.aal',$3,false),set_config('fixture.session',$4,false)",[uid??"",role,aal,sid]);await db.exec("SET ROLE "+role);
};
const people=async(term,limit=12,offset=0)=>(await q("select public.search_social_people($1,$2,$3) result",[term,limit,offset])).rows[0].result;
const card=async(target)=>(await q("select public.get_social_person($1) result",[target])).rows[0].result;
const consent=async(confirm=false)=>(await q("select public.my_people_public_discovery($1) result",[confirm])).rows[0].result;
let passed=0;const test=async(name,fn)=>{await fn();passed++;console.log("PASS "+name)};
try{
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE SCHEMA auth; CREATE SCHEMA hoopcheck_deletion_private; CREATE SCHEMA hoopcheck_security; CREATE SCHEMA hoopcheck_player_market;
 CREATE SCHEMA hoopcheck_follow_private;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('fixture.uid',true),'')::uuid $$;
 CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('role',current_setting('fixture.role',true),'aal',current_setting('fixture.aal',true),'session_id',current_setting('fixture.session',true),'is_anonymous',false) $$;
 CREATE TABLE auth.users(id uuid PRIMARY KEY,role text DEFAULT 'authenticated',banned_until timestamptz,deleted_at timestamptz,is_anonymous boolean DEFAULT false,email_confirmed_at timestamptz DEFAULT now(),phone_confirmed_at timestamptz);
 CREATE TABLE auth.sessions(id uuid,user_id uuid,not_after timestamptz);
 CREATE TABLE auth.mfa_factors(user_id uuid,status text);
 CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text,display_name text,username text,avatar_url text,avatar_moderation_status text,profile_visibility text,moderation_status text);
 CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
 CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
 CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid);
 CREATE TABLE public.follow_relationships(follower_id uuid,target_type text,target_id uuid);
 CREATE TABLE hoopcheck_follow_private.config(singleton boolean PRIMARY KEY,enabled boolean,ever_enabled boolean);
 INSERT INTO hoopcheck_follow_private.config VALUES(true,true,true);
 ALTER TABLE hoopcheck_follow_private.config ENABLE ROW LEVEL SECURITY;
 REVOKE ALL ON TABLE hoopcheck_follow_private.config FROM PUBLIC,anon,authenticated,service_role;
 CREATE TABLE hoopcheck_follow_private.account_modes(owner_id uuid PRIMARY KEY,mode text NOT NULL CHECK(mode IN ('public','private')),updated_at timestamptz NOT NULL DEFAULT now());
 ALTER TABLE hoopcheck_follow_private.account_modes ENABLE ROW LEVEL SECURITY;
 CREATE TABLE hoopcheck_follow_private.requests(owner_id uuid NOT NULL,requester_id uuid NOT NULL,PRIMARY KEY(owner_id,requester_id));
 ALTER TABLE hoopcheck_follow_private.requests ENABLE ROW LEVEL SECURITY;
 REVOKE ALL ON TABLE hoopcheck_follow_private.account_modes,hoopcheck_follow_private.requests FROM PUBLIC,anon,authenticated,service_role;
 CREATE FUNCTION hoopcheck_deletion_private.caller_not_frozen() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=auth.uid()) $$;
 CREATE FUNCTION public.get_follow_count(p_type text,p_id uuid) RETURNS bigint LANGUAGE sql STABLE AS $$ SELECT count(*) FROM public.follow_relationships WHERE target_type=p_type AND target_id=p_id $$;
 CREATE FUNCTION public.get_public_following_count(p_id uuid) RETURNS bigint LANGUAGE sql STABLE AS $$ SELECT count(*) FROM public.follow_relationships WHERE follower_id=p_id $$;`);
 await db.exec(liveSession+liveMfa+liveDeletion);
 for(const name of ["hoopcheck_follow_private.lock_graph","public.hoopcheck_account_privacy_enabled","public.hoopcheck_account_privacy_policy_active","hoopcheck_follow_private.mode_for","hoopcheck_follow_private.available","hoopcheck_follow_private.blocked","hoopcheck_follow_private.accepted","hoopcheck_follow_private.caller_ok","hoopcheck_follow_private.social_access_for","hoopcheck_follow_private.known_target","hoopcheck_follow_private.relation_for","hoopcheck_follow_private.future_edge_type","public.public_follow_account_view"])
  await db.exec(definition(name));
 await db.exec("REVOKE ALL ON FUNCTION hoopcheck_follow_private.lock_graph() FROM PUBLIC,anon,authenticated,service_role");
 // This replacement is fixture-only in an in-memory PGlite DB. The tracked SQL
 // remains terminal rollback and is never dispatched as an installation.
 assert.match(source,/ROLLBACK;\s*$/);
 await test("write prerequisite refuses unexpected direct account-mode grant or graph-lock grant",async()=>{
  await db.exec("GRANT INSERT ON hoopcheck_follow_private.account_modes TO authenticated");
  await assert.rejects(db.exec(source),/People discovery prerequisites drift or not installed/);
  await db.exec("ROLLBACK; REVOKE INSERT ON hoopcheck_follow_private.account_modes FROM authenticated");
  await db.exec("GRANT EXECUTE ON FUNCTION hoopcheck_follow_private.lock_graph() TO authenticated");
  await assert.rejects(db.exec(source),/People discovery prerequisites drift or not installed/);
  await db.exec("ROLLBACK; REVOKE EXECUTE ON FUNCTION hoopcheck_follow_private.lock_graph() FROM authenticated");
  assert.equal((await q("SELECT to_regnamespace('hoopcheck_people_private') IS NULL AS absent")).rows[0].absent,true);
 });
 await test("private schema and registry column grants must stop installation before any People object",async()=>{
  for(const [grant,revoke] of [
   ["GRANT USAGE ON SCHEMA hoopcheck_follow_private TO authenticated","REVOKE USAGE ON SCHEMA hoopcheck_follow_private FROM authenticated"],
   ["GRANT UPDATE(mode) ON hoopcheck_follow_private.account_modes TO service_role","REVOKE UPDATE(mode) ON hoopcheck_follow_private.account_modes FROM service_role"],
   ["GRANT SELECT(owner_id) ON hoopcheck_follow_private.requests TO authenticated","REVOKE SELECT(owner_id) ON hoopcheck_follow_private.requests FROM authenticated"],
   ["GRANT UPDATE(enabled) ON hoopcheck_follow_private.config TO service_role","REVOKE UPDATE(enabled) ON hoopcheck_follow_private.config FROM service_role"],
   ["GRANT UPDATE ON hoopcheck_follow_private.config TO service_role","REVOKE UPDATE ON hoopcheck_follow_private.config FROM service_role"]
  ]){
   await db.exec(grant);
   await assert.rejects(db.exec(source),/People discovery prerequisites drift or not installed/,grant);
   await db.exec("ROLLBACK; "+revoke);
   assert.equal((await q("SELECT to_regnamespace('hoopcheck_people_private') IS NULL AS absent")).rows[0].absent,true);
  }
 });
 await db.exec(source.replace(/ROLLBACK;\s*$/,"COMMIT;"));
 await q("INSERT INTO auth.sessions VALUES($1,$2,NULL)",[session,viewer]);
 for(const [n,role,visibility,mode] of [[1,"fan","private",null],[2,"player","public","private"],[3,"coach","public",null],[4,"agent","private","public"],[5,"scout","players_only","private"],[6,"manager","public",null],[7,"fan","private",null],[8,"fan","public",null],[9,"fan","public",null],[10,"player","public",null],[11,"coach","players_only",null],[12,"agent","private",null]]){
  await q("INSERT INTO auth.users(id) VALUES($1)",[id(n)]);
  const avatar=n===2?"https://aaaaaaaaaaaaaaaaaaaa.supabase.co/storage/v1/object/public/profile-avatars/"+id(n)+"/avatar-ok.jpg":n===3?"https://example.com/private-token":null;
  await q("INSERT INTO public.profiles VALUES($1,$2,$3,$4,$5,'approved',$6,'normal')",[id(n),role,"Fixture "+n,"fixture"+n,avatar,visibility]);
  if(mode)await q("INSERT INTO hoopcheck_follow_private.account_modes(owner_id,mode) VALUES($1,$2)",[id(n),mode]);
 }
 await test("default dark; no anonymous or service execution",async()=>{
  await actor();assert.deepEqual(await people("Fixture"),{status:"held"});assert.deepEqual(await consent(true),{status:"held"});
  await actor("anon",null);await assert.rejects(people("Fixture"),/permission denied/);await assert.rejects(consent(true),/permission denied/);
  await actor("service_role",null);await assert.rejects(people("Fixture"),/permission denied/);await assert.rejects(consent(true),/permission denied/);
  await admin();assert.equal((await q("SELECT has_schema_privilege('authenticated','hoopcheck_people_private','USAGE') ok")).rows[0].ok,false);
 });
 await admin();await db.exec("UPDATE hoopcheck_people_private.config SET enabled=true");
 await test("all six real roles, both explicit modes; legacy hidden retained",async()=>{
  await actor();const r=await people("Fixture");assert.equal(r.status,"ok");
  assert.deepEqual(new Set(r.rows.map(x=>x.role)),new Set(["player","coach","agent","scout","manager","fan"]));
  assert.ok(r.rows.some(x=>x.id===id(4))&&r.rows.some(x=>x.id===id(5)));assert.ok(!r.rows.some(x=>x.id===id(7)));
  assert.deepEqual(await card(id(7)),{status:"unavailable"});
  assert.deepEqual(Object.keys(r.rows[0]).sort(),["avatar","id","name","role","username"].sort());
 });
 await test("explicit default-Public owner confirmation, no implicit consent or legacy widening",async()=>{
  await admin();await q("INSERT INTO auth.sessions VALUES($1,$2,NULL),($3,$4,NULL),($5,$6,NULL)",[id(91),id(11),id(92),id(12),id(93),id(2)]);
  await actor();assert.deepEqual(await card(id(11)),{status:"unavailable"});
  await actor("authenticated",id(11),"aal1",id(91));
  assert.deepEqual(await consent(),{status:"ok",viewer:id(11),needs_confirmation:true,registered:false});
  await admin();assert.equal((await q("SELECT count(*)::int n FROM hoopcheck_follow_private.account_modes WHERE owner_id=$1",[id(11)])).rows[0].n,0);
  await actor("authenticated",id(11),"aal1",id(91));assert.deepEqual(await consent(true),{status:"ok",viewer:id(11),needs_confirmation:false,registered:true});
  assert.deepEqual(await consent(true),{status:"ok",viewer:id(11),needs_confirmation:false,registered:false});
  await admin();assert.deepEqual((await q("SELECT p.profile_visibility,m.mode FROM public.profiles p JOIN hoopcheck_follow_private.account_modes m ON m.owner_id=p.id WHERE p.id=$1",[id(11)])).rows[0],{profile_visibility:"players_only",mode:"public"});
  assert.equal((await q("SELECT count(*)::int n FROM public.follow_relationships")).rows[0].n,0);
  assert.equal((await q("SELECT count(*)::int n FROM hoopcheck_follow_private.requests")).rows[0].n,0);
  await actor();const peer=await card(id(11));assert.equal(peer.status,"ok");assert.equal(peer.locked,true);assert.equal(peer.follow_view,null);assert.equal(peer.player_directory,false);
  assert.equal((await people("@fixture11")).rows[0].id,id(11));
  assert.deepEqual(await card(id(7)),{status:"unavailable"});
  await actor("authenticated",id(2),"aal1",id(93));assert.deepEqual(await consent(true),{status:"ok",viewer:id(2),needs_confirmation:false,registered:false});
  await admin();assert.equal((await q("SELECT mode FROM hoopcheck_follow_private.account_modes WHERE owner_id=$1",[id(2)])).rows[0].mode,"private");
 });
 await test("consent refuses pending-request drift, disabled core, revoked/MFA and wrong arguments",async()=>{
  await admin();await q("INSERT INTO hoopcheck_follow_private.requests VALUES($1,$2)",[id(12),viewer]);
  await actor("authenticated",id(12),"aal1",id(92));assert.deepEqual(await consent(true),{status:"unavailable"});assert.deepEqual(await consent(null),{status:"unavailable"});
  await admin();await q("DELETE FROM hoopcheck_follow_private.requests WHERE owner_id=$1",[id(12)]);
  await db.exec("UPDATE hoopcheck_follow_private.config SET enabled=false");await actor("authenticated",id(12),"aal1",id(92));assert.deepEqual(await consent(true),{status:"held"});
  await admin();await db.exec("UPDATE hoopcheck_follow_private.config SET enabled=true");
  await q("INSERT INTO auth.mfa_factors VALUES($1,'verified')",[id(12)]);await actor("authenticated",id(12),"aal1",id(92));assert.deepEqual(await consent(true),{status:"unavailable"});
  await admin();await q("DELETE FROM auth.sessions WHERE id=$1",[id(92)]);await actor("authenticated",id(12),"aal2",id(92));assert.deepEqual(await consent(true),{status:"unavailable"});
  await admin();assert.equal((await q("SELECT count(*)::int n FROM hoopcheck_follow_private.account_modes WHERE owner_id=$1",[id(12)])).rows[0].n,0);
 });
 await test("bounded literal name, exact handle, stable pages, no wildcard listing",async()=>{
  await actor();const r=await people("@FIXTURE2");assert.equal(r.rows.length,1);assert.equal(r.rows[0].id,id(2));
  assert.equal((await people("@fixture")).rows.length,0);
  assert.equal((await people("%_")).status,"unavailable");
  assert.equal((await people("Fixture",21)).status,"unavailable");
  assert.equal((await people("Fixture",12,201)).status,"unavailable");
  const a=await people("Fixture",3,0),b=await people("Fixture",3,3);assert.equal(a.has_more,true);assert.ok(b.rows.every(x=>!a.rows.some(y=>y.id===x.id)));
 });
 await test("private minimal card, exact approved avatar, no fabricated counts",async()=>{
  await actor();const x=await card(id(2));assert.equal(x.status,"ok");assert.equal(x.mode,"private");assert.equal(x.locked,true);assert.equal(x.player_directory,false);
  assert.equal(x.follow_view.posts_count,null);assert.equal(x.follow_view.followers_count,0);assert.ok(x.person.avatar.endsWith("/avatar-ok.jpg"));
  assert.equal((await card(id(3))).person.avatar,null);
  const h=await card(id(5));assert.equal(h.status,"ok");assert.equal(h.locked,true);assert.equal(h.follow_view,null);
  const f=await card(id(10));assert.equal(f.player_directory,false); // fan viewer cannot open Players directory
 });
 await test("approved follower sees only existing receipt and ambiguous exact handle is denied",async()=>{
  await admin();await q("INSERT INTO public.follow_relationships VALUES($1,'player',$2)",[viewer,id(2)]);
  await actor();const approved=await card(id(2));assert.equal(approved.status,"ok");assert.equal(approved.locked,false);assert.equal(approved.follow_view.relationship,"following");assert.equal(approved.follow_view.followers_count,1);assert.equal(approved.player_directory,false);
  await admin();await q("DELETE FROM public.follow_relationships WHERE follower_id=$1 AND target_id=$2",[viewer,id(2)]);
  await q("UPDATE public.profiles SET username='Fixture2' WHERE id=$1",[id(3)]);
  await actor();assert.equal((await people("@fixture2",1)).status,"unavailable");
  await admin();await q("UPDATE public.profiles SET username='fixture3' WHERE id=$1",[id(3)]);
 });
 await test("People config cannot bypass disabled follow core",async()=>{
  await admin();await db.exec("UPDATE hoopcheck_follow_private.config SET enabled=false");await actor();assert.deepEqual(await people("Fixture"),{status:"held"});
  await admin();await db.exec("UPDATE hoopcheck_follow_private.config SET enabled=true");
 });
 await test("bidirectional blocks deny results and exact card, freeze/deletion/ban held",async()=>{
  await admin();await q("INSERT INTO public.user_blocks VALUES($1,$2),($3,$1)",[viewer,id(2),id(3)]);
  await q("INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES($1)",[id(4)]);
  await q("INSERT INTO public.account_deletion_requests VALUES($1,'pending')",[id(5)]);
  await q("UPDATE auth.users SET banned_until=now()+interval '1 day' WHERE id=$1",[id(6)]);
  await q("UPDATE public.profiles SET moderation_status='suspended' WHERE id=$1",[id(8)]);
  await q("UPDATE auth.users SET email_confirmed_at=NULL WHERE id=$1",[id(9)]);
  await actor();const r=await people("Fixture");for(const n of [2,3,4,5,6,7,8,9]){assert.ok(!r.rows.some(x=>x.id===id(n)));assert.deepEqual(await card(id(n)),{status:"unavailable"});}
 });
 await test("session revoke, viewer MFA and freeze deny",async()=>{
  await admin();await q("INSERT INTO auth.mfa_factors VALUES($1,'verified')",[viewer]);await actor();assert.deepEqual(await people("Fixture"),{status:"unavailable"});
  await actor("authenticated",viewer,"aal2");assert.equal((await people("Fixture")).status,"ok");
  await admin();await q("INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES($1)",[viewer]);await actor("authenticated",viewer,"aal2");assert.deepEqual(await card(id(10)),{status:"unavailable"});
  await admin();await q("DELETE FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=$1",[viewer]);await q("DELETE FROM auth.sessions WHERE id=$1",[session]);await actor("authenticated",viewer,"aal2");assert.deepEqual(await people("Fixture"),{status:"unavailable"});
 });
 console.log(passed+" People discovery fixture checks PASS");
} finally {await db.close();}
