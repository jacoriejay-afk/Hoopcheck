-- REVIEW ONLY. Version-specific Auth catalog candidate, not a supported
-- general-purpose Auth administration API. Install only after freeze/worker
-- state and only on an independently restored disposable PG17 database.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='25s';
CREATE TABLE hoopcheck_deletion_private.auth_revocation_config(
 singleton boolean PRIMARY KEY CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_deletion_private.auth_revocation_config VALUES(true,false);
ALTER TABLE hoopcheck_deletion_private.auth_revocation_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.auth_revocation_config FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_deletion_private.revoke_frozen_auth_sessions(p_request uuid,p_owner uuid,p_fence uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text,17001));
 -- Preserve lock ordering with the deletion state machine. Never use arbitrary
 -- user-supplied owner ids; the exact worker lease and current ban are required.
 PERFORM 1 FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE w.request_id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=4 FOR UPDATE OF r,w;
 IF NOT FOUND OR NOT coalesce(public.assert_deletion_frozen_session_step(p_request,p_owner,p_fence),false)
 OR NOT coalesce(public.verify_deletion_auth_login_block(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Frozen worker required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.auth_revocation_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Auth revocation disabled' USING ERRCODE='42501'; END IF;
 -- Actual reviewed catalog: session-scoped push devices, deliveries and
 -- provider tickets cascade alongside Auth tokens and AMR claims. Reject
 -- every unknown inbound FK, trigger or inheritance edge before deletion.
 LOCK TABLE auth.sessions,auth.refresh_tokens,auth.mfa_amr_claims,
  hoopcheck_push_private.devices,hoopcheck_push_private.deliveries,
  hoopcheck_push_private.provider_tickets IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE public.notifications IN SHARE MODE;
 IF (SELECT count(*) FROM pg_constraint WHERE contype='f' AND confrelid IN ('auth.sessions'::regclass,'auth.refresh_tokens'::regclass,'auth.mfa_amr_claims'::regclass,'hoopcheck_push_private.devices'::regclass,'hoopcheck_push_private.deliveries'::regclass,'hoopcheck_push_private.provider_tickets'::regclass))<>5
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE contype='f' AND conrelid='auth.refresh_tokens'::regclass AND conname='refresh_tokens_session_id_fkey' AND confrelid='auth.sessions'::regclass AND confdeltype='c' AND convalidated AND conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='auth.refresh_tokens'::regclass AND attname='session_id' AND NOT attisdropped)]::smallint[] AND confkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='auth.sessions'::regclass AND attname='id' AND NOT attisdropped)]::smallint[])
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE contype='f' AND conrelid='auth.mfa_amr_claims'::regclass AND conname='mfa_amr_claims_session_id_fkey' AND confrelid='auth.sessions'::regclass AND confdeltype='c' AND convalidated AND conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='auth.mfa_amr_claims'::regclass AND attname='session_id' AND NOT attisdropped)]::smallint[] AND confkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='auth.sessions'::regclass AND attname='id' AND NOT attisdropped)]::smallint[])
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE contype='f' AND conrelid='hoopcheck_push_private.devices'::regclass AND conname='devices_session_id_fkey' AND confrelid='auth.sessions'::regclass AND confdeltype='c' AND convalidated AND conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='hoopcheck_push_private.devices'::regclass AND attname='session_id' AND NOT attisdropped)]::smallint[] AND confkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='auth.sessions'::regclass AND attname='id' AND NOT attisdropped)]::smallint[])
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE contype='f' AND conrelid='hoopcheck_push_private.deliveries'::regclass AND conname='deliveries_device_id_fkey' AND confrelid='hoopcheck_push_private.devices'::regclass AND confdeltype='c' AND convalidated AND conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='hoopcheck_push_private.deliveries'::regclass AND attname='device_id' AND NOT attisdropped)]::smallint[] AND confkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='hoopcheck_push_private.devices'::regclass AND attname='id' AND NOT attisdropped)]::smallint[])
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE contype='f' AND conrelid='hoopcheck_push_private.provider_tickets'::regclass AND conname='provider_tickets_notice_id_device_id_fkey' AND confrelid='hoopcheck_push_private.deliveries'::regclass AND confdeltype='c' AND convalidated AND conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='hoopcheck_push_private.provider_tickets'::regclass AND attname='notice_id' AND NOT attisdropped),(SELECT attnum FROM pg_attribute WHERE attrelid='hoopcheck_push_private.provider_tickets'::regclass AND attname='device_id' AND NOT attisdropped)]::smallint[] AND confkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='hoopcheck_push_private.deliveries'::regclass AND attname='notice_id' AND NOT attisdropped),(SELECT attnum FROM pg_attribute WHERE attrelid='hoopcheck_push_private.deliveries'::regclass AND attname='device_id' AND NOT attisdropped)]::smallint[])
 OR EXISTS(SELECT 1 FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN ('auth.sessions'::regclass,'auth.refresh_tokens'::regclass,'auth.mfa_amr_claims'::regclass,'hoopcheck_push_private.devices'::regclass,'hoopcheck_push_private.deliveries'::regclass,'hoopcheck_push_private.provider_tickets'::regclass))
 OR EXISTS(SELECT 1 FROM pg_inherits WHERE inhrelid IN ('auth.sessions'::regclass,'auth.refresh_tokens'::regclass,'auth.mfa_amr_claims'::regclass,'hoopcheck_push_private.devices'::regclass,'hoopcheck_push_private.deliveries'::regclass,'hoopcheck_push_private.provider_tickets'::regclass) OR inhparent IN ('auth.sessions'::regclass,'auth.refresh_tokens'::regclass,'auth.mfa_amr_claims'::regclass,'hoopcheck_push_private.devices'::regclass,'hoopcheck_push_private.deliveries'::regclass,'hoopcheck_push_private.provider_tickets'::regclass))
 THEN RAISE EXCEPTION 'Auth revocation catalog drift'; END IF;
 -- Validate ownership throughout the reviewed push cascade. No provider
 -- token or receipt is returned. A mismatched owner fails without effects.
 IF EXISTS(SELECT 1 FROM hoopcheck_push_private.devices d JOIN auth.sessions s ON s.id=d.session_id
    WHERE (s.user_id=p_owner OR d.owner_id=p_owner) AND d.owner_id IS DISTINCT FROM s.user_id)
 OR EXISTS(SELECT 1 FROM hoopcheck_push_private.deliveries x JOIN hoopcheck_push_private.devices d ON d.id=x.device_id
    JOIN public.notifications n ON n.id=x.notice_id WHERE (d.owner_id=p_owner OR n.user_id=p_owner) AND d.owner_id IS DISTINCT FROM n.user_id)
 THEN RAISE EXCEPTION 'Push ownership mismatch'; END IF;
 -- Cross-owner token/session links are a hard failure, not a reason to erase
 -- another account. Legacy tokens with no session are explicitly included.
 IF EXISTS(SELECT 1 FROM auth.refresh_tokens t JOIN auth.sessions s ON s.id=t.session_id
   WHERE (s.user_id=p_owner OR t.user_id=p_owner::text) AND t.user_id IS DISTINCT FROM s.user_id::text)
 THEN RAISE EXCEPTION 'Auth token ownership mismatch'; END IF;
 IF NOT coalesce(public.assert_deletion_frozen_session_step(p_request,p_owner,p_fence),false)
 OR NOT coalesce(public.verify_deletion_auth_login_block(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Frozen worker required' USING ERRCODE='42501'; END IF;
 DELETE FROM auth.sessions WHERE user_id=p_owner;
 -- Existing session-scoped tokens and AMR claims cascade; remove any owner
 -- legacy token rows too. No token value is returned or logged.
 DELETE FROM auth.refresh_tokens WHERE user_id=p_owner::text;
 IF EXISTS(SELECT 1 FROM auth.sessions WHERE user_id=p_owner)
 OR EXISTS(SELECT 1 FROM auth.refresh_tokens WHERE user_id=p_owner::text)
 OR EXISTS(SELECT 1 FROM hoopcheck_push_private.devices WHERE owner_id=p_owner)
 OR NOT coalesce(public.assert_deletion_frozen_session_step(p_request,p_owner,p_fence),false)
 OR NOT coalesce(public.verify_deletion_auth_login_block(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Auth revocation not confirmed'; END IF;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.revoke_frozen_auth_sessions(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.revoke_frozen_auth_sessions(uuid,uuid,uuid) TO service_role;
CREATE FUNCTION public.revoke_approved_deletion_auth_sessions(p_request uuid,p_owner uuid,p_fence uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.revoke_frozen_auth_sessions(p_request,p_owner,p_fence)
$f$;
REVOKE ALL ON FUNCTION public.revoke_approved_deletion_auth_sessions(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.revoke_approved_deletion_auth_sessions(uuid,uuid,uuid) TO service_role;

-- Keep the existing confirmation API, but extend proof to legacy refresh
-- tokens as well as sessions. A banned account alone is not a revocation.
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.verify_frozen_session_absence(p_request uuid,p_owner uuid,p_fence uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text,17001));
 RETURN coalesce(public.assert_deletion_frozen_session_step(p_request,p_owner,p_fence),false)
 AND NOT EXISTS(SELECT 1 FROM auth.sessions s WHERE s.user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM auth.refresh_tokens t WHERE t.user_id=p_owner::text)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_push_private.devices d WHERE d.owner_id=p_owner);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.verify_frozen_session_absence(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.verify_frozen_session_absence(uuid,uuid,uuid) TO service_role;
COMMIT;
