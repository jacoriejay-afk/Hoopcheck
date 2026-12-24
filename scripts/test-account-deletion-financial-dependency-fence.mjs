import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const candidate=readFileSync(new URL("../supabase/candidates/account_deletion_financial_dependency_fence_review_only.sql",import.meta.url),"utf8");
const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
const edges=[
 ["hoopcheck_billing.apple_owners","user_id","auth.users"],
 ["hoopcheck_billing.apple_transactions","user_id","auth.users"],
 ["hoopcheck_billing.payment_history","user_id","auth.users"],
 ["hoopcheck_billing.purchase_intents","user_id","auth.users"],
 ["hoopcheck_billing.trial_claims","user_id","auth.users"],
 ["public.ambassador_attributions","referred_user_id","auth.users"],
 ["public.ambassador_grants","user_id","auth.users"],
 ["public.apple_memberships","user_id","auth.users"],
 ["public.stripe_trial_claims","user_id","auth.users"],
 ["public.subscriptions","user_id","public.profiles"]
];
test("financial dependency fence: all exact parent deletes block, no approved retention or writes",async()=>{
 const db=new PGlite();const rows=async(s,a=[]) => (await db.query(s,a)).rows;
 const count=async(t)=>Number((await rows("select count(*) n from "+t))[0].n);
 try{
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
   CREATE SCHEMA auth; CREATE SCHEMA hoopcheck_billing; CREATE SCHEMA hoopcheck_deletion_private;
   CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
   CREATE TABLE auth.users(id uuid primary key);
   CREATE TABLE public.profiles(id uuid primary key REFERENCES auth.users(id) ON DELETE CASCADE);
   CREATE TABLE hoopcheck_billing.apple_owners(user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL);
   CREATE TABLE hoopcheck_billing.apple_transactions(user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL);
   CREATE TABLE hoopcheck_billing.payment_history(user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE);
   CREATE TABLE hoopcheck_billing.purchase_intents(user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE);
   CREATE TABLE hoopcheck_billing.trial_claims(user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL);
   CREATE TABLE public.ambassador_attributions(referred_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL);
   CREATE TABLE public.ambassador_grants(user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL);
   CREATE TABLE public.apple_memberships(user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE);
   CREATE TABLE public.stripe_trial_claims(user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE);
   CREATE TABLE public.subscriptions(user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE);
  `);

 await rows("insert into auth.users values($1),($2)",[owner,other]);
 await rows("insert into public.profiles values($1),($2)",[owner,other]);
 // Alter a dependency. Exact guard must reject without applying any DDL.
 await db.exec("CREATE TABLE public.stripe_unknown(user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE)");
 await assert.rejects(db.exec(candidate),/Financial dependency catalog differs/);
 await db.exec("ROLLBACK; DROP TABLE public.stripe_unknown");
 await db.exec(candidate);
 assert.equal((await rows("select to_regclass('hoopcheck_deletion_private.financial_survivor_review_policy') is null r"))[0].r,true);
 // Only the disconnected synthetic rehearsal may commit the candidate.
 await db.exec(candidate.replace(/ROLLBACK;\s*$/,"COMMIT;"));
 for(const [table,col,parent] of edges){
  await rows("insert into "+table+"("+col+") values($1),($2)",[owner,other]);
  // Keep a single owner edge at a time so each individual RESTRICT is proven.
  await assert.rejects(rows("delete from "+parent+" where id=$1",[owner]),/foreign key constraint/);
  assert.equal(await count(table),2);
  assert.equal(await count("auth.users"),2);
  assert.equal(await count("public.profiles"),2);
  await rows("delete from "+table+" where "+col+"=$1",[owner]);
 }
 assert.equal(await count("hoopcheck_deletion_private.financial_survivor_review_policy"),0);
 await db.exec("GRANT USAGE ON SCHEMA hoopcheck_deletion_private TO anon,authenticated,service_role");
 for (const role of ["anon","authenticated","service_role"]){
  await db.exec("SET ROLE "+role);
  await assert.rejects(rows("select * from hoopcheck_deletion_private.financial_survivor_review_policy"),/permission denied/);
  await assert.rejects(rows("insert into hoopcheck_deletion_private.financial_survivor_review_policy(policy_version,record_class,disposition,legal_review_sha256,provider_review_sha256) values('v','apple_memberships','erase',repeat('a',64),repeat('b',64))"),/permission denied/);
  await db.exec("RESET ROLE");
 }
 // A retain disposition can't omit the approved class-specific projection/period.
 await assert.rejects(rows("insert into hoopcheck_deletion_private.financial_survivor_review_policy(policy_version,record_class,disposition,legal_review_sha256,provider_review_sha256) values('unapproved','apple_memberships','retain_projection',repeat('a',64),repeat('b',64))"),/check constraint/);
 await assert.rejects(rows("insert into hoopcheck_deletion_private.financial_survivor_review_policy(policy_version,record_class,disposition,legal_review_sha256,provider_review_sha256) values('unapproved','raw_profile','erase',repeat('a',64),repeat('b',64))"),/check constraint/);
 assert.equal(await count("hoopcheck_deletion_private.financial_survivor_review_policy"),0);
 for(const [table] of edges)assert.equal(await count(table),1);
 assert.equal(await count("auth.users"),2);
 assert.equal(await count("public.profiles"),2);
 }finally{await db.close();}
});
