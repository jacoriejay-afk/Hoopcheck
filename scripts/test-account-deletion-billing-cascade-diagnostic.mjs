import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const candidate=readFileSync(new URL("../supabase/candidates/appstore_deletion_billing_cascade_diagnostic_review_only.sql",import.meta.url),"utf8");
const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",request="33333333-3333-4333-8333-333333333333",fence="44444444-4444-4444-8444-444444444444";
const policy="hoopcheck-deletion-v1-owner-approved";
test("billing cascade diagnostic remains a hold; owner, lease, class and catalog fences",async()=>{
 const db=new PGlite();
 const rows=async (s,a=[]) => (await db.query(s,a)).rows;
 const probe=async (who=owner,f=fence,p=policy)=>(await rows("select public.deletion_billing_cascade_diagnostic($1,$2,$3,$4) r",[request,who,f,p]))[0].r;
 const authenticate=async(role)=>{await db.exec("RESET ROLE; SET ROLE "+role);await rows("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({role})]);};
 try{
  // Deliberately synthetic schema containing the exact observed 10 FK edges.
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
   CREATE TABLE public.account_deletion_requests(id uuid primary key,user_id uuid);
   CREATE TABLE hoopcheck_deletion_private.worker_state(request_id uuid primary key,fence uuid,policy_version text,next_step int,lease_live boolean);
   CREATE TABLE hoopcheck_deletion_private.frozen_accounts(request_id uuid,owner_id uuid);
   INSERT INTO auth.users VALUES('${owner}'),('${other}');
   INSERT INTO public.profiles VALUES('${owner}'),('${other}');
   INSERT INTO public.account_deletion_requests VALUES('${request}','${owner}');
   INSERT INTO hoopcheck_deletion_private.worker_state VALUES('${request}','${fence}','${policy}',5,true);
   INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES('${request}','${owner}');
   CREATE FUNCTION public.assert_account_deletion_worker(r uuid,o uuid,f uuid) RETURNS boolean LANGUAGE sql AS $$
   SELECT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests a ON a.id=w.request_id
     WHERE a.id=r AND a.user_id=o AND w.fence=f AND w.lease_live) $$;
   CREATE FUNCTION public.verify_approved_deletion_account_frozen(r uuid,o uuid,f uuid,p text) RETURNS boolean LANGUAGE sql AS $$
   SELECT public.assert_account_deletion_worker(r,o,f) AND EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts WHERE request_id=r AND owner_id=o)
      AND p='${policy}' $$;
   GRANT USAGE ON SCHEMA hoopcheck_deletion_private TO service_role;
  `);
  await db.exec(candidate);
  assert.equal((await rows("select to_regprocedure('public.deletion_billing_cascade_diagnostic(uuid,uuid,uuid,text)') is null r"))[0].r,true);
  await db.exec(candidate.replace(/ROLLBACK;\s*$/,"COMMIT;"));
  // No normal app role can obtain diagnostic results.
  await authenticate("anon");await assert.rejects(probe(),/permission denied/);
  await authenticate("authenticated");await assert.rejects(probe(),/permission denied/);
  await db.exec("RESET ROLE");
  await rows("insert into public.subscriptions values($1)",[other]); // survivor only
  await authenticate("service_role");
  const noOwnerRows=await probe();
  assert.deepEqual(noOwnerRows,{catalog_matches:true,blocking_classes:[],complete_retention_proof:false,provider_reconciliation_required:true});
  await assert.rejects(probe(other),/Billing cascade diagnostic unavailable/);
  await assert.rejects(probe(owner,other),/Billing cascade diagnostic unavailable/);
  await assert.rejects(probe(owner,fence,"unreviewed"),/Billing cascade diagnostic unavailable/);
  await db.exec("RESET ROLE");
  for(const table of ["hoopcheck_billing.payment_history","hoopcheck_billing.purchase_intents","public.apple_memberships","public.stripe_trial_claims","public.subscriptions"])
   await rows("insert into "+table+" values($1)",[owner]);
  await authenticate("service_role");
  assert.deepEqual(await probe(),{catalog_matches:true,blocking_classes:["apple_memberships","apple_payment_history","apple_purchase_intents","stripe_subscriptions","stripe_trial_claims"],complete_retention_proof:false,provider_reconciliation_required:true});
  await db.exec("RESET ROLE; CREATE TABLE public.stripe_new_kind(owner uuid REFERENCES auth.users(id) ON DELETE CASCADE)");
  await authenticate("service_role");
  assert.deepEqual(await probe(),{catalog_matches:false,blocking_classes:null,complete_retention_proof:false,provider_reconciliation_required:true});
  await db.exec("RESET ROLE; DROP TABLE public.stripe_new_kind; UPDATE hoopcheck_deletion_private.worker_state SET lease_live=false");
  await authenticate("service_role");await assert.rejects(probe(),/Billing cascade diagnostic unavailable/);
  await db.exec("RESET ROLE; UPDATE hoopcheck_deletion_private.worker_state SET lease_live=true,next_step=6");
  await authenticate("service_role");await assert.rejects(probe(),/Billing cascade diagnostic unavailable/);
  await db.exec("RESET ROLE");
  assert.equal((await rows("select count(*)::int n from public.subscriptions"))[0].n,2);
  assert.equal((await rows("select count(*)::int n from hoopcheck_billing.payment_history"))[0].n,1);
  assert.equal((await rows("select count(*)::int n from auth.users"))[0].n,2);
 } finally{await db.close();}
});

