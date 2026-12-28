-- REVIEW ONLY. Conditional cleanup authorizer if the new web compatibility run fails.
-- No old historical qualifier or recovery grant, no notification enable, no new user.
BEGIN; SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='15s';
LOCK TABLE hoopcheck_notification_web_compat_private.permit IN SHARE MODE NOWAIT;
LOCK TABLE hoop_dm_private.notice_config IN SHARE MODE NOWAIT;
DO $install$ BEGIN
 IF current_user<>'postgres' OR to_regclass('hoopcheck_notification_web_compat_private.recovery_approval') IS NOT NULL OR to_regprocedure('public.notification_dm2_web_compat_recovery_authorize(bigint,text,text)') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.permit WHERE singleton AND state IN('prepared','reserved','provisioned','bound','armed','cleaning') AND NOT recovery_claimed AND NOT proof_complete)
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.notification_dm2_web_compat_once(uuid,bigint,text,text,jsonb)')) IS DISTINCT FROM '038c49c2a743a3bbde2430e84f1cd649'
 OR (SELECT proacl::text FROM pg_proc WHERE oid=to_regprocedure('public.notification_dm2_web_compat_once(uuid,bigint,text,text,jsonb)')) IS DISTINCT FROM '{postgres=X/postgres,service_role=X/postgres}'
 OR hoopcheck_notification_web_compat_private.history_unchanged() IS DISTINCT FROM true OR hoopcheck_notification_web_compat_private.fences_ok() IS DISTINCT FROM true OR hoopcheck_notification_web_compat_private.core_ok() IS DISTINCT FROM true OR hoopcheck_notification_web_compat_private.retirement_graph_ok() IS DISTINCT FROM true OR hoopcheck_notification_web_compat_private.other_holds() IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Web compatibility recovery install held'; END IF;
END $install$;
CREATE TABLE hoopcheck_notification_web_compat_private.recovery_approval(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), recovery_run bigint UNIQUE NOT NULL CHECK(recovery_run>0), recovery_revision text NOT NULL CHECK(recovery_revision~'^[0-9a-f]{40}$'), expires_at timestamptz NOT NULL,
 subject_permit uuid NOT NULL, subject_run bigint NOT NULL, subject_revision text NOT NULL, subject_state text NOT NULL CHECK(subject_state IN('prepared','reserved','provisioned','bound','armed','cleaning')),
 subject_md5 text NOT NULL CHECK(subject_md5~'^[0-9a-f]{32}$'), terminal_receipt_sha256 text NOT NULL CHECK(terminal_receipt_sha256~'^[0-9a-f]{64}$'),
 claimed_at timestamptz, prior_browser_passed boolean, CHECK(recovery_run<>subject_run));
ALTER TABLE hoopcheck_notification_web_compat_private.recovery_approval ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_notification_web_compat_private.recovery_approval FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.notification_dm2_web_compat_recovery_authorize(p_run bigint,p_revision text,p_expires text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
DECLARE r hoopcheck_notification_web_compat_private.recovery_approval%ROWTYPE; p hoopcheck_notification_web_compat_private.permit%ROWTYPE; owners jsonb; outcome jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Recovery held'; END IF;
 SELECT * INTO STRICT r FROM hoopcheck_notification_web_compat_private.recovery_approval WHERE singleton AND recovery_run=p_run AND recovery_revision=p_revision FOR UPDATE NOWAIT;
 SELECT * INTO STRICT p FROM hoopcheck_notification_web_compat_private.permit WHERE singleton AND permit_id=r.subject_permit AND github_run=r.subject_run AND revision=r.subject_revision FOR UPDATE NOWAIT;
 IF r.claimed_at IS NOT NULL OR p.recovery_claimed OR p.state<>r.subject_state OR r.subject_md5 IS DISTINCT FROM md5(to_jsonb(p)::text) OR r.terminal_receipt_sha256!~'^[0-9a-f]{64}$' OR r.recovery_run=p.github_run OR p.proof_complete OR r.expires_at<=clock_timestamp() OR r.expires_at>clock_timestamp()+interval '15 minutes' OR p_expires IS DISTINCT FROM to_char(r.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
 OR r.recovery_run IN(52234814218,52238010582,52241359460) OR r.recovery_revision IN('956dfb5825fdbb1648165c65b9bf008ec38fd58f','b23816139e4942a0f812c38f35378bcd089c433d','b3cc1a517bb5edc596381429f78528fabebf2554')
 OR hoopcheck_notification_web_compat_private.history_unchanged() IS DISTINCT FROM true OR hoopcheck_notification_web_compat_private.marker_scope_ok(p.permit_id) IS DISTINCT FROM true OR hoopcheck_notification_web_compat_private.fences_ok() IS DISTINCT FROM true OR hoopcheck_notification_web_compat_private.core_ok() IS DISTINCT FROM true OR hoopcheck_notification_web_compat_private.retirement_graph_ok() IS DISTINCT FROM true OR hoopcheck_notification_web_compat_private.other_holds() IS DISTINCT FROM true
 OR hoopcheck_notification_web_compat_private.policy_pins_ok(p.scope_installed) IS DISTINCT FROM true
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.notification_dm2_web_compat_once(uuid,bigint,text,text,jsonb)')) IS DISTINCT FROM '038c49c2a743a3bbde2430e84f1cd649'
 OR (SELECT proacl::text FROM pg_proc WHERE oid=to_regprocedure('public.notification_dm2_web_compat_once(uuid,bigint,text,text,jsonb)')) IS DISTINCT FROM '{postgres=X/postgres,service_role=X/postgres}'
 THEN RAISE EXCEPTION 'Exact recovery preimage held'; END IF;
 IF p.state='prepared' THEN
  IF p.scope_installed OR p.browser_passed OR p.conversation_id IS NOT NULL OR EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor) OR EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.physical_proof) OR EXISTS(SELECT FROM auth.users WHERE raw_app_meta_data->>'hc_notification_fixture_permit'=p.permit_id::text) OR EXISTS(SELECT FROM public.notifications) OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled) THEN RAISE EXCEPTION 'Unstarted recovery held'; END IF;
  UPDATE hoopcheck_notification_web_compat_private.recovery_approval SET claimed_at=clock_timestamp(),prior_browser_passed=false WHERE singleton;
  UPDATE hoopcheck_notification_web_compat_private.permit SET recovery_claimed=true,state='held' WHERE singleton;
  DROP TRIGGER aa_notification_fixture_notice_guard ON public.notifications;
  DROP TRIGGER aa_notification_fixture_conversation_guard ON hoop_dm_private.conversations;
  DROP TRIGGER aa_notification_fixture_message_guard ON hoop_dm_private.messages;
  DROP TRIGGER aa_notification_fixture_block_guard ON public.user_blocks;
  DROP TRIGGER aa_notification_fixture_legacy_guard ON public.player_contact_requests;
  REVOKE EXECUTE ON FUNCTION public.notification_dm2_web_compat_once(uuid,bigint,text,text,jsonb) FROM service_role;
  REVOKE EXECUTE ON FUNCTION public.notification_dm2_web_compat_recovery_authorize(bigint,text,text) FROM service_role;
  IF has_function_privilege('service_role','public.notification_dm2_web_compat_once(uuid,bigint,text,text,jsonb)','EXECUTE') OR has_function_privilege('service_role','public.notification_dm2_web_compat_recovery_authorize(bigint,text,text)','EXECUTE') THEN RAISE EXCEPTION 'Recovery temporary privilege held'; END IF;
  RETURN jsonb_build_object('project','oibsppyngtbfaitlxlvl','run',p_run::text,'revision',p_revision,'expiresAt',p_expires,'state','unstarted_failure_held_clean','subjectPermit',p.permit_id,'subjectRun',p.github_run::text,'subjectRevision',p.revision,'subjectFingerprint',r.subject_md5,'terminalReceiptSha256',r.terminal_receipt_sha256,'owners','[]'::jsonb);
 END IF;
 IF p.state NOT IN('reserved','provisioned','bound','armed','cleaning') THEN RAISE EXCEPTION 'Recovery subject held'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('slot',a.slot,'owner',u.id,'sessionCount',(SELECT count(*) FROM auth.sessions s WHERE s.user_id=u.id),'refreshCount',(SELECT count(*) FROM auth.refresh_tokens t WHERE t.user_id::text=u.id::text),'banned',coalesce(u.banned_until>clock_timestamp(),false)) ORDER BY a.slot),'[]'::jsonb) INTO owners
 FROM hoopcheck_notification_web_compat_private.actor a JOIN auth.users u ON u.email=a.expected_email AND u.raw_app_meta_data->>'hc_notification_fixture_permit'=p.permit_id::text AND u.raw_app_meta_data->>'hc_notification_fixture_slot'=a.slot AND (a.owner_id IS NULL OR a.owner_id=u.id);
 IF jsonb_array_length(owners)>3 OR jsonb_array_length(owners)<>(SELECT count(*) FROM auth.users WHERE raw_app_meta_data->>'hc_notification_fixture_permit'=p.permit_id::text) THEN RAISE EXCEPTION 'Recovery actor mapping held'; END IF;
 UPDATE hoopcheck_notification_web_compat_private.recovery_approval SET claimed_at=clock_timestamp(),prior_browser_passed=p.browser_passed WHERE singleton;
 UPDATE hoopcheck_notification_web_compat_private.permit SET recovery_claimed=true WHERE singleton;
 -- Claim and disarm atomically before returning any actor mapping. A lost claim
 -- response therefore cannot leave an active producer. Cleaning already OFF.
 IF p.state<>'cleaning' THEN
  outcome:=public.notification_dm2_web_compat_once(p.permit_id,p.github_run,p.revision,'disarm','{}'::jsonb);
  IF outcome->>'state' IS DISTINCT FROM 'cleaning' THEN RAISE EXCEPTION 'Recovery disarm held'; END IF;
 ELSIF NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled) THEN RAISE EXCEPTION 'Recovery disarm proof held'; END IF;
 REVOKE EXECUTE ON FUNCTION public.notification_dm2_web_compat_recovery_authorize(bigint,text,text) FROM service_role;
 IF has_function_privilege('service_role','public.notification_dm2_web_compat_recovery_authorize(bigint,text,text)','EXECUTE') THEN RAISE EXCEPTION 'Recovery temporary privilege held'; END IF;
 RETURN jsonb_build_object('project','oibsppyngtbfaitlxlvl','run',p_run::text,'revision',p_revision,'expiresAt',p_expires,'state','cleanup_authorized_disarmed','subjectPermit',p.permit_id,'subjectRun',p.github_run::text,'subjectRevision',p.revision,'subjectFingerprint',r.subject_md5,'terminalReceiptSha256',r.terminal_receipt_sha256,'owners',owners);
END $f$;
REVOKE ALL ON FUNCTION public.notification_dm2_web_compat_recovery_authorize(bigint,text,text) FROM PUBLIC,anon,authenticated,service_role;
-- Dormant owner-only until exact separate protected waiting recovery run.
ROLLBACK;
