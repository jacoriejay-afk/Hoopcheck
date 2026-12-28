-- REVIEW ONLY. Separate prospective one-use V9 fixture provisioning ledger.
-- Not the eight-file dormant qualification package. No permit, public grant,
-- actor, entitlement, post, provider call, or workflow activation at install.
-- No publication-receipt RPC: actual Test metadata says both absent. The
-- genuine canonical ordinary source route must execute once under fixed guard,
-- with exact signed identity/active session and approved manual entitlement.
-- Source arm + unique owner readback; ambiguity never replays.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s'; SET LOCAL search_path='';
DO $entry$ BEGIN
 IF current_user<>'postgres'
 OR to_regnamespace('hoopcheck_v9_provision_private') IS NOT NULL
 OR to_regprocedure('public.v9_provision_exact(uuid,text,text,text,jsonb)') IS NOT NULL
 OR to_regclass('hoopcheck_v9_qualification_private.permits') IS NULL
 THEN RAISE EXCEPTION 'Exact provisioning source preimage held'; END IF;
 IF hoopcheck_v9_qualification_private.notification_history_held() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Historical lane held'; END IF;
END $entry$;
CREATE SCHEMA hoopcheck_v9_provision_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA hoopcheck_v9_provision_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_v9_provision_private.permit(
 id uuid PRIMARY KEY,run_id text UNIQUE NOT NULL CHECK(run_id~'^[1-9][0-9]{0,14}$'),revision text UNIQUE NOT NULL CHECK(revision~'^[0-9a-f]{40}$'),
 project_ref text NOT NULL CHECK(project_ref='oibsppyngtbfaitlxlvl'),issued_at timestamptz NOT NULL DEFAULT statement_timestamp(),expires_at timestamptz NOT NULL,
 source_intent_id uuid UNIQUE NOT NULL,request_id uuid UNIQUE NOT NULL,job_id uuid UNIQUE NOT NULL,
 state text NOT NULL DEFAULT 'prepared' CHECK(state IN ('prepared','reserved','actors','source-armed','source-writing','source-written','provenance-bound','held','sealed')),
 owner_id uuid UNIQUE,owner_session uuid UNIQUE,observer_id uuid UNIQUE,observer_session uuid UNIQUE,post_id uuid UNIQUE,
 -- Independent, exact owner-approved genuine explicitly approved synthetic manual nonpayment Test entitlement pin.
 -- No public write route; never manufacture a provider transaction or admin.
 approved_entitlement_sha text CHECK(approved_entitlement_sha~'^[0-9a-f]{64}$'),
 approved_authorization_sha text CHECK(approved_authorization_sha~'^[0-9a-f]{64}$'),
 approved_subscription_sha text CHECK(approved_subscription_sha~'^[0-9a-f]{64}$'),
 approved_manual_fixture_receipt_sha text CHECK(approved_manual_fixture_receipt_sha~'^[0-9a-f]{64}$'),
 source_armed_at timestamptz,
 source_write_authorized_at timestamptz,
 source_written_at timestamptz,source_post_sha text CHECK(source_post_sha~'^[0-9a-f]{64}$'),
 cleanup_catalog_sha text NOT NULL CHECK(cleanup_catalog_sha~'^[0-9a-f]{64}$'),cleanup_approval_sha text NOT NULL CHECK(cleanup_approval_sha~'^[0-9a-f]{64}$'),cleanup_approved_at timestamptz NOT NULL,
 source_provider_request_sha text CHECK(source_provider_request_sha~'^[0-9a-f]{64}$'),
 source_route_response_sha text CHECK(source_route_response_sha~'^[0-9a-f]{64}$'),
 source_provider_response_sha text CHECK(source_provider_response_sha~'^[0-9a-f]{64}$'),
 CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '15 minutes'),
 CHECK(num_nonnulls(owner_id,owner_session) IN(0,2) AND num_nonnulls(observer_id,observer_session) IN(0,2)),
 CHECK(owner_id IS NULL OR observer_id IS NULL OR owner_id<>observer_id),
 CHECK(owner_session IS NULL OR observer_session IS NULL OR owner_session<>observer_session),
 CHECK(id<>source_intent_id AND id<>request_id AND id<>job_id AND source_intent_id<>request_id AND source_intent_id<>job_id AND request_id<>job_id)
);
-- Exact operator-approved synthetic fixture only, no admin/provider impersonation.
CREATE TABLE hoopcheck_v9_provision_private.manual_entitlement_approval(
 permit_id uuid PRIMARY KEY REFERENCES hoopcheck_v9_provision_private.permit(id),
 owner_id uuid UNIQUE NOT NULL,subscription_id uuid UNIQUE NOT NULL,
 approval_sha text NOT NULL CHECK(approval_sha~'^[0-9a-f]{64}$'),
 label text NOT NULL DEFAULT 'isolated-synthetic-manual-nonpayment' CHECK(label='isolated-synthetic-manual-nonpayment'),
 state text NOT NULL DEFAULT 'prepared' CHECK(state IN('prepared','granted','revoked')),
 granted_at timestamptz,subscription_sha text CHECK(subscription_sha~'^[0-9a-f]{64}$'),entitlement_sha text CHECK(entitlement_sha~'^[0-9a-f]{64}$'),authorization_sha text CHECK(authorization_sha~'^[0-9a-f]{64}$'),grant_receipt_sha text CHECK(grant_receipt_sha~'^[0-9a-f]{64}$'),
 revoke_run text UNIQUE CHECK(revoke_run~'^[1-9][0-9]{0,14}$'),revoke_revision text UNIQUE CHECK(revoke_revision~'^[0-9a-f]{40}$'),revoke_approval_sha text CHECK(revoke_approval_sha~'^[0-9a-f]{64}$'),revoke_expires_at timestamptz,
 revoked_at timestamptz,revoked_subscription_sha text CHECK(revoked_subscription_sha~'^[0-9a-f]{64}$'),revocation_receipt_sha text CHECK(revocation_receipt_sha~'^[0-9a-f]{64}$'),
 CHECK(num_nonnulls(revoke_run,revoke_revision,revoke_approval_sha,revoke_expires_at) IN(0,4)),
 CHECK((state='prepared' AND num_nonnulls(granted_at,subscription_sha,entitlement_sha,authorization_sha,grant_receipt_sha,revoked_at,revoked_subscription_sha,revocation_receipt_sha)=0)
  OR (state='granted' AND num_nonnulls(granted_at,subscription_sha,entitlement_sha,authorization_sha,grant_receipt_sha)=5 AND num_nonnulls(revoked_at,revoked_subscription_sha,revocation_receipt_sha)=0)
  OR (state='revoked' AND num_nonnulls(granted_at,subscription_sha,entitlement_sha,authorization_sha,grant_receipt_sha,revoked_at,revoked_subscription_sha,revocation_receipt_sha)=8))
);
ALTER TABLE hoopcheck_v9_provision_private.manual_entitlement_approval ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_v9_provision_private.manual_entitlement_approval FROM PUBLIC,anon,authenticated,service_role;
CREATE UNIQUE INDEX v9_provision_single_live ON hoopcheck_v9_provision_private.permit((true)) WHERE state<>'sealed';
ALTER TABLE hoopcheck_v9_provision_private.permit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_v9_provision_private.permit FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_v9_provision_private.dark_controls() RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 LOCK TABLE hoopcheck_export_private.policy,hoopcheck_export_private.jobs,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy,hoopcheck_export_private.inline_comment_policy,hoopcheck_export_private.media_policy,hoopcheck_export_private.comment_v9_legacy_media_policy,hoopcheck_comment_attachment_private.policy,hoopcheck_comment_attachment_private.inline_limits,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_export_private.inline_comment_items,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state IN SHARE MODE NOWAIT;
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence IN SHARE MODE NOWAIT;
 RETURN EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held')
 AND hoopcheck_v9_qualification_private.notification_history_held() IS TRUE
 AND hoopcheck_v9_qualification_private.app_review_broker_no_effect() IS TRUE
 AND EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND NOT enabled AND scope_version IS NULL AND download_ttl IS NULL AND max_attempts IS NULL AND retry_delay IS NULL AND request_interval IS NULL AND max_rows IS NULL)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND NOT enabled AND NOT signed_transport_accepted AND NOT client_compatibility_accepted)
 AND EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_policy WHERE singleton AND NOT enabled AND accepted_scope IS NULL AND max_objects IS NULL)
 AND EXISTS(SELECT FROM hoopcheck_export_private.media_policy WHERE singleton AND NOT enabled AND max_objects IS NULL AND max_file_bytes IS NULL)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_legacy_media_policy WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy WHERE singleton AND NOT enabled AND NOT lifecycle_accepted)
 AND EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits WHERE singleton AND NOT accepted AND used_bytes=0)
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 AND hoopcheck_deletion_private.apple_step6_fresh_history_matches() IS TRUE
 AND (SELECT count(*) FROM public.account_deletion_requests WHERE status IN ('pending','processing','failed'))=2
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.status IN ('pending','processing','failed') AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit a WHERE a.request_id=r.id AND a.owner_id=r.user_id) AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit a WHERE a.request_id=r.id AND a.owner_id=r.user_id))
 AND NOT EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'))
 AND NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state IN ('queued','ready'))
 AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal)
 AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
 AND NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.dark_controls() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_v9_provision_private.exact_entitlement(p hoopcheck_v9_provision_private.permit)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
 SELECT p.approved_entitlement_sha IS NOT NULL AND p.approved_authorization_sha IS NOT NULL AND p.approved_subscription_sha IS NOT NULL AND p.approved_manual_fixture_receipt_sha IS NOT NULL
 AND EXISTS(SELECT FROM hoopcheck_v9_provision_private.manual_entitlement_approval a WHERE a.permit_id=p.id AND a.owner_id=p.owner_id AND a.state='granted' AND a.label='isolated-synthetic-manual-nonpayment' AND a.subscription_sha=p.approved_subscription_sha AND a.entitlement_sha=p.approved_entitlement_sha AND a.authorization_sha=p.approved_authorization_sha AND a.grant_receipt_sha=p.approved_manual_fixture_receipt_sha)
 AND (SELECT count(*) FROM public.membership_entitlements e WHERE e.user_id=p.owner_id)=1
 AND (SELECT count(*) FROM public.membership_authorizations a WHERE a.user_id=p.owner_id)=1
 AND (SELECT count(*) FROM public.subscriptions s WHERE s.user_id=p.owner_id)=1
 AND EXISTS(SELECT FROM public.subscriptions s WHERE s.user_id=p.owner_id AND s.plan='pro' AND s.status='active' AND s.access_status='pro' AND s.current_period_end>clock_timestamp() AND s.stripe_subscription_id IS NULL AND s.stripe_customer_id IS NULL AND s.stripe_price_id IS NULL
 AND encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex')=p.approved_subscription_sha)
 AND EXISTS(SELECT FROM public.membership_entitlements e JOIN public.subscriptions s ON s.id=e.id AND s.user_id=e.user_id WHERE e.user_id=p.owner_id AND e.provider='manual' AND e.plan='pro' AND e.status='active' AND e.access_status='pro' AND e.current_period_end>clock_timestamp()
 AND encode(sha256(convert_to(to_jsonb(e)::text,'UTF8')),'hex')=p.approved_entitlement_sha)
 AND EXISTS(SELECT FROM public.membership_authorizations a JOIN public.subscriptions s ON s.id=a.id AND s.user_id=a.user_id WHERE a.user_id=p.owner_id AND a.provider='manual' AND a.plan='pro' AND a.status='active' AND a.access_status='pro' AND a.current_period_end>clock_timestamp()
 AND encode(sha256(convert_to(to_jsonb(a)::text,'UTF8')),'hex')=p.approved_authorization_sha)
 AND NOT EXISTS(SELECT FROM public.admin_roles WHERE user_id IN(p.owner_id,p.observer_id))
 AND NOT EXISTS(SELECT FROM public.membership_sources WHERE user_id=p.observer_id);
$f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.exact_entitlement(hoopcheck_v9_provision_private.permit) FROM PUBLIC,anon,authenticated,service_role;

-- Fixed protected runner only. No caller-supplied SQL, generic profile grant,
-- or post insertion. Before Auth create, reserve atomically burns the permit.
CREATE FUNCTION public.v9_provision_exact(p_id uuid,p_run text,p_revision text,p_action text,p_args jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit; u uuid; sid uuid; slot text; email text; post uuid; sub text; ans jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_args IS NULL OR jsonb_typeof(p_args)<>'object' OR p_action IS NULL OR p_action NOT IN('reserve','actor','ready-source','arm-source','authorize-write','bind-source') THEN RAISE EXCEPTION 'Provisioning held' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT p FROM hoopcheck_v9_provision_private.permit WHERE id=p_id AND run_id=p_run AND revision=p_revision FOR UPDATE NOWAIT;
 IF p.project_ref<>'oibsppyngtbfaitlxlvl' OR p.expires_at<=clock_timestamp() OR p.state IN('held','sealed','provenance-bound') OR hoopcheck_v9_provision_private.dark_controls() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p.id AND run_id=p.run_id AND revision=p.revision)
 OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE state IN ('prepared','reviewing','provider-reviewed','held'))
 THEN RAISE EXCEPTION 'Provisioning held' USING ERRCODE='42501'; END IF;
 ans:=jsonb_build_object('project',p.project_ref,'permit',p.id,'run',p.run_id,'revision',p.revision);
 CASE p_action
 WHEN 'reserve' THEN
  IF p.state<>'prepared' OR p.cleanup_approved_at>clock_timestamp() OR (SELECT count(*) FROM jsonb_object_keys(p_args))<>1 OR p_args->>'expiresAt' IS DISTINCT FROM to_char(p.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') OR p.expires_at>clock_timestamp()+interval '15 minutes'
    OR EXISTS(SELECT FROM auth.users WHERE raw_app_meta_data ? 'hc_v9_fixture_permit' AND raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text)
    OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id)
  THEN RAISE EXCEPTION 'Reserve held'; END IF;
  UPDATE hoopcheck_v9_provision_private.permit SET state='reserved' WHERE id=p.id;
  RETURN ans||jsonb_build_object('state','reserved','expiresAt',p_args->>'expiresAt','sourceIntentId',p.source_intent_id,'requestId',p.request_id,'jobId',p.job_id,'cleanupCatalogSha',p.cleanup_catalog_sha);
 WHEN 'actor' THEN
  IF p.state NOT IN('reserved','actors') OR (SELECT count(*) FROM jsonb_object_keys(p_args))<>3 THEN RAISE EXCEPTION 'Actor held'; END IF;
  slot:=p_args->>'slot';u:=(p_args->>'owner')::uuid;sid:=(p_args->>'session')::uuid;
  IF slot IS NULL OR slot NOT IN('owner','observer') OR u IS NULL OR sid IS NULL OR (slot='owner' AND p.owner_id IS NOT NULL) OR (slot='observer' AND p.observer_id IS NOT NULL) THEN RAISE EXCEPTION 'Actor held'; END IF;
  email:='export-v9-'||CASE WHEN slot='observer' THEN 'observer-' ELSE '' END||p.id::text||'@example.invalid';
  IF NOT EXISTS(SELECT FROM auth.users a JOIN auth.sessions s ON s.user_id=a.id AND s.id=sid WHERE a.id=u AND a.email=email AND a.email_confirmed_at IS NOT NULL AND a.role='authenticated' AND NOT a.is_anonymous AND (a.banned_until IS NULL OR a.banned_until<=clock_timestamp()) AND a.raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text AND a.raw_app_meta_data->>'hc_v9_fixture_slot'=slot AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) AND s.aal::text IN('aal1','aal2'))
  OR EXISTS(SELECT FROM auth.sessions WHERE user_id=u AND id<>sid) OR EXISTS(SELECT FROM public.profiles WHERE id=u) OR EXISTS(SELECT FROM public.admin_roles WHERE user_id=u) OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=u)
  THEN RAISE EXCEPTION 'Actual actor proof held'; END IF;
  INSERT INTO public.profiles(id,display_name,account_type,profile_visibility,is_adult,moderation_status) VALUES(u,'V9-SYNTHETIC-'||upper(slot),'fan','private',true,'normal');
  UPDATE hoopcheck_v9_provision_private.permit SET owner_id=CASE WHEN slot='owner' THEN u ELSE owner_id END,owner_session=CASE WHEN slot='owner' THEN sid ELSE owner_session END,observer_id=CASE WHEN slot='observer' THEN u ELSE observer_id END,observer_session=CASE WHEN slot='observer' THEN sid ELSE observer_session END,state='actors' WHERE id=p.id;
  RETURN ans||jsonb_build_object('state','actor-bound','slot',slot);
 WHEN 'ready-source' THEN
  IF p_args<>'{}'::jsonb OR p.state<>'actors' OR num_nonnulls(p.owner_id,p.owner_session,p.observer_id,p.observer_session)<>4
   OR hoopcheck_comment_attachment_private.live(p.owner_id,p.owner_session) IS DISTINCT FROM true
   OR hoopcheck_comment_attachment_private.live(p.observer_id,p.observer_session) IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'Source readiness held'; END IF;
  RETURN ans||jsonb_build_object('state',CASE WHEN hoopcheck_v9_provision_private.exact_entitlement(p) IS TRUE THEN 'ready' ELSE 'pending' END);
 WHEN 'arm-source' THEN
  IF p_args<>'{}'::jsonb OR p.state<>'actors' OR num_nonnulls(p.owner_id,p.owner_session,p.observer_id,p.observer_session)<>4
   OR hoopcheck_comment_attachment_private.live(p.owner_id,p.owner_session) IS DISTINCT FROM true
   OR hoopcheck_comment_attachment_private.live(p.observer_id,p.observer_session) IS DISTINCT FROM true
   OR hoopcheck_v9_provision_private.exact_entitlement(p) IS DISTINCT FROM true
   OR EXISTS(SELECT FROM public.feed_posts WHERE author_id IN(p.owner_id,p.observer_id))
   OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(p.owner_id,p.observer_id))
  THEN RAISE EXCEPTION 'Source arm held'; END IF;
  UPDATE hoopcheck_v9_provision_private.permit SET state='source-armed',source_armed_at=clock_timestamp() WHERE id=p.id AND source_armed_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source arm replay held'; END IF;
  RETURN ans||jsonb_build_object('state','source-armed','sourceIntentId',p.source_intent_id);
 WHEN 'authorize-write' THEN
  IF p.state<>'source-armed' OR p.source_armed_at IS NULL OR p.source_write_authorized_at IS NOT NULL
  OR (SELECT count(*) FROM jsonb_object_keys(p_args))<>2 OR p_args->>'providerRequestSha' IS DISTINCT FROM '292c2570f780c94d22d805f15d2809622a7ba66cbd9e7b87b7d092722e9c7581' OR coalesce(p_args->>'providerResponseSha','')!~'^[0-9a-f]{64}$'
  OR hoopcheck_v9_provision_private.exact_entitlement(p) IS DISTINCT FROM true
  OR hoopcheck_comment_attachment_private.live(p.owner_id,p.owner_session) IS DISTINCT FROM true
  OR hoopcheck_comment_attachment_private.live(p.observer_id,p.observer_session) IS DISTINCT FROM true
  OR EXISTS(SELECT FROM public.feed_posts WHERE author_id IN(p.owner_id,p.observer_id))
  OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(p.owner_id,p.observer_id))
  THEN RAISE EXCEPTION 'Source write held'; END IF;
  UPDATE hoopcheck_v9_provision_private.permit SET state='source-writing',source_write_authorized_at=clock_timestamp(),source_provider_request_sha=p_args->>'providerRequestSha',source_provider_response_sha=p_args->>'providerResponseSha' WHERE id=p.id AND source_write_authorized_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source write replay held'; END IF;
  RETURN ans||jsonb_build_object('state','source-writing','sourceIntentId',p.source_intent_id);
 WHEN 'bind-source' THEN
  SELECT f.id INTO STRICT post FROM public.feed_posts f WHERE f.id=p.post_id AND f.author_id=p.owner_id AND f.body='Synthetic HoopCheck V9 export source.' AND f.created_at>=p.source_write_authorized_at AND f.created_at<=p.expires_at AND encode(sha256(convert_to(to_jsonb(f)::text,'UTF8')),'hex')=p.source_post_sha FOR UPDATE NOWAIT;
  IF p.state<>'source-written' OR p.source_written_at IS NULL OR (SELECT count(*) FROM jsonb_object_keys(p_args))<>3 OR p.source_armed_at IS NULL OR p.source_write_authorized_at IS NULL OR p.source_provider_request_sha IS DISTINCT FROM p_args->>'providerRequestSha' OR p.source_provider_response_sha IS DISTINCT FROM p_args->>'providerResponseSha' OR post IS NULL OR p_args->>'routeResponseSha' IS DISTINCT FROM 'af0da34c17b64921ff8e70fffbc89b6fa7a9445ef03cf8407b99d913231acb00' OR p_args->>'providerRequestSha' IS DISTINCT FROM '292c2570f780c94d22d805f15d2809622a7ba66cbd9e7b87b7d092722e9c7581' OR coalesce(p_args->>'providerResponseSha','')!~'^[0-9a-f]{64}$'
  OR hoopcheck_v9_provision_private.exact_entitlement(p) IS DISTINCT FROM true
  OR hoopcheck_comment_attachment_private.live(p.owner_id,p.owner_session) IS DISTINCT FROM true
  OR hoopcheck_comment_attachment_private.live(p.observer_id,p.observer_session) IS DISTINCT FROM true
  OR (SELECT count(*) FROM public.feed_posts WHERE author_id IN(p.owner_id,p.observer_id))<>1
  OR NOT EXISTS(SELECT FROM public.feed_posts f WHERE f.id=post AND f.author_id=p.owner_id AND f.body='Synthetic HoopCheck V9 export source.' AND f.post_kind='discussion' AND f.status='approved' AND f.expires_at IS NULL AND f.community_visible IS FALSE AND f.image_url IS NULL AND coalesce(f.image_urls,'[]'::jsonb)='[]'::jsonb AND f.video_url IS NULL AND f.shared_post_id IS NULL)
  OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(p.owner_id,p.observer_id))
  THEN RAISE EXCEPTION 'Canonical source readback held'; END IF;
  sub:=encode(sha256(convert_to(format('[%s,null,%s,"photo",%s]',to_json(post::text)::text,to_json('Synthetic V9 attachment check.'::text)::text,to_json('163fc6e6cb008e7d5288ee45ccc0066bcdaf9857883100eae692992f42889ff5'::text)::text),'UTF8')),'hex');
  INSERT INTO hoopcheck_v9_qualification_private.permits(id,project_ref,run_id,revision,owner_id,session_id,post_id,request_id,job_id,source_sha,text_sha,submission_sha,issued_at,expires_at,observer_id,observer_session_id,expected_posting_activity,cleanup_run_id,cleanup_revision,cleanup_catalog_sha,cleanup_authorized_at)
  VALUES(p.id,p.project_ref,p.run_id,p.revision,p.owner_id,p.owner_session,post,p.request_id,p.job_id,'163fc6e6cb008e7d5288ee45ccc0066bcdaf9857883100eae692992f42889ff5','f2eed2a74e2761e7aec0a3a4996bfa146bfb3150a2d2eae85dd52d13f805745a',sub,p.issued_at,p.expires_at,p.observer_id,p.observer_session,false,p.run_id,p.revision,p.cleanup_catalog_sha,p.cleanup_approved_at);
  UPDATE hoopcheck_v9_provision_private.permit SET state='provenance-bound',post_id=post,source_provider_request_sha=p_args->>'providerRequestSha',source_provider_response_sha=p_args->>'providerResponseSha',source_route_response_sha=p_args->>'routeResponseSha' WHERE id=p.id;
  RETURN ans||jsonb_build_object('state','provenance-bound','postId',post,'requestId',p.request_id,'jobId',p.job_id,'submissionSha',sub);
 END CASE;
 RAISE EXCEPTION 'Provisioning held';
END $f$;
REVOKE ALL ON FUNCTION public.v9_provision_exact(uuid,text,text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
-- No live grant or permit insert. Source route integration and exact cleanup
-- terminal protocol require separate reviewed authorization; unknown outcomes hold.
ROLLBACK;
