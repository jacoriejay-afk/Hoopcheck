import assert from "node:assert/strict";
import {createHmac,randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {test} from "node:test";
const {PGlite}=await import(process.env.REVIEW_COHORT_PGLITE||"@electric-sql/pglite");
const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",sid="33333333-3333-4333-8333-333333333333",foreign="44444444-4444-4444-8444-444444444444";
const issuer="https://oibsppyngtbfaitlxlvl.supabase.co/auth/v1",gen="fixture-generation-001",key=Buffer.alloc(32,7);
const sql=(name)=>readFile(new URL("../"+name,import.meta.url),"utf8");
test("actual pinned Apple writers: atomic review operations deny stale or foreign tickets and preserve ordinary billing",async()=>{
 const db=new PGlite();
 try {
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA hoopcheck_security;
 -- Model the already-installed unrelated owner-review namespace and grants.
 CREATE SCHEMA hoopcheck_review_private;
 REVOKE ALL ON SCHEMA hoopcheck_review_private FROM PUBLIC,anon,authenticated,service_role;
 GRANT USAGE ON SCHEMA hoopcheck_review_private TO authenticated;
 CREATE FUNCTION hoopcheck_review_private.own_review_count() RETURNS integer LANGUAGE sql STABLE AS $$SELECT 7$$;
 REVOKE ALL ON FUNCTION hoopcheck_review_private.own_review_count() FROM PUBLIC,anon,authenticated,service_role;
 GRANT EXECUTE ON FUNCTION hoopcheck_review_private.own_review_count() TO authenticated;
 CREATE TABLE auth.users(id uuid PRIMARY KEY,role text DEFAULT 'authenticated',banned_until timestamptz);
 CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id),not_after timestamptz);
 CREATE TABLE auth.mfa_factors(user_id uuid REFERENCES auth.users(id),status text);
 INSERT INTO auth.users VALUES('${owner}'),('${other}');
 INSERT INTO auth.sessions(id,user_id) VALUES('${sid}','${owner}'),('${foreign}','${owner}');
 CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT COALESCE(NULLIF(current_setting('fixture.jwt',true),''),'{}')::jsonb$$;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT (auth.jwt()->>'sub')::uuid$$;
 CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.active',true)='true' AND EXISTS(SELECT 1 FROM auth.sessions WHERE id::text=auth.jwt()->>'session_id' AND user_id=auth.uid())$$;
 CREATE FUNCTION public.get_current_user_admin_role() RETURNS text LANGUAGE sql STABLE AS $$SELECT NULLIF(current_setting('fixture.admin',true),'')$$;
 CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT TRUE$$;
 CREATE TABLE public.app_review_cohort_disconnected_fixture_marker(marker boolean);
 CREATE TABLE public.profiles(id uuid PRIMARY KEY,moderation_status text); INSERT INTO public.profiles VALUES('${owner}',NULL); CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
 CREATE TABLE public.subscriptions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid UNIQUE,plan text,status text,current_period_end timestamptz,access_status text,billing_interval text DEFAULT 'month',cancel_at_period_end boolean DEFAULT false,stripe_subscription_id text);
 GRANT USAGE ON SCHEMA auth TO authenticated,service_role;
 GRANT EXECUTE ON FUNCTION auth.uid(),auth.jwt() TO authenticated,service_role;
 CREATE FUNCTION extensions.hmac(data bytea,key bytea,algo text) RETURNS bytea LANGUAGE plpgsql IMMUTABLE STRICT AS $$
 DECLARE k bytea:=key; pad_i bytea; pad_o bytea; i int; BEGIN
 IF algo<>'sha256' THEN RAISE EXCEPTION 'fixture sha256 only'; END IF;
 IF octet_length(k)>64 THEN k:=sha256(k); END IF;
 k:=k||decode(repeat('00',64-octet_length(k)),'hex');pad_i:=k;pad_o:=k;
 FOR i IN 0..63 LOOP pad_i:=set_byte(pad_i,i,get_byte(k,i)#54);pad_o:=set_byte(pad_o,i,get_byte(k,i)#92);END LOOP;
 RETURN sha256(pad_o||sha256(pad_i||data));END $$;`);
 const migration=await readFile(new URL("../../migrations/20261119043244_storekit_membership_sources.sql",import.meta.url),"utf8");
 // Execute actual source only up through the existing Apple writer/grant boundary;
 // unrelated legacy entitlement policy rewrites are not part of this fixture.
 await db.exec(migration.slice(0,migration.indexOf("DO $$ DECLARE f record;")));
 const ownerReviewCatalog=async()=> (await db.query(
  "SELECT n.nspacl, p.proacl, pg_get_functiondef(p.oid) definition FROM pg_namespace n JOIN pg_proc p ON p.pronamespace=n.oid WHERE n.nspname='hoopcheck_review_private' AND p.proname='own_review_count'"
 )).rows;
 const ownerReviewBefore=await ownerReviewCatalog();
 assert.equal(ownerReviewBefore.length,1);
 for(const name of ["appstore_review_cohort_registry_fixture_only.sql","appstore_review_session_lease_fixture_only.sql","appstore_review_apple_operation_fixture_only.sql"]){
 const source=await sql(name);assert.match(source,/ROLLBACK;\s*$/);await db.exec(source.replace(/ROLLBACK;\s*$/,"COMMIT;"));
 }
 assert.deepEqual(await ownerReviewCatalog(),ownerReviewBefore);
 await db.exec("SET ROLE authenticated");
 assert.equal((await db.query("SELECT hoopcheck_review_private.own_review_count() n")).rows[0].n,7);
 await db.exec("RESET ROLE");
 const ctx=async(over={},active=true,admin="",role="authenticated")=>{
  await db.exec("RESET ROLE;");
  const c={sub:owner,iss:issuer,role:"authenticated",aud:"authenticated",is_anonymous:false,aal:"aal1",session_id:sid,exp:Math.floor(Date.now()/1000)+600,...over};
  await db.query("SELECT set_config('fixture.jwt',$1,false),set_config('fixture.active',$2,false),set_config('fixture.admin',$3,false)",[JSON.stringify(c),String(active),admin]);
  await db.exec("SET ROLE "+role);
 };
 const op=async(kind="record",exp=Date.now()+60000,id=randomUUID(),generation=gen)=>(await db.query("SELECT public.app_review_begin_apple_operation($1,$2,$3,$4) v",[id,kind,generation,exp])).rows[0].v;
 const commit=async(id,exp,receipt,override={},kind="record",macOverride)=>{
  const arr=[1,id,owner,sid,gen,exp,kind,receipt];for(const [i,v] of Object.entries(override))arr[Number(i)]=v;
  const payload=JSON.stringify(arr),mac=macOverride??createHmac("sha256",key).update("hoopcheck/apple-review/operation/v1\0").update(payload).digest("hex");
  return (await db.query("SELECT public.app_review_commit_apple_operation($1,$2,$3) v",[id,payload,mac])).rows[0].v;
 };
 const receipt=(uid=owner,original="10000")=>{const now=Date.now();const txn={transactionId:original+"1",originalTransactionId:original,appAccountToken:uid,environment:"Sandbox",bundleId:"online.hoopcheck.app",productId:"hoopcheck.premium.monthly",purchaseDate:now,expiresDate:now+360000,signedDate:now,price:9990,currency:"USD",status:1,autoRenewStatus:1};return {p_user:uid,p_environment:"Sandbox",p_original:original,p_current:txn,p_observed:txn}};
 const admin=async(q,params=[])=>{await db.exec("RESET ROLE");return db.query(q,params)};
 const count=async()=>Number((await admin("SELECT count(*) n FROM public.apple_memberships WHERE user_id=$1",[owner])).rows[0].n);
 await ctx();assert.equal(await op(),false);
 await admin("INSERT INTO hoopcheck_app_review_private.subjects(owner_id) VALUES($1)",[owner]);
 await admin("INSERT INTO hoopcheck_app_review_private.enrollments(owner_id,generation,issuer,created_at,expires_at) VALUES($1,$2,$3,now(),now()+interval '1 day')",[owner,gen,issuer]);
 await admin("INSERT INTO hoopcheck_app_review_private.lease_keys(owner_id,generation,api_origin,signing_key) VALUES($1,$2,'https://review.example.test',decode($3,'hex'))",[owner,gen,key.toString("hex")]);
 await admin("INSERT INTO hoopcheck_app_review_private.sessions(owner_id,generation,session_id,bound_at,expires_at) VALUES($1,$2,$3,now(),now()+interval '4 minutes')",[owner,gen,sid]);
 await admin("INSERT INTO hoopcheck_app_review_private.resources(owner_id,generation,kind,resource_id,resource_owner,expires_at) VALUES($1,$2,'own-membership',$1,$1,now()+interval '1 day')",[owner,gen]);
 await admin("UPDATE public.apple_billing_config SET enabled=true,environment='Sandbox'");
 await ctx();assert.equal(await op(),false);
 await admin("UPDATE hoopcheck_app_review_private.settings SET enabled=true");
 const id=randomUUID(),exp=Date.now()+90000;
 await ctx();assert.equal(await op("record",exp,id),true);
 assert.equal(await op("record",exp,id),false);assert.equal(await op("record",exp,randomUUID(),"wrong-generation"),false);
 for(const change of [{sub:other},{session_id:foreign},{aal:"aal3"},{iss:"https://foreign.example/auth/v1"}]){
  await ctx(change);assert.equal(await commit(id,exp,receipt()),null);
 }
 await ctx({},false);assert.equal(await commit(id,exp,receipt()),null);
 await ctx({},true,"admin");assert.equal(await commit(id,exp,receipt()),null);
 await ctx();assert.equal(await commit(id,exp,receipt(),{}, "record","0".repeat(64)),null);
 await admin("UPDATE auth.users SET banned_until=now()+interval '1 day' WHERE id=$1",[owner]);await ctx();assert.equal(await commit(id,exp,receipt()),null);
 await admin("UPDATE auth.users SET banned_until=NULL WHERE id=$1",[owner]);
 await admin("UPDATE auth.sessions SET not_after=now()-interval '1 second' WHERE id=$1",[sid]);await ctx();assert.equal(await commit(id,exp,receipt()),null);
 await admin("UPDATE auth.sessions SET not_after=NULL WHERE id=$1",[sid]);
 await admin("UPDATE public.profiles SET moderation_status='banned' WHERE id=$1",[owner]);await ctx();assert.equal(await commit(id,exp,receipt()),null);
 await admin("UPDATE public.profiles SET moderation_status=NULL WHERE id=$1",[owner]);
 await admin("INSERT INTO public.account_deletion_requests VALUES($1,'pending')",[owner]);await ctx();assert.equal(await commit(id,exp,receipt()),null);
 await admin("DELETE FROM public.account_deletion_requests WHERE user_id=$1",[owner]);
 await ctx();assert.equal(await op("record",Date.now()-1000),false);
 const expiring=randomUUID(),short=Date.now()+1500;assert.equal(await op("record",short,expiring),true);
 await new Promise(resolve=>setTimeout(resolve,1600));assert.equal(await commit(expiring,short,receipt()),null);
 await ctx();
 assert.equal(await commit(id,exp,receipt(),{4:"wrong-generation"}),null);
 assert.equal(await commit(id,exp,receipt(other)),null);
 assert.equal(await count(),0);
 await ctx();
 const wrong=receipt();wrong.p_current.bundleId="foreign.app";
 await assert.rejects(commit(id,exp,wrong),/Apple identity mismatch/);
 assert.equal(await count(),0);await ctx();
 assert.equal((await commit(id,exp,receipt())).acknowledged,true);
 assert.equal(await commit(id,exp,receipt()),null);assert.equal(await count(),1);
 // ordinary service path still uses actual pinned writer, reviewer cannot bypass it
 await ctx({role:"service_role"},true,"","service_role");
 assert.equal((await db.query("SELECT public.apple_take_purchase_intent($1) v",[other])).rows[0].v,true);
 await assert.rejects(db.query("SELECT public.apple_take_purchase_intent($1)",[owner]),/Review operation required/);
 const ordinary=receipt(other,"20000");
 assert.equal((await db.query("SELECT public.apple_record_membership($1,'Sandbox',$2,$3,$4) v",[other,ordinary.p_original,JSON.stringify(ordinary.p_current),JSON.stringify(ordinary.p_observed)])).rows[0].v.acknowledged,true);
 await ctx();const next=randomUUID();assert.equal(await op("record",exp,next),true);
 await admin("INSERT INTO auth.mfa_factors VALUES($1,'verified')",[owner]);
 await ctx();assert.equal(await commit(next,exp,receipt()),null);
 await ctx({aal:"aal2"});assert.equal(await op("intent",exp,randomUUID()),true);
 await admin("UPDATE hoopcheck_app_review_private.sessions SET revoked_at=now()");
 await ctx({aal:"aal2"});assert.equal(await commit(next,exp,receipt()),null);
 await ctx({aal:"aal2"});assert.equal(await op(),false);
 }finally{await db.close();}
});
