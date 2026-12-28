-- REVIEW ONLY: exact terminal receipt for an independently sealed failed
-- pre-provenance attempt. No recovery, provider, role, data or gate mutation.
-- Requires the selected provisioning/manual/source-cleanup/failed-recovery
-- source pack and V3 scheduler fence. Original qualification is never replayed.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
CREATE FUNCTION hoopcheck_v9_provision_private.pre_provenance_terminal_digest(p_id uuid,p_run text,p_revision text)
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
 IF NOT FOUND OR r.cleanup_run=p_run OR r.cleanup_revision IS DISTINCT FROM p_revision OR r.claimed_at IS NULL OR r.sealed_at IS NULL OR r.claimed_at<p.issued_at OR r.sealed_at<r.claimed_at OR r.sealed_at>r.expires_at OR num_nonnulls(r.revoked_subscription_sha,r.revocation_receipt_sha)<>0 OR r.prior_state NOT IN('reserved','actors','source-armed','source-writing','source-written','held')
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
 RETURN encode(sha256(convert_to(jsonb_build_array('v9-pre-provenance-sealed-failed-v1',p_id,p_run,p_revision,approval_sha,arm_time,to_jsonb(p),to_jsonb(r),actors,(SELECT jsonb_agg(jsonb_build_array(u.id,u.banned_until) ORDER BY u.id) FROM auth.users u WHERE u.id IN(own,obs)),to_jsonb(a),to_jsonb(c),actual_hash)::text,'UTF8')),'hex');
EXCEPTION WHEN lock_not_available OR no_data_found OR raise_exception THEN RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.pre_provenance_terminal_digest(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
ROLLBACK;
