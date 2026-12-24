-- REVIEW ONLY: transactional financial dependency fence rehearsal.
-- It refuses automatic loss or dissociation of any of the ten observed
-- direct financial edges. It does not approve a retention period or create
-- a financial projection, and it must NEVER be used as a deletion receipt.
-- No application writers, receipt issuance, or live flag changes.
-- No deployment or migration installation authorized; always rolls back.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path='';
-- Serialize parent deletion, provider writes, and DDL while checking the
-- exact constraint set and replacing only reviewed definitions.
LOCK TABLE auth.users,public.profiles,hoopcheck_billing.apple_owners,
 hoopcheck_billing.apple_transactions,hoopcheck_billing.payment_history,
 hoopcheck_billing.purchase_intents,hoopcheck_billing.trial_claims,
 public.ambassador_attributions,public.ambassador_grants,public.apple_memberships,
 public.stripe_trial_claims,public.subscriptions IN ACCESS EXCLUSIVE MODE;
DO $preflight$
DECLARE catalog_matches boolean;
BEGIN
WITH expected(source_schema,source_table,constraint_name,target_schema,target_table,definition) AS (
 VALUES
 ('hoopcheck_billing','apple_owners','apple_owners_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL'),
 ('hoopcheck_billing','apple_transactions','apple_transactions_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL'),
 ('hoopcheck_billing','payment_history','payment_history_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE'),
 ('hoopcheck_billing','purchase_intents','purchase_intents_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE'),
 ('hoopcheck_billing','trial_claims','trial_claims_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL'),
 ('public','ambassador_attributions','ambassador_attributions_referred_user_id_fkey','auth','users','FOREIGN KEY (referred_user_id) REFERENCES auth.users(id) ON DELETE SET NULL'),
 ('public','ambassador_grants','ambassador_grants_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL'),
 ('public','apple_memberships','apple_memberships_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE'),
 ('public','stripe_trial_claims','stripe_trial_claims_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE'),
 ('public','subscriptions','subscriptions_user_id_fkey','public','profiles','FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE')
 ), actual(source_schema,source_table,constraint_name,target_schema,target_table,definition) AS (
 SELECT sn.nspname::text,s.relname::text,c.conname::text,tn.nspname::text,t.relname::text,CASE WHEN c.convalidated AND NOT c.condeferrable AND NOT c.condeferred THEN pg_catalog.pg_get_constraintdef(c.oid) ELSE '<invalid or deferred>' END
 FROM pg_catalog.pg_constraint c
 JOIN pg_catalog.pg_class s ON s.oid=c.conrelid
 JOIN pg_catalog.pg_namespace sn ON sn.oid=s.relnamespace
 JOIN pg_catalog.pg_class t ON t.oid=c.confrelid
 JOIN pg_catalog.pg_namespace tn ON tn.oid=t.relnamespace
 WHERE c.contype='f'
 AND ((tn.nspname='public' AND t.relname='profiles') OR (tn.nspname='auth' AND t.relname='users'))
 AND (sn.nspname='hoopcheck_billing' OR s.relname~'^(subscriptions|stripe_|apple_|play_|ambassador_)')
 ), differences AS (
 (SELECT * FROM expected EXCEPT SELECT * FROM actual)
 UNION ALL
 (SELECT * FROM actual EXCEPT SELECT * FROM expected)
 )
 SELECT NOT EXISTS(SELECT FROM differences) INTO catalog_matches;
 
 IF NOT catalog_matches THEN
  RAISE EXCEPTION 'Financial dependency catalog differs; hold exact review' USING ERRCODE='55000';
 END IF;
END $preflight$;
ALTER TABLE hoopcheck_billing.apple_owners DROP CONSTRAINT apple_owners_user_id_fkey, ADD CONSTRAINT apple_owners_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;
ALTER TABLE hoopcheck_billing.apple_transactions DROP CONSTRAINT apple_transactions_user_id_fkey, ADD CONSTRAINT apple_transactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;
ALTER TABLE hoopcheck_billing.payment_history DROP CONSTRAINT payment_history_user_id_fkey, ADD CONSTRAINT payment_history_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;
ALTER TABLE hoopcheck_billing.purchase_intents DROP CONSTRAINT purchase_intents_user_id_fkey, ADD CONSTRAINT purchase_intents_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;
ALTER TABLE hoopcheck_billing.trial_claims DROP CONSTRAINT trial_claims_user_id_fkey, ADD CONSTRAINT trial_claims_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;
ALTER TABLE public.ambassador_attributions DROP CONSTRAINT ambassador_attributions_referred_user_id_fkey, ADD CONSTRAINT ambassador_attributions_referred_user_id_fkey FOREIGN KEY (referred_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;
ALTER TABLE public.ambassador_grants DROP CONSTRAINT ambassador_grants_user_id_fkey, ADD CONSTRAINT ambassador_grants_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;
ALTER TABLE public.apple_memberships DROP CONSTRAINT apple_memberships_user_id_fkey, ADD CONSTRAINT apple_memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;
ALTER TABLE public.stripe_trial_claims DROP CONSTRAINT stripe_trial_claims_user_id_fkey, ADD CONSTRAINT stripe_trial_claims_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;
ALTER TABLE public.subscriptions DROP CONSTRAINT subscriptions_user_id_fkey, ADD CONSTRAINT subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE RESTRICT;
DO $postflight$
DECLARE catalog_matches boolean;
BEGIN
WITH expected(source_schema,source_table,constraint_name,target_schema,target_table,definition) AS (
 VALUES
 ('hoopcheck_billing','apple_owners','apple_owners_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT'),
 ('hoopcheck_billing','apple_transactions','apple_transactions_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT'),
 ('hoopcheck_billing','payment_history','payment_history_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT'),
 ('hoopcheck_billing','purchase_intents','purchase_intents_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT'),
 ('hoopcheck_billing','trial_claims','trial_claims_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT'),
 ('public','ambassador_attributions','ambassador_attributions_referred_user_id_fkey','auth','users','FOREIGN KEY (referred_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT'),
 ('public','ambassador_grants','ambassador_grants_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT'),
 ('public','apple_memberships','apple_memberships_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT'),
 ('public','stripe_trial_claims','stripe_trial_claims_user_id_fkey','auth','users','FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT'),
 ('public','subscriptions','subscriptions_user_id_fkey','public','profiles','FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE RESTRICT')
 ), actual(source_schema,source_table,constraint_name,target_schema,target_table,definition) AS (
 SELECT sn.nspname::text,s.relname::text,c.conname::text,tn.nspname::text,t.relname::text,CASE WHEN c.convalidated AND NOT c.condeferrable AND NOT c.condeferred THEN pg_catalog.pg_get_constraintdef(c.oid) ELSE '<invalid or deferred>' END
 FROM pg_catalog.pg_constraint c
 JOIN pg_catalog.pg_class s ON s.oid=c.conrelid
 JOIN pg_catalog.pg_namespace sn ON sn.oid=s.relnamespace
 JOIN pg_catalog.pg_class t ON t.oid=c.confrelid
 JOIN pg_catalog.pg_namespace tn ON tn.oid=t.relnamespace
 WHERE c.contype='f'
 AND ((tn.nspname='public' AND t.relname='profiles') OR (tn.nspname='auth' AND t.relname='users'))
 AND (sn.nspname='hoopcheck_billing' OR s.relname~'^(subscriptions|stripe_|apple_|play_|ambassador_)')
 ), differences AS (
 (SELECT * FROM expected EXCEPT SELECT * FROM actual)
 UNION ALL
 (SELECT * FROM actual EXCEPT SELECT * FROM expected)
 )
 SELECT NOT EXISTS(SELECT FROM differences) INTO catalog_matches;
 
 IF NOT catalog_matches THEN
  RAISE EXCEPTION 'Financial dependency catalog differs; hold exact review' USING ERRCODE='55000';
 END IF;
END $postflight$;
-- The future legally reviewed policy must be versioned and class-specific.
-- The empty private registry has deliberately no approved rows and no client,
-- service, or worker permissions. No personal or billing row payload lives
-- in this registry. Consider release only after the legally reviewed matrix,
-- authenticated provider reconciliation, and atomic independent proof exist.
CREATE TABLE hoopcheck_deletion_private.financial_survivor_review_policy (
 policy_version text NOT NULL CHECK(length(policy_version) BETWEEN 1 AND 120),
 record_class text NOT NULL CHECK(record_class IN (
  'apple_owners','apple_transactions','apple_payment_history','apple_purchase_intents','apple_trial_claims',
  'ambassador_attributions','ambassador_grants','apple_memberships','stripe_trial_claims','stripe_subscriptions'
 )),
 disposition text NOT NULL CHECK(disposition IN('erase','retain_projection')),
 -- For retention every class has an explicit reviewed projection + period
 -- rule digest, not a generic multi-year default or a raw-row copy.
 projection_schema_sha256 text,
 retention_rule_sha256 text,
 legal_review_sha256 text NOT NULL CHECK(legal_review_sha256 ~ '^[a-f0-9]{64}$'),
 provider_review_sha256 text NOT NULL CHECK(provider_review_sha256 ~ '^[a-f0-9]{64}$'),
 CHECK((disposition='erase' AND projection_schema_sha256 IS NULL AND retention_rule_sha256 IS NULL)
    OR (disposition='retain_projection' AND
         projection_schema_sha256 IS NOT NULL AND retention_rule_sha256 IS NOT NULL AND
         projection_schema_sha256 ~ '^[a-f0-9]{64}$' AND retention_rule_sha256 ~ '^[a-f0-9]{64}$')),
 PRIMARY KEY(policy_version, record_class)
);
ALTER TABLE hoopcheck_deletion_private.financial_survivor_review_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.financial_survivor_review_policy FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_deletion_private.financial_survivor_review_policy FROM PUBLIC,anon,authenticated,service_role;
-- Intentionally no read/write or approve function: this registry does not
-- prove signatures or legal effect merely by accepting a format-valid digest.
ROLLBACK;
