-- REVIEW ONLY: exact isolated synthetic R2 Steps9-10, no owner/provider effects until separate protected grant.
BEGIN;SET LOCAL search_path='';SET LOCAL lock_timeout='4s';
CREATE TABLE hoopcheck_deletion_private.isolated_exact_step910_grant(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),grant_id uuid UNIQUE NOT NULL,prior_residual_grant uuid UNIQUE NOT NULL,
 story_sha256 text NOT NULL CHECK(story_sha256~'^[a-f0-9]{64}$'),run_id text NOT NULL CHECK(run_id~'^[1-9][0-9]{0,29}$'),revision text NOT NULL CHECK(revision~'^[a-f0-9]{40}$'),expires_at timestamptz NOT NULL,
 fence uuid,claimed_at timestamptz,story_erased_at timestamptz,auth_intent_at timestamptz,step9_at timestamptz,step10_at timestamptz,
 analytics_ids uuid[],analytics_sha256 text,
 CHECK((claimed_at IS NULL)=(fence IS NULL)),CHECK((claimed_at IS NULL)=(story_erased_at IS NULL)),CHECK((claimed_at IS NULL)=(analytics_ids IS NULL)),CHECK((claimed_at IS NULL)=(analytics_sha256 IS NULL)),
 CHECK(analytics_ids IS NULL OR cardinality(analytics_ids)=6),CHECK(analytics_sha256 IS NULL OR analytics_sha256~'^[a-f0-9]{64}$'),
 CHECK(claimed_at IS NULL OR claimed_at<expires_at),CHECK(story_erased_at IS NULL OR story_erased_at<expires_at),
 CHECK(auth_intent_at IS NULL OR (claimed_at IS NOT NULL AND auth_intent_at>=claimed_at AND auth_intent_at<expires_at)),
 CHECK(step9_at IS NULL OR (auth_intent_at IS NOT NULL AND step9_at>=auth_intent_at AND step9_at<expires_at)),
 CHECK(step10_at IS NULL OR (step9_at IS NOT NULL AND step10_at>=step9_at AND step10_at<expires_at))
);
ALTER TABLE hoopcheck_deletion_private.isolated_exact_step910_grant ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.isolated_exact_step910_grant FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.step910_catalog_intact() RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 WITH t AS(SELECT c.oid,n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE (n.nspname='public' AND c.relname='hoop_story_video_jobs') OR (n.nspname='auth' AND c.relname='users')),fk AS(SELECT jsonb_build_array(t.nspname,t.relname,sn.nspname,sc.relname,k.conname,pg_get_constraintdef(k.oid),k.convalidated,k.condeferrable,k.condeferred)::text line FROM t JOIN pg_constraint k ON k.confrelid=t.oid AND k.contype='f' JOIN pg_class sc ON sc.oid=k.conrelid JOIN pg_namespace sn ON sn.oid=sc.relnamespace),tr AS(SELECT jsonb_build_array(t.nspname,t.relname,g.tgname,pg_get_triggerdef(g.oid),g.tgenabled,md5(p.prosrc),pg_get_userbyid(p.proowner),p.prosecdef,p.proconfig,p.proacl::text)::text line FROM t JOIN pg_trigger g ON g.tgrelid=t.oid AND NOT g.tgisinternal AND NOT (t.nspname='auth' AND t.relname='users' AND g.tgname='hoopcheck_isolated_exact_step910_auth_guard') JOIN pg_proc p ON p.oid=g.tgfoid)
 SELECT (SELECT count(*) FROM fk)=58 AND (SELECT md5(string_agg(line,E'\n' ORDER BY line COLLATE "C")) FROM fk)='6673f17a4d9d034de7353a34fb00fd13' AND (SELECT count(*) FROM tr)=1 AND (SELECT md5(string_agg(line,E'\n' ORDER BY line COLLATE "C")) FROM tr)='9cc62c675188d6b27fe330a25e5feb75'
 AND EXISTS(SELECT FROM pg_trigger tg JOIN pg_proc fn ON fn.oid=tg.tgfoid WHERE tg.tgrelid='auth.users'::regclass AND tg.tgname='hoopcheck_isolated_exact_step910_auth_guard' AND tg.tgenabled='O' AND NOT tg.tgisinternal AND pg_get_triggerdef(tg.oid)='CREATE TRIGGER hoopcheck_isolated_exact_step910_auth_guard BEFORE DELETE ON auth.users FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.guard_isolated_exact_step910_auth_delete()' AND md5(fn.prosrc)='2c41cffb9d79c961d727e3b5357fddd4' AND fn.prosecdef AND pg_get_userbyid(fn.proowner)='postgres' AND fn.proacl::text='{postgres=X/postgres}')
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.step910_catalog_intact() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.step910_story_storage_absent(p_owner uuid) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM storage.buckets b WHERE b.id='hoopfeed-private-videos' AND b.public=false AND b.type::text='STANDARD' AND b.versioning_status='DISABLED')
 AND NOT EXISTS(SELECT FROM storage.objects o WHERE o.owner_id=p_owner::text OR o.owner=p_owner OR (o.bucket_id='hoopfeed-private-videos' AND (o.name LIKE 'story-quarantine/'||p_owner::text||'/%' OR o.name LIKE 'story-processed/'||p_owner::text||'/%')))
 AND NOT EXISTS(SELECT FROM storage.s3_multipart_uploads a WHERE a.owner_id=p_owner::text OR (a.bucket_id='hoopfeed-private-videos' AND (a.key LIKE 'story-quarantine/'||p_owner::text||'/%' OR a.key LIKE 'story-processed/'||p_owner::text||'/%')))
 AND NOT EXISTS(SELECT FROM storage.s3_multipart_uploads_parts a WHERE a.owner_id=p_owner::text OR (a.bucket_id='hoopfeed-private-videos' AND (a.key LIKE 'story-quarantine/'||p_owner::text||'/%' OR a.key LIKE 'story-processed/'||p_owner::text||'/%')))
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.step910_story_storage_absent(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.claim_isolated_exact_step910(p_grant uuid,p_run text,p_revision text)
RETURNS TABLE(request_id uuid,owner_id uuid,fence uuid,policy_version text,completed text[],grant_expires_at timestamptz,lease_until timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' SET lock_timeout='4s' AS $f$
DECLARE g hoopcheck_deletion_private.isolated_exact_step910_grant%ROWTYPE; res hoopcheck_deletion_private.isolated_residual_profile_grant%ROWTYPE; old hoopcheck_deletion_private.isolated_exact_step8_grant%ROWTYPE; p hoopcheck_deletion_private.isolated_restricted_remaining_permit%ROWTYPE; job public.hoop_story_video_jobs%ROWTYPE; ids uuid[]; digest text; f uuid; started timestamptz; n bigint;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN;END IF;
 LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 SELECT * INTO g FROM hoopcheck_deletion_private.isolated_exact_step910_grant a WHERE a.singleton AND a.grant_id=p_grant AND a.run_id=p_run AND a.revision=p_revision FOR UPDATE;
 IF NOT FOUND OR g.claimed_at IS NOT NULL OR g.expires_at<=clock_timestamp() OR g.expires_at>clock_timestamp()+interval '10 minutes' THEN RETURN;END IF;
 SELECT * INTO res FROM hoopcheck_deletion_private.isolated_residual_profile_grant a WHERE a.singleton AND a.grant_id=g.prior_residual_grant AND a.finished_at IS NOT NULL AND a.expires_at<=clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN;END IF;
 SELECT * INTO old FROM hoopcheck_deletion_private.isolated_exact_step8_grant a WHERE a.singleton AND a.grant_id=res.prior_grant AND a.claimed_at IS NOT NULL AND a.checkpointed_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN;END IF;
 SELECT * INTO p FROM hoopcheck_deletion_private.isolated_restricted_remaining_permit a WHERE a.singleton AND a.request_id=old.request_id AND a.owner_id=old.owner_id AND a.post_id=old.post_id AND a.erased_at IS NOT NULL FOR SHARE;
 IF NOT FOUND THEN RETURN;END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(old.owner_id::text,17001));
 PERFORM 1 FROM hoopcheck_deletion_private.worker_config c WHERE c.singleton AND c.worker_enabled AND c.policy_version=p.policy_version FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.lease_until>clock_timestamp()) THEN RETURN;END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id WHERE w.request_id=old.request_id AND r.user_id=old.owner_id AND r.status='processing' AND r.scheduled_for<=clock_timestamp() AND w.next_step=9 AND w.fence=res.fence AND w.policy_version=p.policy_version AND w.lease_until<=clock_timestamp() AND w.retry_after<=clock_timestamp() FOR UPDATE OF r,w;
 IF NOT FOUND THEN RETURN;END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.frozen_accounts a WHERE a.request_id=old.request_id AND a.owner_id=old.owner_id AND a.frozen_at<=clock_timestamp()-interval '12 hours' FOR SHARE;
 IF NOT FOUND THEN RETURN;END IF;
 PERFORM 1 FROM auth.users u WHERE u.id=old.owner_id AND u.created_at=p.owner_created_at AND encode(sha256(convert_to(lower(u.email),'UTF8')),'hex')=p.owner_email_sha256 AND u.email_confirmed_at IS NOT NULL AND u.banned_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT FROM auth.sessions qref WHERE qref.user_id=old.owner_id) OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id=old.owner_id::text AND NOT revoked) THEN RETURN;END IF;
 IF (SELECT array_agg(a.receipt ORDER BY a.step_number) FROM hoopcheck_deletion_private.worker_receipts a WHERE a.request_id=old.request_id) IS DISTINCT FROM ARRAY['approved_full_deletion_scope','completion_contact_captured','full_account_write_freeze_verified','auth_sessions_absent_and_login_blocked','lawful_billing_retention_proof_verified','apple_revocations_verified','approved_storage_and_provider_media_absent','arena_and_approved_relational_erasure_verified']::text[] OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts a WHERE a.request_id=old.request_id AND a.step_number=4 AND a.confirmed_at<=clock_timestamp()-interval '12 hours') OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.storage_cleanup_approvals a WHERE a.request_id=old.request_id AND a.policy_version=p.policy_version AND a.legal_hold_cleared AND a.legacy_ownership_reconciled) OR EXISTS(SELECT FROM public.profiles qref WHERE qref.id=old.owner_id) OR EXISTS(SELECT FROM public.feed_posts WHERE id=old.post_id OR author_id=old.owner_id) THEN RETURN;END IF;
 LOCK TABLE hoopcheck_story_inspection.machine_scans,
 hoopcheck_story_inspection.mux_audio_test_permits,
 hoopcheck_story_inspection.mux_retry_config,
 hoopcheck_story_inspection.mux_test_permits,
 hoopcheck_story_inspection.publications,
 hoopcheck_story_inspection.reviews,
 hoopcheck_story_inspection.transcodes,
 public.analytics_events,
 public.hoop_story_video_jobs,
 storage.objects,
 storage.s3_multipart_uploads,
 storage.s3_multipart_uploads_parts IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF hoopcheck_deletion_private.step910_catalog_intact() IS DISTINCT FROM true OR hoopcheck_deletion_private.step910_story_storage_absent(old.owner_id) IS DISTINCT FROM true THEN RETURN;END IF;
 SELECT * INTO STRICT job FROM public.hoop_story_video_jobs j WHERE j.owner_id=old.owner_id;
 IF encode(sha256(convert_to(to_jsonb(job)::text,'UTF8')),'hex') IS DISTINCT FROM g.story_sha256 OR job.state IS DISTINCT FROM 'awaiting_upload' OR job.inspection_state IS DISTINCT FROM 'pending' OR job.uploaded_at IS NOT NULL OR job.inspection_fence IS NOT NULL OR job.inspection_until IS NOT NULL OR job.inspected_object IS NOT NULL OR job.inspected_version IS NOT NULL OR job.created_at>clock_timestamp()-interval '12 hours'
 OR job.object_path NOT LIKE 'story-quarantine/'||old.owner_id::text||'/%' OR EXISTS(SELECT FROM hoopcheck_story_inspection.machine_scans WHERE job_id=job.id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.mux_audio_test_permits WHERE job_id=job.id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.mux_retry_config WHERE job_id=job.id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.mux_test_permits WHERE job_id=job.id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.publications WHERE job_id=job.id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.reviews WHERE job_id=job.id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.transcodes WHERE job_id=job.id)
 OR EXISTS(SELECT FROM auth.mfa_factors qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.mfa_recovery_code_sets qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.oauth_authorizations qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.oauth_consents qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.one_time_tokens qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.scim_users qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.sessions qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.webauthn_challenges qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.webauthn_credentials qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoop_dm_private.report_dispositions qref WHERE qref.reviewed_by=old.owner_id)
 OR EXISTS(SELECT FROM hoop_dm_private.retained_cases qref WHERE qref.reviewed_by=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_billing.apple_owners qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_billing.apple_transactions qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_billing.payment_history qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_billing.purchase_intents qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_billing.trial_claims qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_push_private.devices qref WHERE qref.owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_push_private.preferences qref WHERE qref.owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_drafts qref WHERE qref.owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.owner_pilot_intake qref WHERE qref.owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_security.owner_accounts qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.publications qref WHERE qref.owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.reviews qref WHERE qref.reviewer_id=old.owner_id)
 OR EXISTS(SELECT FROM private.story_checks qref WHERE qref.viewer_id=old.owner_id)
 OR EXISTS(SELECT FROM private.story_reactions qref WHERE qref.viewer_id=old.owner_id)
 OR EXISTS(SELECT FROM public.admin_roles qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.ambassador_attributions qref WHERE qref.referred_user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.ambassador_grants qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.apple_memberships qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.fan_live_chat_messages qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.follow_relationships qref WHERE qref.follower_id=old.owner_id)
 OR EXISTS(SELECT FROM public.hoop_group_blocks qref WHERE qref.blocked_id=old.owner_id)
 OR EXISTS(SELECT FROM public.hoop_group_blocks qref WHERE qref.blocker_id=old.owner_id)
 OR EXISTS(SELECT FROM public.hoop_group_members qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.hoop_group_moderation_events qref WHERE qref.actor_id=old.owner_id)
 OR EXISTS(SELECT FROM public.hoop_group_posts qref WHERE qref.author_id=old.owner_id)
 OR EXISTS(SELECT FROM public.hoop_group_reports qref WHERE qref.reporter_id=old.owner_id)
 OR EXISTS(SELECT FROM public.moderation_risk_flags qref WHERE qref.reviewer_id=old.owner_id)
 OR EXISTS(SELECT FROM public.notifications qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.player_verification_requests qref WHERE qref.reviewer_id=old.owner_id)
 OR EXISTS(SELECT FROM public.player_verification_requests qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.profiles qref WHERE qref.id=old.owner_id)
 OR EXISTS(SELECT FROM public.review_moderation_events qref WHERE qref.actor_id=old.owner_id)
 OR EXISTS(SELECT FROM public.stripe_trial_claims qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.user_blocks qref WHERE qref.blocked_id=old.owner_id)
 OR EXISTS(SELECT FROM public.user_blocks qref WHERE qref.blocker_id=old.owner_id)
 OR EXISTS(SELECT FROM public.user_preferences qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.user_watchlists qref WHERE qref.user_id=old.owner_id) THEN RETURN;END IF;
 IF (SELECT count(*) FROM auth.identities WHERE user_id=old.owner_id)<>1 OR (SELECT count(*) FROM public.analytics_events WHERE user_id=old.owner_id)<>6 OR EXISTS(SELECT FROM public.analytics_events a JOIN auth.users u ON u.id=a.user_id WHERE a.user_id=old.owner_id AND (position(old.owner_id::text in coalesce(a.path,'')||coalesce(a.metadata::text,''))>0 OR position(lower(u.email) in lower(coalesce(a.path,'')||coalesce(a.metadata::text,'')))>0)) THEN RETURN;END IF;
 SELECT array_agg(a.id ORDER BY a.id),encode(sha256(convert_to(jsonb_agg(to_jsonb(a)-'user_id' ORDER BY a.id)::text,'UTF8')),'hex') INTO ids,digest FROM public.analytics_events a WHERE a.user_id=old.owner_id;
 started:=clock_timestamp();IF g.expires_at<started+interval '5 minutes' THEN RETURN;END IF;
 f:=gen_random_uuid();UPDATE hoopcheck_deletion_private.worker_state w SET fence=f,lease_until=started+interval '5 minutes',failure_code=NULL WHERE w.request_id=old.request_id;
 IF NOT coalesce(public.assert_account_deletion_worker(old.request_id,old.owner_id,f),false) THEN RAISE EXCEPTION 'Exact Step9 held';END IF;
 -- Canonical owner/path absence proof before retiring only an empty metadata job.
 IF (public.read_approved_deletion_storage(old.request_id,old.owner_id,f,'pre_auth_absent',NULL,NULL)->>'absent') IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Exact Story metadata held';END IF;
 DELETE FROM public.hoop_story_video_jobs qjob WHERE qjob.id=job.id AND qjob.owner_id=old.owner_id;GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>1 OR EXISTS(SELECT FROM public.hoop_story_video_jobs qref WHERE qref.owner_id=old.owner_id) OR hoopcheck_deletion_private.step910_story_storage_absent(old.owner_id) IS DISTINCT FROM true OR g.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Exact Story metadata held';END IF;
 UPDATE hoopcheck_deletion_private.isolated_exact_step910_grant SET fence=f,claimed_at=started,story_erased_at=clock_timestamp(),analytics_ids=ids,analytics_sha256=digest WHERE singleton AND claimed_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact Step9 held';END IF;
 RETURN QUERY SELECT old.request_id,old.owner_id,f,p.policy_version,(hoopcheck_deletion_private.step_names())[1:8],g.expires_at,started+interval '5 minutes';
END $f$;
CREATE FUNCTION hoopcheck_deletion_private.mark_isolated_exact_step910_auth(p_grant uuid,p_run text,p_revision text,p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
DECLARE g hoopcheck_deletion_private.isolated_exact_step910_grant%ROWTYPE;old hoopcheck_deletion_private.isolated_exact_step8_grant%ROWTYPE;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN false;END IF;
 SELECT * INTO g FROM hoopcheck_deletion_private.isolated_exact_step910_grant a WHERE a.singleton AND a.grant_id=p_grant AND a.run_id=p_run AND a.revision=p_revision AND a.fence=p_fence FOR UPDATE;
 IF NOT FOUND OR g.claimed_at IS NULL OR g.auth_intent_at IS NOT NULL OR g.expires_at<=clock_timestamp() THEN RETURN false;END IF;
 SELECT a.* INTO old FROM hoopcheck_deletion_private.isolated_exact_step8_grant a JOIN hoopcheck_deletion_private.isolated_residual_profile_grant b ON a.grant_id=b.prior_grant WHERE b.grant_id=g.prior_residual_grant AND a.request_id=p_request AND a.owner_id=p_owner;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false) OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=p_request AND w.next_step=9) OR hoopcheck_deletion_private.step910_catalog_intact() IS DISTINCT FROM true OR hoopcheck_deletion_private.step910_story_storage_absent(p_owner) IS DISTINCT FROM true OR EXISTS(SELECT FROM public.hoop_story_video_jobs WHERE owner_id=p_owner) OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p_owner AND u.banned_until>clock_timestamp()) OR EXISTS(SELECT FROM auth.sessions WHERE user_id=p_owner) OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id=p_owner::text AND NOT revoked)
 OR EXISTS(SELECT FROM auth.mfa_factors qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.mfa_recovery_code_sets qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.oauth_authorizations qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.oauth_consents qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.one_time_tokens qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.scim_users qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.sessions qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.webauthn_challenges qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM auth.webauthn_credentials qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoop_dm_private.report_dispositions qref WHERE qref.reviewed_by=old.owner_id)
 OR EXISTS(SELECT FROM hoop_dm_private.retained_cases qref WHERE qref.reviewed_by=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_billing.apple_owners qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_billing.apple_transactions qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_billing.payment_history qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_billing.purchase_intents qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_billing.trial_claims qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_push_private.devices qref WHERE qref.owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_push_private.preferences qref WHERE qref.owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_drafts qref WHERE qref.owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.owner_pilot_intake qref WHERE qref.owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_security.owner_accounts qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.publications qref WHERE qref.owner_id=old.owner_id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.reviews qref WHERE qref.reviewer_id=old.owner_id)
 OR EXISTS(SELECT FROM private.story_checks qref WHERE qref.viewer_id=old.owner_id)
 OR EXISTS(SELECT FROM private.story_reactions qref WHERE qref.viewer_id=old.owner_id)
 OR EXISTS(SELECT FROM public.admin_roles qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.ambassador_attributions qref WHERE qref.referred_user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.ambassador_grants qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.apple_memberships qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.fan_live_chat_messages qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.follow_relationships qref WHERE qref.follower_id=old.owner_id)
 OR EXISTS(SELECT FROM public.hoop_group_blocks qref WHERE qref.blocked_id=old.owner_id)
 OR EXISTS(SELECT FROM public.hoop_group_blocks qref WHERE qref.blocker_id=old.owner_id)
 OR EXISTS(SELECT FROM public.hoop_group_members qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.hoop_group_moderation_events qref WHERE qref.actor_id=old.owner_id)
 OR EXISTS(SELECT FROM public.hoop_group_posts qref WHERE qref.author_id=old.owner_id)
 OR EXISTS(SELECT FROM public.hoop_group_reports qref WHERE qref.reporter_id=old.owner_id)
 OR EXISTS(SELECT FROM public.moderation_risk_flags qref WHERE qref.reviewer_id=old.owner_id)
 OR EXISTS(SELECT FROM public.notifications qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.player_verification_requests qref WHERE qref.reviewer_id=old.owner_id)
 OR EXISTS(SELECT FROM public.player_verification_requests qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.profiles qref WHERE qref.id=old.owner_id)
 OR EXISTS(SELECT FROM public.review_moderation_events qref WHERE qref.actor_id=old.owner_id)
 OR EXISTS(SELECT FROM public.stripe_trial_claims qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.user_blocks qref WHERE qref.blocked_id=old.owner_id)
 OR EXISTS(SELECT FROM public.user_blocks qref WHERE qref.blocker_id=old.owner_id)
 OR EXISTS(SELECT FROM public.user_preferences qref WHERE qref.user_id=old.owner_id)
 OR EXISTS(SELECT FROM public.user_watchlists qref WHERE qref.user_id=old.owner_id) THEN RETURN false;END IF;
 IF (SELECT count(*) FROM auth.identities WHERE user_id=p_owner)<>1 OR (SELECT array_agg(a.id ORDER BY a.id) FROM public.analytics_events a WHERE a.user_id=p_owner) IS DISTINCT FROM g.analytics_ids OR (SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(a)-'user_id' ORDER BY a.id)::text,'UTF8')),'hex') FROM public.analytics_events a WHERE a.user_id=p_owner) IS DISTINCT FROM g.analytics_sha256 THEN RETURN false;END IF;
 UPDATE hoopcheck_deletion_private.isolated_exact_step910_grant SET auth_intent_at=clock_timestamp() WHERE singleton AND auth_intent_at IS NULL;RETURN FOUND;
END $f$;
CREATE FUNCTION hoopcheck_deletion_private.checkpoint_isolated_exact_step910(p_grant uuid,p_run text,p_revision text,p_request uuid,p_owner uuid,p_fence uuid,p_step text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
DECLARE g hoopcheck_deletion_private.isolated_exact_step910_grant%ROWTYPE; old hoopcheck_deletion_private.isolated_exact_step8_grant%ROWTYPE; step_n integer;receipt text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN false;END IF;
 SELECT * INTO g FROM hoopcheck_deletion_private.isolated_exact_step910_grant a WHERE a.singleton AND a.grant_id=p_grant AND a.run_id=p_run AND a.revision=p_revision AND a.fence=p_fence FOR UPDATE;
 IF NOT FOUND OR g.auth_intent_at IS NULL OR g.expires_at<=clock_timestamp() THEN RETURN false;END IF;
 SELECT a.* INTO old FROM hoopcheck_deletion_private.isolated_exact_step8_grant a JOIN hoopcheck_deletion_private.isolated_residual_profile_grant b ON a.grant_id=b.prior_grant WHERE b.grant_id=g.prior_residual_grant AND a.request_id=p_request AND a.owner_id=p_owner;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false) OR EXISTS(SELECT FROM auth.users u WHERE u.id=p_owner) OR EXISTS(SELECT FROM auth.identities WHERE user_id=p_owner) OR EXISTS(SELECT FROM auth.sessions WHERE user_id=p_owner) OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id=p_owner::text AND NOT revoked)
 OR EXISTS(SELECT FROM public.hoop_story_video_jobs WHERE owner_id=p_owner) OR hoopcheck_deletion_private.step910_story_storage_absent(p_owner) IS DISTINCT FROM true OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.isolated_residual_profile_grant z JOIN hoop_dm_private.erasure_threads t ON true JOIN hoop_dm_private.erasure_messages m ON m.thread_id=t.id JOIN public.profiles survivor ON survivor.id=t.owner_id WHERE z.grant_id=g.prior_residual_grant AND encode(sha256(convert_to(jsonb_build_array(m.id,t.id,t.owner_id,m.body,to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US'))::text,'UTF8')),'hex')=z.peer_sha256) OR (SELECT count(*) FROM public.analytics_events a WHERE a.id=ANY(g.analytics_ids) AND a.user_id IS NULL)<>6 OR (SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(a)-'user_id' ORDER BY a.id)::text,'UTF8')),'hex') FROM public.analytics_events a WHERE a.id=ANY(g.analytics_ids)) IS DISTINCT FROM g.analytics_sha256 THEN RETURN false;END IF;
 IF p_step='delete_auth_identity' AND g.step9_at IS NULL THEN step_n:=9;receipt:='auth_absence_verified';ELSIF p_step='verify_erasure' AND g.step9_at IS NOT NULL AND g.step10_at IS NULL THEN step_n:=10;receipt:='arena_and_approved_account_absence_verified';ELSE RETURN false;END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=p_request AND w.next_step=step_n) THEN RETURN false;END IF;
 -- The protected runner performs the actual complete composer verification.
 -- Independently re-prove the canonical SQL absence gates before checkpoint10.
 IF step_n=10 AND (public.verify_approved_deletion_known_absence(p_request,p_owner,p_fence) IS DISTINCT FROM true
 OR public.verify_approved_deletion_arena_absence(p_request,p_owner,p_fence) IS DISTINCT FROM true
 OR public.verify_approved_deletion_owner_residuals_absent(p_request,p_owner,p_fence,'hoopcheck-deletion-v1-owner-approved') IS DISTINCT FROM true
 OR public.verify_approved_deletion_shared_groups_absent(p_request,p_owner,p_fence,'hoopcheck-deletion-v1-owner-approved') IS DISTINCT FROM true
 OR public.verify_approved_deletion_exports_absent(p_request,p_owner,p_fence,'hoopcheck-deletion-v1-owner-approved') IS DISTINCT FROM true
 OR public.verify_approved_deletion_private_rows_absent(p_request,p_owner,p_fence,'hoopcheck-deletion-v1-owner-approved') IS DISTINCT FROM true
 OR public.verify_approved_deletion_feed_comments_absent(p_request,p_owner,p_fence,'hoopcheck-deletion-v1-owner-approved') IS DISTINCT FROM true
 OR public.verify_approved_deletion_provider_catalog_absent(p_request,p_owner,p_fence,'hoopcheck-deletion-v1-owner-approved') IS DISTINCT FROM true
 OR public.verify_isolated_approved_restricted_remaining_rows_absent(p_request,p_owner,p_fence,'hoopcheck-deletion-v1-owner-approved') IS DISTINCT FROM true
 OR (public.read_approved_deletion_storage(p_request,p_owner,p_fence,'final_absent',NULL,NULL)->>'absent') IS DISTINCT FROM 'true') THEN RETURN false;END IF;
 IF NOT coalesce(public.checkpoint_account_deletion_worker(p_request,p_owner,p_fence,p_step,receipt),false) THEN RAISE EXCEPTION 'Exact checkpoint held';END IF;
 IF g.expires_at<=clock_timestamp() OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=p_request AND w.next_step=step_n+1 AND w.fence=p_fence) THEN RAISE EXCEPTION 'Exact checkpoint held';END IF;
 IF step_n=9 THEN UPDATE hoopcheck_deletion_private.isolated_exact_step910_grant SET step9_at=clock_timestamp() WHERE singleton AND step9_at IS NULL;ELSE UPDATE hoopcheck_deletion_private.isolated_exact_step910_grant SET step10_at=clock_timestamp() WHERE singleton AND step10_at IS NULL;END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact checkpoint held';END IF;
 RETURN true;
END $f$;
CREATE FUNCTION hoopcheck_deletion_private.ready_isolated_exact_step910(p_grant uuid,p_run text,p_revision text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(auth.jwt()->>'role'='service_role' AND auth.jwt()->>'ref'='oibsppyngtbfaitlxlvl' AND auth.jwt()->>'iss'='supabase',false) AND EXISTS(SELECT FROM hoopcheck_deletion_private.isolated_exact_step910_grant a WHERE a.singleton AND a.grant_id=p_grant AND a.run_id=p_run AND a.revision=p_revision AND a.claimed_at IS NULL AND a.expires_at>=clock_timestamp()+interval '5 minutes' AND a.expires_at<=clock_timestamp()+interval '10 minutes')
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.claim_isolated_exact_step910(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.claim_isolated_exact_step910(uuid,text,text) TO service_role;
CREATE FUNCTION public.claim_isolated_exact_step910(p_grant uuid,p_run text,p_revision text) RETURNS TABLE(request_id uuid,owner_id uuid,fence uuid,policy_version text,completed text[],grant_expires_at timestamptz,lease_until timestamptz) LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT * FROM hoopcheck_deletion_private.claim_isolated_exact_step910(p_grant,p_run,p_revision) $f$;
REVOKE ALL ON FUNCTION public.claim_isolated_exact_step910(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_isolated_exact_step910(uuid,text,text) TO service_role;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.ready_isolated_exact_step910(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.ready_isolated_exact_step910(uuid,text,text) TO service_role;
CREATE FUNCTION public.ready_isolated_exact_step910(p_grant uuid,p_run text,p_revision text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT hoopcheck_deletion_private.ready_isolated_exact_step910(p_grant,p_run,p_revision) $f$;
REVOKE ALL ON FUNCTION public.ready_isolated_exact_step910(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ready_isolated_exact_step910(uuid,text,text) TO service_role;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.mark_isolated_exact_step910_auth(uuid,text,text,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.mark_isolated_exact_step910_auth(uuid,text,text,uuid,uuid,uuid) TO service_role;
CREATE FUNCTION public.mark_isolated_exact_step910_auth(p_grant uuid,p_run text,p_revision text,p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT hoopcheck_deletion_private.mark_isolated_exact_step910_auth(p_grant,p_run,p_revision,p_request,p_owner,p_fence) $f$;
REVOKE ALL ON FUNCTION public.mark_isolated_exact_step910_auth(uuid,text,text,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.mark_isolated_exact_step910_auth(uuid,text,text,uuid,uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.checkpoint_isolated_exact_step910(uuid,text,text,uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.checkpoint_isolated_exact_step910(uuid,text,text,uuid,uuid,uuid,text) TO service_role;
CREATE FUNCTION public.checkpoint_isolated_exact_step910(p_grant uuid,p_run text,p_revision text,p_request uuid,p_owner uuid,p_fence uuid,p_step text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT hoopcheck_deletion_private.checkpoint_isolated_exact_step910(p_grant,p_run,p_revision,p_request,p_owner,p_fence,p_step) $f$;
REVOKE ALL ON FUNCTION public.checkpoint_isolated_exact_step910(uuid,text,text,uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.checkpoint_isolated_exact_step910(uuid,text,text,uuid,uuid,uuid,text) TO service_role;
CREATE FUNCTION hoopcheck_deletion_private.guard_isolated_exact_step910_auth_delete() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' SET lock_timeout='4s' AS $f$
DECLARE scope_old hoopcheck_deletion_private.isolated_exact_step8_grant%ROWTYPE; g hoopcheck_deletion_private.isolated_exact_step910_grant%ROWTYPE; identity_pin hoopcheck_deletion_private.isolated_restricted_remaining_permit%ROWTYPE;
BEGIN
 -- Exact R2 only; unrelated Auth deletions do not lock or mutate anything.
 SELECT a.* INTO scope_old FROM hoopcheck_deletion_private.isolated_exact_step8_grant a JOIN hoopcheck_deletion_private.isolated_residual_profile_grant b ON b.prior_grant=a.grant_id WHERE b.singleton AND b.finished_at IS NOT NULL AND a.owner_id=OLD.id;
 IF NOT FOUND THEN RETURN OLD;END IF;
 SELECT * INTO identity_pin FROM hoopcheck_deletion_private.isolated_restricted_remaining_permit p WHERE p.singleton AND p.request_id=scope_old.request_id AND p.owner_id=OLD.id AND p.post_id=scope_old.post_id AND p.erased_at IS NOT NULL FOR SHARE;
 IF NOT FOUND OR OLD.created_at IS DISTINCT FROM identity_pin.owner_created_at OR encode(sha256(convert_to(lower(OLD.email),'UTF8')),'hex') IS DISTINCT FROM identity_pin.owner_email_sha256 OR OLD.email_confirmed_at IS NULL OR OLD.banned_until IS NULL OR OLD.banned_until<=clock_timestamp() THEN RAISE EXCEPTION 'Exact Auth delete identity preimage held';END IF;
 SELECT a.* INTO g FROM hoopcheck_deletion_private.isolated_exact_step910_grant a JOIN hoopcheck_deletion_private.isolated_residual_profile_grant b ON b.grant_id=a.prior_residual_grant WHERE a.singleton AND b.prior_grant=scope_old.grant_id AND b.finished_at IS NOT NULL FOR SHARE OF a;
 IF NOT FOUND OR g.claimed_at IS NULL OR g.auth_intent_at IS NULL OR g.step9_at IS NOT NULL OR g.expires_at<=clock_timestamp() OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=scope_old.request_id AND w.next_step=9 AND w.fence=g.fence AND w.lease_until>clock_timestamp()) OR NOT coalesce(public.assert_account_deletion_worker(scope_old.request_id,OLD.id,g.fence),false) THEN RAISE EXCEPTION 'Exact Auth delete not armed';END IF;
 -- Same provider Auth DELETE transaction: serialize the exact target's
 -- complete reviewed inbound FK census through cascades. NOWAIT means any
 -- competing writer holds the entire Auth deletion, never waits indefinitely.
 LOCK TABLE auth.identities,
 auth.mfa_factors,
 auth.mfa_recovery_code_sets,
 auth.oauth_authorizations,
 auth.oauth_consents,
 auth.one_time_tokens,
 auth.scim_users,
 auth.sessions,
 auth.webauthn_challenges,
 auth.webauthn_credentials,
 hoop_dm_private.report_dispositions,
 hoop_dm_private.retained_cases,
 hoopcheck_billing.apple_owners,
 hoopcheck_billing.apple_transactions,
 hoopcheck_billing.payment_history,
 hoopcheck_billing.purchase_intents,
 hoopcheck_billing.trial_claims,
 hoopcheck_push_private.devices,
 hoopcheck_push_private.preferences,
 hoopcheck_reel_submission_private.direct_drafts,
 hoopcheck_reel_submission_private.owner_pilot_intake,
 hoopcheck_security.owner_accounts,
 hoopcheck_story_inspection.publications,
 hoopcheck_story_inspection.reviews,
 private.story_checks,
 private.story_reactions,
 public.admin_roles,
 public.ambassador_attributions,
 public.ambassador_grants,
 public.analytics_events,
 public.apple_memberships,
 public.fan_live_chat_messages,
 public.follow_relationships,
 public.hoop_group_blocks,
 public.hoop_group_members,
 public.hoop_group_moderation_events,
 public.hoop_group_posts,
 public.hoop_group_reports,
 public.hoop_story_video_jobs,
 public.moderation_risk_flags,
 public.notifications,
 public.player_verification_requests,
 public.profiles,
 public.review_moderation_events,
 public.stripe_trial_claims,
 public.user_blocks,
 public.user_preferences,
 public.user_watchlists IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF hoopcheck_deletion_private.step910_catalog_intact() IS DISTINCT FROM true OR hoopcheck_deletion_private.step910_story_storage_absent(OLD.id) IS DISTINCT FROM true
 OR EXISTS(SELECT FROM public.hoop_story_video_jobs WHERE owner_id=OLD.id)
 OR EXISTS(SELECT FROM auth.sessions WHERE user_id=OLD.id)
 OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id=OLD.id::text AND NOT revoked)
 OR EXISTS(SELECT FROM auth.mfa_factors qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM auth.mfa_recovery_code_sets qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM auth.oauth_authorizations qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM auth.oauth_consents qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM auth.one_time_tokens qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM auth.scim_users qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM auth.sessions qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM auth.webauthn_challenges qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM auth.webauthn_credentials qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM hoop_dm_private.report_dispositions qref WHERE qref.reviewed_by=OLD.id)
 OR EXISTS(SELECT FROM hoop_dm_private.retained_cases qref WHERE qref.reviewed_by=OLD.id)
 OR EXISTS(SELECT FROM hoopcheck_billing.apple_owners qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM hoopcheck_billing.apple_transactions qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM hoopcheck_billing.payment_history qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM hoopcheck_billing.purchase_intents qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM hoopcheck_billing.trial_claims qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM hoopcheck_push_private.devices qref WHERE qref.owner_id=OLD.id)
 OR EXISTS(SELECT FROM hoopcheck_push_private.preferences qref WHERE qref.owner_id=OLD.id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_drafts qref WHERE qref.owner_id=OLD.id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.owner_pilot_intake qref WHERE qref.owner_id=OLD.id)
 OR EXISTS(SELECT FROM hoopcheck_security.owner_accounts qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.publications qref WHERE qref.owner_id=OLD.id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.reviews qref WHERE qref.reviewer_id=OLD.id)
 OR EXISTS(SELECT FROM private.story_checks qref WHERE qref.viewer_id=OLD.id)
 OR EXISTS(SELECT FROM private.story_reactions qref WHERE qref.viewer_id=OLD.id)
 OR EXISTS(SELECT FROM public.admin_roles qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM public.ambassador_attributions qref WHERE qref.referred_user_id=OLD.id)
 OR EXISTS(SELECT FROM public.ambassador_grants qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM public.apple_memberships qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM public.fan_live_chat_messages qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM public.follow_relationships qref WHERE qref.follower_id=OLD.id)
 OR EXISTS(SELECT FROM public.hoop_group_blocks qref WHERE qref.blocked_id=OLD.id)
 OR EXISTS(SELECT FROM public.hoop_group_blocks qref WHERE qref.blocker_id=OLD.id)
 OR EXISTS(SELECT FROM public.hoop_group_members qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM public.hoop_group_moderation_events qref WHERE qref.actor_id=OLD.id)
 OR EXISTS(SELECT FROM public.hoop_group_posts qref WHERE qref.author_id=OLD.id)
 OR EXISTS(SELECT FROM public.hoop_group_reports qref WHERE qref.reporter_id=OLD.id)
 OR EXISTS(SELECT FROM public.moderation_risk_flags qref WHERE qref.reviewer_id=OLD.id)
 OR EXISTS(SELECT FROM public.notifications qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM public.player_verification_requests qref WHERE qref.reviewer_id=OLD.id)
 OR EXISTS(SELECT FROM public.player_verification_requests qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM public.profiles qref WHERE qref.id=OLD.id)
 OR EXISTS(SELECT FROM public.review_moderation_events qref WHERE qref.actor_id=OLD.id)
 OR EXISTS(SELECT FROM public.stripe_trial_claims qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM public.user_blocks qref WHERE qref.blocked_id=OLD.id)
 OR EXISTS(SELECT FROM public.user_blocks qref WHERE qref.blocker_id=OLD.id)
 OR EXISTS(SELECT FROM public.user_preferences qref WHERE qref.user_id=OLD.id)
 OR EXISTS(SELECT FROM public.user_watchlists qref WHERE qref.user_id=OLD.id)
 OR (SELECT count(*) FROM auth.identities WHERE user_id=OLD.id)<>1
 OR (SELECT array_agg(a.id ORDER BY a.id) FROM public.analytics_events a WHERE a.user_id=OLD.id) IS DISTINCT FROM g.analytics_ids
 OR (SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(a)-'user_id' ORDER BY a.id)::text,'UTF8')),'hex') FROM public.analytics_events a WHERE a.user_id=OLD.id) IS DISTINCT FROM g.analytics_sha256
 OR g.expires_at<=clock_timestamp() OR NOT coalesce(public.assert_account_deletion_worker(scope_old.request_id,OLD.id,g.fence),false) THEN RAISE EXCEPTION 'Exact Auth delete writer census held';END IF;
 RETURN OLD;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.guard_isolated_exact_step910_auth_delete() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hoopcheck_isolated_exact_step910_auth_guard BEFORE DELETE ON auth.users FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.guard_isolated_exact_step910_auth_delete();
ROLLBACK;
