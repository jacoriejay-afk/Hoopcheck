import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const candidate=readFileSync(new URL("../supabase/candidates/account_deletion_billing_indirect_review_inventory.sql",import.meta.url),"utf8");
const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",
 request="33333333-3333-4333-8333-333333333333",fence="44444444-4444-4444-8444-444444444444",policy="hoopcheck-deletion-v1-owner-approved";
const id=n=>"10000000-0000-4000-8000-"+String(n).padStart(12,"0");
test("indirect financial review counts scope without mistaking shared context for ownership",async()=>{
 const db=new PGlite();const query=async(s,p=[]) => (await db.query(s,p)).rows;
 const exec=async(s)=>db.exec(s);
 const authenticate=async(role)=>{await exec("RESET ROLE; SET ROLE "+role);await query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({role})]);};
 const probe=async(who=owner,f=fence,p=policy)=>(await query("select hoopcheck_deletion_private.billing_indirect_review_inventory($1,$2,$3,$4) result",[request,who,f,p]))[0].result;
 try{
  // Only synthetic IDs; schema mirrors all reviewed owner/lineage columns.
  await exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
   CREATE SCHEMA auth; CREATE SCHEMA hoopcheck_billing; CREATE SCHEMA hoopcheck_deletion_private;
   CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
   CREATE TABLE public.account_deletion_requests(id uuid primary key,user_id uuid);
   CREATE TABLE hoopcheck_deletion_private.worker_state(request_id uuid,fence uuid,policy_version text,next_step int);
   CREATE TABLE hoopcheck_deletion_private.frozen_accounts(request_id uuid,owner_id uuid);
   CREATE FUNCTION public.assert_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON w.request_id=r.id WHERE w.request_id=p_request AND r.user_id=p_owner AND w.fence=p_fence) $$;
   CREATE FUNCTION public.verify_approved_deletion_account_frozen(p_request uuid,p_owner uuid,p_fence uuid,p_policy text) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner) $$;
   GRANT USAGE ON SCHEMA hoopcheck_deletion_private TO anon,authenticated,service_role;
   CREATE TABLE public.ambassador_grants(id uuid primary key,user_id uuid,approved_by uuid);
   CREATE TABLE public.ambassador_attributions(id uuid primary key,ambassador_id uuid,referred_user_id uuid);
   CREATE TABLE public.ambassador_commissions(id uuid primary key,ambassador_id uuid,attribution_id uuid);
   CREATE TABLE public.ambassador_commission_adjustments(commission_id uuid);
   CREATE TABLE public.ambassador_refund_audit(commission_id uuid);
   CREATE TABLE public.ambassador_payment_fingerprints(attribution_id uuid);
   CREATE TABLE public.ambassador_payouts(id uuid primary key,ambassador_id uuid,approved_by uuid,settled_by uuid);
   CREATE TABLE public.ambassador_payout_items(payout_id uuid,commission_id uuid);
   CREATE TABLE public.ambassador_clicks(ambassador_id uuid);
   CREATE TABLE public.ambassador_referral_tokens(ambassador_id uuid);
   CREATE TABLE public.ambassador_owner_audit(actor_id uuid,ambassador_id uuid,details jsonb);
   CREATE TABLE hoopcheck_billing.apple_owners(environment text,original_transaction_id text,user_id uuid);
   CREATE TABLE hoopcheck_billing.apple_transactions(environment text,original_transaction_id text,user_id uuid);
   CREATE TABLE public.apple_memberships(environment text,original_transaction_id text,user_id uuid);
   CREATE TABLE hoopcheck_billing.payment_history(user_id uuid);
   CREATE TABLE hoopcheck_billing.purchase_intents(user_id uuid);
   CREATE TABLE hoopcheck_billing.trial_claims(user_id uuid,original_transaction_id text);
   CREATE TABLE public.play_purchase_claims(environment text,package_name text,fingerprint text,owner_id uuid);
   CREATE TABLE public.play_purchase_intents(intent_id uuid,owner_id uuid);
   CREATE TABLE public.play_fulfillments(environment text,package_name text,fingerprint text,owner_id uuid);
   CREATE TABLE public.play_purchase_replacements(environment text,package_name text,previous_fingerprint text,successor_fingerprint text,owner_id uuid,intent_id uuid);
   CREATE TABLE public.play_token_supersessions(environment text,package_name text,previous_fingerprint text,successor_fingerprint text,owner_id uuid);
   CREATE TABLE public.play_account_regions(owner_id uuid);
   CREATE TABLE public.play_memberships(fingerprint text,user_id uuid);
   CREATE TABLE public.play_production_notifications(fingerprint text);
   CREATE TABLE public.subscriptions(user_id uuid);CREATE TABLE public.stripe_trial_claims(user_id uuid);
   INSERT INTO public.account_deletion_requests VALUES('${request}','${owner}');
   INSERT INTO hoopcheck_deletion_private.worker_state VALUES('${request}','${fence}','${policy}',5);
   INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES('${request}','${owner}');`);
  // Rehearsal ships rollback-only; execute the unchanged candidate first.
  await exec(candidate);
  assert.equal((await query("select to_regprocedure('hoopcheck_deletion_private.billing_indirect_review_inventory(uuid,uuid,uuid,text)') is null absent"))[0].absent,true);
  // Only this disconnected fixture commits the candidate to exercise it.
  await exec(candidate.replace(/ROLLBACK;\s*$/,"COMMIT;"));
  await authenticate("service_role");
  const empty=await probe();
  for(const group of ["ambassador","apple","play","stripe"])assert.ok(Object.values(empty[group]).every(v=>v===0));
  assert.equal(empty.complete_retention_proof,false);
  assert.equal(empty.provider_reconciliation_required,true);
  assert.equal(empty.transitive_or_unkeyed_scope_complete,false);
  assert.ok(empty.unresolved_authoritative_classes.includes("stripe_subscription_events_payload"));

  await exec("RESET ROLE");
  await exec(`INSERT INTO public.ambassador_grants VALUES
    ('${id(1)}','${owner}',null),('${id(2)}','${other}','${owner}'),('${id(3)}','${other}',null);
   INSERT INTO public.ambassador_attributions VALUES
    ('${id(4)}','${id(1)}','${other}'),('${id(5)}','${id(2)}','${owner}'),('${id(6)}','${id(2)}','${other}'),('${id(7)}','${id(3)}','${other}');
   INSERT INTO public.ambassador_commissions VALUES
    ('${id(8)}','${id(1)}','${id(4)}'),('${id(9)}','${id(2)}','${id(5)}'),('${id(10)}','${id(2)}','${id(6)}'),('${id(11)}','${id(3)}','${id(7)}');
   INSERT INTO public.ambassador_commission_adjustments VALUES ('${id(8)}'),('${id(9)}'),('${id(10)}'),('${id(11)}');
   INSERT INTO public.ambassador_refund_audit VALUES ('${id(9)}'),('${id(10)}');
   INSERT INTO public.ambassador_payment_fingerprints VALUES ('${id(4)}'),('${id(5)}'),('${id(6)}');
   INSERT INTO public.ambassador_payouts VALUES ('${id(12)}','${id(1)}',null,null),('${id(13)}','${id(2)}','${owner}',null),('${id(14)}','${id(3)}',null,null);
   INSERT INTO public.ambassador_payout_items VALUES ('${id(12)}','${id(8)}'),('${id(13)}','${id(9)}'),('${id(13)}','${id(10)}'),('${id(14)}','${id(11)}');
   INSERT INTO public.ambassador_clicks VALUES ('${id(1)}'),('${id(2)}');
   INSERT INTO public.ambassador_referral_tokens VALUES ('${id(1)}'),('${id(2)}');
   INSERT INTO public.ambassador_owner_audit VALUES ('${owner}','${id(2)}','{"synthetic":"payload-value"}'),('${other}','${id(1)}',null),('${other}','${id(2)}',null);
   INSERT INTO hoopcheck_billing.apple_owners VALUES ('Sandbox','synthetic-apple-key','${owner}'),('Production','synthetic-apple-key','${other}');
   INSERT INTO hoopcheck_billing.apple_transactions VALUES ('Sandbox','synthetic-apple-key','${owner}'),('Sandbox','synthetic-apple-key',null),('Production','synthetic-apple-key','${other}');
   INSERT INTO public.apple_memberships VALUES ('Sandbox','synthetic-apple-key','${owner}'),('Production','synthetic-apple-key','${other}');
   INSERT INTO hoopcheck_billing.trial_claims VALUES ('${owner}','synthetic-apple-key'),('${other}','synthetic-apple-key');
   INSERT INTO public.play_purchase_claims VALUES ('Sandbox','app','synthetic-fingerprint','${owner}'),('Production','app','synthetic-fingerprint','${other}'),('Sandbox','other-app','synthetic-fingerprint','${other}');
   INSERT INTO public.play_purchase_intents VALUES ('${id(15)}','${owner}');
   INSERT INTO public.play_fulfillments VALUES ('Sandbox','app','synthetic-fingerprint','${owner}'),('Production','app','synthetic-fingerprint','${other}');
   INSERT INTO public.play_purchase_replacements VALUES ('Production','app','synthetic-fingerprint','other-fingerprint','${other}',null),('Sandbox','app','synthetic-fingerprint','second-fingerprint','${other}','${id(15)}');
   INSERT INTO public.play_token_supersessions VALUES ('Sandbox','app','synthetic-fingerprint','third-fingerprint','${other}');
   INSERT INTO public.play_memberships VALUES ('synthetic-fingerprint','${other}'),('synthetic-fingerprint','${owner}');
   INSERT INTO public.play_production_notifications VALUES ('synthetic-fingerprint'),('other-fingerprint');
   INSERT INTO public.subscriptions VALUES ('${owner}'),('${other}');
   INSERT INTO public.stripe_trial_claims VALUES ('${owner}');`);
  await authenticate("service_role");
  const r=await probe();
  assert.deepEqual(r.ambassador,{grants_owned:1,grants_actor_reference:1,attributions_linked:2,commissions_linked:2,commission_adjustments_linked:2,refund_audit_linked:1,payment_fingerprints_linked:2,payouts_owned:1,payouts_context_only:1,payouts_actor_reference:1,payout_items_linked:2,clicks_owned:1,referral_tokens_owned:1,audit_linked:2});
  assert.equal(r.apple.transactions_direct,1);assert.equal(r.apple.transactions_composite_lineage,1);
  assert.equal(r.apple.memberships_composite_lineage,0);assert.equal(r.apple.trial_claims_possible_lineage,1);
  assert.equal(r.play.claims_direct,1);assert.equal(r.play.claims_composite_reference,0);
  assert.equal(r.play.fulfillments_composite_reference,0);assert.equal(r.play.replacements_reference,1);
  assert.equal(r.play.supersessions_reference,1);assert.equal(r.play.memberships_possible_fingerprint,1);
  assert.equal(r.play.notifications_possible_fingerprint,1);assert.equal(r.stripe.subscriptions_direct,1);
  assert.equal(r.complete_retention_proof,false);assert.equal(r.provider_reconciliation_required,true);assert.equal(r.transitive_or_unkeyed_scope_complete,false);
  for(const secret of [owner,other,"synthetic-apple-key","synthetic-fingerprint","payload-value"])assert.ok(!JSON.stringify(r).includes(secret));
  await assert.rejects(()=>probe(other));
  await assert.rejects(()=>probe(owner,id(99)));
  await assert.rejects(()=>probe(owner,fence,"other-policy"));
  for(const role of ["anon","authenticated"]){await authenticate(role);await assert.rejects(()=>probe());}
  await exec("RESET ROLE; UPDATE hoopcheck_deletion_private.worker_state SET next_step=6;");
  await authenticate("service_role");await assert.rejects(()=>probe());
  await exec("RESET ROLE");
  const remaining=await query("select count(*) n from public.ambassador_payout_items");assert.equal(Number(remaining[0].n),4);
  assert.equal((await query("select to_regprocedure('public.billing_indirect_review_inventory(uuid,uuid,uuid,text)') is null absent"))[0].absent,true);
 }finally{await db.close();}
});
