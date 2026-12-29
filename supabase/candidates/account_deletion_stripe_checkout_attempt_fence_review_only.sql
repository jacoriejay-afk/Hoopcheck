-- REVIEW ONLY / ROLLBACK ONLY. Prospective all-attempt Stripe checkout tracking.
-- No provider request, data migration, payment, refund, subscription, product gate,
-- deletion eligibility or website activation. Keep this gate false until the exact
-- compatible serving route and all alternate writers are reviewed and armed.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path='';
DO $pre$
BEGIN
 IF current_user IS DISTINCT FROM 'postgres'
 OR to_regnamespace('hoopcheck_deletion_private') IS NULL
 OR NOT has_schema_privilege('service_role','hoopcheck_deletion_private','USAGE')
 OR to_regclass('public.account_deletion_requests') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR to_regclass('public.profiles') IS NULL OR to_regclass('auth.users') IS NULL
 OR to_regclass('hoopcheck_deletion_private.stripe_checkout_fence_policy') IS NOT NULL
 OR to_regclass('hoopcheck_deletion_private.stripe_checkout_attempts') IS NOT NULL
 OR to_regprocedure('public.deletion_admit_stripe_checkout_attempt(uuid,uuid,text)') IS NOT NULL
 OR to_regprocedure('public.deletion_bind_stripe_checkout_attempt(uuid,uuid,text,text)') IS NOT NULL
 THEN RAISE EXCEPTION 'Exact checkout admission preflight held'; END IF;
END $pre$;
CREATE TABLE hoopcheck_deletion_private.stripe_checkout_fence_policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_deletion_private.stripe_checkout_fence_policy(singleton) VALUES(true);
ALTER TABLE hoopcheck_deletion_private.stripe_checkout_fence_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.stripe_checkout_fence_policy FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.stripe_checkout_fence_policy FROM PUBLIC,anon,authenticated,service_role;

-- Every attempted provider session holds its exact subject, including a
-- timeout, lost response, binding failure, or provider refusal. A local
-- error is NOT evidence that Stripe made no session. No automatic expiry or
-- deletion, no FK to an erasable profile/Auth parent, and no stored contact,
-- payment method, price, Checkout URL, provider payload or raw customer data.
-- Retention disposition is separate; do not enable or backfill without review.
CREATE TABLE hoopcheck_deletion_private.stripe_checkout_attempts (
 attempt_id uuid PRIMARY KEY,
 owner_id uuid NOT NULL,
 mode text NOT NULL CHECK(mode IN ('live','test')),
 admitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 stripe_session_id text,
 bound_at timestamptz,
 CHECK((stripe_session_id IS NULL)=(bound_at IS NULL)),
 CHECK(stripe_session_id IS NULL OR stripe_session_id ~ ('^cs_'||mode||'_[A-Za-z0-9_-]{1,180}$')),
 UNIQUE(mode,stripe_session_id)
);
CREATE INDEX stripe_checkout_attempts_owner_idx ON hoopcheck_deletion_private.stripe_checkout_attempts(owner_id,admitted_at);
ALTER TABLE hoopcheck_deletion_private.stripe_checkout_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.stripe_checkout_attempts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.stripe_checkout_attempts FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_deletion_private.admit_stripe_checkout_attempt(p_attempt uuid,p_owner uuid,p_mode text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $admit$
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_attempt IS NULL OR p_owner IS NULL
 OR p_mode IS NULL OR p_mode NOT IN ('live','test') THEN RETURN false; END IF;
 -- Same owner lock as deletion intake/cancel and freeze, and the zero-only
 -- census/parent trigger. A race is held, not retried past a new request.
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001)) THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.stripe_checkout_fence_policy WHERE singleton AND enabled FOR SHARE NOWAIT)
 OR NOT EXISTS(SELECT FROM auth.users u JOIN public.profiles p ON p.id=u.id WHERE u.id=p_owner)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=p_owner)
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=p_owner AND status IN ('pending','processing','failed'))
 THEN RETURN false; END IF;
 INSERT INTO hoopcheck_deletion_private.stripe_checkout_attempts(attempt_id,owner_id,mode)
 VALUES(p_attempt,p_owner,p_mode) ON CONFLICT(attempt_id) DO NOTHING;
 RETURN FOUND;
END $admit$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.admit_stripe_checkout_attempt(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.admit_stripe_checkout_attempt(uuid,uuid,text) TO service_role;
CREATE FUNCTION public.deletion_admit_stripe_checkout_attempt(p_attempt uuid,p_owner uuid,p_mode text)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $wrapper$
 SELECT hoopcheck_deletion_private.admit_stripe_checkout_attempt(p_attempt,p_owner,p_mode)
$wrapper$;
REVOKE ALL ON FUNCTION public.deletion_admit_stripe_checkout_attempt(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.deletion_admit_stripe_checkout_attempt(uuid,uuid,text) TO service_role;

-- Binding is intentionally available for already admitted sessions after the
-- admission gate is switched off: a signed delayed callback must not discard
-- financial evidence. Only exact owner/mode/attempt and same session can bind.
-- A pending/frozen/missing owner still gets evidence preserved, not a URL.
CREATE FUNCTION hoopcheck_deletion_private.bind_stripe_checkout_attempt(p_attempt uuid,p_owner uuid,p_mode text,p_session text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $bind$
DECLARE known_session text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_attempt IS NULL OR p_owner IS NULL
 OR p_mode IS NULL OR p_mode NOT IN ('live','test') OR p_session IS NULL
 OR p_session !~ ('^cs_'||p_mode||'_[A-Za-z0-9_-]{1,180}$') THEN RETURN 'unknown'; END IF;
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001)) THEN RETURN 'unknown'; END IF;
 SELECT stripe_session_id INTO known_session FROM hoopcheck_deletion_private.stripe_checkout_attempts
 WHERE attempt_id=p_attempt AND owner_id=p_owner AND mode=p_mode FOR UPDATE NOWAIT;
 IF NOT FOUND OR (known_session IS NOT NULL AND known_session IS DISTINCT FROM p_session) THEN RETURN 'unknown'; END IF;
 IF known_session IS NULL THEN
  UPDATE hoopcheck_deletion_private.stripe_checkout_attempts SET stripe_session_id=p_session,bound_at=clock_timestamp()
  WHERE attempt_id=p_attempt AND owner_id=p_owner AND mode=p_mode AND stripe_session_id IS NULL;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
 END IF;
 IF NOT EXISTS(SELECT FROM auth.users u JOIN public.profiles p ON p.id=u.id WHERE u.id=p_owner)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=p_owner)
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=p_owner AND status IN ('pending','processing','failed'))
 THEN RETURN 'bound-held'; END IF;
 RETURN 'bound-current';
END $bind$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.bind_stripe_checkout_attempt(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.bind_stripe_checkout_attempt(uuid,uuid,text,text) TO service_role;
CREATE FUNCTION public.deletion_bind_stripe_checkout_attempt(p_attempt uuid,p_owner uuid,p_mode text,p_session text)
RETURNS text LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $wrapper$
 SELECT hoopcheck_deletion_private.bind_stripe_checkout_attempt(p_attempt,p_owner,p_mode,p_session)
$wrapper$;
REVOKE ALL ON FUNCTION public.deletion_bind_stripe_checkout_attempt(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.deletion_bind_stripe_checkout_attempt(uuid,uuid,text,text) TO service_role;
ROLLBACK;
