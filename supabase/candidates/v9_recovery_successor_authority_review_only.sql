-- REVIEW ONLY: exact exceptional successor-bound cleanup authority for one observed failed original run. No permit/grant/actor/provider at installation.
BEGIN;SET LOCAL lock_timeout='4s';SET LOCAL statement_timeout='20s';SET LOCAL timezone='UTC';SET LOCAL search_path='';
DO $pre$ BEGIN
 IF current_user<>'postgres' OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.cleanup_approval)
 OR NOT EXISTS(SELECT FROM hoopcheck_v9_provision_private.permit WHERE id='e5c72cbe-8417-4750-92d1-d41579854827' AND run_id='52283184173' AND revision='7436756eca65e06b6a357b1f05f89adcb8d17a0e' AND state='reserved' AND expires_at='2026-12-28T11:28:05.611Z'::timestamptz AND expires_at<=clock_timestamp() AND owner_id IS NULL AND observer_id IS NULL AND post_id IS NULL AND source_armed_at IS NULL AND source_provider_request_sha IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id='e5c72cbe-8417-4750-92d1-d41579854827' AND run_id='52283184173' AND revision='7436756eca65e06b6a357b1f05f89adcb8d17a0e')
 OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits) OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.manual_entitlement_approval)
 OR (SELECT count(*) FROM auth.users WHERE raw_app_meta_data->>'hc_v9_fixture_permit'='e5c72cbe-8417-4750-92d1-d41579854827')<>1
 OR NOT EXISTS(SELECT FROM auth.users a JOIN auth.sessions s ON s.user_id=a.id WHERE a.raw_app_meta_data->>'hc_v9_fixture_permit'='e5c72cbe-8417-4750-92d1-d41579854827' AND a.raw_app_meta_data->>'hc_v9_fixture_slot'='owner' AND a.email='export-v9-e5c72cbe-8417-4750-92d1-d41579854827@example.invalid' AND a.email_confirmed_at IS NOT NULL AND a.role='authenticated' AND a.is_anonymous IS FALSE AND s.aal::text='aal1' AND encode(sha256(convert_to(jsonb_build_array(a.id,s.id)::text,'UTF8')),'hex')='a4d6c1f9025b04fc6ab4c827b15b87996e419d632e2e91036116e07001d99fd8' AND (SELECT count(*) FROM auth.sessions x WHERE x.user_id=a.id)=1 AND (SELECT count(*) FROM auth.refresh_tokens x WHERE x.user_id::text=a.id::text)=1 AND NOT EXISTS(SELECT FROM public.profiles f WHERE f.id=a.id) AND NOT EXISTS(SELECT FROM auth.mfa_factors f WHERE f.user_id=a.id))
 OR hoopcheck_v9_provision_private.retirement_catalog_sha() IS DISTINCT FROM 'efcdceed57a2f110491bce139dfb83adee3d90b7217d45af852581ce8c76ba13' OR hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true OR hoopcheck_v9_qualification_private.app_review_broker_no_effect() IS DISTINCT FROM true
 OR EXISTS(SELECT FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace WHERE ((n.nspname='public' AND(f.proname LIKE 'v9_qualification_%' OR f.proname LIKE 'v9_provision_%' OR f.proname LIKE 'v9_provenance_%' OR f.oid=to_regprocedure('public.hoopfeed_comment_attachment_target(uuid,uuid)'))) OR n.nspname IN('hoopcheck_v9_provision_private','hoopcheck_v9_qualification_private')) AND (has_function_privilege('anon',f.oid,'EXECUTE') OR has_function_privilege('authenticated',f.oid,'EXECUTE') OR has_function_privilege('service_role',f.oid,'EXECUTE')))
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.v9_provision_recovery_exact(uuid,text,text,text,text,text,text)')) IS DISTINCT FROM '7342d10fd857147853ebfb2165583e7c'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_v9_provision_private.pre_provenance_terminal_digest(uuid,text,text)')) IS DISTINCT FROM '6f4cb8893b924aa24243720092c15e25'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_v9_qualification_private.release_scheduler_fence(uuid,text,text,text)')) IS DISTINCT FROM '6b15bfb0211d3dcd6f90dfc56788ace9'
 THEN RAISE EXCEPTION 'Exact installed failed-run preimage held'; END IF;
END $pre$;
ALTER TABLE hoopcheck_v9_provision_private.cleanup_approval
 ADD COLUMN successor_original_run text CHECK(successor_original_run~'^[1-9][0-9]{0,14}$'),
 ADD COLUMN successor_original_revision text CHECK(successor_original_revision~'^[0-9a-f]{40}$'),
 ADD COLUMN successor_terminal_receipt_sha text CHECK(successor_terminal_receipt_sha~'^[0-9a-f]{64}$'),
 ADD COLUMN successor_owner_approval_sha text CHECK(successor_owner_approval_sha~'^[0-9a-f]{64}$'),
 ADD COLUMN successor_owner_id uuid,
 ADD COLUMN successor_original_session uuid,
 ADD COLUMN successor_binding_sha text CHECK(successor_binding_sha~'^[0-9a-f]{64}$'),
 ADD CONSTRAINT v9_successor_scope_complete CHECK(num_nonnulls(successor_original_run,successor_original_revision,successor_terminal_receipt_sha,successor_owner_approval_sha,successor_owner_id,successor_original_session,successor_binding_sha) IN (0,7) AND (successor_original_revision IS NULL OR successor_original_revision<>cleanup_revision) AND (successor_original_run IS NULL OR successor_original_run<>cleanup_run));
CREATE FUNCTION hoopcheck_v9_provision_private.recovery_revision_authorized(p hoopcheck_v9_provision_private.permit,r hoopcheck_v9_provision_private.cleanup_approval)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
DECLARE u uuid;sid uuid;arm_sha text;
BEGIN
 -- Ordinary same-reviewed-SHA recovery keeps its original behavior exactly.
 IF p.revision=r.cleanup_revision THEN
  RETURN num_nonnulls(r.successor_original_run,r.successor_original_revision,r.successor_terminal_receipt_sha,r.successor_owner_approval_sha,r.successor_owner_id,r.successor_original_session,r.successor_binding_sha)=0;
 END IF;
 -- Exceptional recovery only for this exact observed failed original run,
 -- never a second initial qualification or general successor allowance.
 IF p.id IS DISTINCT FROM 'e5c72cbe-8417-4750-92d1-d41579854827'::uuid OR r.subject_id IS DISTINCT FROM p.id
 OR p.run_id IS DISTINCT FROM '52283184173' OR p.revision IS DISTINCT FROM '7436756eca65e06b6a357b1f05f89adcb8d17a0e' OR p.project_ref IS DISTINCT FROM 'oibsppyngtbfaitlxlvl'
 OR p.expires_at IS DISTINCT FROM '2026-12-28T11:28:05.611Z'::timestamptz OR p.expires_at>clock_timestamp()
 OR r.successor_original_run IS DISTINCT FROM p.run_id OR r.successor_original_revision IS DISTINCT FROM p.revision
 OR r.successor_terminal_receipt_sha IS DISTINCT FROM '6efbaf585163313dd99992a6fc41e2211f80bb4952d0f022072464737e5fd3ee'
 OR r.cleanup_run=p.run_id OR r.cleanup_revision=p.revision OR r.catalog_sha IS DISTINCT FROM p.cleanup_catalog_sha
 OR num_nonnulls(r.successor_owner_approval_sha,r.successor_owner_id,r.successor_original_session,r.successor_binding_sha)<>4
 OR encode(sha256(convert_to(jsonb_build_array(r.successor_owner_id,r.successor_original_session)::text,'UTF8')),'hex') IS DISTINCT FROM 'a4d6c1f9025b04fc6ab4c827b15b87996e419d632e2e91036116e07001d99fd8'
 OR r.successor_owner_approval_sha=p.cleanup_approval_sha
 OR num_nonnulls(p.owner_id,p.owner_session,p.observer_id,p.observer_session,p.post_id,p.approved_entitlement_sha,p.approved_authorization_sha,p.approved_subscription_sha,p.approved_manual_fixture_receipt_sha,p.source_armed_at,p.source_write_authorized_at,p.source_written_at,p.source_post_sha,p.source_provider_request_sha,p.source_route_response_sha,p.source_provider_response_sha)<>0
 OR encode(sha256(convert_to(jsonb_build_array('v9-exceptional-cleanup-successor-v1',p.id,p.run_id,p.revision,p.expires_at,r.cleanup_run,r.cleanup_revision,r.expires_at,r.catalog_sha,r.successor_terminal_receipt_sha,r.successor_owner_approval_sha,r.successor_owner_id,r.successor_original_session)::text,'UTF8')),'hex') IS DISTINCT FROM r.successor_binding_sha
 THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.manual_entitlement_approval,hoopcheck_v9_provision_private.source_cleanup_receipt,hoopcheck_export_private.jobs,auth.users,auth.sessions,auth.refresh_tokens,auth.mfa_factors,public.profiles,public.admin_roles,public.subscriptions,public.apple_memberships,public.play_memberships,public.feed_posts,public.feed_post_comments,public.feed_posting_activity,public.notifications,public.user_blocks,hoop_dm_private.conversations,hoop_dm_private.messages IN SHARE MODE NOWAIT;
 SELECT approval_sha INTO arm_sha FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p.id AND run_id=p.run_id AND revision=p.revision;
 IF NOT FOUND OR arm_sha IS NULL OR r.successor_owner_approval_sha=arm_sha
 OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits)
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.manual_entitlement_approval WHERE permit_id=p.id)
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.source_cleanup_receipt WHERE permit_id=p.id)
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id OR owner_id=r.successor_owner_id)
 OR (SELECT count(*) FROM auth.users WHERE raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text)<>1
 OR EXISTS(SELECT FROM auth.users WHERE email IN('export-v9-'||p.id::text||'@example.invalid','export-v9-observer-'||p.id::text||'@example.invalid') AND id<>r.successor_owner_id)
 OR NOT EXISTS(SELECT FROM auth.users a WHERE a.id=r.successor_owner_id AND a.raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text AND a.raw_app_meta_data->>'hc_v9_fixture_slot'='owner' AND a.email='export-v9-'||p.id::text||'@example.invalid' AND a.email_confirmed_at IS NOT NULL AND a.role='authenticated' AND a.is_anonymous IS FALSE)
 OR EXISTS(SELECT FROM public.profiles WHERE id=r.successor_owner_id) OR EXISTS(SELECT FROM auth.mfa_factors WHERE user_id=r.successor_owner_id)
 OR EXISTS(SELECT FROM public.admin_roles WHERE user_id=r.successor_owner_id) OR EXISTS(SELECT FROM public.subscriptions WHERE user_id=r.successor_owner_id) OR EXISTS(SELECT FROM public.membership_sources WHERE user_id=r.successor_owner_id) OR EXISTS(SELECT FROM public.apple_memberships WHERE user_id=r.successor_owner_id) OR EXISTS(SELECT FROM public.play_memberships WHERE user_id=r.successor_owner_id)
 OR EXISTS(SELECT FROM public.feed_posts WHERE author_id=r.successor_owner_id) OR EXISTS(SELECT FROM public.feed_post_comments WHERE author_id=r.successor_owner_id) OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id=r.successor_owner_id) OR EXISTS(SELECT FROM public.notifications WHERE user_id=r.successor_owner_id) OR EXISTS(SELECT FROM public.user_blocks WHERE blocker_id=r.successor_owner_id OR blocked_id=r.successor_owner_id)
 OR EXISTS(SELECT FROM hoop_dm_private.conversations WHERE r.successor_owner_id IN(participant_a_id,participant_b_id,started_by)) OR EXISTS(SELECT FROM hoop_dm_private.messages WHERE sender_id=r.successor_owner_id)
 OR num_nonnulls(r.expected_observer,r.expected_post,r.cleanup_owner_session,r.revoked_subscription_sha,r.revocation_receipt_sha)<>0
 THEN RETURN false; END IF;
 IF r.claimed_at IS NULL THEN
  IF p.state<>'reserved' OR num_nonnulls(r.prior_state,r.expected_owner,r.sealed_at)<>0
  OR (SELECT count(*) FROM auth.sessions WHERE user_id=r.successor_owner_id)<>1
  OR (SELECT count(*) FROM auth.refresh_tokens WHERE user_id::text=r.successor_owner_id::text)<>1
  OR NOT EXISTS(SELECT FROM auth.sessions s JOIN auth.users a ON a.id=s.user_id WHERE a.id=r.successor_owner_id AND s.id=r.successor_original_session AND s.aal::text='aal1' AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) AND (a.banned_until IS NULL OR a.banned_until<=clock_timestamp()) AND encode(sha256(convert_to(jsonb_build_array(a.id,s.id)::text,'UTF8')),'hex')='a4d6c1f9025b04fc6ab4c827b15b87996e419d632e2e91036116e07001d99fd8')
  THEN RETURN false; END IF;
 ELSE
  IF r.prior_state IS DISTINCT FROM 'reserved' OR r.expected_owner IS DISTINCT FROM r.successor_owner_id
  OR r.claimed_at<p.expires_at OR r.claimed_at>r.expires_at OR NOT ((p.state='held' AND r.sealed_at IS NULL) OR (p.state='sealed' AND r.sealed_at IS NOT NULL AND r.sealed_at>=r.claimed_at AND r.sealed_at<=r.expires_at))
  THEN RETURN false; END IF;
 END IF;
 RETURN true;
EXCEPTION WHEN lock_not_available THEN RETURN false;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.recovery_revision_authorized(hoopcheck_v9_provision_private.permit,hoopcheck_v9_provision_private.cleanup_approval) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.v9_provision_recovery_exact(p_subject uuid,p_cleanup_run text,p_cleanup_revision text,p_action text,p_catalog_sha text,p_original_run text,p_expires_at text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit;r hoopcheck_v9_provision_private.cleanup_approval;actors jsonb;own uuid;obs uuid;post uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_action IS NULL OR p_action NOT IN('claim','ready-seal','seal') THEN RAISE EXCEPTION 'Recovery held' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT p FROM hoopcheck_v9_provision_private.permit WHERE id=p_subject FOR UPDATE NOWAIT;
 SELECT * INTO STRICT r FROM hoopcheck_v9_provision_private.cleanup_approval WHERE subject_id=p.id AND cleanup_run=p_cleanup_run AND cleanup_revision=p_cleanup_revision FOR UPDATE NOWAIT;
 IF r.catalog_sha IS DISTINCT FROM p_catalog_sha OR p.run_id IS DISTINCT FROM p_original_run OR p_expires_at IS DISTINCT FROM to_char(r.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') OR r.expires_at<=clock_timestamp() OR p.run_id=p_cleanup_run OR hoopcheck_v9_provision_private.recovery_revision_authorized(p,r) IS DISTINCT FROM true OR r.sealed_at IS NOT NULL
 OR p.state NOT IN('reserved','actors','source-armed','source-writing','source-written','held')
 OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE id=p.id OR owner_id=p.owner_id OR observer_id=p.observer_id)
 OR hoopcheck_v9_provision_private.dark_controls() IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Recovery held'; END IF;
 actors:=hoopcheck_v9_provision_private.recovery_actors(p);
 SELECT (q->>'owner')::uuid INTO own FROM jsonb_array_elements(actors) q WHERE q->>'slot'='owner';
 SELECT (q->>'owner')::uuid INTO obs FROM jsonb_array_elements(actors) q WHERE q->>'slot'='observer';
 IF EXISTS(SELECT FROM public.admin_roles WHERE user_id IN(own,obs))
 OR EXISTS(SELECT FROM public.feed_posts WHERE author_id=obs)
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE author_id IN(own,obs))
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media WHERE owner IN(own,obs))
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id OR owner_id IN(own,obs))
 OR EXISTS(SELECT FROM public.notifications WHERE user_id IN(own,obs))
 OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(own,obs))
 OR EXISTS(SELECT FROM public.membership_sources WHERE user_id=obs)
 THEN RAISE EXCEPTION 'Unexpected recovery effects; independent operator reconciliation held'; END IF;
 IF p_action='claim' THEN
  IF r.claimed_at IS NOT NULL OR r.expires_at<=clock_timestamp() OR r.expires_at>clock_timestamp()+interval '15 minutes' THEN RAISE EXCEPTION 'Recovery authorization held'; END IF;
  IF (SELECT count(*) FROM public.feed_posts WHERE author_id=own)>1 OR EXISTS(SELECT FROM public.feed_posts f WHERE f.author_id=own AND
   (p.source_write_authorized_at IS NULL OR f.created_at<p.source_write_authorized_at OR f.created_at>p.expires_at OR f.body IS DISTINCT FROM 'Synthetic HoopCheck V9 export source.' OR f.post_kind IS DISTINCT FROM 'discussion' OR f.status IS DISTINCT FROM 'approved' OR f.expires_at IS NOT NULL OR f.community_visible IS DISTINCT FROM false OR f.image_url IS NOT NULL OR coalesce(f.image_urls,'[]'::jsonb)<>'[]'::jsonb OR f.video_url IS NOT NULL OR f.shared_post_id IS NOT NULL))
  THEN RAISE EXCEPTION 'Exact source recovery ambiguous'; END IF;
  SELECT id INTO post FROM public.feed_posts WHERE author_id=own;
  IF post IS DISTINCT FROM p.post_id OR (post IS NOT NULL AND NOT EXISTS(SELECT FROM public.feed_posts f WHERE f.id=post AND encode(sha256(convert_to(to_jsonb(f)::text,'UTF8')),'hex')=p.source_post_sha)) THEN RAISE EXCEPTION 'Source writer identity held'; END IF;
  -- No source deletion here. Future signed cleanup must independently prove
  -- all FK/RLS/cascade and exact source identity against r.catalog_sha.
  UPDATE hoopcheck_v9_provision_private.cleanup_approval SET claimed_at=clock_timestamp(),prior_state=p.state,expected_owner=own,expected_observer=obs,expected_post=post WHERE subject_id=p.id;
  UPDATE hoopcheck_v9_provision_private.permit SET state='held' WHERE id=p.id;
  RETURN jsonb_build_object('state','cleanup-authorized','project',p.project_ref,'permit',p.id,'cleanupRun',p_cleanup_run,'cleanupRevision',p_cleanup_revision,'actors',actors,'postId',post);
 END IF;
 IF p_action='ready-seal' THEN
  IF r.claimed_at IS NULL OR p.state<>'held' THEN RAISE EXCEPTION 'Recovery readiness held'; END IF;
  RETURN jsonb_build_object('state',CASE WHEN EXISTS(SELECT FROM hoopcheck_v9_provision_private.manual_entitlement_approval a WHERE a.permit_id=p.id AND a.state='granted') THEN 'pending-manual-revoke' ELSE 'ready-seal' END,'project',p.project_ref,'permit',p.id,'cleanupRun',p_cleanup_run,'cleanupRevision',p_cleanup_revision);
 END IF;
 IF r.claimed_at IS NULL OR p.state<>'held' OR own IS DISTINCT FROM r.expected_owner OR obs IS DISTINCT FROM r.expected_observer
 OR EXISTS(SELECT FROM public.feed_posts WHERE author_id IN(own,obs))
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE post_id=r.expected_post OR author_id IN(own,obs))
 OR (r.expected_post IS NOT NULL AND NOT EXISTS(SELECT FROM hoopcheck_v9_provision_private.source_cleanup_receipt c WHERE c.permit_id=p.id AND c.owner_id=own AND c.post_id=r.expected_post AND c.post_sha=p.source_post_sha AND c.cleanup_run=r.cleanup_run AND c.cleanup_revision=r.cleanup_revision AND c.catalog_sha=r.catalog_sha))
 OR EXISTS(SELECT FROM auth.users u WHERE u.id IN(own,obs) AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp()))
 OR EXISTS(SELECT FROM auth.sessions WHERE user_id IN(own,obs))
 OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id::text IN(own::text,obs::text))
 OR EXISTS(SELECT FROM public.profiles WHERE id IN(own,obs) AND profile_visibility IS DISTINCT FROM 'private')
 OR EXISTS(SELECT FROM hoop_dm_private.conversations WHERE own IN(participant_a_id,participant_b_id,started_by) OR obs IN(participant_a_id,participant_b_id,started_by))
 OR EXISTS(SELECT FROM hoop_dm_private.messages WHERE sender_id IN(own,obs))
 OR EXISTS(SELECT FROM public.user_blocks WHERE blocker_id IN(own,obs) OR blocked_id IN(own,obs))
 OR EXISTS(SELECT FROM public.membership_sources WHERE user_id=obs)
 OR (SELECT count(*) FROM public.subscriptions WHERE user_id=own)>1
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.manual_entitlement_approval a WHERE a.permit_id=p.id AND a.state='granted')
 OR EXISTS(SELECT FROM public.subscriptions s WHERE s.user_id=own AND (NOT EXISTS(SELECT FROM hoopcheck_v9_provision_private.manual_entitlement_approval a WHERE a.permit_id=p.id AND a.owner_id=own AND a.subscription_id=s.id AND a.state='revoked' AND a.revoked_subscription_sha=encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex') AND a.revocation_receipt_sha IS NOT NULL) OR s.plan IS NOT NULL OR s.status IS DISTINCT FROM 'inactive' OR s.access_status IS DISTINCT FROM 'free' OR s.current_period_end IS NOT NULL OR s.stripe_subscription_id IS NOT NULL OR s.stripe_customer_id IS NOT NULL OR s.stripe_price_id IS NOT NULL ))
 OR EXISTS(SELECT FROM public.membership_entitlements WHERE user_id=own AND plan IN('pro','premium') AND status IN('active','trialing'))
 OR EXISTS(SELECT FROM public.membership_authorizations WHERE user_id=own AND plan IN('pro','premium') AND status IN('active','trialing'))
 THEN RAISE EXCEPTION 'Independent failed-run cleanup proof held'; END IF;
 -- Preserve inactive labeled manual grant and exact cleanup audit; activity
 -- must be absent. No claim of account erasure or V9 success.
 UPDATE hoopcheck_v9_provision_private.permit SET state='sealed' WHERE id=p.id;
 UPDATE hoopcheck_v9_provision_private.cleanup_approval SET sealed_at=clock_timestamp() WHERE subject_id=p.id;
 RETURN jsonb_build_object('state','sealed-failed-provisioning','project',p.project_ref,'permit',p.id,'cleanupRun',p_cleanup_run,'cleanupRevision',p_cleanup_revision,'qualified',false);
END $f$;
CREATE OR REPLACE FUNCTION hoopcheck_v9_provision_private.pre_provenance_terminal_digest(p_id uuid,p_run text,p_revision text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit; r hoopcheck_v9_provision_private.cleanup_approval;
 a hoopcheck_v9_provision_private.manual_entitlement_approval; s public.subscriptions%ROWTYPE;
 c hoopcheck_v9_provision_private.source_cleanup_receipt; actors jsonb; own uuid; obs uuid;
 actual_hash text; approval_sha text; arm_time timestamptz;
BEGIN
 IF current_user<>'postgres' OR p_id IS NULL OR p_run IS NULL OR p_revision IS NULL THEN RETURN NULL; END IF;
 -- Exact same ordering as release; owner-only receipt reader acquires its own
 -- proof locks if called separately, never a weaker snapshot.
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_v9_qualification_private.permits IN SHARE MODE NOWAIT;
 LOCK TABLE hoopcheck_v9_provision_private.permit,hoopcheck_v9_provision_private.cleanup_approval,hoopcheck_v9_provision_private.manual_entitlement_approval,hoopcheck_v9_provision_private.source_cleanup_receipt IN SHARE MODE NOWAIT;
 LOCK TABLE hoopcheck_export_private.jobs,hoopcheck_export_private.events,hoopcheck_export_private.records,hoopcheck_export_private.inline_comment_items,hoopcheck_export_private.media_inventory,hoopcheck_export_private.media_items,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_comment_attachment_private.privacy_teardown IN SHARE MODE NOWAIT;
 LOCK TABLE auth.users,auth.sessions,auth.refresh_tokens,auth.mfa_factors,public.feed_posts,public.feed_post_comments,public.feed_posting_activity,public.profiles,public.subscriptions,public.apple_memberships,public.play_memberships,public.admin_roles,public.notifications,public.user_blocks,hoop_dm_private.conversations,hoop_dm_private.messages IN SHARE MODE NOWAIT;
 SELECT f.approval_sha,f.armed_at INTO approval_sha,arm_time FROM hoopcheck_v9_qualification_private.scheduler_fence f
 WHERE f.singleton AND f.state='held' AND f.permit_id=p_id AND f.run_id=p_run AND f.revision=p_revision;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO p FROM hoopcheck_v9_provision_private.permit WHERE id=p_id AND run_id=p_run AND revision=p_revision AND project_ref='oibsppyngtbfaitlxlvl' AND state='sealed';
 IF NOT FOUND OR p.issued_at<arm_time OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE id=p_id OR run_id=p_run OR revision=p_revision OR owner_id=p.owner_id OR observer_id=p.observer_id OR job_id=p.job_id OR request_id=p.request_id)
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.permit WHERE id<>p_id AND state<>'sealed')
 THEN RETURN NULL; END IF;
 SELECT * INTO r FROM hoopcheck_v9_provision_private.cleanup_approval WHERE subject_id=p_id;
 IF NOT FOUND OR r.cleanup_run=p_run OR hoopcheck_v9_provision_private.recovery_revision_authorized(p,r) IS DISTINCT FROM true OR r.claimed_at IS NULL OR r.sealed_at IS NULL OR r.claimed_at<p.issued_at OR r.sealed_at<r.claimed_at OR r.sealed_at>r.expires_at OR num_nonnulls(r.revoked_subscription_sha,r.revocation_receipt_sha)<>0 OR r.prior_state NOT IN('reserved','actors','source-armed','source-writing','source-written','held')
 THEN RETURN NULL; END IF;
 actors:=hoopcheck_v9_provision_private.recovery_actors(p);
 SELECT (q->>'owner')::uuid INTO own FROM jsonb_array_elements(actors) q WHERE q->>'slot'='owner';
 SELECT (q->>'owner')::uuid INTO obs FROM jsonb_array_elements(actors) q WHERE q->>'slot'='observer';
 IF own IS DISTINCT FROM r.expected_owner OR obs IS DISTINCT FROM r.expected_observer
 OR (own IS NOT NULL AND own=obs) OR (p.owner_id IS NOT NULL AND p.owner_id IS DISTINCT FROM own) OR (p.observer_id IS NOT NULL AND p.observer_id IS DISTINCT FROM obs)
 OR EXISTS(SELECT FROM auth.users u WHERE u.email IN('export-v9-'||p_id::text||'@example.invalid','export-v9-observer-'||p_id::text||'@example.invalid')
 AND ((u.id=own AND u.email='export-v9-'||p_id::text||'@example.invalid' AND u.raw_app_meta_data->>'hc_v9_fixture_permit'=p_id::text AND u.raw_app_meta_data->>'hc_v9_fixture_slot'='owner')
 OR (u.id=obs AND u.email='export-v9-observer-'||p_id::text||'@example.invalid' AND u.raw_app_meta_data->>'hc_v9_fixture_permit'=p_id::text AND u.raw_app_meta_data->>'hc_v9_fixture_slot'='observer')) IS DISTINCT FROM true)
 OR EXISTS(SELECT FROM auth.users u WHERE u.id IN(own,obs) AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp()))
 OR EXISTS(SELECT FROM auth.sessions WHERE user_id IN(own,obs))
 OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id::text IN(own::text,obs::text))
 OR EXISTS(SELECT FROM auth.mfa_factors WHERE user_id IN(own,obs))
 OR EXISTS(SELECT FROM public.profiles WHERE id IN(own,obs) AND profile_visibility IS DISTINCT FROM 'private')
 OR EXISTS(SELECT FROM public.admin_roles WHERE user_id IN(own,obs))
 OR EXISTS(SELECT FROM public.apple_memberships WHERE user_id IN(own,obs))
 OR EXISTS(SELECT FROM public.play_memberships WHERE user_id IN(own,obs))
 OR EXISTS(SELECT FROM public.membership_sources WHERE user_id=obs)
 OR EXISTS(SELECT FROM public.feed_posts WHERE id=p.post_id OR author_id IN(own,obs))
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE post_id=p.post_id OR author_id IN(own,obs))
 OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(own,obs))
 OR EXISTS(SELECT FROM public.notifications WHERE user_id IN(own,obs))
 OR EXISTS(SELECT FROM public.user_blocks WHERE blocker_id IN(own,obs) OR blocked_id IN(own,obs))
 OR EXISTS(SELECT FROM hoop_dm_private.conversations WHERE own IN(participant_a_id,participant_b_id,started_by) OR obs IN(participant_a_id,participant_b_id,started_by))
 OR EXISTS(SELECT FROM hoop_dm_private.messages WHERE sender_id IN(own,obs))
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id OR owner_id IN(own,obs))
 OR EXISTS(SELECT FROM hoopcheck_export_private.events WHERE job_id=p.job_id)
 OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=p.job_id)
 OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id=p.job_id)
 OR EXISTS(SELECT FROM hoopcheck_export_private.media_inventory WHERE job_id=p.job_id)
 OR EXISTS(SELECT FROM hoopcheck_export_private.media_items WHERE job_id=p.job_id)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.privacy_teardown)
 THEN RETURN NULL; END IF;
 -- Exact completed cleanup receipt only when an actual canonical source was
 -- written. A failed/no-source outcome never invents a receipt or a post.
 SELECT * INTO c FROM hoopcheck_v9_provision_private.source_cleanup_receipt WHERE permit_id=p_id;
 IF p.post_id IS DISTINCT FROM r.expected_post THEN RETURN NULL; END IF;
 IF p.post_id IS NULL THEN
  IF c.permit_id IS NOT NULL OR p.source_post_sha IS NOT NULL OR p.source_written_at IS NOT NULL THEN RETURN NULL; END IF;
 ELSE
  IF c.permit_id IS NULL OR own IS NULL OR c.owner_id IS DISTINCT FROM own OR c.post_id IS DISTINCT FROM p.post_id OR c.post_sha IS DISTINCT FROM p.source_post_sha OR c.cleanup_run IS DISTINCT FROM r.cleanup_run OR c.cleanup_revision IS DISTINCT FROM r.cleanup_revision OR c.catalog_sha IS DISTINCT FROM r.catalog_sha
  OR hoopcheck_v9_provision_private.source_cleanup_graph_ok() IS DISTINCT FROM true
  OR c.completed_at<r.claimed_at OR c.completed_at>r.sealed_at OR num_nonnulls(c.comment_id,c.comment_sha,c.attachment_id,c.attachment_sha)<>0 OR c.removed_media_bytes<>0 OR r.cleanup_owner_session IS NULL
  THEN RETURN NULL; END IF;
 END IF;
 -- The actual manually approved fixture, if granted, must be the same
 -- revoked inactive nonpayment subscription, with independently signed-off
 -- revoke run, approval digest and exact recomputable receipts.
 SELECT * INTO a FROM hoopcheck_v9_provision_private.manual_entitlement_approval WHERE permit_id=p_id;
 IF a.permit_id IS NULL OR a.state='prepared' THEN
  IF num_nonnulls(p.approved_subscription_sha,p.approved_entitlement_sha,p.approved_authorization_sha,p.approved_manual_fixture_receipt_sha)<>0
  OR EXISTS(SELECT FROM public.subscriptions WHERE user_id IN(own,obs) OR id=a.subscription_id)
  OR EXISTS(SELECT FROM public.membership_sources WHERE user_id IN(own,obs))
  OR (a.permit_id IS NOT NULL AND (a.owner_id IS DISTINCT FROM own OR num_nonnulls(a.granted_at,a.subscription_sha,a.entitlement_sha,a.authorization_sha,a.grant_receipt_sha,a.revoke_run,a.revoke_revision,a.revoke_approval_sha,a.revoke_expires_at,a.revoked_at,a.revoked_subscription_sha,a.revocation_receipt_sha)<>0))
  THEN RETURN NULL; END IF;
 ELSE
  IF a.state<>'revoked' OR own IS NULL OR a.owner_id IS DISTINCT FROM own OR a.label<>'isolated-synthetic-manual-nonpayment'
  OR a.revoke_run IS NULL OR a.revoke_run=p_run OR a.revoke_revision IS DISTINCT FROM p_revision OR a.revoke_approval_sha IS NULL OR a.revoked_at IS NULL OR a.revoked_at<a.granted_at OR a.revoked_at>r.sealed_at OR a.revoked_at>a.revoke_expires_at
  OR a.subscription_sha IS DISTINCT FROM p.approved_subscription_sha OR a.entitlement_sha IS DISTINCT FROM p.approved_entitlement_sha OR a.authorization_sha IS DISTINCT FROM p.approved_authorization_sha OR a.grant_receipt_sha IS DISTINCT FROM p.approved_manual_fixture_receipt_sha
  OR hoopcheck_v9_provision_private.manual_catalog_ok() IS DISTINCT FROM true
  OR (SELECT count(*) FROM public.subscriptions WHERE user_id IN(own,obs))<>1
  THEN RETURN NULL; END IF;
  SELECT * INTO s FROM public.subscriptions WHERE id=a.subscription_id AND user_id=own;
  IF NOT FOUND OR s.plan IS NOT NULL OR s.status IS DISTINCT FROM 'inactive' OR s.access_status IS DISTINCT FROM 'free' OR s.current_period_end IS NOT NULL OR s.cancel_at_period_end IS DISTINCT FROM false OR s.stripe_subscription_id IS NOT NULL OR s.stripe_customer_id IS NOT NULL OR s.stripe_price_id IS NOT NULL OR s.updated_at IS DISTINCT FROM a.revoked_at
  OR EXISTS(SELECT FROM public.membership_entitlements WHERE user_id IN(own,obs) AND plan IN('pro','premium') AND status IN('active','trialing'))
  OR EXISTS(SELECT FROM public.membership_authorizations WHERE user_id IN(own,obs) AND plan IN('pro','premium') AND status IN('active','trialing'))
  THEN RETURN NULL; END IF;
  actual_hash:=encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex');
  IF actual_hash IS DISTINCT FROM a.revoked_subscription_sha
  OR encode(sha256(convert_to(jsonb_build_array(a.label,a.approval_sha,p.id,p.run_id,p.revision,p.owner_id,a.subscription_id,a.granted_at,p.expires_at,a.subscription_sha,a.entitlement_sha,a.authorization_sha)::text,'UTF8')),'hex') IS DISTINCT FROM a.grant_receipt_sha
  OR encode(sha256(convert_to(jsonb_build_array(a.label,a.revoke_approval_sha,a.grant_receipt_sha,p.id,a.revoke_run,a.revoke_revision,p.owner_id,a.subscription_id,a.revoked_at,actual_hash)::text,'UTF8')),'hex') IS DISTINCT FROM a.revocation_receipt_sha
  THEN RETURN NULL; END IF;
 END IF;
 -- Stable private receipt of all exact terminal history, not a success claim.
 RETURN encode(sha256(convert_to(jsonb_build_array('v9-pre-provenance-sealed-failed-v1',p_id,p_run,p_revision,approval_sha,arm_time,to_jsonb(p),CASE WHEN r.cleanup_revision=p.revision THEN to_jsonb(r)-ARRAY['successor_original_run','successor_original_revision','successor_terminal_receipt_sha','successor_owner_approval_sha','successor_owner_id','successor_original_session','successor_binding_sha']::text[] ELSE to_jsonb(r) END,actors,(SELECT jsonb_agg(jsonb_build_array(u.id,u.banned_until) ORDER BY u.id) FROM auth.users u WHERE u.id IN(own,obs)),to_jsonb(a),to_jsonb(c),actual_hash)::text,'UTF8')),'hex');
EXCEPTION WHEN lock_not_available OR no_data_found OR raise_exception THEN RETURN NULL;
END $f$;
CREATE OR REPLACE FUNCTION hoopcheck_v9_qualification_private.release_scheduler_fence(p_id uuid,p_run text,p_revision text,p_terminal_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE p hoopcheck_v9_qualification_private.permits; has_v boolean;
BEGIN
 IF current_user<>'postgres' OR p_terminal_sha IS NULL OR p_terminal_sha !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 IF (SELECT count(*)=58 FROM (VALUES
 ('hoopcheck_export_private.work_one()','c696c55083880fb5dd8779140c7ecee8',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres,service_role=X/postgres}'),
 ('hoopcheck_v9_provision_private.dark_controls()','1ddacbef8da754629e75610983994ce5',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.exact_entitlement(hoopcheck_v9_provision_private.permit)','6959f2c9313bfd49c7ccc45f2b9b70cb',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.manual_catalog_ok()','8d1ac3761241329af5033f0951c6b350',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.manual_fixture_exact(uuid,text,text,text)','06ae43c090767f096fb36617fba61fc1',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.pre_provenance_terminal_digest(uuid,text,text)','7132f9a7503b9d545bd4ff2c0227d686',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.preserved_provision_sha(hoopcheck_v9_provision_private.permit)','f69e5880a7b08135670a56bfd6c6022f',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.preserved_qualification_sha(hoopcheck_v9_qualification_private.permits)','44e5ad8661ee666bbf0111125782b24e',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_actors_terminal(hoopcheck_v9_provision_private.permit)','a282b141626e8153142016b922a0dba5',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_job_terminal(hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','bd573486ad748f6d7e66d7a904d79625',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_manual_revoked(hoopcheck_v9_provision_private.permit)','332482c8e5ed546732ecae216f7bd379',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_recovery_controls(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','2c14b5722395145de730f07bea720c44',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_source_terminal(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','0b1e1d361cef0dbd07dd84bf63c92c31',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_terminal_digest(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery)','d10da53ad465970e15dab5e4d5621524',false,'s',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.provenance_terminal_matches(uuid,text,text,text)','32f7001c899f3598e32a333eeb5dd5c1',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.record_startup_abort(uuid,text,text,text,timestamptz,text,text)','fe55d4517f95041674d7f2fb0e361096',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.recovery_actors(hoopcheck_v9_provision_private.permit)','c05fe7d5bdeff871360cd6dcad88550f',false,'s',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.recovery_revision_authorized(hoopcheck_v9_provision_private.permit,hoopcheck_v9_provision_private.cleanup_approval)','c5f2eab16be62006a6ec891974973ed7',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.retirement_catalog_sha()','beba9667c0c68f5244e8b8cc662f9419',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.source_catalog_ok()','bef75c7564d541f5fa116fcea24392dc',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.source_cleanup_graph_ok()','7a7984d1fe28788881a023cf1356784c',false,'s',ARRAY['search_path=pg_catalog, public'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.startup_abort_no_effect(uuid,text,text)','21527a61d9c6763b6195fe1e356ff696',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_provision_private.startup_abort_terminal_digest(uuid,text,text)','1af6d33a00223f3eafe0e4b1f5486752',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.admit_exact(uuid,uuid,uuid,uuid,text)','8ddee88755439ae9f5caa77cc67baddd',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.app_review_broker_no_effect()','7fb873197ff319540038dade5ae542c9',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.arm_scheduler_fence(uuid,text,text,text)','e65aef7dc83a4eb513ebded3dd1d5d30',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.bound_phase(hoopcheck_v9_qualification_private.permits,text)','3bcb54f916706dc19d90c30a6b6aeaa2',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.claim_exact(uuid,uuid,uuid,text,text,text,uuid)','968ed33d610ad94fd9eae7f5e0ba714c',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.cleanup_controls(hoopcheck_v9_qualification_private.permits)','785c02136a6750b8c83f66267d0f59e8',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.exact_live(hoopcheck_v9_qualification_private.permits)','7ee750b79456c9d41216250cec9ac798',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.manifest_exact(uuid,uuid,uuid)','f731798313413935b448a9b050b91250',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.notification_history_held()','66ccb58fce0d8745abc40b19a20e0296',false,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.owner_action_exact(uuid,text,uuid,bigint)','54ac5793856bb0b99f9af75935d88df0',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.publish_exact(uuid,uuid,uuid,uuid,text,text,text)','72018bc71546fc858494787612bff1ae',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.qual_transport_exact()','590b92d6d14fcb18efb4f6d911390cdf',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.record_approval_exact(uuid,uuid,uuid,uuid)','72b1ed914d782efcb4c9f26d38a76bea',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.record_text_exact(uuid,uuid,uuid,uuid,text)','a0620cee15cbc71687157379f66d845d',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.resolve_exact(uuid,uuid,uuid,uuid)','d660934b9e14c08a694b2e101203a764',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.seal_absent(uuid,text,text)','3a25c97d8ce666bd36f9f6b5bafb41d7',false,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('hoopcheck_v9_qualification_private.work_one_exact(uuid,text,text)','8ba93f64ec595f58da9c523080859b3e',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.run_account_export_worker()','e1e347c1d8bc73a55fd79475ee2d51a1',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres,service_role=X/postgres}'),
 ('public.v9_provenance_bind_owner_exact(uuid,text,text,text,text)','1f0fdc017bda0e3af4d8e119d990cace',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provenance_cancel_queued_exact(uuid,text,text,text,text)','3560ece4f58c036c29efc57a7948f998',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provenance_recovery_exact(uuid,text,text,text,text,text,text)','970c2e7b1c81275e96449e77a62ca4bb',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provenance_seal_exact(uuid,text,text,text,text,text,text)','013b4d61f4550749eab46dfcb33ecda1',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_bind_cleanup_owner(uuid,text,text,text)','f8d3b681ba0e92d8660091f9132abd32',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_provision_exact(uuid,text,text,text,jsonb)','b88201f6e8e33379dcd49c4363a95c8c',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_recovery_exact(uuid,text,text,text,text,text,text)','7af3f1451d0025cc11d40f233c2f6c87',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_remove_source_exact(uuid,text,text,text)','5f218ae329013b99c2159e952b170ae2',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_provision_write_source_exact(uuid,text,text)','d2569b781a80f0661f88ed77f65fe451',true,'v',ARRAY['search_path=""','TimeZone=UTC'],'{postgres=X/postgres}'),
 ('public.v9_qualification_cleanup_exact(uuid,text,text,text,text)','182e694607a381f9edb0cb30bd905ed9',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_cleanup_preflight(uuid,text,text,text)','c2cbd0245f5ea2413e6ef61f885e666c',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_observer_exact(uuid,text,text,uuid,uuid)','f6780a14d49d056025125835c22d23fc',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_owner_exact(uuid,text,text,text,uuid,uuid,text,text)','6ccba6f1152a33b45d1361b466e03a40',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_record_provider_exact(uuid,uuid,uuid,text,text,text,int,text,text,text,text,text,text,text,text)','5f2f1cf3694564815560a30009977058',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_reserve_exact(uuid,uuid,uuid,text,text,uuid,uuid,uuid,text,text,text)','c9568905ebcef1ff5e7a4efa133a19fb',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_reviewing_exact(uuid,uuid,uuid,text,text)','4a623d9cca5b835fd7142cab2dba4d7a',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}'),
 ('public.v9_qualification_worker_exact(uuid,text,text,text,text,integer,text,text)','e7a33109135667ca802e0eecf4f8f493',true,'v',ARRAY['search_path=""'],'{postgres=X/postgres}')
 ) AS pin(sig,body,definer,vol,config,acl) JOIN pg_proc f ON f.oid=to_regprocedure(pin.sig)
 WHERE md5(f.prosrc)=pin.body AND f.proowner='postgres'::regrole AND f.prosecdef=pin.definer AND f.provolatile::text=pin.vol AND f.proconfig=pin.config AND f.proacl::text=pin.acl) IS DISTINCT FROM true OR (SELECT count(*)=93 FROM (VALUES
 ('auth.mfa_factors','supabase_auth_admin','strong'),
 ('auth.refresh_tokens','supabase_auth_admin','strong'),
 ('auth.sessions','supabase_auth_admin','strong'),
 ('auth.users','supabase_auth_admin','strong'),
 ('hoop_dm_private.conversations','postgres','strong'),
 ('hoop_dm_private.message_attachments','postgres','strong'),
 ('hoop_dm_private.message_checks','postgres','strong'),
 ('hoop_dm_private.message_hidden','postgres','strong'),
 ('hoop_dm_private.messages','postgres','strong'),
 ('hoop_dm_private.notice_config','postgres','strong'),
 ('hoopcheck_app_review_private.apple_operations','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.enrollments','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.lease_keys','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.resources','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.sessions','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.settings','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_app_review_private.subjects','hoopcheck_app_review_broker','access_share'),
 ('hoopcheck_comment_attachment_private.inline_limits','postgres','strong'),
 ('hoopcheck_comment_attachment_private.inline_media','postgres','strong'),
 ('hoopcheck_comment_attachment_private.journal','postgres','strong'),
 ('hoopcheck_comment_attachment_private.policy','postgres','strong'),
 ('hoopcheck_comment_attachment_private.privacy_teardown','postgres','strong'),
 ('hoopcheck_comment_checks_private.hoopfeed_checks','postgres','strong'),
 ('hoopcheck_deletion_private.frozen_accounts','postgres','strong'),
 ('hoopcheck_deletion_private.worker_config','postgres','strong'),
 ('hoopcheck_deletion_private.worker_state','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_legacy_media_policy','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_release_policy','postgres','strong'),
 ('hoopcheck_export_private.comment_v9_worker_policy','postgres','strong'),
 ('hoopcheck_export_private.events','postgres','strong'),
 ('hoopcheck_export_private.inline_comment_items','postgres','strong'),
 ('hoopcheck_export_private.inline_comment_policy','postgres','strong'),
 ('hoopcheck_export_private.jobs','postgres','strong'),
 ('hoopcheck_export_private.media_inventory','postgres','strong'),
 ('hoopcheck_export_private.media_items','postgres','strong'),
 ('hoopcheck_export_private.media_policy','postgres','strong'),
 ('hoopcheck_export_private.policy','postgres','strong'),
 ('hoopcheck_export_private.records','postgres','strong'),
 ('hoopcheck_export_private.v5_qualification_permit','postgres','strong'),
 ('hoopcheck_follow_alert_private.config','postgres','strong'),
 ('hoopcheck_notification_qualification_private.actor','postgres','strong'),
 ('hoopcheck_notification_qualification_private.permit','postgres','strong'),
 ('hoopcheck_notification_qualification_private.physical_proof','postgres','strong'),
 ('hoopcheck_notification_qualification_private.recovery_approval','postgres','strong'),
 ('hoopcheck_notification_retry_private.actor','postgres','strong'),
 ('hoopcheck_notification_retry_private.history_pin','postgres','strong'),
 ('hoopcheck_notification_retry_private.permit','postgres','strong'),
 ('hoopcheck_notification_retry_private.physical_proof','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.actor','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.history_pin','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.permit','postgres','strong'),
 ('hoopcheck_notification_web_compat_private.physical_proof','postgres','strong'),
 ('hoopcheck_private_group.notification_config','postgres','strong'),
 ('hoopcheck_push_private.deliveries','postgres','strong'),
 ('hoopcheck_push_private.dm2_config','postgres','strong'),
 ('hoopcheck_push_private.group_config','postgres','strong'),
 ('hoopcheck_reel_submission_private.approved_sources','postgres','strong'),
 ('hoopcheck_reel_submission_private.requests','postgres','strong'),
 ('hoopcheck_story_inspection.publications','postgres','strong'),
 ('hoopcheck_v9_provision_private.cleanup_approval','postgres','strong'),
 ('hoopcheck_v9_provision_private.manual_entitlement_approval','postgres','strong'),
 ('hoopcheck_v9_provision_private.permit','postgres','strong'),
 ('hoopcheck_v9_provision_private.provenance_recovery','postgres','strong'),
 ('hoopcheck_v9_provision_private.source_cleanup_receipt','postgres','strong'),
 ('hoopcheck_v9_provision_private.startup_abort_receipt','postgres','strong'),
 ('hoopcheck_v9_qualification_private.permits','postgres','strong'),
 ('hoopcheck_v9_qualification_private.scheduler_fence','postgres','strong'),
 ('hoopfeed_check_alert_private.config','postgres','strong'),
 ('hoopfeed_check_alert_private.source','postgres','strong'),
 ('hoopfeed_comment_alert_private.config','postgres','strong'),
 ('hoopfeed_comment_alert_private.source','postgres','strong'),
 ('hoopfeed_text_receipt_private.claim','postgres','strong'),
 ('hoopfeed_text_receipt_private.policy','postgres','strong'),
 ('private.story_checks','postgres','strong'),
 ('private.story_reactions','postgres','strong'),
 ('public.account_deletion_requests','postgres','strong'),
 ('public.admin_roles','postgres','strong'),
 ('public.apple_memberships','postgres','strong'),
 ('public.feed_poll_votes','postgres','strong'),
 ('public.feed_post_archives','postgres','strong'),
 ('public.feed_post_bookmarks','postgres','strong'),
 ('public.feed_post_checks','postgres','strong'),
 ('public.feed_post_comments','postgres','strong'),
 ('public.feed_posting_activity','postgres','strong'),
 ('public.feed_posts','postgres','strong'),
 ('public.hoop_dm_signals','postgres','strong'),
 ('public.notifications','postgres','strong'),
 ('public.play_memberships','postgres','strong'),
 ('public.player_contact_messages','postgres','strong'),
 ('public.player_contact_requests','postgres','strong'),
 ('public.profiles','postgres','strong'),
 ('public.subscriptions','postgres','strong'),
 ('public.user_blocks','postgres','strong')
 ) AS v(rel,owner,mode) JOIN pg_class c ON c.oid=to_regclass(v.rel)
 WHERE pg_get_userbyid(c.relowner)=v.owner AND has_table_privilege('postgres',c.oid,'SELECT')
 AND (v.mode='access_share' OR (has_table_privilege('postgres',c.oid,'UPDATE') AND has_table_privilege('postgres',c.oid,'DELETE') AND has_table_privilege('postgres',c.oid,'TRUNCATE') AND has_table_privilege('postgres',c.oid,'MAINTAIN')))) IS DISTINCT FROM true OR hoopcheck_v9_provision_private.retirement_catalog_sha() IS DISTINCT FROM 'efcdceed57a2f110491bce139dfb83adee3d90b7217d45af852581ce8c76ba13' THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_v9_qualification_private.permits IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 LOCK TABLE hoopcheck_v9_provision_private.permit,hoopcheck_v9_provision_private.cleanup_approval,hoopcheck_v9_provision_private.manual_entitlement_approval,hoopcheck_v9_provision_private.source_cleanup_receipt,hoopcheck_v9_provision_private.provenance_recovery,hoopcheck_v9_provision_private.startup_abort_receipt IN SHARE MODE NOWAIT;
 LOCK TABLE hoopcheck_export_private.policy,hoopcheck_export_private.jobs,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy,hoopcheck_export_private.inline_comment_policy,hoopcheck_export_private.media_policy,hoopcheck_export_private.comment_v9_legacy_media_policy,hoopcheck_comment_attachment_private.policy,hoopcheck_comment_attachment_private.inline_limits,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_export_private.inline_comment_items,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state,public.account_deletion_requests IN SHARE MODE NOWAIT;
 IF hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true THEN RETURN false; END IF;
 LOCK TABLE auth.users,auth.sessions,auth.refresh_tokens,public.feed_posts,public.feed_post_comments,public.feed_posting_activity IN SHARE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p_id AND run_id=p_run AND revision=p_revision) THEN RETURN false; END IF;
 SELECT * INTO p FROM hoopcheck_v9_qualification_private.permits WHERE id=p_id;
 has_v:=FOUND;
 IF has_v AND (p.run_id IS DISTINCT FROM p_run OR p.revision IS DISTINCT FROM p_revision OR p.state<>'sealed' OR p.project_ref IS DISTINCT FROM 'oibsppyngtbfaitlxlvl') THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_export_private.policy q WHERE q.singleton AND NOT q.enabled AND q.scope_version IS NULL AND q.download_ttl IS NULL AND q.max_attempts IS NULL AND q.retry_delay IS NULL AND q.request_interval IS NULL AND q.max_rows IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy q WHERE q.singleton AND NOT q.enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy q WHERE q.singleton AND NOT q.enabled AND NOT q.signed_transport_accepted AND NOT q.client_compatibility_accepted)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_policy q WHERE q.singleton AND NOT q.enabled AND q.accepted_scope IS NULL AND q.max_objects IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.media_policy q WHERE q.singleton AND NOT q.enabled AND q.max_objects IS NULL AND q.max_file_bytes IS NULL)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_legacy_media_policy q WHERE q.singleton AND NOT q.enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy q WHERE q.singleton AND NOT q.enabled AND NOT q.lifecycle_accepted)
 OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits q WHERE q.singleton AND NOT q.accepted AND q.used_bytes=0)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config q WHERE q.singleton AND NOT q.worker_enabled)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR NOT coalesce(hoopcheck_deletion_private.apple_step6_fresh_history_matches(),false)
 OR (SELECT count(*) FROM public.account_deletion_requests WHERE status IN ('pending','processing','failed'))<>2
 OR EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.status IN ('pending','processing','failed') AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit a WHERE a.request_id=r.id AND a.owner_id=r.user_id) AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit a WHERE a.request_id=r.id AND a.owner_id=r.user_id))
 OR EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'))
 THEN RETURN false; END IF;
 -- Common terminal controls are unchanged; this independent receipt helper
 -- additionally proves provisioning/late-recovery evidence and exact fixture
 -- cleanup. A failed/no-provenance seal never becomes a qualification pass.
 IF EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE state<>'sealed')
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.permit WHERE id<>p_id AND state<>'sealed')
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state IN ('queued','ready'))
 THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM hoopcheck_v9_provision_private.startup_abort_receipt WHERE permit_id<>p_id) THEN RETURN false; END IF;
 IF has_v THEN
 IF EXISTS(SELECT FROM hoopcheck_v9_provision_private.startup_abort_receipt WHERE permit_id=p_id) THEN RETURN false; END IF;
 IF hoopcheck_v9_provision_private.provenance_terminal_matches(p_id,p_run,p_revision,p_terminal_sha) IS DISTINCT FROM true THEN RETURN false; END IF;
 IF p.cleanup_run_id IS NULL OR p.observer_id IS NULL OR p.owner_id=p.observer_id
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p.owner_id AND u.email='export-v9-'||p.id::text||'@example.invalid' AND u.banned_until>clock_timestamp())
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p.observer_id AND u.email='export-v9-observer-'||p.id::text||'@example.invalid' AND u.banned_until>clock_timestamp())
 OR EXISTS(SELECT FROM auth.sessions WHERE user_id IN(p.owner_id,p.observer_id))
 OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id::text IN(p.owner_id::text,p.observer_id::text))
 OR EXISTS(SELECT FROM public.feed_posts WHERE id=p.post_id)
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE id=p.comment_id OR post_id=p.post_id)
 OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(p.owner_id,p.observer_id))
 OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE id<>p.id AND state<>'sealed')
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal) OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state IN ('queued','ready') OR (id=p.job_id AND (owner_id IS DISTINCT FROM p.owner_id OR state NOT IN ('cancelled','expired','failed') OR row_count IS DISTINCT FROM 0::bigint)))
 OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=p.job_id)
 OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id=p.job_id)
 THEN RETURN false; END IF;
 ELSE
 IF EXISTS(SELECT FROM hoopcheck_v9_provision_private.startup_abort_receipt WHERE permit_id=p_id) THEN
  IF hoopcheck_v9_provision_private.startup_abort_terminal_digest(p_id,p_run,p_revision) IS DISTINCT FROM p_terminal_sha THEN RETURN false; END IF;
 ELSE
  IF hoopcheck_v9_provision_private.pre_provenance_terminal_digest(p_id,p_run,p_revision) IS DISTINCT FROM p_terminal_sha THEN RETURN false; END IF;
 END IF;
 END IF;
 -- Explicit ACL scan includes every new public and private qualification and provisioning function.
 IF EXISTS(SELECT FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace
 WHERE ((n.nspname='public' AND (f.proname LIKE 'v9_qualification_%' OR f.proname LIKE 'v9_provision_%' OR f.proname LIKE 'v9_provenance_%')) OR n.nspname IN ('hoopcheck_v9_qualification_private','hoopcheck_v9_provision_private'))
 AND (has_function_privilege('anon',f.oid,'EXECUTE') OR has_function_privilege('authenticated',f.oid,'EXECUTE') OR has_function_privilege('service_role',f.oid,'EXECUTE')))
 THEN RETURN false;END IF;
 -- Refuse an unrecognized remaining private table grant or namespace
 -- exposure, including column-specific DML and SELECT grants.
 IF EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN('hoopcheck_v9_qualification_private','hoopcheck_v9_provision_private') AND c.relkind IN ('r','p','v','m','f')
 AND (c.relowner<>'postgres'::regrole OR NOT c.relrowsecurity OR c.relacl::text IS DISTINCT FROM '{postgres=arwdDxtm/postgres}'
 OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL)))
 OR EXISTS(SELECT FROM pg_namespace n WHERE n.nspname IN('hoopcheck_v9_qualification_private','hoopcheck_v9_provision_private')
 AND (n.nspowner<>'postgres'::regrole OR has_schema_privilege('anon',n.oid,'USAGE') OR has_schema_privilege('authenticated',n.oid,'USAGE') OR has_schema_privilege('service_role',n.oid,'USAGE')))
 THEN RETURN false; END IF;
 IF hoopcheck_v9_provision_private.retirement_catalog_sha() IS DISTINCT FROM 'efcdceed57a2f110491bce139dfb83adee3d90b7217d45af852581ce8c76ba13' THEN RETURN false; END IF;
 UPDATE hoopcheck_v9_qualification_private.scheduler_fence SET state='released',terminal_sha=p_terminal_sha,released_at=clock_timestamp()
 WHERE singleton AND state='held'; RETURN FOUND;
EXCEPTION WHEN lock_not_available THEN RETURN false;
END $f$;

REVOKE ALL ON FUNCTION public.v9_provision_recovery_exact(uuid,text,text,text,text,text,text),hoopcheck_v9_provision_private.pre_provenance_terminal_digest(uuid,text,text),hoopcheck_v9_qualification_private.release_scheduler_fence(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
DO $post$ BEGIN IF EXISTS(SELECT FROM hoopcheck_v9_provision_private.cleanup_approval) OR
 (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.v9_provision_recovery_exact(uuid,text,text,text,text,text,text)')) IS DISTINCT FROM '7af3f1451d0025cc11d40f233c2f6c87' OR
 (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_v9_provision_private.pre_provenance_terminal_digest(uuid,text,text)')) IS DISTINCT FROM '7132f9a7503b9d545bd4ff2c0227d686' OR
 (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_v9_qualification_private.release_scheduler_fence(uuid,text,text,text)')) IS DISTINCT FROM '8f47c5b18e9aeb1c62db4aba5a34d542' OR
 (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_v9_provision_private.recovery_revision_authorized(hoopcheck_v9_provision_private.permit,hoopcheck_v9_provision_private.cleanup_approval)')) IS DISTINCT FROM 'c5f2eab16be62006a6ec891974973ed7'
 THEN RAISE EXCEPTION 'Exact successor source proof held'; END IF; END $post$;
SELECT true AS exact_successor_recovery_authority_dormant;
ROLLBACK;
