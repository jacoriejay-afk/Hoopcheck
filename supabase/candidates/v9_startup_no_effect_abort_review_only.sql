-- REVIEW ONLY. Exact owner/operator-approved terminal failed/no-effect
-- startup evidence; there is NO qualification or synthetic cleanup claim.
-- The external original GitHub run must independently be reviewed terminal
-- before the owner separately authorizes this exact receipt. No network call.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
CREATE TABLE hoopcheck_v9_provision_private.startup_abort_receipt(
 permit_id uuid PRIMARY KEY,run_id text UNIQUE NOT NULL CHECK(run_id~'^[1-9][0-9]{0,14}$'),revision text NOT NULL CHECK(revision~'^[0-9a-f]{40}$'),
 prior_state text NOT NULL CHECK(prior_state IN('missing','prepared')),prior_sha text CHECK(prior_sha~'^[0-9a-f]{64}$'),
 arm_approval_sha text NOT NULL CHECK(arm_approval_sha~'^[0-9a-f]{64}$'),arm_time timestamptz NOT NULL,
 run_conclusion text NOT NULL CHECK(run_conclusion IN('failure','cancelled','timed_out','skipped','action_required','startup_failure')),
 run_completed_at timestamptz NOT NULL,run_receipt_sha text NOT NULL CHECK(run_receipt_sha~'^[0-9a-f]{64}$'),
 abort_approval_sha text NOT NULL CHECK(abort_approval_sha~'^[0-9a-f]{64}$'),recorded_at timestamptz NOT NULL,terminal_sha text UNIQUE NOT NULL CHECK(terminal_sha~'^[0-9a-f]{64}$'),
 CHECK((prior_state='missing' AND prior_sha IS NULL) OR (prior_state='prepared' AND prior_sha IS NOT NULL)),
 CHECK(run_completed_at>=arm_time AND recorded_at>=run_completed_at),CHECK(abort_approval_sha<>arm_approval_sha)
);
ALTER TABLE hoopcheck_v9_provision_private.startup_abort_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_v9_provision_private.startup_abort_receipt FROM PUBLIC,anon,authenticated,service_role;

-- Original protected runner requires atomic reserve before *any* Auth creation
-- or provider. Missing/prepared is never changed to reserved/sealed/qualified.
-- Require absence of the entire one-use V9 scope, not just caller assertions.
CREATE FUNCTION hoopcheck_v9_provision_private.startup_abort_no_effect(p_id uuid,p_run text,p_revision text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit; f hoopcheck_v9_qualification_private.scheduler_fence; prior text; prior_sha text;
BEGIN
 IF current_user<>'postgres' OR p_id IS NULL OR p_run IS NULL OR p_revision IS NULL THEN RETURN NULL; END IF;
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_v9_qualification_private.permits IN SHARE MODE NOWAIT;
 LOCK TABLE hoopcheck_v9_provision_private.permit,hoopcheck_v9_provision_private.cleanup_approval,hoopcheck_v9_provision_private.manual_entitlement_approval,hoopcheck_v9_provision_private.source_cleanup_receipt,hoopcheck_v9_provision_private.provenance_recovery,hoopcheck_v9_provision_private.startup_abort_receipt IN SHARE MODE NOWAIT;
 LOCK TABLE hoopcheck_export_private.jobs,hoopcheck_export_private.events,hoopcheck_export_private.records,hoopcheck_export_private.inline_comment_items,hoopcheck_export_private.media_inventory,hoopcheck_export_private.media_items,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_comment_attachment_private.privacy_teardown IN SHARE MODE NOWAIT;
 LOCK TABLE auth.users,auth.sessions,auth.refresh_tokens,auth.mfa_factors,public.feed_posts,public.feed_post_comments,public.feed_posting_activity,public.profiles,public.subscriptions,public.apple_memberships,public.play_memberships,public.admin_roles,public.notifications,public.user_blocks,hoop_dm_private.conversations,hoop_dm_private.messages IN SHARE MODE NOWAIT;
 SELECT * INTO f FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p_id AND run_id=p_run AND revision=p_revision;
 IF NOT FOUND OR hoopcheck_v9_provision_private.dark_controls() IS DISTINCT FROM true OR hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true
 OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits)
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.permit WHERE id<>p_id)
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.cleanup_approval)
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.manual_entitlement_approval)
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.source_cleanup_receipt)
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.provenance_recovery)
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.startup_abort_receipt WHERE permit_id<>p_id)
 OR EXISTS(SELECT FROM auth.users u WHERE coalesce(u.raw_app_meta_data,'{}'::jsonb)?'hc_v9_fixture_permit' OR coalesce(u.raw_app_meta_data,'{}'::jsonb)?'hc_v9_fixture_slot'
   OR u.email IN('export-v9-'||p_id::text||'@example.invalid','export-v9-observer-'||p_id::text||'@example.invalid')
   OR u.email~'^export-v9-(observer-)?[0-9a-f-]{36}@example\.invalid$')
 OR EXISTS(SELECT FROM public.feed_posts WHERE body='Synthetic HoopCheck V9 export source.')
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE body='Synthetic V9 attachment check.')
 OR (SELECT count(*) FROM hoopcheck_export_private.jobs)<>1
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id='e7779833-cb1a-4605-afac-a1df76991eca' AND state='cancelled' AND row_count=0)
 OR (SELECT count(*) FROM hoopcheck_export_private.events)<>4
 OR EXISTS(SELECT FROM hoopcheck_export_private.events WHERE job_id<>'e7779833-cb1a-4605-afac-a1df76991eca')
 OR EXISTS(SELECT FROM hoopcheck_export_private.records)
 OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items)
 OR EXISTS(SELECT FROM hoopcheck_export_private.media_inventory)
 OR EXISTS(SELECT FROM hoopcheck_export_private.media_items)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.privacy_teardown)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR EXISTS(SELECT FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND datname=current_database() AND state='active' AND (query ILIKE '%run_account_export_worker%' OR query ILIKE '%hoopcheck_export_private.work_one%' OR query ILIKE '%v9_qualification_%' OR query ILIKE '%v9_provision_%' OR query ILIKE '%v9_provenance_%'))
 THEN RETURN NULL; END IF;
 SELECT * INTO p FROM hoopcheck_v9_provision_private.permit WHERE id=p_id;
 IF FOUND THEN
  IF p.run_id IS DISTINCT FROM p_run OR p.revision IS DISTINCT FROM p_revision OR p.project_ref IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR p.state IS DISTINCT FROM 'prepared' OR p.issued_at<f.armed_at
  OR num_nonnulls(p.owner_id,p.owner_session,p.observer_id,p.observer_session,p.post_id,p.approved_entitlement_sha,p.approved_authorization_sha,p.approved_subscription_sha,p.approved_manual_fixture_receipt_sha,p.source_armed_at,p.source_write_authorized_at,p.source_written_at,p.source_post_sha,p.source_provider_request_sha,p.source_route_response_sha,p.source_provider_response_sha)<>0
  THEN RETURN NULL; END IF;
  prior:='prepared'; prior_sha:=encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex');
 ELSE prior:='missing'; prior_sha:=NULL;
 END IF;
 -- No temporary caller permission (including a never-used grant) survives.
 IF EXISTS(SELECT FROM pg_proc x JOIN pg_namespace n ON n.oid=x.pronamespace
 WHERE ((n.nspname='public' AND (x.proname LIKE 'v9_qualification_%' OR x.proname LIKE 'v9_provision_%' OR x.proname LIKE 'v9_provenance_%')) OR n.nspname IN('hoopcheck_v9_qualification_private','hoopcheck_v9_provision_private'))
 AND (has_function_privilege('anon',x.oid,'EXECUTE') OR has_function_privilege('authenticated',x.oid,'EXECUTE') OR has_function_privilege('service_role',x.oid,'EXECUTE')))
 OR EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN('hoopcheck_v9_qualification_private','hoopcheck_v9_provision_private') AND c.relkind IN('r','p','v','m','f')
 AND (c.relowner<>'postgres'::regrole OR NOT c.relrowsecurity OR c.relacl::text IS DISTINCT FROM '{postgres=arwdDxtm/postgres}' OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL)))
 OR EXISTS(SELECT FROM pg_namespace n WHERE n.nspname IN('hoopcheck_v9_qualification_private','hoopcheck_v9_provision_private') AND (n.nspowner<>'postgres'::regrole OR has_schema_privilege('anon',n.oid,'USAGE') OR has_schema_privilege('authenticated',n.oid,'USAGE') OR has_schema_privilege('service_role',n.oid,'USAGE')))
 THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('priorState',prior,'priorSha',prior_sha,'armApprovalSha',f.approval_sha,'armTime',f.armed_at);
EXCEPTION WHEN lock_not_available OR insufficient_privilege OR undefined_table OR undefined_function OR undefined_object THEN RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.startup_abort_no_effect(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;

-- Receipt is owner-only and one-use. The supplied external GitHub receipt SHA
-- and distinct approval SHA are independently verified operator inputs, not
-- assertions that SQL can itself query the service. No provider or actor.
CREATE FUNCTION hoopcheck_v9_provision_private.record_startup_abort(p_id uuid,p_run text,p_revision text,p_conclusion text,p_completed_at timestamptz,p_run_receipt_sha text,p_abort_approval_sha text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
DECLARE proof jsonb; t timestamptz:=clock_timestamp(); d text;
BEGIN
 IF current_user<>'postgres' OR p_conclusion IS NULL OR p_conclusion NOT IN('failure','cancelled','timed_out','skipped','action_required','startup_failure') OR p_completed_at IS NULL OR p_completed_at>t OR p_run_receipt_sha IS NULL OR p_run_receipt_sha!~'^[0-9a-f]{64}$' OR p_abort_approval_sha IS NULL OR p_abort_approval_sha!~'^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_v9_qualification_private.permits IN SHARE MODE NOWAIT;
 LOCK TABLE hoopcheck_v9_provision_private.startup_abort_receipt IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF EXISTS(SELECT FROM hoopcheck_v9_provision_private.startup_abort_receipt) THEN RETURN NULL; END IF;
 proof:=hoopcheck_v9_provision_private.startup_abort_no_effect(p_id,p_run,p_revision);
 IF proof IS NULL OR p_completed_at<(proof->>'armTime')::timestamptz OR p_abort_approval_sha=proof->>'armApprovalSha' THEN RETURN NULL; END IF;
 d:=encode(sha256(convert_to(jsonb_build_array('v9-startup-failed-no-effect-v1',p_id,p_run,p_revision,proof,p_conclusion,p_completed_at,p_run_receipt_sha,p_abort_approval_sha,t)::text,'UTF8')),'hex');
 INSERT INTO hoopcheck_v9_provision_private.startup_abort_receipt(permit_id,run_id,revision,prior_state,prior_sha,arm_approval_sha,arm_time,run_conclusion,run_completed_at,run_receipt_sha,abort_approval_sha,recorded_at,terminal_sha)
 VALUES(p_id,p_run,p_revision,proof->>'priorState',proof->>'priorSha',proof->>'armApprovalSha',(proof->>'armTime')::timestamptz,p_conclusion,p_completed_at,p_run_receipt_sha,p_abort_approval_sha,t,d);
 RETURN d;
EXCEPTION WHEN lock_not_available OR unique_violation THEN RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.record_startup_abort(uuid,text,text,text,timestamptz,text,text) FROM PUBLIC,anon,authenticated,service_role;

-- Exact readback binds the separately approved terminal run evidence, original
-- untouched missing/prepared state, and all actual no-effect conditions.
CREATE FUNCTION hoopcheck_v9_provision_private.startup_abort_terminal_digest(p_id uuid,p_run text,p_revision text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
DECLARE proof jsonb; a hoopcheck_v9_provision_private.startup_abort_receipt; d text;
BEGIN
 IF current_user<>'postgres' THEN RETURN NULL; END IF;
 proof:=hoopcheck_v9_provision_private.startup_abort_no_effect(p_id,p_run,p_revision);
 IF proof IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO a FROM hoopcheck_v9_provision_private.startup_abort_receipt WHERE permit_id=p_id AND run_id=p_run AND revision=p_revision;
 IF NOT FOUND OR a.prior_state IS DISTINCT FROM proof->>'priorState' OR a.prior_sha IS DISTINCT FROM proof->>'priorSha' OR a.arm_approval_sha IS DISTINCT FROM proof->>'armApprovalSha' OR a.arm_time IS DISTINCT FROM (proof->>'armTime')::timestamptz THEN RETURN NULL; END IF;
 d:=encode(sha256(convert_to(jsonb_build_array('v9-startup-failed-no-effect-v1',p_id,p_run,p_revision,proof,a.run_conclusion,a.run_completed_at,a.run_receipt_sha,a.abort_approval_sha,a.recorded_at)::text,'UTF8')),'hex');
 IF d IS DISTINCT FROM a.terminal_sha THEN RETURN NULL; END IF;
 RETURN d;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.startup_abort_terminal_digest(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
ROLLBACK;
