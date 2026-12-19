-- REVIEW ONLY. Requires admin alert preferences candidate and existing session guards.
-- No activation, scheduling, provider requests, or migration-history changes.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $$ BEGIN
 IF to_regclass('public.hc_admin_alert_preferences') IS NULL OR to_regclass('public.admin_roles') IS NULL
 OR to_regprocedure('public.confirm_active_account_session()') IS NULL OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL THEN RAISE EXCEPTION 'Admin push prerequisites missing'; END IF;
END $$;
CREATE SCHEMA hc_admin_push_private;
REVOKE ALL ON SCHEMA hc_admin_push_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hc_admin_push_private.config(id boolean PRIMARY KEY CHECK(id),enabled boolean NOT NULL DEFAULT false);
INSERT INTO hc_admin_push_private.config VALUES(true,false);
CREATE TABLE hc_admin_push_private.devices(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 session_id uuid NOT NULL REFERENCES auth.sessions(id) ON DELETE CASCADE, installation_id uuid NOT NULL,
 token text NOT NULL UNIQUE CHECK(token ~ '^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{16,256}\]$'),
 revision uuid NOT NULL DEFAULT gen_random_uuid(), registered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(owner_id,installation_id));
CREATE TABLE hc_admin_push_private.deliveries(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), device_id uuid NOT NULL REFERENCES hc_admin_push_private.devices(id) ON DELETE CASCADE,
 device_revision uuid NOT NULL, source_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','leased','retry','accepted','uncertain','cancelled','receipt_leased','provider_received','provider_error','unknown')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3), fence uuid, lease_until timestamptz,
 provider_ticket uuid UNIQUE, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), next_attempt timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(device_id,source_id), CHECK((state IN ('leased','receipt_leased'))=(fence IS NOT NULL AND lease_until IS NOT NULL)));
CREATE INDEX hc_admin_push_due ON hc_admin_push_private.deliveries(state,next_attempt);
CREATE INDEX hc_admin_push_device_recent ON hc_admin_push_private.deliveries(device_id,created_at DESC);
DO $$ DECLARE n text; BEGIN FOREACH n IN ARRAY ARRAY['config','devices','deliveries'] LOOP
 EXECUTE format('ALTER TABLE hc_admin_push_private.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON hc_admin_push_private.%I FROM PUBLIC,anon,authenticated,service_role',n);
END LOOP; END $$;
CREATE FUNCTION hc_admin_push_private.active_device(p_device uuid,p_revision uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM hc_admin_push_private.config WHERE id AND enabled) AND EXISTS(
 SELECT FROM hc_admin_push_private.devices d JOIN auth.sessions s ON s.id=d.session_id AND s.user_id=d.owner_id
 JOIN auth.users u ON u.id=d.owner_id JOIN public.admin_roles ar ON ar.user_id=d.owner_id AND ar.role IN ('admin','moderator')
 WHERE d.id=p_device AND d.revision=p_revision AND (s.not_after IS NULL OR s.not_after>now())
 AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=d.owner_id))
$$;
CREATE FUNCTION hc_admin_push_private.matches(p_source uuid,p_device uuid,p_revision uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT hc_admin_push_private.active_device(p_device,p_revision) AND EXISTS(
 SELECT FROM public.support_tickets t JOIN hc_admin_push_private.devices d ON d.id=p_device
 LEFT JOIN public.hc_admin_alert_preferences p ON p.user_id=d.owner_id
 WHERE t.id=p_source AND t.created_at>=d.registered_at AND t.created_at>now()-interval '10 minutes'
 AND t.status IN ('open','in_progress','waiting_on_user')
 AND (t.priority='urgent' OR (t.priority='high' AND coalesce(p.inbox_filter,'all') IN ('all',t.category))))
$$;
-- Opt-in is per installation and session. No chat token reuse or implicit opt-in.
CREATE FUNCTION hc_admin_push_private.device(p_installation uuid,p_token text,p_revoke boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE uid uuid:=auth.uid(); sid uuid;
BEGIN
 IF uid IS NULL OR p_installation IS NULL OR p_revoke IS NULL OR public.confirm_active_account_session() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Verify session' USING ERRCODE='42501'; END IF;
 sid:=(auth.jwt()->>'session_id')::uuid;
 IF sid IS NULL THEN RAISE EXCEPTION 'Verify session' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,73017));
 IF p_revoke THEN DELETE FROM hc_admin_push_private.devices WHERE owner_id=uid AND installation_id=p_installation AND session_id=sid; RETURN true; END IF;
 IF hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true OR public.is_current_user_admin_or_moderator() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM hc_admin_push_private.config WHERE id AND enabled)
 OR NOT EXISTS(SELECT FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id WHERE s.id=sid AND u.id=uid AND (s.not_after IS NULL OR s.not_after>now()) AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<=now()))
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=uid)
 OR p_token IS NULL OR p_token !~ '^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{16,256}\]$' THEN RAISE EXCEPTION 'Registration unavailable' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT FROM hc_admin_push_private.devices WHERE owner_id=uid AND installation_id=p_installation) AND (SELECT count(*) FROM hc_admin_push_private.devices WHERE owner_id=uid)>=4 THEN RAISE EXCEPTION 'Device limit reached'; END IF;
 INSERT INTO hc_admin_push_private.devices(owner_id,session_id,installation_id,token) VALUES(uid,sid,p_installation,p_token)
 ON CONFLICT(owner_id,installation_id) DO UPDATE SET session_id=excluded.session_id,token=excluded.token,
 revision=CASE WHEN devices.token=excluded.token AND devices.session_id=excluded.session_id THEN devices.revision ELSE gen_random_uuid() END,
 registered_at=CASE WHEN devices.token=excluded.token AND devices.session_id=excluded.session_id THEN devices.registered_at ELSE clock_timestamp() END;
 RETURN true;
END $$;
-- Service-only poll; never let user-submitted reports directly trigger provider calls.
-- At most one generic nudge per device per five minutes, no historical backfill.
CREATE FUNCTION hc_admin_push_private.enqueue() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer;
BEGIN
 IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service only' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT FROM hc_admin_push_private.config WHERE id AND enabled) THEN RETURN 0; END IF;
 PERFORM pg_advisory_xact_lock(73018);
 INSERT INTO hc_admin_push_private.deliveries(device_id,device_revision,source_id)
 SELECT d.id,d.revision,t.id FROM hc_admin_push_private.devices d CROSS JOIN LATERAL (
 SELECT s.id FROM public.support_tickets s WHERE s.priority IN ('high','urgent') AND s.status IN ('open','in_progress','waiting_on_user')
 AND s.created_at>now()-interval '10 minutes' AND s.created_at>=d.registered_at
 AND hc_admin_push_private.matches(s.id,d.id,d.revision)
 AND NOT EXISTS(SELECT FROM hc_admin_push_private.deliveries x WHERE x.device_id=d.id AND x.source_id=s.id)
 ORDER BY (s.priority='urgent') DESC,s.created_at DESC,s.id LIMIT 1) t
 WHERE NOT EXISTS(SELECT FROM hc_admin_push_private.deliveries x WHERE x.device_id=d.id AND x.created_at>now()-interval '5 minutes')
 ORDER BY d.id LIMIT 100 ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $$;
CREATE FUNCTION hc_admin_push_private.claim(p_receipt boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q hc_admin_push_private.deliveries%ROWTYPE; f uuid:=gen_random_uuid();
BEGIN
 IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service only' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT FROM hc_admin_push_private.config WHERE id AND enabled) THEN RETURN NULL; END IF;
 UPDATE hc_admin_push_private.deliveries SET state='uncertain',fence=NULL,lease_until=NULL WHERE state='leased' AND lease_until<=clock_timestamp();
 UPDATE hc_admin_push_private.deliveries SET state='unknown',fence=NULL,lease_until=NULL WHERE state IN ('accepted','receipt_leased') AND created_at<now()-interval '24 hours';
 IF p_receipt THEN
 SELECT * INTO q FROM hc_admin_push_private.deliveries WHERE provider_ticket IS NOT NULL AND ((state='accepted' AND next_attempt<=clock_timestamp()) OR (state='receipt_leased' AND lease_until<=clock_timestamp())) ORDER BY next_attempt,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 ELSE
 UPDATE hc_admin_push_private.deliveries SET state='cancelled' WHERE state IN ('queued','retry') AND NOT hc_admin_push_private.matches(source_id,device_id,device_revision);
 SELECT * INTO q FROM hc_admin_push_private.deliveries WHERE state IN ('queued','retry') AND attempts<3 AND next_attempt<=clock_timestamp() AND hc_admin_push_private.matches(source_id,device_id,device_revision) ORDER BY next_attempt,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 END IF;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE hc_admin_push_private.deliveries SET state=CASE WHEN p_receipt THEN 'receipt_leased' ELSE 'leased' END,fence=f,lease_until=clock_timestamp()+interval '1 minute',attempts=attempts+CASE WHEN p_receipt THEN 0 ELSE 1 END WHERE id=q.id;
 RETURN jsonb_build_object('id',q.id,'fence',f,'ticket',q.provider_ticket);
END $$;
CREATE FUNCTION hc_admin_push_private.destination(p_id uuid,p_fence uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE token text;
BEGIN
 IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service only' USING ERRCODE='42501'; END IF;
 SELECT d.token INTO token FROM hc_admin_push_private.deliveries q JOIN hc_admin_push_private.devices d ON d.id=q.device_id AND d.revision=q.device_revision
 WHERE q.id=p_id AND q.fence=p_fence AND q.state='leased' AND q.lease_until>clock_timestamp() AND hc_admin_push_private.matches(q.source_id,q.device_id,q.device_revision);
 RETURN token;
END $$;
CREATE FUNCTION hc_admin_push_private.finish(p_id uuid,p_fence uuid,p_state text,p_ticket uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q hc_admin_push_private.deliveries%ROWTYPE; next_state text;
BEGIN
 IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service only' USING ERRCODE='42501'; END IF;
 SELECT * INTO q FROM hc_admin_push_private.deliveries WHERE id=p_id AND fence=p_fence AND state IN ('leased','receipt_leased') AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF q.state='leased' AND (p_state IS NULL OR p_state NOT IN ('accepted','retry','invalid_token','uncertain','cancelled') OR (p_state='accepted') IS DISTINCT FROM (p_ticket IS NOT NULL)) THEN RAISE EXCEPTION 'Invalid send result'; END IF;
 IF q.state='receipt_leased' AND (p_state IS NULL OR p_state NOT IN ('pending','provider_received','provider_error','invalid_token') OR p_ticket IS NOT NULL) THEN RAISE EXCEPTION 'Invalid receipt result'; END IF;
 IF p_state='invalid_token' THEN DELETE FROM hc_admin_push_private.devices WHERE id=q.device_id AND revision=q.device_revision; IF FOUND THEN RETURN true; END IF; END IF;
 next_state:=CASE WHEN p_state='pending' THEN 'accepted' WHEN p_state='invalid_token' THEN 'cancelled' WHEN p_state='retry' AND q.attempts>=3 THEN 'cancelled' ELSE p_state END;
 UPDATE hc_admin_push_private.deliveries SET state=next_state,fence=NULL,lease_until=NULL,provider_ticket=coalesce(p_ticket,provider_ticket),next_attempt=clock_timestamp()+CASE WHEN next_state='accepted' THEN interval '15 minutes' ELSE interval '30 seconds' END WHERE id=p_id;
 RETURN true;
END $$;
CREATE FUNCTION hc_admin_push_private.status(p_installation uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE uid uuid:=auth.uid(); sid uuid;
BEGIN
 IF uid IS NULL OR p_installation IS NULL OR public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true OR public.is_current_user_admin_or_moderator() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Verify staff session' USING ERRCODE='42501'; END IF;
 sid:=(auth.jwt()->>'session_id')::uuid;
 RETURN EXISTS(SELECT FROM hc_admin_push_private.devices d WHERE d.owner_id=uid AND d.installation_id=p_installation AND d.session_id=sid AND hc_admin_push_private.active_device(d.id,d.revision));
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hc_admin_push_private FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA hc_admin_push_private TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION hc_admin_push_private.device(uuid,text,boolean),hc_admin_push_private.status(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION hc_admin_push_private.enqueue(),hc_admin_push_private.claim(boolean),hc_admin_push_private.destination(uuid,uuid),hc_admin_push_private.finish(uuid,uuid,text,uuid) TO service_role;
CREATE FUNCTION public.hc_my_admin_push_device(p_installation uuid,p_token text DEFAULT NULL,p_revoke boolean DEFAULT false) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT hc_admin_push_private.device(p_installation,p_token,p_revoke) $$;
CREATE FUNCTION public.hc_admin_push_enqueue() RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT hc_admin_push_private.enqueue() $$;
CREATE FUNCTION public.hc_admin_push_claim(p_receipt boolean) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT hc_admin_push_private.claim(p_receipt) $$;
CREATE FUNCTION public.hc_admin_push_destination(p_id uuid,p_fence uuid) RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT hc_admin_push_private.destination(p_id,p_fence) $$;
CREATE FUNCTION public.hc_admin_push_finish(p_id uuid,p_fence uuid,p_state text,p_ticket uuid DEFAULT NULL) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT hc_admin_push_private.finish(p_id,p_fence,p_state,p_ticket) $$;
REVOKE ALL ON FUNCTION public.hc_my_admin_push_device(uuid,text,boolean),public.hc_admin_push_enqueue(),public.hc_admin_push_claim(boolean),public.hc_admin_push_destination(uuid,uuid),public.hc_admin_push_finish(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hc_my_admin_push_device(uuid,text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hc_admin_push_enqueue(),public.hc_admin_push_claim(boolean),public.hc_admin_push_destination(uuid,uuid),public.hc_admin_push_finish(uuid,uuid,text,uuid) TO service_role;
CREATE FUNCTION public.hc_my_admin_push_status(p_installation uuid) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT hc_admin_push_private.status(p_installation) $$;
REVOKE ALL ON FUNCTION public.hc_my_admin_push_status(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hc_my_admin_push_status(uuid) TO authenticated;
-- Rollback-only recovery; reconcile actual schema and lifecycle before preparing an approved migration.
ROLLBACK;
