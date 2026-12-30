-- REVIEW ONLY, isolated postgres operator, NEVER a migration or RPC.
-- Do not execute historical run 52704711834 again. It is already reconciled.
-- Future authorized run only: bind exact synthetic IDs/time from protected log,
-- independently confirm disarm, one-use evidence, no other writers, and exact
-- rollback rehearsal from fresh catalog. No default values are executable.
BEGIN;
SET LOCAL lock_timeout='1s';
SET LOCAL statement_timeout='30s';
DO $cleanup$
DECLARE
 viewer uuid := NULL; -- exact logged synthetic viewer id
 marker uuid := NULL; -- exact logged fixture marker
 created timestamptz := NULL; -- exact logged Auth creation time (microseconds)
 evidence text := NULL; -- exact pre-authorized consumed allowance digest
 expected_email text;
 r record;
 n bigint;
 removed integer;
 own_identity_count integer:=0;
 own_profile_fk_count integer:=0;
BEGIN
 IF viewer IS NULL OR marker IS NULL OR created IS NULL OR evidence IS NULL
 OR viewer=marker OR viewer='ccab2fb6-534c-443b-b72f-b3316e906cff'::uuid OR evidence !~ '^[0-9a-f]{64}$'
 OR current_user<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE worker_enabled)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR EXISTS(SELECT FROM hoopcheck_app_review_private.settings WHERE enabled)
 OR EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%deletion%' OR command ILIKE '%account_deletion%'))
 OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND NOT storage_delivery_enabled
   AND storage_delivery_budget=1 AND storage_delivery_used=1 AND storage_allowance_until<=clock_timestamp()
   AND storage_allowance_evidence=evidence)
 OR NOT pg_try_advisory_xact_lock(pg_catalog.hashtextextended(viewer::text,17001))
 THEN RAISE EXCEPTION 'Wrong or busy isolated synthetic cleanup lane'; END IF;
 expected_email:='reel-delivery-'||marker::text||'@example.invalid';
 PERFORM FROM auth.users WHERE id=viewer AND raw_app_meta_data->>'hc_reel_delivery_fixture'=marker::text AND email=expected_email AND created_at=created FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact synthetic Auth identity absent'; END IF;
 PERFORM FROM public.profiles WHERE id=viewer AND display_name='Synthetic Reel playback viewer' AND account_type='player' AND moderation_status='normal' AND is_adult FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact synthetic profile absent'; END IF;
 -- Actual FK discovery, not a stale whitelist. Parent locks prevent new
 -- FK references; any composite, non-id, unvalidated or non-UUID ref holds.
 FOR r IN SELECT c.oid,c.conrelid,c.confrelid,c.conkey,c.confkey,c.confdeltype,c.convalidated,
   a.attname child,p.attname parent,a.atttypid,ns.nspname,s.relname
   FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class s ON s.oid=c.conrelid
   JOIN pg_catalog.pg_namespace ns ON ns.oid=s.relnamespace
   LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
   LEFT JOIN pg_catalog.pg_attribute p ON p.attrelid=c.confrelid AND p.attnum=c.confkey[1]
   WHERE c.contype='f' AND c.confrelid IN ('auth.users'::regclass,'public.profiles'::regclass)
 LOOP
   IF cardinality(r.conkey)<>1 OR cardinality(r.confkey)<>1 OR r.parent IS DISTINCT FROM 'id'
   OR r.atttypid IS DISTINCT FROM 'uuid'::regtype::oid OR NOT r.convalidated THEN
     RAISE EXCEPTION 'Unreviewed FK shape'; END IF;
   EXECUTE format('SELECT count(*) FROM %I.%I WHERE %I=$1',r.nspname,r.relname,r.child) INTO n USING viewer;
   IF r.conrelid='auth.identities'::regclass AND r.confrelid='auth.users'::regclass AND r.child='user_id' AND r.confdeltype='c' AND n=1 THEN
     own_identity_count:=own_identity_count+1;
   ELSIF r.conrelid='public.profiles'::regclass AND r.confrelid='auth.users'::regclass AND r.child='id' AND r.confdeltype='a' AND n=1 THEN
     own_profile_fk_count:=own_profile_fk_count+1;
   ELSIF n<>0 THEN RAISE EXCEPTION 'Unexpected synthetic FK dependency'; END IF;
 END LOOP;
 IF own_identity_count<>1 OR own_profile_fk_count<>1 THEN RAISE EXCEPTION 'Exact identity/profile FK missing'; END IF;
 -- Exact previously reviewed 25 financial/actor/payload columns, including
 -- non-FK records. Missing schema or unexpected reference fails closed.
 -- Lock these non-FK writers while checking; unrelated rows are not changed.
 FOR r IN SELECT * FROM (VALUES
    ('hoopcheck_billing','apple_owners','user_id',false),
    ('hoopcheck_billing','apple_transactions','user_id',false),
    ('hoopcheck_billing','payment_history','user_id',false),
    ('hoopcheck_billing','purchase_intents','user_id',false),
    ('hoopcheck_billing','trial_claims','user_id',false),
    ('hoopcheck_deletion_private','historical_stripe_checkout_holds','owner_id',false),
    ('hoopcheck_deletion_private','stripe_checkout_attempts','owner_id',false),
    ('public','ambassador_attributions','referred_user_id',false),
    ('public','ambassador_grants','approved_by',false),
    ('public','ambassador_grants','user_id',false),
    ('public','ambassador_owner_audit','actor_id',false),
    ('public','ambassador_owner_audit','details',true),
    ('public','ambassador_payouts','approved_by',false),
    ('public','ambassador_payouts','settled_by',false),
    ('public','apple_memberships','user_id',false),
    ('public','play_account_regions','owner_id',false),
    ('public','play_fulfillments','owner_id',false),
    ('public','play_memberships','user_id',false),
    ('public','play_purchase_claims','owner_id',false),
    ('public','play_purchase_intents','owner_id',false),
    ('public','play_purchase_replacements','owner_id',false),
    ('public','play_token_supersessions','owner_id',false),
    ('public','stripe_trial_claims','user_id',false),
    ('public','subscription_events','payload',true),
    ('public','subscriptions','user_id',false)
  ) AS f(ns,tab,col,payload) LOOP
   EXECUTE format('LOCK TABLE %I.%I IN SHARE ROW EXCLUSIVE MODE NOWAIT',r.ns,r.tab);
   IF r.payload THEN
     EXECUTE format('SELECT count(*) FROM %I.%I WHERE %I::text ILIKE $1',r.ns,r.tab,r.col) INTO n USING '%'||viewer::text||'%';
   ELSE
     EXECUTE format('SELECT count(*) FROM %I.%I WHERE %I=$1',r.ns,r.tab,r.col) INTO n USING viewer;
   END IF;
   IF n<>0 THEN RAISE EXCEPTION 'Financial or actor dependency'; END IF;
 END LOOP;
 LOCK TABLE auth.refresh_tokens,storage.objects,public.account_deletion_requests,hoopcheck_deletion_private.frozen_accounts,public.follow_relationships IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF EXISTS(SELECT FROM auth.sessions WHERE user_id=viewer)
 OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id=viewer::text)
 OR EXISTS(SELECT FROM storage.objects WHERE owner_id=viewer::text OR owner=viewer)
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=viewer)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=viewer)
 OR EXISTS(SELECT FROM public.follow_relationships WHERE follower_id=viewer OR target_id=viewer)
 THEN RAISE EXCEPTION 'Synthetic viewer state not retired'; END IF;
 DELETE FROM public.profiles WHERE id=viewer AND display_name='Synthetic Reel playback viewer' AND account_type='player' AND moderation_status='normal' AND is_adult;
 GET DIAGNOSTICS removed=ROW_COUNT; IF removed<>1 THEN RAISE EXCEPTION 'Synthetic profile cleanup count'; END IF;
 DELETE FROM auth.users WHERE id=viewer AND raw_app_meta_data->>'hc_reel_delivery_fixture'=marker::text AND email=expected_email AND created_at=created;
 GET DIAGNOSTICS removed=ROW_COUNT; IF removed<>1 THEN RAISE EXCEPTION 'Synthetic Auth cleanup count'; END IF;
 IF EXISTS(SELECT FROM public.profiles WHERE id=viewer) OR EXISTS(SELECT FROM auth.users WHERE id=viewer)
 OR EXISTS(SELECT FROM auth.identities WHERE user_id=viewer)
 OR EXISTS(SELECT FROM auth.sessions WHERE user_id=viewer)
 OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id=viewer::text)
 OR EXISTS(SELECT FROM storage.objects WHERE owner_id=viewer::text OR owner=viewer)
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=viewer)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=viewer)
 OR EXISTS(SELECT FROM public.follow_relationships WHERE follower_id=viewer OR target_id=viewer)
 THEN RAISE EXCEPTION 'Synthetic leftover'; END IF;
 FOR r IN SELECT * FROM (VALUES
    ('hoopcheck_billing','apple_owners','user_id',false),
    ('hoopcheck_billing','apple_transactions','user_id',false),
    ('hoopcheck_billing','payment_history','user_id',false),
    ('hoopcheck_billing','purchase_intents','user_id',false),
    ('hoopcheck_billing','trial_claims','user_id',false),
    ('hoopcheck_deletion_private','historical_stripe_checkout_holds','owner_id',false),
    ('hoopcheck_deletion_private','stripe_checkout_attempts','owner_id',false),
    ('public','ambassador_attributions','referred_user_id',false),
    ('public','ambassador_grants','approved_by',false),
    ('public','ambassador_grants','user_id',false),
    ('public','ambassador_owner_audit','actor_id',false),
    ('public','ambassador_owner_audit','details',true),
    ('public','ambassador_payouts','approved_by',false),
    ('public','ambassador_payouts','settled_by',false),
    ('public','apple_memberships','user_id',false),
    ('public','play_account_regions','owner_id',false),
    ('public','play_fulfillments','owner_id',false),
    ('public','play_memberships','user_id',false),
    ('public','play_purchase_claims','owner_id',false),
    ('public','play_purchase_intents','owner_id',false),
    ('public','play_purchase_replacements','owner_id',false),
    ('public','play_token_supersessions','owner_id',false),
    ('public','stripe_trial_claims','user_id',false),
    ('public','subscription_events','payload',true),
    ('public','subscriptions','user_id',false)
  ) AS f(ns,tab,col,payload) LOOP
   -- Existing transaction holds the writer lock through this postcheck.
   IF r.payload THEN
     EXECUTE format('SELECT count(*) FROM %I.%I WHERE %I::text ILIKE $1',r.ns,r.tab,r.col) INTO n USING '%'||viewer::text||'%';
   ELSE
     EXECUTE format('SELECT count(*) FROM %I.%I WHERE %I=$1',r.ns,r.tab,r.col) INTO n USING viewer;
   END IF;
   IF n<>0 THEN RAISE EXCEPTION 'Financial or actor leftover'; END IF;
 END LOOP;
 -- Verify all actual FK relations again before transaction completion.
 FOR r IN SELECT ns.nspname,s.relname,a.attname
  FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class s ON s.oid=c.conrelid
  JOIN pg_catalog.pg_namespace ns ON ns.oid=s.relnamespace
  JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
  WHERE c.contype='f' AND c.confrelid IN ('auth.users'::regclass,'public.profiles'::regclass)
 LOOP
  EXECUTE format('SELECT count(*) FROM %I.%I WHERE %I=$1',r.nspname,r.relname,r.attname) INTO n USING viewer;
  IF n<>0 THEN RAISE EXCEPTION 'Synthetic FK leftover'; END IF;
 END LOOP;
 RAISE NOTICE 'Exact synthetic profile then Auth identity removed in reviewed transaction; no other references.';
END $cleanup$;
ROLLBACK;
