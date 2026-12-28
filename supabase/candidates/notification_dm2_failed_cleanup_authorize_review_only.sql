-- REVIEW ONLY. Exact Test cleanup authorization; never activates notification gates.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='15s';
DO $guard$ BEGIN
 IF current_user<>'postgres' OR to_regclass('hoopcheck_notification_qualification_private.recovery_approval') IS NOT NULL OR to_regprocedure('public.notification_dm2_recovery_authorize(bigint,text,text)') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_notification_qualification_private.permit WHERE singleton AND permit_id='bd6fdac8-81dd-4055-925b-dfe9acc20568' AND github_run=52234814218 AND revision='956dfb5825fdbb1648165c65b9bf008ec38fd58f' AND state='cleaning' AND NOT scope_installed AND conversation_id IS NULL AND NOT proof_complete)
 OR (SELECT count(*) FROM hoopcheck_notification_qualification_private.actor WHERE owner_id IS NULL AND session_id IS NULL)<>3
 OR EXISTS(SELECT FROM hoopcheck_notification_qualification_private.physical_proof) OR EXISTS(SELECT FROM public.notifications)
 OR (SELECT count(*) FROM auth.users WHERE raw_app_meta_data->>'hc_notification_fixture_permit'='bd6fdac8-81dd-4055-925b-dfe9acc20568')<>1
 OR NOT EXISTS(SELECT FROM auth.users WHERE md5(id::text)='1a12c0496738a5dd1ac71a0bcfdd7920' AND raw_app_meta_data->>'hc_notification_fixture_permit'='bd6fdac8-81dd-4055-925b-dfe9acc20568' AND raw_app_meta_data->>'hc_notification_fixture_slot'='A' AND email='hc-notification-bd6fdac8-81dd-4055-925b-dfe9acc20568-a@example.invalid' AND email_confirmed_at IS NOT NULL AND NOT is_anonymous)
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.notification_dm2_qualification_once(uuid,bigint,text,text,jsonb)')) IS DISTINCT FROM 'ba9adb2786ea7914c33d8809b8cd19f4'
 OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled)
 OR hoopcheck_notification_qualification_private.policy_pins_ok(false) IS DISTINCT FROM true OR hoopcheck_notification_qualification_private.core_ok() IS DISTINCT FROM true OR hoopcheck_notification_qualification_private.fences_ok() IS DISTINCT FROM true OR hoopcheck_notification_qualification_private.retirement_graph_ok() IS DISTINCT FROM true OR hoopcheck_notification_qualification_private.other_holds() IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Recovery install held'; END IF;
END $guard$;
CREATE TABLE hoopcheck_notification_qualification_private.recovery_approval(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),github_run bigint UNIQUE NOT NULL CHECK(github_run>0 AND github_run<>52234814218),revision text NOT NULL CHECK(revision~'^[0-9a-f]{40}$'),expires_at timestamptz NOT NULL,owner_id uuid NOT NULL CHECK(md5(owner_id::text)='1a12c0496738a5dd1ac71a0bcfdd7920'),claimed_at timestamptz);
ALTER TABLE hoopcheck_notification_qualification_private.recovery_approval ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_notification_qualification_private.recovery_approval FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.notification_dm2_recovery_authorize(p_run bigint,p_revision text,p_expires text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_notification_qualification_private.recovery_approval%ROWTYPE; n bigint;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Recovery held'; END IF;
 SELECT * INTO STRICT r FROM hoopcheck_notification_qualification_private.recovery_approval WHERE singleton AND github_run=p_run AND revision=p_revision FOR UPDATE NOWAIT;
 IF r.claimed_at IS NOT NULL OR r.expires_at<=clock_timestamp() OR r.expires_at>clock_timestamp()+interval '15 minutes' OR p_expires IS DISTINCT FROM to_char(r.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
 OR NOT EXISTS(SELECT FROM hoopcheck_notification_qualification_private.permit WHERE singleton AND permit_id='bd6fdac8-81dd-4055-925b-dfe9acc20568' AND github_run=52234814218 AND revision='956dfb5825fdbb1648165c65b9bf008ec38fd58f' AND state='cleaning' AND NOT scope_installed AND conversation_id IS NULL AND NOT proof_complete)
 OR (SELECT count(*) FROM hoopcheck_notification_qualification_private.actor WHERE owner_id IS NULL AND session_id IS NULL)<>3
 OR EXISTS(SELECT FROM hoopcheck_notification_qualification_private.physical_proof) OR EXISTS(SELECT FROM public.notifications)
 OR (SELECT count(*) FROM auth.users WHERE raw_app_meta_data->>'hc_notification_fixture_permit'='bd6fdac8-81dd-4055-925b-dfe9acc20568')<>1
 OR NOT EXISTS(SELECT FROM auth.users WHERE id=r.owner_id AND raw_app_meta_data->>'hc_notification_fixture_permit'='bd6fdac8-81dd-4055-925b-dfe9acc20568' AND raw_app_meta_data->>'hc_notification_fixture_slot'='A' AND email='hc-notification-bd6fdac8-81dd-4055-925b-dfe9acc20568-a@example.invalid' AND email_confirmed_at IS NOT NULL AND NOT is_anonymous)
 OR EXISTS(SELECT FROM public.profiles WHERE id=r.owner_id) OR EXISTS(SELECT FROM auth.mfa_factors WHERE user_id=r.owner_id) OR EXISTS(SELECT FROM hoop_dm_private.conversations WHERE participant_a_id=r.owner_id OR participant_b_id=r.owner_id)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled)
 OR hoopcheck_notification_qualification_private.policy_pins_ok(false) IS DISTINCT FROM true OR hoopcheck_notification_qualification_private.core_ok() IS DISTINCT FROM true OR hoopcheck_notification_qualification_private.fences_ok() IS DISTINCT FROM true OR hoopcheck_notification_qualification_private.retirement_graph_ok() IS DISTINCT FROM true OR hoopcheck_notification_qualification_private.other_holds() IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Recovery preimage held'; END IF;
 SELECT count(*) INTO n FROM auth.sessions WHERE user_id=r.owner_id;
 IF n>1 OR EXISTS(SELECT FROM auth.sessions WHERE user_id=r.owner_id AND aal::text IS DISTINCT FROM 'aal1') THEN RAISE EXCEPTION 'Recovery session held'; END IF;
 UPDATE hoopcheck_notification_qualification_private.recovery_approval SET claimed_at=clock_timestamp() WHERE singleton;
 REVOKE EXECUTE ON FUNCTION public.notification_dm2_recovery_authorize(bigint,text,text) FROM service_role;
 IF has_function_privilege('service_role','public.notification_dm2_recovery_authorize(bigint,text,text)','EXECUTE') THEN RAISE EXCEPTION 'Recovery temporary execute remains'; END IF;
 RETURN jsonb_build_object('project','oibsppyngtbfaitlxlvl','run',p_run::text,'revision',p_revision,'expiresAt',p_expires,'owner',r.owner_id,'hasSession',n=1,'state','cleanup_authorized');
END $f$;
REVOKE ALL ON FUNCTION public.notification_dm2_recovery_authorize(bigint,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.notification_dm2_recovery_authorize(bigint,text,text) TO service_role;
ROLLBACK;
