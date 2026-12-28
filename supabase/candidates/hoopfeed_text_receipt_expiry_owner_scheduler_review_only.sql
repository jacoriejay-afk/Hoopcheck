-- REVIEW ONLY: zero-provider owner-only receipt expiry scheduler helper.
-- Install only after exact existing signed receipt schema/source is verified.
-- Existing service-role RPC remains byte-identical and independently callable
-- only by a genuinely signed service-role bearer. Do not fabricate JWT claims.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='15s';
DO $guard$
BEGIN
 IF current_user<>'postgres'
 OR to_regprocedure('hoopfeed_text_receipt_private.expire_due_owned(integer)') IS NOT NULL
 OR NOT EXISTS(SELECT FROM pg_namespace n WHERE n.nspname='hoopfeed_text_receipt_private'
 AND n.nspowner='postgres'::regrole AND n.nspacl::text='{postgres=UC/postgres}')
 OR NOT EXISTS(SELECT FROM pg_class c WHERE c.oid=to_regclass('hoopfeed_text_receipt_private.claim')
 AND c.relowner='postgres'::regrole AND c.relrowsecurity AND c.relacl::text='{postgres=arwdDxtm/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.hoopfeed_expire_text_comment_receipts(integer)')
 AND p.proowner='postgres'::regrole AND p.prosecdef AND p.proconfig=ARRAY['search_path=""']::text[]
 AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}' AND md5(p.prosrc)='23167a5e4768c114ae9925e72ccb843a')
 OR EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid=to_regclass('hoopfeed_text_receipt_private.claim')
 AND NOT t.tgisinternal)
 THEN RAISE EXCEPTION 'Exact receipt expiry scheduler prerequisite held'; END IF;
END $guard$;
-- Owner-only SQL scheduler route with the same reviewed bounded due-row
-- deletion predicate. No SECURITY DEFINER, service role, external call,
-- network, grant, provider, comment deletion or new retention record.
CREATE FUNCTION hoopfeed_text_receipt_private.expire_due_owned(p_limit integer DEFAULT 100)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE n int;
BEGIN
 IF current_user<>'postgres' OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RETURN 0; END IF;
 WITH due AS (SELECT id FROM hoopfeed_text_receipt_private.claim WHERE expires_at<=clock_timestamp() ORDER BY expires_at,id LIMIT p_limit FOR UPDATE SKIP LOCKED)
 DELETE FROM hoopfeed_text_receipt_private.claim q USING due WHERE q.id=due.id;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $f$;
REVOKE ALL ON FUNCTION hoopfeed_text_receipt_private.expire_due_owned(integer) FROM PUBLIC,anon,authenticated,service_role;
DO $post$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopfeed_text_receipt_private.expire_due_owned(integer)')
 AND p.proowner='postgres'::regrole AND NOT p.prosecdef AND p.proconfig=ARRAY['search_path=""']::text[]
 AND p.proacl::text='{postgres=X/postgres}')
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.hoopfeed_expire_text_comment_receipts(integer)')) IS DISTINCT FROM '23167a5e4768c114ae9925e72ccb843a'
 THEN RAISE EXCEPTION 'Owner-only receipt expiry scheduler helper postimage held'; END IF;
END $post$;
ROLLBACK;
