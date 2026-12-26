import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {readFile} from "node:fs/promises";
import {test} from "node:test";
const {PGlite}=await import(process.env.REVIEW_COHORT_PGLITE||"@electric-sql/pglite");
const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",
 session="33333333-3333-4333-8333-333333333333",foreign="44444444-4444-4444-8444-444444444444";
const issuer="https://oibsppyngtbfaitlxlvl.supabase.co/auth/v1",api="https://review.example.test",gen="fixture-generation-001";
const key=Buffer.alloc(32,7),domain=Buffer.from("hoopcheck/apple-review/cohort/v1\0");
const mac=(encoded,k=key)=>createHmac("sha256",k).update(domain).update(encoded).digest("base64url");
const proof=(exp=Date.now()+120000,overrides={},k=key)=>{
 const fields=[1,issuer,api,owner,session,gen,exp];
 for(const [i,v] of Object.entries(overrides))fields[Number(i)]=v;
 const encoded=Buffer.from(JSON.stringify(fields)).toString("base64url");
 return encoded+"."+mac(encoded,k);
};
test("disconnected actual registry + lease SQL requires exact proof, active signed session and enrollment; replay/revocation and privileges fail closed",async()=>{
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
   INSERT INTO public.fixture_profiles VALUES ('${owner}','${owner}'),('${other}','${other}'),('${foreign}','${owner}');
   CREATE SCHEMA extensions;
   -- PGlite lacks pgcrypto. This DISCONNECTED TEST-ONLY adapter computes
   -- standard HMAC-SHA256 with core PostgreSQL sha256; cross-check Node's
   -- real HMAC below. Never install or use this shim in an actual project.
   CREATE FUNCTION extensions.hmac(data bytea,key bytea,algo text) RETURNS bytea
   LANGUAGE plpgsql IMMUTABLE STRICT AS $$
   DECLARE k bytea:=key; pad_i bytea; pad_o bytea; i int;
   BEGIN
    IF algo<>'sha256' THEN RAISE EXCEPTION 'fixture sha256 only'; END IF;
    IF octet_length(k)>64 THEN k:=sha256(k); END IF;
    k:=k||decode(repeat('00',64-octet_length(k)),'hex');
    pad_i:=k; pad_o:=k;
    FOR i IN 0..63 LOOP
      pad_i:=set_byte(pad_i,i,get_byte(k,i)#54);
      pad_o:=set_byte(pad_o,i,get_byte(k,i)#92);
    END LOOP;
    RETURN sha256(pad_o||sha256(pad_i||data));
   END $$;`);
  for(const [bytes,k] of [[Buffer.from("test"),key],[domain,Buffer.alloc(32,9)],[Buffer.from("x".repeat(88)),Buffer.alloc(65,3)]]){
    const actual=(await db.query("SELECT encode(extensions.hmac(decode($1,'hex'),decode($2,'hex'),'sha256'),'hex') v",[bytes.toString("hex"),k.toString("hex")])).rows[0].v;
    assert.equal(actual,createHmac("sha256",k).update(bytes).digest("hex"));
  }
  const base=await readFile(new URL("../appstore_review_cohort_registry_fixture_only.sql",import.meta.url),"utf8");
  const sql=await readFile(new URL("../appstore_review_session_lease_fixture_only.sql",import.meta.url),"utf8");
  assert.match(base,/ROLLBACK;\s*$/);assert.match(sql,/ROLLBACK;\s*$/);
  await db.exec(base.replace(/ROLLBACK;\s*$/,"COMMIT;"));
  await db.exec(sql.replace(/ROLLBACK;\s*$/,"COMMIT;"));
  await db.exec(`CREATE POLICY review_overlay ON public.fixture_profiles AS RESTRICTIVE FOR SELECT TO authenticated
     USING(NOT public.app_review_is_subject() OR public.app_review_resource_authorized('own-profile',id,owner_id));`);
  const claims=(override={})=>({sub:owner,iss:issuer,role:"authenticated",aud:"authenticated",is_anonymous:false,aal:"aal1",session_id:session,exp:Math.floor(Date.now()/1000)+600,...override});
  const ctx=async(c=claims(),active=true,admin="")=>{
    await db.exec("RESET ROLE;");
    await db.query("SELECT set_config('fixture.jwt',$1,false),set_config('fixture.active',$2,false),set_config('fixture.admin',$3,false)",[JSON.stringify(c),String(active),admin]);
    await db.exec("SET ROLE authenticated;");
  };
  const bind=async(p=proof())=>(await db.query("SELECT public.app_review_bind_session_lease($1) v",[p])).rows[0].v;
  const active=async(g=gen,exp=Date.now()+5000)=>(await db.query("SELECT public.app_review_has_session_lease($1,$2) v",[g,exp])).rows[0].v;
  const get=async()=> (await db.query("SELECT id FROM public.fixture_profiles ORDER BY id")).rows.map(x=>x.id);
  const admin=async(sql,params=[])=>{await db.exec("RESET ROLE;");return db.query(sql,params)};
  const count=async()=>Number((await admin("SELECT count(*) n FROM hoopcheck_app_review_private.sessions")).rows[0].n);
  const expiry=async()=>String((await admin("SELECT expires_at FROM hoopcheck_app_review_private.sessions WHERE owner_id=$1 AND generation=$2 AND session_id=$3",[owner,gen,session])).rows[0].expires_at);
  await ctx();assert.equal(await bind(),false);assert.deepEqual(await get(),[owner,foreign]);assert.equal(await count(),0);
  await admin("INSERT INTO hoopcheck_app_review_private.subjects(owner_id) VALUES($1)",[owner]);
  await ctx();assert.equal(await bind(),false);assert.deepEqual(await get(),[]);
  await admin("INSERT INTO hoopcheck_app_review_private.enrollments(owner_id,generation,issuer,created_at,expires_at) VALUES($1,$2,$3,now(),now()+interval '1 day')",[owner,gen,issuer]);
  await admin("INSERT INTO hoopcheck_app_review_private.lease_keys(owner_id,generation,api_origin,signing_key) VALUES($1,$2,$3,decode($4,'hex'))",[owner,gen,api,key.toString("hex")]);
  await admin("INSERT INTO hoopcheck_app_review_private.resources(owner_id,generation,kind,resource_id,resource_owner,expires_at) VALUES($1,$2,'own-profile',$1,$1,now()+interval '1 day')",[owner,gen]);
  await ctx();assert.equal(await bind(),false);assert.equal(await count(),0);
  await admin("UPDATE hoopcheck_app_review_private.settings SET enabled=true");
  await ctx();
  const valid=proof(),invalid=[null,"bad",valid.slice(0,-2)+"AA",proof(Date.now()-1000),proof(Date.now()+310000),proof(Date.now()+120000,{0:2}),proof(Date.now()+120000,{1:"https://foreign.example/auth/v1"}),proof(Date.now()+120000,{2:"https://hoopcheck.online"}),proof(Date.now()+120000,{3:other}),proof(Date.now()+120000,{4:foreign}),proof(Date.now()+120000,{5:"fixture-generation-002"}),proof(Date.now()+120000,{},Buffer.alloc(32,8))];
  for(const p of invalid)assert.equal(await bind(p),false);
  assert.equal(await count(),0);
  for(const change of [{sub:other},{iss:"https://ucbdceaieyenljcwlhnj.supabase.co/auth/v1"},{session_id:foreign},{role:"service_role"},{aud:"service_role"},{is_anonymous:true},{aal:"aal3"},{client_id:"foreign"},{exp:"bad"},{exp:0},{exp:Math.floor(Date.now()/1000)+1}]){
    await ctx(claims(change));assert.equal(await bind(valid),false);
  }
  await ctx(claims(),false);assert.equal(await bind(valid),false);
  await ctx(claims(),true,"admin");assert.equal(await bind(valid),false);
  await admin("INSERT INTO auth.mfa_factors VALUES($1,'verified')",[owner]);
  await ctx();assert.equal(await bind(valid),false);assert.equal(await count(),0);
  await ctx(claims({aal:"aal2"}));assert.equal(await bind(valid),true,"bind valid");assert.equal(await active(),true,"lease active");assert.equal(await active("fixture-generation-002"),false);assert.equal(await active(gen,Date.now()+250000),false);assert.deepEqual(await get(),[owner]);
  const first=await expiry();await ctx(claims({aal:"aal2"}));assert.equal(await bind(valid),true);assert.equal(await expiry(),first);
  await ctx(claims({aal:"aal2"}));assert.equal(await bind(proof(Date.now()+30000)),true);assert.equal(await expiry(),first);
  await ctx(claims({aal:"aal2"}));assert.equal(await bind(proof(Date.now()+180000)),true);assert.notEqual(await expiry(),first);assert.equal(await count(),1);
  await ctx(claims({sub:other}));assert.equal(await bind(valid),false);assert.deepEqual(await get(),[other]);
  // Key revocation immediately fences a live lease and cannot be reversed.
  // Roll back this isolated branch to test independent lease revocation next.
  await db.exec("RESET ROLE; BEGIN;");
  await admin("UPDATE hoopcheck_app_review_private.lease_keys SET revoked_at=now()");
  await ctx(claims({aal:"aal2"}));assert.equal(await bind(valid),false);assert.equal(await active(),false);assert.deepEqual(await get(),[]);
  await db.exec("RESET ROLE; SAVEPOINT deny_reactivation;");
  await assert.rejects(db.exec("UPDATE hoopcheck_app_review_private.lease_keys SET revoked_at=NULL"),/terminal/);
  await db.exec("ROLLBACK TO SAVEPOINT deny_reactivation; SAVEPOINT deny_delete;");
  await assert.rejects(db.exec("DELETE FROM hoopcheck_app_review_private.lease_keys"),/terminal/);
  await db.exec("ROLLBACK TO SAVEPOINT deny_delete; ROLLBACK;");
  await ctx(claims({aal:"aal2"}));assert.equal(await active(),true);
  await admin("UPDATE hoopcheck_app_review_private.sessions SET revoked_at=now()");
  await ctx(claims({aal:"aal2"}));assert.equal(await bind(proof(Date.now()+200000)),false);assert.equal(await active(),false);assert.deepEqual(await get(),[]);
  await admin("UPDATE hoopcheck_app_review_private.enrollments SET revoked_at=now()");
  await ctx(claims({aal:"aal2"}));assert.equal(await bind(valid),false);assert.equal(await count(),1);
  await admin("UPDATE hoopcheck_app_review_private.subjects SET retired_at=now()");
  await ctx(claims({aal:"aal2"}));assert.equal(await bind(valid),false);assert.deepEqual(await get(),[]);
  const priv=(await admin("SELECT has_table_privilege('authenticated','hoopcheck_app_review_private.lease_keys','SELECT') a,has_table_privilege('service_role','hoopcheck_app_review_private.lease_keys','UPDATE') b,has_function_privilege('anon','public.app_review_bind_session_lease(text)','EXECUTE') c,has_function_privilege('service_role','public.app_review_bind_session_lease(text)','EXECUTE') d,has_function_privilege('authenticated','public.app_review_bind_session_lease(text)','EXECUTE') e")).rows[0];
  assert.deepEqual(priv,{a:false,b:false,c:false,d:false,e:true});
  // Only disposable in-memory PGlite was committed for realistic RPC transaction lifetimes.
 }finally{await db.close()}
});
