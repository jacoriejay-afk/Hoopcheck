-- REVIEW ONLY / ROLLBACK ONLY. Close local alternate financial subject writers.
-- Requires the separately reviewed Stripe checkout fence predecessor; uses its
-- DEFAULT OFF policy. No data change, grants, deletion, payment or provider call.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path='';
DO $pre$
BEGIN
 IF current_user IS DISTINCT FROM 'postgres'
 OR to_regclass('hoopcheck_deletion_private.stripe_checkout_fence_policy') IS NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.stripe_checkout_fence_policy WHERE singleton AND NOT enabled)
 OR to_regprocedure('hoopcheck_deletion_private.financial_writer_subject_guard()') IS NOT NULL
 OR to_regprocedure('hoopcheck_deletion_private.financial_writer_fence_ready()') IS NOT NULL
 OR (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND data_type='uuid'
   AND (table_name,column_name) IN (('subscriptions','user_id'),('ambassador_grants','user_id'),('ambassador_grants','approved_by'),('ambassador_attributions','referred_user_id'),('ambassador_payouts','approved_by'),('ambassador_payouts','settled_by'),('ambassador_owner_audit','actor_id'))) <> 7
 THEN RAISE EXCEPTION 'Exact alternate financial writer preflight held'; END IF;
END $pre$;

-- Only a new non-NULL owner/actor association is gated. Existing records,
-- historical callbacks, settlement adjustments and FK nulling are untouched:
-- ordinary zero mode is NOT an authorization to delete financial history.
-- E-mail signup capture runs AFTER auth.users INSERT and BEFORE profile
-- creation, so require Auth ownership, not a profile that does not yet exist.
CREATE FUNCTION hoopcheck_deletion_private.financial_writer_subject_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $guard$
DECLARE subject_id uuid; field_name text; old_row jsonb; new_row jsonb; gate_enabled boolean;
BEGIN
 SELECT enabled INTO STRICT gate_enabled FROM hoopcheck_deletion_private.stripe_checkout_fence_policy WHERE singleton FOR SHARE NOWAIT;
 IF NOT gate_enabled THEN RETURN NEW; END IF;
 IF TG_TABLE_SCHEMA <> 'public' OR TG_OP NOT IN ('INSERT','UPDATE') THEN RAISE EXCEPTION 'Financial writer held' USING ERRCODE='42501'; END IF;
 CASE TG_TABLE_NAME
  WHEN 'subscriptions' THEN field_name := 'user_id';
  WHEN 'ambassador_grants' THEN field_name := 'user_id';
  WHEN 'ambassador_attributions' THEN field_name := 'referred_user_id';
  WHEN 'ambassador_payouts' THEN field_name := 'approved_by';
  WHEN 'ambassador_owner_audit' THEN field_name := 'actor_id';
  ELSE RAISE EXCEPTION 'Unknown financial writer held' USING ERRCODE='42501';
 END CASE;
 IF TG_OP='UPDATE' THEN old_row := to_jsonb(OLD); ELSE old_row := '{}'::jsonb; END IF;
 new_row := to_jsonb(NEW);
 -- Never discard provider-backed accounting writes or an existing subject's
 -- UPSERT: their existing evidence already holds the owner. The Stripe
 -- admission ledger and the signed event claims fence those external paths.
 IF TG_TABLE_NAME='subscriptions' AND (
  nullif(new_row->>'stripe_subscription_id','') IS NOT NULL OR
  nullif(new_row->>'stripe_customer_id','') IS NOT NULL OR
  EXISTS(SELECT FROM public.subscriptions s WHERE s.user_id=(new_row->>'user_id')::uuid)
 ) THEN RETURN NEW; END IF;
 -- Stable ordering and NOWAIT avoid lock inversion with deletion's table census.
 FOR subject_id IN
  SELECT DISTINCT (new_row->>f)::uuid FROM unnest(
   CASE TG_TABLE_NAME WHEN 'ambassador_grants' THEN ARRAY[field_name,'approved_by']
   WHEN 'ambassador_payouts' THEN ARRAY[field_name,'settled_by'] ELSE ARRAY[field_name] END
  ) AS fields(f)
  WHERE new_row->>f IS NOT NULL AND new_row->>f IS DISTINCT FROM old_row->>f
  ORDER BY 1
 LOOP
  IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(subject_id::text,17001))
  OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=subject_id)
  OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=subject_id)
  OR EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.user_id=subject_id AND r.status IN ('pending','processing','failed'))
  THEN RAISE EXCEPTION 'Financial subject association held' USING ERRCODE='42501'; END IF;
 END LOOP;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.financial_writer_subject_guard() FROM PUBLIC,anon,authenticated,service_role;

CREATE TRIGGER deletion_financial_subject_guard BEFORE INSERT OR UPDATE OF user_id ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.financial_writer_subject_guard();
CREATE TRIGGER deletion_financial_subject_guard BEFORE INSERT OR UPDATE OF user_id,approved_by ON public.ambassador_grants FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.financial_writer_subject_guard();
CREATE TRIGGER deletion_financial_subject_guard BEFORE INSERT OR UPDATE OF referred_user_id ON public.ambassador_attributions FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.financial_writer_subject_guard();
CREATE TRIGGER deletion_financial_subject_guard BEFORE INSERT OR UPDATE OF approved_by,settled_by ON public.ambassador_payouts FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.financial_writer_subject_guard();
CREATE TRIGGER deletion_financial_subject_guard BEFORE INSERT OR UPDATE OF actor_id ON public.ambassador_owner_audit FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.financial_writer_subject_guard();

-- Runtime structural pin: all five exact BEFORE INSERT/UPDATE row triggers
-- must remain enabled, no unexpected trigger on this function, no direct
-- privileged execution grant, owner postgres and fixed empty search_path.
CREATE FUNCTION hoopcheck_deletion_private.financial_writer_fence_ready()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $ready$
 SELECT coalesce((
 SELECT p.proowner='postgres'::regrole AND p.prosecdef AND p.proconfig=ARRAY['search_path=""']
   AND p.proacl::text='{postgres=X/postgres}'
   AND (SELECT count(*) FROM pg_catalog.pg_trigger t WHERE t.tgfoid=p.oid AND NOT t.tgisinternal)=5
   AND (SELECT count(*) FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid
     JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
     WHERE t.tgfoid=p.oid AND NOT t.tgisinternal AND n.nspname='public'
       AND t.tgname='deletion_financial_subject_guard' AND t.tgenabled='O'
       AND t.tgtype=23 AND t.tgnargs=0
       AND (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM pg_catalog.pg_attribute a WHERE a.attrelid=t.tgrelid AND a.attnum=ANY(t.tgattr::smallint[])) =
        CASE c.relname WHEN 'subscriptions' THEN ARRAY['user_id']
         WHEN 'ambassador_grants' THEN ARRAY['approved_by','user_id']
         WHEN 'ambassador_attributions' THEN ARRAY['referred_user_id']
         WHEN 'ambassador_payouts' THEN ARRAY['approved_by','settled_by']
         WHEN 'ambassador_owner_audit' THEN ARRAY['actor_id'] ELSE NULL END)=5
 FROM pg_catalog.pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_deletion_private.financial_writer_subject_guard()')
 ),false)
$ready$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.financial_writer_fence_ready() FROM PUBLIC,anon,authenticated,service_role;
DO $post$
BEGIN
 IF NOT hoopcheck_deletion_private.financial_writer_fence_ready() THEN RAISE EXCEPTION 'Exact alternate financial writer fingerprint held'; END IF;
END $post$;
ROLLBACK;
