-- REVIEW ONLY. Separate cleanup authorization for a failed pre-provenance V9 fixture.
-- No user/post/subscription deletion, no permit insert or grants at installation.
-- Requires exact parent provisioning ledger (no-receipt variant), independent
-- owner-approved signed cleanup/cascade and admin revocation provenance.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s'; SET LOCAL search_path='';
CREATE TABLE hoopcheck_v9_provision_private.cleanup_approval(
 subject_id uuid PRIMARY KEY REFERENCES hoopcheck_v9_provision_private.permit(id),
 cleanup_run text UNIQUE NOT NULL CHECK(cleanup_run~'^[1-9][0-9]{0,14}$'),
 cleanup_revision text NOT NULL CHECK(cleanup_revision~'^[0-9a-f]{40}$'),
 expires_at timestamptz NOT NULL,catalog_sha text NOT NULL CHECK(catalog_sha~'^[0-9a-f]{64}$'),
 claimed_at timestamptz,prior_state text,expected_owner uuid,expected_observer uuid,expected_post uuid,
 cleanup_owner_session uuid,
 -- Historical compatibility fields; actual no-admin path uses the separate
 -- exact owner-approved manual fixture revoke audit, no public setter.
 revoked_subscription_sha text CHECK(revoked_subscription_sha~'^[0-9a-f]{64}$'),
 revocation_receipt_sha text CHECK(revocation_receipt_sha~'^[0-9a-f]{64}$'),
 sealed_at timestamptz,
 CHECK(expected_owner IS NULL OR expected_observer IS NULL OR expected_owner<>expected_observer),
 CHECK(num_nonnulls(revoked_subscription_sha,revocation_receipt_sha) IN(0,2))
);
ALTER TABLE hoopcheck_v9_provision_private.cleanup_approval ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_v9_provision_private.cleanup_approval FROM PUBLIC,anon,authenticated,service_role;

-- Read only exact marker/email/slot identity; never infer a subject from an
-- unrelated row, email alone, caller claims, or an unknown provider response.
CREATE FUNCTION hoopcheck_v9_provision_private.recovery_actors(p hoopcheck_v9_provision_private.permit)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $f$
DECLARE result jsonb;
BEGIN
 IF EXISTS(SELECT FROM auth.users u WHERE u.raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text
 AND NOT ((u.raw_app_meta_data->>'hc_v9_fixture_slot'='owner' AND u.email='export-v9-'||p.id::text||'@example.invalid' AND (p.owner_id IS NULL OR p.owner_id=u.id))
       OR (u.raw_app_meta_data->>'hc_v9_fixture_slot'='observer' AND u.email='export-v9-observer-'||p.id::text||'@example.invalid' AND (p.observer_id IS NULL OR p.observer_id=u.id))) IS TRUE)
 OR (SELECT count(*) FROM auth.users WHERE raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text)>2
 OR EXISTS(SELECT FROM auth.users WHERE raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text GROUP BY raw_app_meta_data->>'hc_v9_fixture_slot' HAVING count(*)>1)
 THEN RAISE EXCEPTION 'Exact recovery actor scope held'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('owner',u.id,'slot',u.raw_app_meta_data->>'hc_v9_fixture_slot','hasSession',EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=u.id)) ORDER BY u.id),'[]'::jsonb) INTO result
 FROM auth.users u WHERE u.raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text;
 IF (p.owner_id IS NOT NULL AND NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p.owner_id AND u.raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text))
 OR (p.observer_id IS NOT NULL AND NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p.observer_id AND u.raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text)) THEN RAISE EXCEPTION 'Bound recovery actor missing'; END IF;
 RETURN result;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.recovery_actors(hoopcheck_v9_provision_private.permit) FROM PUBLIC,anon,authenticated,service_role;

-- Independently protected recovery only, with its OWN new run, same reviewed revision; old
-- qualification subject is never replayed. Initial claim burns once. Seal
-- after supported exact external cleanup; no forced profile/purchase deletion.
CREATE FUNCTION public.v9_provision_recovery_exact(p_subject uuid,p_cleanup_run text,p_cleanup_revision text,p_action text,p_catalog_sha text,p_original_run text,p_expires_at text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit;r hoopcheck_v9_provision_private.cleanup_approval;actors jsonb;own uuid;obs uuid;post uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_action IS NULL OR p_action NOT IN('claim','ready-seal','seal') THEN RAISE EXCEPTION 'Recovery held' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT p FROM hoopcheck_v9_provision_private.permit WHERE id=p_subject FOR UPDATE NOWAIT;
 SELECT * INTO STRICT r FROM hoopcheck_v9_provision_private.cleanup_approval WHERE subject_id=p.id AND cleanup_run=p_cleanup_run AND cleanup_revision=p_cleanup_revision FOR UPDATE NOWAIT;
 IF r.catalog_sha IS DISTINCT FROM p_catalog_sha OR p.run_id IS DISTINCT FROM p_original_run OR p_expires_at IS DISTINCT FROM to_char(r.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') OR r.expires_at<=clock_timestamp() OR p.run_id=p_cleanup_run OR p.revision IS DISTINCT FROM p_cleanup_revision OR r.sealed_at IS NOT NULL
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
REVOKE ALL ON FUNCTION public.v9_provision_recovery_exact(uuid,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
-- A new cleanup-only signed owner session may bind once after the protected
-- old-permit recovery claim. No other subject/session/RPC is authorized.
CREATE FUNCTION public.v9_provision_bind_cleanup_owner(p_subject uuid,p_cleanup_run text,p_cleanup_revision text,p_catalog_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit;r hoopcheck_v9_provision_private.cleanup_approval;u uuid:=auth.uid();sid uuid:=(auth.jwt()->>'session_id')::uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' OR u IS NULL OR sid IS NULL THEN RAISE EXCEPTION 'Recovery owner held' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT p FROM hoopcheck_v9_provision_private.permit WHERE id=p_subject FOR UPDATE NOWAIT;
 SELECT * INTO STRICT r FROM hoopcheck_v9_provision_private.cleanup_approval WHERE subject_id=p.id AND cleanup_run=p_cleanup_run AND cleanup_revision=p_cleanup_revision FOR UPDATE NOWAIT;
 IF p.state<>'held' OR p.run_id=p_cleanup_run OR p.revision IS DISTINCT FROM p_cleanup_revision OR r.catalog_sha IS DISTINCT FROM p_catalog_sha OR r.claimed_at IS NULL OR r.sealed_at IS NOT NULL OR r.expires_at<=clock_timestamp() OR r.expected_post IS NULL OR r.expected_owner IS DISTINCT FROM u OR r.cleanup_owner_session IS NOT NULL
 OR hoopcheck_v9_provision_private.dark_controls() IS DISTINCT FROM true OR hoopcheck_comment_attachment_private.live(u,sid) IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM auth.users a JOIN auth.sessions t ON t.user_id=a.id AND t.id=sid WHERE a.id=u AND a.email='export-v9-'||p.id::text||'@example.invalid' AND a.raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text AND a.raw_app_meta_data->>'hc_v9_fixture_slot'='owner')
 THEN RAISE EXCEPTION 'Recovery owner held' USING ERRCODE='42501'; END IF;
 UPDATE hoopcheck_v9_provision_private.cleanup_approval SET cleanup_owner_session=sid WHERE subject_id=p.id AND cleanup_owner_session IS NULL;
 RETURN FOUND;
END $f$;
REVOKE ALL ON FUNCTION public.v9_provision_bind_cleanup_owner(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
ROLLBACK;
