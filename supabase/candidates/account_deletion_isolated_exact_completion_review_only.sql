-- REVIEW ONLY: exact isolated R2 completion; no seeded grant, external action or production authority.
BEGIN;SET LOCAL search_path='';SET LOCAL lock_timeout='4s';
CREATE TABLE hoopcheck_deletion_private.isolated_exact_completion_grants(
 mode text PRIMARY KEY CHECK(mode IN('send','finish')),grant_id uuid UNIQUE NOT NULL,prior_step910_grant uuid NOT NULL,
 run_id text UNIQUE NOT NULL CHECK(run_id~'^[1-9][0-9]{0,29}$'),revision text NOT NULL CHECK(revision~'^[a-f0-9]{40}$'),
 sender text NOT NULL CHECK(sender='privacy@hoopcheck.online'),
 recipient_sha256 text CHECK(recipient_sha256~'^[a-f0-9]{64}$'),expires_at timestamptz NOT NULL,
 fence uuid,claimed_at timestamptz,send_intent_at timestamptz,accepted_at timestamptz,finished_at timestamptz,
 witness_provider_id uuid,witness_status text CHECK(witness_status='delivered'),witness_observed_at timestamptz,witness_subject_sha256 text CHECK(witness_subject_sha256~'^[a-f0-9]{64}$'),
 CHECK((claimed_at IS NULL)=(fence IS NULL)),CHECK(claimed_at IS NULL OR claimed_at<expires_at),
 CHECK(send_intent_at IS NULL OR (mode='send' AND claimed_at IS NOT NULL AND send_intent_at>=claimed_at AND send_intent_at<expires_at)),
 CHECK(accepted_at IS NULL OR (send_intent_at IS NOT NULL AND accepted_at>=send_intent_at AND accepted_at<expires_at)),
 CHECK(finished_at IS NULL OR (mode='finish' AND claimed_at IS NOT NULL AND finished_at>=claimed_at AND finished_at<expires_at)),
 CHECK(mode='finish' OR (witness_provider_id IS NULL AND witness_status IS NULL AND witness_observed_at IS NULL AND witness_subject_sha256 IS NULL)),
 CHECK(mode='send' OR (witness_status IS NOT NULL AND witness_observed_at IS NOT NULL AND witness_subject_sha256 IS NOT NULL))
);
ALTER TABLE hoopcheck_deletion_private.isolated_exact_completion_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.isolated_exact_completion_grants FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.exact_completion_scope(p_prior uuid) RETURNS TABLE(request_id uuid,owner_id uuid,policy_version text,recipient_sha256 text,prior_fence uuid,prior_expiry timestamptz) LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT old.request_id,old.owner_id,p.policy_version,p.owner_email_sha256,a.fence,a.expires_at FROM hoopcheck_deletion_private.isolated_exact_step910_grant a JOIN hoopcheck_deletion_private.isolated_residual_profile_grant r ON r.grant_id=a.prior_residual_grant JOIN hoopcheck_deletion_private.isolated_exact_step8_grant old ON old.grant_id=r.prior_grant JOIN hoopcheck_deletion_private.isolated_restricted_remaining_permit p ON p.request_id=old.request_id AND p.owner_id=old.owner_id AND p.post_id=old.post_id WHERE a.grant_id=p_prior AND a.step9_at IS NOT NULL AND a.step10_at IS NOT NULL AND a.story_erased_at IS NOT NULL AND r.finished_at IS NOT NULL AND old.claimed_at IS NOT NULL AND p.erased_at IS NOT NULL
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.exact_completion_scope(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.exact_completion_absence(p_prior uuid) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_deletion_private.exact_completion_scope(p_prior) s JOIN hoopcheck_deletion_private.isolated_exact_step910_grant a ON a.grant_id=p_prior JOIN hoopcheck_deletion_private.isolated_residual_profile_grant r ON r.grant_id=a.prior_residual_grant
 WHERE EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=s.request_id AND f.owner_id=s.owner_id)
 AND NOT EXISTS(SELECT FROM auth.users WHERE id=s.owner_id) AND NOT EXISTS(SELECT FROM auth.identities WHERE user_id=s.owner_id) AND NOT EXISTS(SELECT FROM auth.sessions WHERE user_id=s.owner_id) AND NOT EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id=s.owner_id::text)
 AND NOT EXISTS(SELECT FROM public.profiles WHERE id=s.owner_id) AND NOT EXISTS(SELECT FROM public.feed_posts WHERE author_id=s.owner_id) AND NOT EXISTS(SELECT FROM public.hoop_story_video_jobs WHERE owner_id=s.owner_id)
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.owner_residual_approvals a WHERE a.request_id=s.request_id AND a.policy_version=s.policy_version AND a.owner_residuals_cleared AND a.dependency_review_cleared AND a.related_writes_frozen AND a.legal_hold_cleared)
 AND NOT EXISTS(SELECT FROM public.fan_feed_posts WHERE author_id=s.owner_id) AND NOT EXISTS(SELECT FROM public.hoop_group_posts WHERE author_id=s.owner_id)
 AND NOT EXISTS(SELECT FROM public.player_contact_requests WHERE requester_id=s.owner_id OR player_id=s.owner_id) AND NOT EXISTS(SELECT FROM public.player_contact_messages WHERE sender_id=s.owner_id)
 AND NOT EXISTS(SELECT FROM public.identity_verification_sessions WHERE user_id=s.owner_id) AND NOT EXISTS(SELECT FROM public.native2_highlight_assets WHERE owner_id=s.owner_id) AND NOT EXISTS(SELECT FROM public.native2_verification_video_assets WHERE owner_id=s.owner_id)
 AND NOT EXISTS(SELECT FROM public.fan_live_chat_user_controls WHERE target_user_id=s.owner_id) AND NOT EXISTS(SELECT FROM public.user_blocks WHERE blocker_id=s.owner_id OR blocked_id=s.owner_id)
 AND NOT EXISTS(SELECT FROM public.fan_feed_archives WHERE user_id=s.owner_id) AND NOT EXISTS(SELECT FROM public.fan_live_game_reminders WHERE user_id=s.owner_id) AND NOT EXISTS(SELECT FROM public.user_watchlists WHERE user_id=s.owner_id)
 AND NOT EXISTS(SELECT FROM public.reviews WHERE author_id=s.owner_id) AND NOT EXISTS(SELECT FROM public.womens_team_reviews WHERE author_id=s.owner_id) AND NOT EXISTS(SELECT FROM public.feed_post_comments WHERE author_id=s.owner_id) AND NOT EXISTS(SELECT FROM public.fan_feed_comments WHERE author_id=s.owner_id) AND NOT EXISTS(SELECT FROM public.support_tickets WHERE requester_id=s.owner_id)
 AND NOT EXISTS(SELECT FROM hoop_dm_private.conversations c WHERE s.owner_id IN(c.participant_a_id,c.participant_b_id,c.started_by)) AND NOT EXISTS(SELECT FROM hoop_dm_private.messages WHERE sender_id=s.owner_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.dm_media_cleanup_paths p WHERE p.request_id=s.request_id OR p.owner_id=s.owner_id)
 AND hoopcheck_deletion_private.step910_story_storage_absent(s.owner_id) IS TRUE
 AND (SELECT count(*) FROM public.analytics_events e WHERE e.id=ANY(a.analytics_ids) AND e.user_id IS NULL)=6
 AND (SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(e)-'user_id' ORDER BY e.id)::text,'UTF8')),'hex') FROM public.analytics_events e WHERE e.id=ANY(a.analytics_ids))=a.analytics_sha256
 AND (SELECT count(*) FROM hoop_dm_private.erasure_threads t JOIN hoop_dm_private.erasure_messages m ON m.thread_id=t.id JOIN public.profiles q ON q.id=t.owner_id WHERE encode(sha256(convert_to(jsonb_build_array(m.id,t.id,t.owner_id,m.body,to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US'))::text,'UTF8')),'hex')=r.peer_sha256)=1)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.exact_completion_absence(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.exact_completion_claim_send(p_grant uuid,p_run text,p_revision text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $f$
DECLARE g hoopcheck_deletion_private.isolated_exact_completion_grants%ROWTYPE;s record;d hoopcheck_deletion_private.completion_delivery%ROWTYPE;f uuid;started timestamptz;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN NULL;END IF;
 LOCK TABLE hoopcheck_deletion_private.worker_state IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 SELECT * INTO g FROM hoopcheck_deletion_private.isolated_exact_completion_grants a WHERE a.mode='send' AND a.grant_id=p_grant AND a.run_id=p_run AND a.revision=p_revision FOR UPDATE;
 IF NOT FOUND OR g.claimed_at IS NOT NULL OR g.expires_at>clock_timestamp()+interval '10 minutes' OR g.expires_at<=clock_timestamp() THEN RETURN NULL;END IF;
 SELECT * INTO STRICT s FROM hoopcheck_deletion_private.exact_completion_scope(g.prior_step910_grant);
 IF s.recipient_sha256 IS DISTINCT FROM g.recipient_sha256 OR s.prior_expiry>clock_timestamp() OR to_regprocedure('hoopcheck_deletion_private.guard_isolated_exact_step910_auth_delete()') IS NOT NULL OR EXISTS(SELECT FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND tgname='hoopcheck_isolated_exact_step910_auth_guard') THEN RETURN NULL;END IF;
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp()) OR hoopcheck_deletion_private.exact_completion_absence(g.prior_step910_grant) IS DISTINCT FROM true THEN RETURN NULL;END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.worker_config c WHERE c.singleton AND c.worker_enabled AND c.policy_version=s.policy_version FOR SHARE;IF NOT FOUND THEN RETURN NULL;END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id WHERE w.request_id=s.request_id AND r.user_id=s.owner_id AND r.status='processing' AND w.next_step=11 AND w.fence=s.prior_fence AND w.lease_until<=clock_timestamp() AND w.retry_after<=clock_timestamp() AND w.policy_version=s.policy_version FOR UPDATE OF r,w;
 IF NOT FOUND OR (SELECT array_agg(a.receipt ORDER BY a.step_number) FROM hoopcheck_deletion_private.worker_receipts a WHERE a.request_id=s.request_id) IS DISTINCT FROM ARRAY['approved_full_deletion_scope','completion_contact_captured','full_account_write_freeze_verified','auth_sessions_absent_and_login_blocked','lawful_billing_retention_proof_verified','apple_revocations_verified','approved_storage_and_provider_media_absent','arena_and_approved_relational_erasure_verified','auth_absence_verified','arena_and_approved_account_absence_verified']::text[] THEN RETURN NULL;END IF;
 SELECT * INTO d FROM hoopcheck_deletion_private.completion_delivery a WHERE a.request_id=s.request_id AND a.envelope IS NOT NULL AND a.first_attempt_at IS NULL AND a.provider_id IS NULL AND a.delivered_at IS NULL AND a.scrubbed_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 started:=clock_timestamp();IF g.expires_at<started+interval '5 minutes' THEN RETURN NULL;END IF;f:=gen_random_uuid();UPDATE hoopcheck_deletion_private.worker_state SET fence=f,lease_until=started+interval '5 minutes',failure_code=NULL WHERE request_id=s.request_id;
 IF NOT coalesce(public.assert_account_deletion_worker(s.request_id,s.owner_id,f),false) THEN RAISE EXCEPTION 'Exact completion held';END IF;
 UPDATE hoopcheck_deletion_private.isolated_exact_completion_grants SET fence=f,claimed_at=started WHERE mode='send' AND claimed_at IS NULL;IF NOT FOUND THEN RAISE EXCEPTION 'Exact completion held';END IF;
 RETURN jsonb_build_object('request_id',s.request_id,'owner_id',s.owner_id,'fence',f,'policy_version',s.policy_version,'sender',g.sender,'recipient_sha256',g.recipient_sha256,'envelope',d.envelope,'expires_at',g.expires_at,'lease_until',started+interval '5 minutes');
END $f$;
CREATE FUNCTION hoopcheck_deletion_private.exact_completion_send_transition(p_grant uuid,p_run text,p_revision text,p_fence uuid,p_action text,p_provider uuid DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE g hoopcheck_deletion_private.isolated_exact_completion_grants%ROWTYPE;s record;d record;r jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN false;END IF;
 SELECT * INTO g FROM hoopcheck_deletion_private.isolated_exact_completion_grants a WHERE a.mode='send' AND a.grant_id=p_grant AND a.run_id=p_run AND a.revision=p_revision AND a.fence=p_fence FOR UPDATE;
 IF NOT FOUND OR g.claimed_at IS NULL OR g.expires_at<=clock_timestamp() OR g.accepted_at IS NOT NULL THEN RETURN false;END IF;
 SELECT * INTO STRICT s FROM hoopcheck_deletion_private.exact_completion_scope(g.prior_step910_grant);
 IF NOT coalesce(public.assert_account_deletion_worker(s.request_id,s.owner_id,p_fence),false) OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE request_id=s.request_id AND next_step=11) OR hoopcheck_deletion_private.exact_completion_absence(g.prior_step910_grant) IS DISTINCT FROM true THEN RETURN false;END IF;
 SELECT * INTO d FROM hoopcheck_deletion_private.completion_delivery WHERE request_id=s.request_id FOR UPDATE;
 IF NOT FOUND OR d.envelope IS NULL OR d.delivered_at IS NOT NULL OR d.scrubbed_at IS NOT NULL THEN RETURN false;END IF;
 IF p_action='begin' AND p_provider IS NULL AND g.send_intent_at IS NULL AND d.first_attempt_at IS NULL AND d.provider_id IS NULL THEN
  r:=public.account_deletion_completion_action(s.request_id,s.owner_id,p_fence,'begin',NULL,NULL);IF (r->>'first_attempt_at') IS NULL THEN RAISE EXCEPTION 'Exact send intent held';END IF;
  UPDATE hoopcheck_deletion_private.isolated_exact_completion_grants SET send_intent_at=clock_timestamp() WHERE mode='send' AND send_intent_at IS NULL;RETURN FOUND;
 ELSIF p_action='accepted' AND p_provider IS NOT NULL AND g.send_intent_at IS NOT NULL AND d.first_attempt_at IS NOT NULL AND d.provider_id IS NULL THEN
  r:=public.account_deletion_completion_action(s.request_id,s.owner_id,p_fence,'accepted',NULL,p_provider);IF (r->>'provider_id') IS DISTINCT FROM p_provider::text THEN RAISE EXCEPTION 'Exact acceptance held';END IF;
  UPDATE hoopcheck_deletion_private.isolated_exact_completion_grants SET accepted_at=clock_timestamp() WHERE mode='send' AND accepted_at IS NULL;RETURN FOUND;
 END IF;RETURN false;
END $f$;
CREATE FUNCTION hoopcheck_deletion_private.exact_completion_finish(p_grant uuid,p_run text,p_revision text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $f$
DECLARE g hoopcheck_deletion_private.isolated_exact_completion_grants%ROWTYPE;send hoopcheck_deletion_private.isolated_exact_completion_grants%ROWTYPE;s record;d hoopcheck_deletion_private.completion_delivery%ROWTYPE;f uuid;started timestamptz;n bigint;r jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' THEN RETURN false;END IF;
 LOCK TABLE hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.minimized_completion_receipts IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 SELECT * INTO g FROM hoopcheck_deletion_private.isolated_exact_completion_grants a WHERE a.mode='finish' AND a.grant_id=p_grant AND a.run_id=p_run AND a.revision=p_revision FOR UPDATE;
 IF NOT FOUND OR g.claimed_at IS NOT NULL OR g.expires_at<=clock_timestamp() OR g.expires_at>clock_timestamp()+interval '10 minutes' OR g.witness_status IS DISTINCT FROM 'delivered' OR g.witness_provider_id IS NULL OR g.witness_observed_at IS NULL OR g.witness_observed_at>clock_timestamp() OR g.witness_subject_sha256 IS DISTINCT FROM encode(sha256(convert_to('An update on your HoopCheck account deletion','UTF8')),'hex') THEN RETURN false;END IF;
 SELECT * INTO send FROM hoopcheck_deletion_private.isolated_exact_completion_grants a WHERE a.mode='send' AND a.prior_step910_grant=g.prior_step910_grant AND a.sender=g.sender AND a.recipient_sha256=g.recipient_sha256 AND a.accepted_at IS NOT NULL AND a.expires_at<=clock_timestamp() AND a.accepted_at<=g.witness_observed_at FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 SELECT * INTO STRICT s FROM hoopcheck_deletion_private.exact_completion_scope(g.prior_step910_grant);
 IF s.recipient_sha256 IS DISTINCT FROM g.recipient_sha256 OR hoopcheck_deletion_private.exact_completion_absence(g.prior_step910_grant) IS DISTINCT FROM true OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp()) OR to_regprocedure('hoopcheck_deletion_private.guard_isolated_exact_step910_auth_delete()') IS NOT NULL THEN RETURN false;END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.worker_config c WHERE c.singleton AND c.worker_enabled AND c.policy_version=s.policy_version FOR SHARE;IF NOT FOUND THEN RETURN false;END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests q ON q.id=w.request_id WHERE w.request_id=s.request_id AND q.user_id=s.owner_id AND q.status='processing' AND w.next_step=11 AND w.fence=send.fence AND w.lease_until<=clock_timestamp() AND w.retry_after<=clock_timestamp() AND w.policy_version=s.policy_version FOR UPDATE OF q,w;
 IF NOT FOUND OR (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts WHERE request_id=s.request_id)<>10 THEN RETURN false;END IF;
 SELECT * INTO d FROM hoopcheck_deletion_private.completion_delivery a WHERE a.request_id=s.request_id AND a.envelope IS NOT NULL AND a.first_attempt_at IS NOT NULL AND a.provider_id=g.witness_provider_id AND a.delivered_at IS NULL AND a.scrubbed_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_deletion_private.complete_account_deletion_worker(uuid,uuid,uuid)') AND md5(p.prosrc)='4725af30d08d827727eaa92aecaddd82') OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_deletion_private.completion_delivery_action(uuid,uuid,uuid,text,text,uuid)') AND md5(p.prosrc)='db1a37f840a15b7ec2c72e1bccf3bbbc') OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_deletion_private.write_minimized_completion_receipt(timestamptz,text)') AND md5(p.prosrc)='7b607bbb9a530d1b6d05c66c759cea6b') THEN RETURN false;END IF;
 started:=clock_timestamp();IF g.expires_at<started+interval '5 minutes' THEN RETURN false;END IF;f:=gen_random_uuid();UPDATE hoopcheck_deletion_private.worker_state SET fence=f,lease_until=started+interval '5 minutes',failure_code=NULL WHERE request_id=s.request_id;
 -- Owner-private witness is exact independently observed provider dashboard delivery, not an API GET assertion.
 r:=public.account_deletion_completion_action(s.request_id,s.owner_id,f,'delivered',NULL,g.witness_provider_id);IF (r->>'delivered') IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Exact delivery witness held';END IF;
 IF NOT coalesce(public.checkpoint_account_deletion_worker(s.request_id,s.owner_id,f,'notify_completion','completion_email_delivered'),false) THEN RAISE EXCEPTION 'Exact Step11 held';END IF;
 r:=public.account_deletion_completion_action(s.request_id,s.owner_id,f,'scrub',NULL,NULL);IF (r->>'ok') IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Exact contact scrub held';END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.completion_delivery a WHERE a.request_id=s.request_id AND a.envelope IS NULL AND a.provider_id IS NULL AND a.first_attempt_at IS NULL AND a.delivered_at IS NOT NULL AND a.scrubbed_at>=a.delivered_at) THEN RAISE EXCEPTION 'Exact contact scrub held';END IF;
 IF NOT coalesce(public.checkpoint_account_deletion_worker(s.request_id,s.owner_id,f,'remove_completion_contact','completion_contact_scrubbed'),false) THEN RAISE EXCEPTION 'Exact Step12 held';END IF;
 IF hoopcheck_deletion_private.exact_completion_absence(g.prior_step910_grant) IS DISTINCT FROM true OR g.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Exact final absence held';END IF;
 SELECT count(*) INTO n FROM hoopcheck_deletion_private.minimized_completion_receipts;
 IF NOT coalesce(public.complete_account_deletion_worker(s.request_id,s.owner_id,f),false) THEN RAISE EXCEPTION 'Exact completion held';END IF;
 IF (SELECT count(*) FROM hoopcheck_deletion_private.minimized_completion_receipts)<>n+1 OR NOT EXISTS(SELECT FROM public.account_deletion_requests q JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=q.id WHERE q.id=s.request_id AND q.status='completed' AND q.completed_at IS NOT NULL AND w.next_step=13 AND w.fence IS NULL AND w.lease_until IS NULL) OR (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts WHERE request_id=s.request_id)<>12 OR g.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Exact completion held';END IF;
 UPDATE hoopcheck_deletion_private.isolated_exact_completion_grants SET recipient_sha256=NULL WHERE mode='send' AND grant_id=send.grant_id;
 UPDATE hoopcheck_deletion_private.isolated_exact_completion_grants SET claimed_at=started,fence=f,finished_at=clock_timestamp(),recipient_sha256=NULL,witness_provider_id=NULL WHERE mode='finish' AND claimed_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact completion held';END IF;RETURN true;
END $f$;
CREATE FUNCTION hoopcheck_deletion_private.exact_completion_ready(p_grant uuid,p_run text,p_revision text,p_mode text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(auth.jwt()->>'role'='service_role' AND auth.jwt()->>'ref'='oibsppyngtbfaitlxlvl' AND auth.jwt()->>'iss'='supabase',false) AND EXISTS(SELECT FROM hoopcheck_deletion_private.isolated_exact_completion_grants a WHERE a.mode=p_mode AND a.grant_id=p_grant AND a.run_id=p_run AND a.revision=p_revision AND a.claimed_at IS NULL AND a.expires_at>=clock_timestamp()+interval '5 minutes' AND a.expires_at<=clock_timestamp()+interval '10 minutes')
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.exact_completion_claim_send(uuid,text,text),hoopcheck_deletion_private.exact_completion_send_transition(uuid,text,text,uuid,text,uuid),hoopcheck_deletion_private.exact_completion_finish(uuid,text,text),hoopcheck_deletion_private.exact_completion_ready(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.exact_completion_claim_send(uuid,text,text),hoopcheck_deletion_private.exact_completion_send_transition(uuid,text,text,uuid,text,uuid),hoopcheck_deletion_private.exact_completion_finish(uuid,text,text),hoopcheck_deletion_private.exact_completion_ready(uuid,text,text,text) TO service_role;
CREATE FUNCTION public.exact_completion_claim_send(p_grant uuid,p_run text,p_revision text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT hoopcheck_deletion_private.exact_completion_claim_send(p_grant,p_run,p_revision) $f$;
CREATE FUNCTION public.exact_completion_send_transition(p_grant uuid,p_run text,p_revision text,p_fence uuid,p_action text,p_provider uuid DEFAULT NULL) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT hoopcheck_deletion_private.exact_completion_send_transition(p_grant,p_run,p_revision,p_fence,p_action,p_provider) $f$;
CREATE FUNCTION public.exact_completion_finish(p_grant uuid,p_run text,p_revision text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT hoopcheck_deletion_private.exact_completion_finish(p_grant,p_run,p_revision) $f$;
CREATE FUNCTION public.exact_completion_ready(p_grant uuid,p_run text,p_revision text,p_mode text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT hoopcheck_deletion_private.exact_completion_ready(p_grant,p_run,p_revision,p_mode) $f$;
REVOKE ALL ON FUNCTION public.exact_completion_claim_send(uuid,text,text),public.exact_completion_send_transition(uuid,text,text,uuid,text,uuid),public.exact_completion_finish(uuid,text,text),public.exact_completion_ready(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.exact_completion_claim_send(uuid,text,text),public.exact_completion_send_transition(uuid,text,text,uuid,text,uuid),public.exact_completion_finish(uuid,text,text),public.exact_completion_ready(uuid,text,text,text) TO service_role;
ROLLBACK;
