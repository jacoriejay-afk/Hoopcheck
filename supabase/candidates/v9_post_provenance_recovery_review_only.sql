-- REVIEW ONLY; requires exact independently reviewed V3 dormant + scoped runner pack.
-- No grant, permit insert, existing subject mutation, provider, or scheduler release at install.
BEGIN;
SET LOCAL lock_timeout='4s';SET LOCAL statement_timeout='20s';SET LOCAL search_path='';
CREATE TABLE hoopcheck_v9_provision_private.provenance_recovery(
 permit_id uuid PRIMARY KEY REFERENCES hoopcheck_v9_provision_private.permit(id),
 original_run text NOT NULL CHECK(original_run~'^[1-9][0-9]{0,14}$'),revision text NOT NULL CHECK(revision~'^[0-9a-f]{40}$'),
 recovery_run text UNIQUE NOT NULL CHECK(recovery_run~'^[1-9][0-9]{0,14}$' AND recovery_run<>original_run),expires_at timestamptz NOT NULL,
 approval_sha text NOT NULL CHECK(approval_sha~'^[0-9a-f]{64}$'),catalog_sha text NOT NULL CHECK(catalog_sha~'^[0-9a-f]{64}$'),job_catalog_sha text NOT NULL CHECK(job_catalog_sha~'^[0-9a-f]{64}$'),
 expected_state text NOT NULL CHECK(expected_state IN('prepared','reviewing','provider-reviewed','held','sealed')),expected_provision_state text NOT NULL CHECK(expected_provision_state IN('provenance-bound','sealed')),expected_job_state text NOT NULL CHECK(expected_job_state IN('absent','queued','ready','failed','cancelled','expired')),expected_job_sha text CHECK(expected_job_sha~'^[0-9a-f]{64}$'),expected_source_present boolean NOT NULL,expected_source_receipt_sha text CHECK(expected_source_receipt_sha~'^[0-9a-f]{64}$'),qualification_sha text NOT NULL CHECK(qualification_sha~'^[0-9a-f]{64}$'),provision_sha text NOT NULL CHECK(provision_sha~'^[0-9a-f]{64}$'),
 claimed_at timestamptz,prior_state text CHECK(prior_state IN('prepared','reviewing','provider-reviewed','held','sealed')),
 cleanup_session uuid,job_disposition text CHECK(job_disposition IN('absent','cancelled','expired','failed')),job_original_sha text,job_terminal_sha text,
 lockdown_authorized_at timestamptz,lockdown_proven_at timestamptz,
 seal_run text UNIQUE CHECK(seal_run~'^[1-9][0-9]{0,14}$' AND seal_run<>original_run AND seal_run<>recovery_run),seal_expires_at timestamptz,seal_approval_sha text CHECK(seal_approval_sha~'^[0-9a-f]{64}$'),
 terminal_sha text CHECK(terminal_sha~'^[0-9a-f]{64}$'),sealed_at timestamptz,
 CHECK((expected_job_state='absent')=(expected_job_sha IS NULL)),CHECK(expected_source_present=(expected_source_receipt_sha IS NULL)),CHECK(num_nonnulls(seal_run,seal_expires_at,seal_approval_sha) IN(0,3)),CHECK(num_nonnulls(terminal_sha,sealed_at) IN(0,2)),
 CHECK(job_original_sha IS NULL OR job_original_sha~'^[0-9a-f]{64}$'),CHECK(job_terminal_sha IS NULL OR job_terminal_sha~'^[0-9a-f]{64}$')
);
ALTER TABLE hoopcheck_v9_provision_private.provenance_recovery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_v9_provision_private.provenance_recovery FROM PUBLIC,anon,authenticated,service_role;
-- Every relation affected by the canonical job update/record deletion and
-- journal retirement, including possible dependent sidecars. The exact live
-- digest must be independently read and reviewed before an approval row is
-- inserted. Missing or unexpected relations/trigger/ACL graph fail closed.
CREATE FUNCTION hoopcheck_v9_provision_private.retirement_catalog_sha() RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO pg_catalog,public AS $f$
 WITH RECURSIVE seed(oid) AS (SELECT to_regclass(x)::oid FROM unnest(ARRAY['hoopcheck_export_private.jobs','hoopcheck_export_private.records','hoopcheck_export_private.events','hoopcheck_export_private.inline_comment_items','hoopcheck_export_private.media_inventory','hoopcheck_export_private.media_items','hoopcheck_comment_attachment_private.journal','hoopcheck_comment_attachment_private.inline_media','hoopcheck_comment_attachment_private.privacy_teardown']) x),
 rels(oid) AS (SELECT oid FROM seed WHERE oid IS NOT NULL UNION SELECT c.conrelid FROM pg_constraint c JOIN rels r ON c.confrelid=r.oid WHERE c.contype='f'),
 graph AS (SELECT jsonb_build_array('relation',c.oid::regclass::text,c.relowner::regrole::text,c.relrowsecurity,c.relforcerowsecurity,c.relacl::text) v FROM pg_class c JOIN rels r ON c.oid=r.oid
 UNION ALL SELECT jsonb_build_array('constraint',c.conrelid::regclass::text,c.conname,pg_get_constraintdef(c.oid,true)) FROM pg_constraint c WHERE c.conrelid IN(SELECT oid FROM rels) OR c.confrelid IN(SELECT oid FROM rels)
 UNION ALL SELECT jsonb_build_array('trigger',t.tgrelid::regclass::text,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid,true),md5(p.prosrc),pg_get_functiondef(p.oid)) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE NOT t.tgisinternal AND t.tgrelid IN(SELECT oid FROM rels)
 UNION ALL SELECT jsonb_build_array('column',a.attrelid::regclass::text,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attacl::text) FROM pg_attribute a WHERE a.attrelid IN(SELECT oid FROM rels) AND a.attnum>0 AND NOT a.attisdropped
 UNION ALL SELECT jsonb_build_array('policy',p.polrelid::regclass::text,p.polname,p.polpermissive,p.polcmd,p.polroles::text,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid)) FROM pg_policy p WHERE p.polrelid IN(SELECT oid FROM rels))
 SELECT CASE WHEN (SELECT count(*) FROM seed WHERE oid IS NOT NULL)=9 AND NOT EXISTS(SELECT FROM rels WHERE oid NOT IN(SELECT oid FROM seed))
 AND EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.expire_job(uuid)') AND md5(prosrc)='b324027f6ebc57451ac1f9e092adc761' AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'])
 AND EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.scrub_inline_comment_job()') AND md5(prosrc)='6777444e77bb66595d6be908183bb357' AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""'])
 AND EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_comment_attachment_private.prune_expired_inline_receipts()') AND md5(prosrc)='0d7e0a6f8bb283a3ce09038d6dd6803c' AND proowner='postgres'::regrole AND NOT prosecdef AND proconfig=ARRAY['search_path=""'])
 AND EXISTS(SELECT FROM pg_trigger WHERE tgrelid=to_regclass('hoopcheck_export_private.jobs') AND tgname='scrub_inline_comment_job' AND tgenabled='O' AND tgfoid=to_regprocedure('hoopcheck_export_private.scrub_inline_comment_job()'))
 THEN encode(sha256(convert_to((SELECT jsonb_agg(v ORDER BY v::text)::text FROM graph),'UTF8')),'hex') END;
$f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.retirement_catalog_sha() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_v9_provision_private.preserved_qualification_sha(v hoopcheck_v9_qualification_private.permits) RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
 SELECT encode(sha256(convert_to((to_jsonb(v)-'state')::text,'UTF8')),'hex');
$f$;
CREATE FUNCTION hoopcheck_v9_provision_private.preserved_provision_sha(p hoopcheck_v9_provision_private.permit) RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
 SELECT encode(sha256(convert_to((to_jsonb(p)-'state')::text,'UTF8')),'hex');
$f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.preserved_qualification_sha(hoopcheck_v9_qualification_private.permits),hoopcheck_v9_provision_private.preserved_provision_sha(hoopcheck_v9_provision_private.permit) FROM PUBLIC,anon,authenticated,service_role;
-- No mutable proof state or wider recovery selectors. This checks the exact
-- older ledger and actual Test dark fence independent of caller session.
CREATE FUNCTION hoopcheck_v9_provision_private.provenance_recovery_controls(p hoopcheck_v9_provision_private.permit,v hoopcheck_v9_qualification_private.permits,r hoopcheck_v9_provision_private.provenance_recovery)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
DECLARE q hoopcheck_v9_qualification_private.permits:=v;
BEGIN
 IF p.id IS NULL OR v.id IS DISTINCT FROM p.id OR r.permit_id IS DISTINCT FROM p.id OR p.project_ref IS DISTINCT FROM 'oibsppyngtbfaitlxlvl' OR v.project_ref IS DISTINCT FROM p.project_ref OR p.state NOT IN('provenance-bound','sealed')
 OR p.run_id IS DISTINCT FROM r.original_run OR v.run_id IS DISTINCT FROM p.run_id OR p.revision IS DISTINCT FROM r.revision OR v.revision IS DISTINCT FROM p.revision
 OR v.owner_id IS DISTINCT FROM p.owner_id OR v.session_id IS DISTINCT FROM p.owner_session OR v.observer_id IS DISTINCT FROM p.observer_id OR v.observer_session_id IS DISTINCT FROM p.observer_session OR v.post_id IS DISTINCT FROM p.post_id OR v.request_id IS DISTINCT FROM p.request_id OR v.job_id IS DISTINCT FROM p.job_id
 OR v.cleanup_catalog_sha IS DISTINCT FROM r.catalog_sha OR p.cleanup_catalog_sha IS DISTINCT FROM r.catalog_sha OR v.cleanup_run_id IS DISTINCT FROM p.run_id OR v.cleanup_revision IS DISTINCT FROM p.revision OR p.owner_id IS NULL OR p.observer_id IS NULL OR p.owner_id=p.observer_id
 OR r.qualification_sha IS DISTINCT FROM hoopcheck_v9_provision_private.preserved_qualification_sha(v) OR r.provision_sha IS DISTINCT FROM hoopcheck_v9_provision_private.preserved_provision_sha(p)
 OR v.expected_posting_activity IS DISTINCT FROM false OR p.expires_at>clock_timestamp() OR v.expires_at IS DISTINCT FROM p.expires_at THEN RETURN false; END IF;
 -- Local copy only allows the already-reviewed cleanup_controls to inspect
 -- the same old held/sealed subject, never restores its product authority.
 q.state:='held';
 IF hoopcheck_v9_qualification_private.cleanup_controls(q) IS DISTINCT FROM true OR hoopcheck_v9_qualification_private.app_review_broker_no_effect() IS DISTINCT FROM true THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_export_private.jobs,hoopcheck_export_private.records,hoopcheck_export_private.events,hoopcheck_export_private.inline_comment_items,hoopcheck_export_private.media_inventory,hoopcheck_export_private.media_items,hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_comment_attachment_private.privacy_teardown IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 LOCK TABLE auth.users,auth.sessions,auth.refresh_tokens,auth.mfa_factors,public.feed_posts,public.feed_post_comments,public.feed_posting_activity,public.profiles,public.admin_roles,public.notifications,public.user_blocks,public.subscriptions,public.apple_memberships,public.play_memberships,hoop_dm_private.conversations,hoop_dm_private.messages,hoopcheck_v9_provision_private.manual_entitlement_approval,hoopcheck_v9_provision_private.source_cleanup_receipt IN SHARE MODE NOWAIT;
 -- All original provider/qualification entrypoints have been retired; only
 -- the reviewed new recovery RPCs and scoped signed source remover may be
 -- temporarily executable. Existing ordinary product ACLs are unchanged.
 IF EXISTS(SELECT FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace WHERE ((n.nspname='public' AND (f.proname LIKE 'v9_qualification_%' OR f.proname IN('v9_provision_exact','v9_provision_write_source_exact','v9_provision_recovery_exact','v9_provision_bind_cleanup_owner'))) OR n.nspname IN('hoopcheck_v9_provision_private','hoopcheck_v9_qualification_private')) AND (has_function_privilege('anon',f.oid,'EXECUTE') OR has_function_privilege('authenticated',f.oid,'EXECUTE') OR has_function_privilege('service_role',f.oid,'EXECUTE'))) THEN RETURN false; END IF;
 IF hoopcheck_v9_provision_private.retirement_catalog_sha() IS DISTINCT FROM r.job_catalog_sha OR hoopcheck_v9_provision_private.source_cleanup_graph_ok() IS DISTINCT FROM true
 OR jsonb_array_length(hoopcheck_v9_provision_private.recovery_actors(p))<>2
 OR EXISTS(SELECT FROM auth.users u WHERE u.email IN('export-v9-'||p.id::text||'@example.invalid','export-v9-observer-'||p.id::text||'@example.invalid') AND u.id NOT IN(p.owner_id,p.observer_id))
 OR NOT EXISTS(SELECT FROM auth.users WHERE id=p.owner_id AND email='export-v9-'||p.id::text||'@example.invalid' AND raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text AND raw_app_meta_data->>'hc_v9_fixture_slot'='owner' AND email_confirmed_at IS NOT NULL)
 OR NOT EXISTS(SELECT FROM auth.users WHERE id=p.observer_id AND email='export-v9-observer-'||p.id::text||'@example.invalid' AND raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text AND raw_app_meta_data->>'hc_v9_fixture_slot'='observer' AND email_confirmed_at IS NOT NULL)
 OR EXISTS(SELECT FROM public.admin_roles WHERE user_id IN(p.owner_id,p.observer_id)) OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(p.owner_id,p.observer_id))
 OR EXISTS(SELECT FROM public.feed_posts WHERE author_id IN(p.owner_id,p.observer_id) AND (id IS DISTINCT FROM p.post_id OR author_id IS DISTINCT FROM p.owner_id))
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE author_id IN(p.owner_id,p.observer_id) AND (id IS DISTINCT FROM v.comment_id OR author_id IS DISTINCT FROM p.owner_id OR post_id IS DISTINCT FROM p.post_id))
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE owner_id IN(p.owner_id,p.observer_id) AND (id IS DISTINCT FROM p.job_id OR owner_id IS DISTINCT FROM p.owner_id))
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id AND (owner_id IS DISTINCT FROM p.owner_id OR scope_version IS DISTINCT FROM 'owned-records-v9-comment-media'))
 OR EXISTS(SELECT FROM hoopcheck_export_private.media_inventory WHERE job_id=p.job_id) OR EXISTS(SELECT FROM hoopcheck_export_private.media_items WHERE job_id=p.job_id)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.privacy_teardown WHERE admission_id=v.admission_id)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal j WHERE j.admission_id IS DISTINCT FROM v.admission_id OR j.object_id IS DISTINCT FROM v.object_id OR j.owner IS DISTINCT FROM p.owner_id OR j.session_id IS DISTINCT FROM v.session_id OR j.request_id IS DISTINCT FROM v.request_id OR j.post_id IS DISTINCT FROM v.post_id OR j.parent_id IS NOT NULL OR j.submitted_sha IS DISTINCT FROM v.submission_sha OR NOT j.inline_transport OR j.storage_version IS NOT NULL OR j.storage_fence IS NOT NULL OR j.cleanup_lease IS NOT NULL OR j.cleanup_proof IS NOT NULL OR j.stage NOT IN('admitted','claimed','committed') OR (j.stage='admitted' AND (v.phase<>'admitted' OR num_nonnulls(j.canonical_sha,j.media_type,j.review_proof,j.comment_id,j.reviewed_text_sha)<>0)) OR (j.stage='claimed' AND (v.phase<>'claimed' OR j.canonical_sha IS DISTINCT FROM v.canonical_sha OR j.media_type IS DISTINCT FROM 'image/jpeg' OR j.review_proof IS DISTINCT FROM v.id OR j.comment_id IS NOT NULL OR (j.reviewed_text_sha IS NOT NULL AND j.reviewed_text_sha IS DISTINCT FROM v.text_sha))) OR (j.stage='committed' AND (v.phase NOT IN('published','queued','ready') OR j.canonical_sha IS DISTINCT FROM v.canonical_sha OR j.media_type IS DISTINCT FROM 'image/jpeg' OR j.review_proof IS DISTINCT FROM v.id OR j.comment_id IS DISTINCT FROM v.comment_id OR j.reviewed_text_sha IS DISTINCT FROM v.text_sha)))
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media m WHERE m.admission_id IS DISTINCT FROM v.admission_id OR m.owner IS DISTINCT FROM p.owner_id OR m.post_id IS DISTINCT FROM p.post_id OR m.comment_id IS DISTINCT FROM v.comment_id OR m.parent_id IS NOT NULL OR m.media_type IS DISTINCT FROM 'image/jpeg' OR m.canonical_sha IS DISTINCT FROM v.canonical_sha OR octet_length(m.media) IS DISTINCT FROM v.media_bytes OR encode(sha256(m.media),'hex') IS DISTINCT FROM v.canonical_sha)
 OR (SELECT count(*) FROM hoopcheck_comment_attachment_private.journal)>1 OR (SELECT count(*) FROM hoopcheck_comment_attachment_private.inline_media)>1
 THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM public.feed_posts WHERE id=p.post_id) THEN
  IF NOT EXISTS(SELECT FROM public.feed_posts f WHERE f.id=p.post_id AND f.author_id=p.owner_id AND encode(sha256(convert_to(to_jsonb(f)::text,'UTF8')),'hex')=p.source_post_sha)
  OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.source_cleanup_receipt WHERE permit_id=p.id)
  OR (v.phase<>'provenance' AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal WHERE admission_id=v.admission_id))
  OR (v.phase IN('published','queued','ready') AND (NOT EXISTS(SELECT FROM public.feed_post_comments c WHERE c.id=v.comment_id AND c.author_id=p.owner_id AND c.post_id=p.post_id AND c.parent_id IS NULL AND encode(sha256(convert_to(c.body,'UTF8')),'hex')=v.text_sha) OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media WHERE admission_id=v.admission_id)))
  THEN RETURN false; END IF;
 ELSE
  IF NOT EXISTS(SELECT FROM hoopcheck_v9_provision_private.source_cleanup_receipt s WHERE s.permit_id=p.id AND s.owner_id=p.owner_id AND s.post_id=p.post_id AND s.post_sha=p.source_post_sha AND s.catalog_sha=r.catalog_sha AND s.cleanup_revision=p.revision AND s.cleanup_run IN(p.run_id,r.recovery_run)) OR EXISTS(SELECT FROM public.feed_post_comments WHERE id=v.comment_id OR post_id=p.post_id) OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media) THEN RETURN false; END IF;
 END IF;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.provenance_recovery_controls(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_v9_provision_private.provenance_job_terminal(v hoopcheck_v9_qualification_private.permits,r hoopcheck_v9_provision_private.provenance_recovery) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
 SELECT r.job_disposition IS NOT NULL AND NOT EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=v.job_id) AND NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id=v.job_id)
 AND CASE WHEN r.job_disposition='absent' THEN v.phase IN('provenance','admitted','claimed','published') AND r.job_original_sha IS NULL AND r.job_terminal_sha IS NULL AND NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=v.job_id) AND NOT EXISTS(SELECT FROM hoopcheck_export_private.events WHERE job_id=v.job_id)
 ELSE r.job_original_sha IS NOT NULL AND EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.id=v.job_id AND j.owner_id=v.owner_id AND j.scope_version='owned-records-v9-comment-media' AND j.state=r.job_disposition AND j.row_count=0 AND r.job_terminal_sha=encode(sha256(convert_to(to_jsonb(j)::text,'UTF8')),'hex')) AND (SELECT count(*) FROM hoopcheck_export_private.events WHERE job_id=v.job_id AND event='queued')=1 AND (SELECT count(*) FROM hoopcheck_export_private.events WHERE job_id=v.job_id AND event=r.job_disposition)=1 AND (r.job_disposition<>'failed' OR NOT EXISTS(SELECT FROM hoopcheck_export_private.events WHERE job_id=v.job_id AND event IN('ready','cancelled','expired'))) END;
$f$;
CREATE FUNCTION hoopcheck_v9_provision_private.provenance_source_terminal(p hoopcheck_v9_provision_private.permit,v hoopcheck_v9_qualification_private.permits,r hoopcheck_v9_provision_private.provenance_recovery) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_v9_provision_private.source_cleanup_receipt s WHERE s.permit_id=p.id AND s.owner_id=p.owner_id AND s.post_id=p.post_id AND s.post_sha=p.source_post_sha AND s.cleanup_run IN(p.run_id,r.recovery_run) AND s.cleanup_revision=p.revision AND s.catalog_sha=r.catalog_sha AND CASE WHEN v.phase IN('published','queued','ready') THEN s.comment_id=v.comment_id AND s.comment_sha IS NOT NULL AND s.attachment_id=v.object_id AND s.attachment_sha=v.canonical_sha AND s.removed_media_bytes=v.media_bytes ELSE num_nonnulls(s.comment_id,s.comment_sha,s.attachment_id,s.attachment_sha)=0 AND s.removed_media_bytes=0 END)
 AND NOT EXISTS(SELECT FROM public.feed_posts WHERE id=p.post_id OR author_id IN(p.owner_id,p.observer_id)) AND NOT EXISTS(SELECT FROM public.feed_post_comments WHERE id=v.comment_id OR post_id=p.post_id OR author_id IN(p.owner_id,p.observer_id)) AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media) AND EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits WHERE singleton AND NOT accepted AND used_bytes=0);
$f$;
CREATE FUNCTION hoopcheck_v9_provision_private.provenance_actors_terminal(p hoopcheck_v9_provision_private.permit) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
 SELECT jsonb_array_length(hoopcheck_v9_provision_private.recovery_actors(p))=2 AND (SELECT count(*) FROM auth.users u WHERE u.id IN(p.owner_id,p.observer_id) AND u.banned_until>clock_timestamp() AND u.email_confirmed_at IS NOT NULL AND u.raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text)=2
 AND NOT EXISTS(SELECT FROM auth.sessions WHERE user_id IN(p.owner_id,p.observer_id)) AND NOT EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id::text IN(p.owner_id::text,p.observer_id::text))
 AND NOT EXISTS(SELECT FROM auth.mfa_factors WHERE user_id IN(p.owner_id,p.observer_id)) AND NOT EXISTS(SELECT FROM public.admin_roles WHERE user_id IN(p.owner_id,p.observer_id))
 AND (SELECT count(*) FROM public.profiles WHERE id IN(p.owner_id,p.observer_id) AND profile_visibility='private' AND account_type='fan' AND is_adult AND moderation_status='normal')=2
 AND NOT EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(p.owner_id,p.observer_id)) AND NOT EXISTS(SELECT FROM public.notifications WHERE user_id IN(p.owner_id,p.observer_id))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.conversations WHERE p.owner_id IN(participant_a_id,participant_b_id,started_by) OR p.observer_id IN(participant_a_id,participant_b_id,started_by))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.messages WHERE sender_id IN(p.owner_id,p.observer_id)) AND NOT EXISTS(SELECT FROM public.user_blocks WHERE blocker_id IN(p.owner_id,p.observer_id) OR blocked_id IN(p.owner_id,p.observer_id));
$f$;
CREATE FUNCTION hoopcheck_v9_provision_private.provenance_manual_revoked(p hoopcheck_v9_provision_private.permit) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
 SELECT hoopcheck_v9_provision_private.manual_catalog_ok() IS TRUE AND EXISTS(SELECT FROM hoopcheck_v9_provision_private.manual_entitlement_approval a JOIN public.subscriptions s ON s.id=a.subscription_id AND s.user_id=a.owner_id WHERE a.permit_id=p.id AND a.owner_id=p.owner_id AND a.state='revoked' AND a.label='isolated-synthetic-manual-nonpayment' AND a.grant_receipt_sha=p.approved_manual_fixture_receipt_sha AND a.subscription_sha=p.approved_subscription_sha AND a.entitlement_sha=p.approved_entitlement_sha AND a.authorization_sha=p.approved_authorization_sha AND a.granted_at>=p.issued_at AND a.granted_at<=p.expires_at AND a.revoke_run IS NOT NULL AND a.revoke_run<>p.run_id AND a.revoke_revision=p.revision AND a.revoked_at>=a.granted_at AND a.revoked_at<=a.revoke_expires_at AND a.revoke_approval_sha IS NOT NULL AND a.revocation_receipt_sha IS NOT NULL AND a.revoked_subscription_sha=encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex') AND s.plan IS NULL AND s.status='inactive' AND s.access_status='free' AND s.current_period_end IS NULL AND NOT s.cancel_at_period_end AND s.billing_interval='month' AND s.updated_at=a.revoked_at AND s.created_at<=a.granted_at
 AND a.grant_receipt_sha=encode(sha256(convert_to(jsonb_build_array(a.label,a.approval_sha,p.id,p.run_id,p.revision,p.owner_id,a.subscription_id,a.granted_at,p.expires_at,a.subscription_sha,a.entitlement_sha,a.authorization_sha)::text,'UTF8')),'hex')
 AND a.revocation_receipt_sha=encode(sha256(convert_to(jsonb_build_array(a.label,a.revoke_approval_sha,a.grant_receipt_sha,p.id,a.revoke_run,a.revoke_revision,p.owner_id,a.subscription_id,a.revoked_at,a.revoked_subscription_sha)::text,'UTF8')),'hex') AND s.stripe_customer_id IS NULL AND s.stripe_subscription_id IS NULL AND s.stripe_price_id IS NULL)
 AND (SELECT count(*) FROM public.subscriptions WHERE user_id=p.owner_id)=1 AND NOT EXISTS(SELECT FROM public.subscriptions WHERE user_id=p.observer_id)
 AND NOT EXISTS(SELECT FROM public.membership_entitlements WHERE user_id IN(p.owner_id,p.observer_id) AND plan IN('pro','premium') AND status IN('active','trialing'))
 AND NOT EXISTS(SELECT FROM public.membership_authorizations WHERE user_id IN(p.owner_id,p.observer_id) AND plan IN('pro','premium') AND status IN('active','trialing'))
 AND NOT EXISTS(SELECT FROM public.apple_memberships WHERE user_id IN(p.owner_id,p.observer_id)) AND NOT EXISTS(SELECT FROM public.play_memberships WHERE user_id IN(p.owner_id,p.observer_id));
$f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.provenance_job_terminal(hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery),hoopcheck_v9_provision_private.provenance_source_terminal(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery),hoopcheck_v9_provision_private.provenance_actors_terminal(hoopcheck_v9_provision_private.permit),hoopcheck_v9_provision_private.provenance_manual_revoked(hoopcheck_v9_provision_private.permit) FROM PUBLIC,anon,authenticated,service_role;
-- Single one-use protected cleanup run, exact same source revision, original
-- qualification already expired. No provider, proof rearm, actor creation or
-- public product switch. No job target input beyond existing bound subject.
CREATE FUNCTION public.v9_provenance_recovery_exact(p_subject uuid,p_original_run text,p_run text,p_revision text,p_expires_at text,p_catalog_sha text,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit;v hoopcheck_v9_qualification_private.permits;r hoopcheck_v9_provision_private.provenance_recovery;j hoopcheck_export_private.jobs%ROWTYPE;ans jsonb;jobsha text;disposition text;actor_info jsonb;t timestamptz:=clock_timestamp();
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_action IS NULL OR p_action NOT IN('claim','retire-job','authorize-lockdown','prove-lockdown') THEN RAISE EXCEPTION 'Recovery held' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT p FROM hoopcheck_v9_provision_private.permit WHERE id=p_subject FOR UPDATE NOWAIT;
 SELECT * INTO STRICT v FROM hoopcheck_v9_qualification_private.permits WHERE id=p.id FOR UPDATE NOWAIT;
 SELECT * INTO STRICT r FROM hoopcheck_v9_provision_private.provenance_recovery WHERE permit_id=p.id AND original_run=p_original_run AND recovery_run=p_run AND revision=p_revision FOR UPDATE NOWAIT;
 IF r.catalog_sha IS DISTINCT FROM p_catalog_sha OR p_expires_at IS DISTINCT FROM to_char(r.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') OR r.expires_at<=t OR r.expires_at>t+interval '15 minutes' OR r.sealed_at IS NOT NULL OR hoopcheck_v9_provision_private.provenance_recovery_controls(p,v,r) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Recovery held' USING ERRCODE='42501'; END IF;
 ans:=jsonb_build_object('project',p.project_ref,'permit',p.id,'run',p_run,'revision',p_revision);
 SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE id=v.job_id FOR UPDATE NOWAIT;
 IF j.id IS NOT NULL THEN jobsha:=encode(sha256(convert_to(to_jsonb(j)::text,'UTF8')),'hex'); END IF;
 IF p_action='claim' THEN
  IF r.claimed_at IS NOT NULL OR v.state IS DISTINCT FROM r.expected_state OR p.state IS DISTINCT FROM r.expected_provision_state OR coalesce(j.state,'absent') IS DISTINCT FROM r.expected_job_state OR jobsha IS DISTINCT FROM r.expected_job_sha OR EXISTS(SELECT FROM public.feed_posts WHERE id=p.post_id) IS DISTINCT FROM r.expected_source_present OR (SELECT encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex') FROM hoopcheck_v9_provision_private.source_cleanup_receipt s WHERE s.permit_id=p.id) IS DISTINCT FROM r.expected_source_receipt_sha OR coalesce(v.state,'') NOT IN('prepared','reviewing','provider-reviewed','held','sealed') OR (v.state='sealed' AND (j.state IN('queued','ready') OR EXISTS(SELECT FROM public.feed_posts WHERE id=p.post_id))) THEN RAISE EXCEPTION 'Recovery claim held'; END IF;
  -- Atomic freeze before any recovery network action. Historical provider,
  -- signed read and attestation fields remain byte-identical.
  IF v.state<>'sealed' THEN UPDATE hoopcheck_v9_qualification_private.permits SET state='held' WHERE id=v.id; END IF;
  UPDATE hoopcheck_v9_provision_private.provenance_recovery SET claimed_at=t,prior_state=v.state,job_original_sha=jobsha WHERE permit_id=p.id;
  SELECT jsonb_agg(jsonb_build_object('owner',u.id,'slot',u.raw_app_meta_data->>'hc_v9_fixture_slot','hasSession',EXISTS(SELECT FROM auth.sessions x WHERE x.user_id=u.id),'hasRefresh',EXISTS(SELECT FROM auth.refresh_tokens x WHERE x.user_id::text=u.id::text),'banned',coalesce(u.banned_until>t,false)) ORDER BY u.id) INTO actor_info FROM auth.users u WHERE u.id IN(p.owner_id,p.observer_id);
  RETURN ans||jsonb_build_object('state','claimed','actors',actor_info,'postPresent',EXISTS(SELECT FROM public.feed_posts WHERE id=p.post_id),'jobState',coalesce(j.state,'absent'));
 END IF;
 IF r.claimed_at IS NULL OR r.prior_state IS DISTINCT FROM r.expected_state OR r.claimed_at<p.expires_at OR r.claimed_at>r.expires_at OR v.state NOT IN('held','sealed') THEN RAISE EXCEPTION 'Recovery claim missing'; END IF;
 IF p_action='retire-job' THEN
  IF r.job_disposition IS NOT NULL OR jobsha IS DISTINCT FROM r.job_original_sha THEN RAISE EXCEPTION 'Job retirement held'; END IF;
  IF j.id IS NULL THEN
   IF v.phase NOT IN('provenance','admitted','claimed','published') OR EXISTS(SELECT FROM hoopcheck_export_private.events WHERE job_id=v.job_id) THEN RAISE EXCEPTION 'Missing canonical job held'; END IF; disposition:='absent';
  ELSIF j.state='ready' THEN
   -- Natural expiry only, exact source-produced scope, five known rows and
   -- one canonical sidecar; no forced expiry or unbound artifact deletion.
   IF v.phase<>'ready' OR j.expires_at IS NULL OR j.expires_at>t OR j.expires_at>v.expires_at OR j.row_count<>5
   OR (SELECT array_agg(section ORDER BY section) FROM hoopcheck_export_private.records WHERE job_id=j.id) IS DISTINCT FROM ARRAY['chat_attachment_scope_receipt','feed_comments','own_comment_attachments','player_posts','profile']::text[]
   OR NOT EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='profile' AND payload->>'id'=p.owner_id::text)
   OR NOT EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='player_posts' AND payload->>'id'=p.post_id::text)
   OR NOT EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='feed_comments' AND payload->>'id'=v.comment_id::text)
   OR NOT EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='own_comment_attachments' AND payload->>'attachment_id'=v.object_id::text AND payload->>'post_id'=p.post_id::text AND payload->>'comment_id'=v.comment_id::text)
   OR (SELECT count(*) FROM hoopcheck_export_private.inline_comment_items WHERE job_id=j.id)<>1
   OR NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items i WHERE i.job_id=j.id AND i.id=v.item_id AND i.attachment_id=v.object_id AND i.post_id=v.post_id AND i.comment_id=v.comment_id AND i.media_type='image/jpeg' AND i.canonical_sha=v.canonical_sha AND i.byte_count=v.media_bytes)
   THEN RAISE EXCEPTION 'Exact ready job fixture drift held'; END IF;
   PERFORM hoopcheck_export_private.expire_job(j.id); disposition:='expired';
  ELSIF j.state IN('cancelled','expired','failed') THEN
   IF j.row_count<>0 OR v.phase NOT IN('queued','ready') OR (j.state='failed' AND v.phase<>'queued') THEN RAISE EXCEPTION 'Terminal job drift held'; END IF; disposition:=j.state;
  ELSE RAISE EXCEPTION 'Queued job requires exact signed owner cancellation'; END IF;
  SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE id=v.job_id;
  UPDATE hoopcheck_v9_provision_private.provenance_recovery SET job_disposition=disposition,job_terminal_sha=CASE WHEN j.id IS NOT NULL THEN encode(sha256(convert_to(to_jsonb(j)::text,'UTF8')),'hex') END WHERE permit_id=p.id RETURNING * INTO r;
  IF hoopcheck_v9_provision_private.provenance_job_terminal(v,r) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Job absence/receipt held'; END IF;
  RETURN ans||jsonb_build_object('state','job-retired','disposition',disposition);
 ELSIF p_action='authorize-lockdown' THEN
  IF r.lockdown_authorized_at IS NOT NULL OR hoopcheck_v9_provision_private.provenance_job_terminal(v,r) IS DISTINCT FROM true OR hoopcheck_v9_provision_private.provenance_source_terminal(p,v,r) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Lockdown held'; END IF;
  UPDATE hoopcheck_v9_provision_private.provenance_recovery SET lockdown_authorized_at=t WHERE permit_id=p.id;
  SELECT jsonb_agg(jsonb_build_object('owner',u.id,'slot',u.raw_app_meta_data->>'hc_v9_fixture_slot','hasSession',EXISTS(SELECT FROM auth.sessions x WHERE x.user_id=u.id),'hasRefresh',EXISTS(SELECT FROM auth.refresh_tokens x WHERE x.user_id::text=u.id::text),'banned',coalesce(u.banned_until>t,false)) ORDER BY u.id) INTO actor_info FROM auth.users u WHERE u.id IN(p.owner_id,p.observer_id);
  RETURN ans||jsonb_build_object('state','lockdown-authorized','actors',actor_info);
 ELSE
  IF r.lockdown_authorized_at IS NULL OR r.lockdown_proven_at IS NOT NULL OR hoopcheck_v9_provision_private.provenance_actors_terminal(p) IS DISTINCT FROM true OR hoopcheck_v9_provision_private.provenance_job_terminal(v,r) IS DISTINCT FROM true OR hoopcheck_v9_provision_private.provenance_source_terminal(p,v,r) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Lockdown proof held'; END IF;
  UPDATE hoopcheck_v9_provision_private.provenance_recovery SET lockdown_proven_at=t WHERE permit_id=p.id;
  RETURN ans||jsonb_build_object('state','actors-locked-natural-expiry-held');
 END IF;
END $f$;
REVOKE ALL ON FUNCTION public.v9_provenance_recovery_exact(uuid,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
-- Same marked owner may prove a legitimate recovery session, once. Never
-- mutates the original qualification's session or makes its wrappers live.
CREATE FUNCTION public.v9_provenance_bind_owner_exact(p_subject uuid,p_original_run text,p_run text,p_revision text,p_catalog_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit;v hoopcheck_v9_qualification_private.permits;r hoopcheck_v9_provision_private.provenance_recovery;uid uuid:=hoopcheck_export_private.verified_owner();sid uuid:=(auth.jwt()->>'session_id')::uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' OR uid IS NULL OR sid IS NULL THEN RAISE EXCEPTION 'Signed recovery held' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT p FROM hoopcheck_v9_provision_private.permit WHERE id=p_subject AND owner_id=uid FOR UPDATE NOWAIT;
 SELECT * INTO STRICT v FROM hoopcheck_v9_qualification_private.permits WHERE id=p.id FOR UPDATE NOWAIT;
 SELECT * INTO STRICT r FROM hoopcheck_v9_provision_private.provenance_recovery WHERE permit_id=p.id AND original_run=p_original_run AND recovery_run=p_run AND revision=p_revision FOR UPDATE NOWAIT;
 IF v.state<>'held' OR r.claimed_at IS NULL OR r.cleanup_session IS NOT NULL OR r.catalog_sha IS DISTINCT FROM p_catalog_sha OR r.expires_at<=clock_timestamp() OR r.lockdown_authorized_at IS NOT NULL
 OR NOT (EXISTS(SELECT FROM public.feed_posts WHERE id=p.post_id) OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id AND state='queued'))
 OR hoopcheck_v9_provision_private.provenance_recovery_controls(p,v,r) IS DISTINCT FROM true OR hoopcheck_comment_attachment_private.live(uid,sid) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Signed recovery held' USING ERRCODE='42501'; END IF;
 UPDATE hoopcheck_v9_provision_private.provenance_recovery SET cleanup_session=sid WHERE permit_id=p.id AND cleanup_session IS NULL;
 RETURN FOUND;
END $f$;
REVOKE ALL ON FUNCTION public.v9_provenance_bind_owner_exact(uuid,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
-- Exact canonical queued cancellation only, same owner and known recovery
-- session, preserving historical qualification proof/phase. Ready jobs may
-- only go through natural expiry from the service recovery action.
CREATE FUNCTION public.v9_provenance_cancel_queued_exact(p_subject uuid,p_original_run text,p_run text,p_revision text,p_catalog_sha text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit;v hoopcheck_v9_qualification_private.permits;r hoopcheck_v9_provision_private.provenance_recovery;j hoopcheck_export_private.jobs%ROWTYPE;uid uuid:=hoopcheck_export_private.verified_owner();sid uuid:=(auth.jwt()->>'session_id')::uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' OR uid IS NULL OR sid IS NULL THEN RAISE EXCEPTION 'Signed cancellation held' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT p FROM hoopcheck_v9_provision_private.permit WHERE id=p_subject AND owner_id=uid FOR UPDATE NOWAIT;
 SELECT * INTO STRICT v FROM hoopcheck_v9_qualification_private.permits WHERE id=p.id FOR UPDATE NOWAIT;
 SELECT * INTO STRICT r FROM hoopcheck_v9_provision_private.provenance_recovery WHERE permit_id=p.id AND original_run=p_original_run AND recovery_run=p_run AND revision=p_revision FOR UPDATE NOWAIT;
 IF v.state<>'held' OR v.phase<>'queued' OR r.claimed_at IS NULL OR r.cleanup_session IS DISTINCT FROM sid OR r.catalog_sha IS DISTINCT FROM p_catalog_sha OR r.expires_at<=clock_timestamp() OR r.job_disposition IS NOT NULL OR r.lockdown_authorized_at IS NOT NULL
 OR hoopcheck_v9_provision_private.provenance_recovery_controls(p,v,r) IS DISTINCT FROM true OR hoopcheck_comment_attachment_private.live(uid,sid) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Signed cancellation held' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT j FROM hoopcheck_export_private.jobs WHERE id=v.job_id AND owner_id=uid AND scope_version='owned-records-v9-comment-media' AND state='queued' FOR UPDATE NOWAIT;
 IF r.job_original_sha IS DISTINCT FROM encode(sha256(convert_to(to_jsonb(j)::text,'UTF8')),'hex') OR j.row_count<>0 OR j.expires_at IS NOT NULL OR (SELECT count(*) FROM hoopcheck_export_private.events WHERE job_id=j.id AND event='queued')<>1
 OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=j.id) OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id=j.id) THEN RAISE EXCEPTION 'Queued job provenance held'; END IF;
 -- Exact canonical owner cancellation transition, no other job or payload.
 UPDATE hoopcheck_export_private.jobs SET state='cancelled',finished_at=clock_timestamp(),row_count=0 WHERE id=j.id AND state='queued' RETURNING * INTO j;
 IF NOT FOUND THEN RAISE EXCEPTION 'Queued job fence lost'; END IF;
 INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'cancelled');
 UPDATE hoopcheck_v9_provision_private.provenance_recovery SET job_disposition='cancelled',job_terminal_sha=encode(sha256(convert_to(to_jsonb(j)::text,'UTF8')),'hex') WHERE permit_id=p.id RETURNING * INTO r;
 IF hoopcheck_v9_provision_private.provenance_job_terminal(v,r) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Queued job retirement unconfirmed'; END IF;
 RETURN 'cancelled';
END $f$;
REVOKE ALL ON FUNCTION public.v9_provenance_cancel_queued_exact(uuid,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
-- Terminal receipt hashes only exact previously observed identities/receipts,
-- not a caller's claimed success and not any personal/session credential.
CREATE FUNCTION hoopcheck_v9_provision_private.provenance_terminal_digest(p hoopcheck_v9_provision_private.permit,v hoopcheck_v9_qualification_private.permits,r hoopcheck_v9_provision_private.provenance_recovery) RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
 SELECT encode(sha256(convert_to(jsonb_build_array(p.id,p.run_id,p.revision,r.recovery_run,r.seal_run,r.approval_sha,r.seal_approval_sha,r.catalog_sha,r.job_catalog_sha,r.qualification_sha,r.provision_sha,r.expected_state,r.expected_provision_state,r.expected_job_state,r.expected_job_sha,r.expected_source_present,r.expected_source_receipt_sha,r.prior_state,r.job_disposition,r.job_original_sha,r.job_terminal_sha,r.lockdown_authorized_at,r.lockdown_proven_at,
 (SELECT encode(sha256(convert_to(to_jsonb(s)::text,'UTF8')),'hex') FROM hoopcheck_v9_provision_private.source_cleanup_receipt s WHERE s.permit_id=p.id),
 (SELECT a.revocation_receipt_sha FROM hoopcheck_v9_provision_private.manual_entitlement_approval a WHERE a.permit_id=p.id),
 (SELECT jsonb_agg(jsonb_build_array(u.id,u.banned_until) ORDER BY u.id) FROM auth.users u WHERE u.id IN(p.owner_id,p.observer_id)),v.transport_attested_at IS NOT NULL)::text,'UTF8')),'hex');
$f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.provenance_terminal_digest(hoopcheck_v9_provision_private.permit,hoopcheck_v9_qualification_private.permits,hoopcheck_v9_provision_private.provenance_recovery) FROM PUBLIC,anon,authenticated,service_role;
-- A distinct same-revision protected terminal run, issued only after the
-- natural journal expiry is independently known. No Auth or provider call.
CREATE FUNCTION public.v9_provenance_seal_exact(p_subject uuid,p_original_run text,p_recovery_run text,p_run text,p_revision text,p_expires_at text,p_catalog_sha text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit;v hoopcheck_v9_qualification_private.permits;r hoopcheck_v9_provision_private.provenance_recovery;n integer;d text;t timestamptz:=clock_timestamp();
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Terminal recovery held' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT p FROM hoopcheck_v9_provision_private.permit WHERE id=p_subject FOR UPDATE NOWAIT;
 SELECT * INTO STRICT v FROM hoopcheck_v9_qualification_private.permits WHERE id=p.id FOR UPDATE NOWAIT;
 SELECT * INTO STRICT r FROM hoopcheck_v9_provision_private.provenance_recovery WHERE permit_id=p.id AND original_run=p_original_run AND recovery_run=p_recovery_run AND seal_run=p_run AND revision=p_revision FOR UPDATE NOWAIT;
 IF v.state NOT IN('held','sealed') OR r.catalog_sha IS DISTINCT FROM p_catalog_sha OR r.seal_approval_sha IS NULL OR r.seal_expires_at<=t OR r.seal_expires_at>t+interval '15 minutes' OR p_expires_at IS DISTINCT FROM to_char(r.seal_expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') OR r.sealed_at IS NOT NULL OR r.lockdown_proven_at IS NULL OR r.prior_state IS DISTINCT FROM r.expected_state OR r.claimed_at<p.expires_at OR r.lockdown_authorized_at<r.claimed_at OR r.lockdown_proven_at<r.lockdown_authorized_at OR r.lockdown_proven_at>r.expires_at
 OR hoopcheck_v9_provision_private.provenance_recovery_controls(p,v,r) IS DISTINCT FROM true OR hoopcheck_v9_provision_private.provenance_job_terminal(v,r) IS DISTINCT FROM true OR hoopcheck_v9_provision_private.provenance_source_terminal(p,v,r) IS DISTINCT FROM true OR hoopcheck_v9_provision_private.provenance_actors_terminal(p) IS DISTINCT FROM true OR hoopcheck_v9_provision_private.provenance_manual_revoked(p) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Terminal recovery proof held'; END IF;
 LOCK TABLE hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_media,hoopcheck_comment_attachment_private.privacy_teardown IN ACCESS EXCLUSIVE MODE NOWAIT;
 IF EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal WHERE expires_at>statement_timestamp()) THEN RAISE EXCEPTION 'Natural expiry still held'; END IF;
 -- Exact one inline-only journal (or none), no foreign ref or media; pinned
 -- canonical prune is the only actual journal deletion, not a forced expiry.
 n:=hoopcheck_comment_attachment_private.prune_expired_inline_receipts();
 IF n NOT BETWEEN 0 AND 1 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal) OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media) THEN RAISE EXCEPTION 'Natural prune not confirmed'; END IF;
 d:=hoopcheck_v9_provision_private.provenance_terminal_digest(p,v,r);
 IF d IS NULL THEN RAISE EXCEPTION 'Terminal digest missing'; END IF;
 UPDATE hoopcheck_v9_qualification_private.permits SET state='sealed' WHERE id=p.id;
 UPDATE hoopcheck_v9_provision_private.permit SET state='sealed' WHERE id=p.id;
 UPDATE hoopcheck_v9_provision_private.provenance_recovery SET terminal_sha=d,sealed_at=t WHERE permit_id=p.id;
 RETURN jsonb_build_object('state',CASE WHEN v.transport_attested_at IS NOT NULL THEN 'sealed-attested' ELSE 'sealed-unqualified' END,'project',p.project_ref,'permit',p.id,'run',p_run,'revision',p_revision,'terminalSha',d,'qualified',v.transport_attested_at IS NOT NULL);
END $f$;
REVOKE ALL ON FUNCTION public.v9_provenance_seal_exact(uuid,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_v9_provision_private.provenance_terminal_matches(p_id uuid,p_run text,p_revision text,p_terminal_sha text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET timezone='UTC' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit;v hoopcheck_v9_qualification_private.permits;r hoopcheck_v9_provision_private.provenance_recovery;
BEGIN
 IF current_user<>'postgres' OR p_terminal_sha IS NULL OR p_terminal_sha!~'^[0-9a-f]{64}$' THEN RETURN false; END IF;
 SELECT * INTO p FROM hoopcheck_v9_provision_private.permit WHERE id=p_id AND run_id=p_run AND revision=p_revision AND state='sealed' FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO v FROM hoopcheck_v9_qualification_private.permits WHERE id=p_id AND run_id=p_run AND revision=p_revision AND state='sealed' FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO r FROM hoopcheck_v9_provision_private.provenance_recovery WHERE permit_id=p_id AND original_run=p_run AND revision=p_revision AND terminal_sha=p_terminal_sha AND sealed_at IS NOT NULL FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN hoopcheck_v9_provision_private.provenance_recovery_controls(p,v,r) IS TRUE AND hoopcheck_v9_provision_private.provenance_job_terminal(v,r) IS TRUE AND hoopcheck_v9_provision_private.provenance_source_terminal(p,v,r) IS TRUE AND hoopcheck_v9_provision_private.provenance_actors_terminal(p) IS TRUE AND hoopcheck_v9_provision_private.provenance_manual_revoked(p) IS TRUE AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal) AND NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media) AND r.lockdown_proven_at IS NOT NULL AND hoopcheck_v9_provision_private.provenance_terminal_digest(p,v,r) IS NOT DISTINCT FROM p_terminal_sha;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.provenance_terminal_matches(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;

DO $pin$ BEGIN IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.v9_provision_remove_source_exact(uuid,text,text,text)')) IS DISTINCT FROM '34a4d5a8d39fa937ef74db442dcdbad2' THEN RAISE EXCEPTION 'Scoped source cleanup preimage differs'; END IF; END $pin$;
CREATE OR REPLACE FUNCTION public.v9_provision_remove_source_exact(p_id uuid,p_cleanup_run text,p_cleanup_revision text,p_catalog_sha text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit;v hoopcheck_v9_qualification_private.permits;r hoopcheck_v9_provision_private.cleanup_approval;r2 hoopcheck_v9_provision_private.provenance_recovery;f public.feed_posts%ROWTYPE;c public.feed_post_comments%ROWTYPE;m hoopcheck_comment_attachment_private.inline_media%ROWTYPE;uid uuid;sid uuid;cid uuid;ch text;aid uuid;ah text;removed integer:=0;has_v boolean;
BEGIN
 uid:=auth.uid();
 IF uid IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' OR auth.jwt()?'client_id' OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Signed cleanup held' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT p FROM hoopcheck_v9_provision_private.permit WHERE id=p_id AND owner_id=uid FOR UPDATE NOWAIT;
 IF p.post_id IS NULL OR p.source_post_sha IS NULL OR p_catalog_sha IS NULL OR p_catalog_sha!~'^[0-9a-f]{64}$'
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.source_cleanup_receipt WHERE permit_id=p.id)
 THEN RAISE EXCEPTION 'Exact cleanup held'; END IF;
 LOCK TABLE public.feed_posts,public.feed_post_comments,public.feed_poll_votes,public.feed_post_archives,public.feed_post_bookmarks,public.feed_post_checks,hoopcheck_comment_attachment_private.inline_media,hoopcheck_comment_checks_private.hoopfeed_checks,hoopcheck_reel_submission_private.approved_sources,hoopcheck_reel_submission_private.requests,hoopcheck_story_inspection.publications,hoopfeed_check_alert_private.source,hoopfeed_comment_alert_private.source,hoopfeed_text_receipt_private.claim,private.story_checks,private.story_reactions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 LOCK TABLE hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_limits IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 LOCK TABLE public.feed_posting_activity,hoopcheck_export_private.jobs,hoopcheck_export_private.records,hoopcheck_export_private.inline_comment_items,hoopcheck_v9_qualification_private.scheduler_fence IN SHARE MODE NOWAIT;
 IF hoopcheck_v9_provision_private.source_cleanup_graph_ok() IS DISTINCT FROM true OR NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p.id AND run_id=p.run_id AND revision=p.revision)
 OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(uid,p.observer_id))
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=uid AND u.email='export-v9-'||p.id::text||'@example.invalid' AND u.raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text AND u.raw_app_meta_data->>'hc_v9_fixture_slot'='owner')
 THEN RAISE EXCEPTION 'Cleanup source/catalog or unexpected activity held'; END IF;
 SELECT * INTO v FROM hoopcheck_v9_qualification_private.permits WHERE id=p.id FOR UPDATE NOWAIT; has_v:=FOUND;
 IF has_v THEN
  SELECT * INTO r2 FROM hoopcheck_v9_provision_private.provenance_recovery WHERE permit_id=p.id AND original_run=p.run_id AND recovery_run=p_cleanup_run AND revision=p_cleanup_revision FOR UPDATE NOWAIT;
  IF FOUND THEN
   IF p.state<>'provenance-bound' OR v.state<>'held' OR r2.claimed_at IS NULL OR r2.cleanup_session IS NULL OR r2.catalog_sha IS DISTINCT FROM p_catalog_sha OR r2.expires_at<=clock_timestamp() OR r2.lockdown_authorized_at IS NOT NULL OR hoopcheck_v9_provision_private.provenance_recovery_controls(p,v,r2) IS DISTINCT FROM true OR hoopcheck_v9_provision_private.provenance_job_terminal(v,r2) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Exact late source recovery held'; END IF;
   sid:=r2.cleanup_session;cid:=v.comment_id;
  ELSE
  IF EXISTS(SELECT FROM hoopcheck_v9_provision_private.provenance_recovery WHERE permit_id=p.id AND claimed_at IS NOT NULL) THEN RAISE EXCEPTION 'Old cleanup run retired'; END IF;
  IF p.state<>'provenance-bound' OR v.owner_id IS DISTINCT FROM uid OR v.post_id IS DISTINCT FROM p.post_id OR v.cleanup_run_id IS DISTINCT FROM p_cleanup_run OR v.cleanup_revision IS DISTINCT FROM p_cleanup_revision OR v.cleanup_catalog_sha IS DISTINCT FROM p_catalog_sha OR v.cleanup_authorized_at IS NULL
   OR v.state NOT IN('held','provider-reviewed') OR hoopcheck_v9_qualification_private.cleanup_controls(v) IS DISTINCT FROM true
   OR NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=v.job_id AND owner_id=uid AND state IN('cancelled','expired') AND row_count=0)
   OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=v.job_id)
   OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id=v.job_id)
  THEN RAISE EXCEPTION 'V9 cleanup approval held'; END IF;
  sid:=v.session_id;cid:=v.comment_id;
  END IF;
 ELSE
  SELECT * INTO STRICT r FROM hoopcheck_v9_provision_private.cleanup_approval WHERE subject_id=p.id AND cleanup_run=p_cleanup_run AND cleanup_revision=p_cleanup_revision FOR UPDATE NOWAIT;
  IF p.state<>'held' OR r.claimed_at IS NULL OR r.sealed_at IS NOT NULL OR r.expected_owner IS DISTINCT FROM uid OR r.expected_post IS DISTINCT FROM p.post_id OR r.catalog_sha IS DISTINCT FROM p_catalog_sha OR r.cleanup_owner_session IS NULL OR hoopcheck_v9_provision_private.dark_controls() IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'Pre-provenance cleanup approval held'; END IF;
  sid:=r.cleanup_owner_session;
 END IF;
 IF auth.jwt()->>'session_id' IS DISTINCT FROM sid::text OR hoopcheck_comment_attachment_private.live(uid,sid) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Actual cleanup session held'; END IF;
 SELECT * INTO STRICT f FROM public.feed_posts WHERE id=p.post_id AND author_id=uid FOR UPDATE NOWAIT;
 IF encode(sha256(convert_to(to_jsonb(f)::text,'UTF8')),'hex') IS DISTINCT FROM p.source_post_sha
 OR f.body IS DISTINCT FROM 'Synthetic HoopCheck V9 export source.' OR f.post_kind IS DISTINCT FROM 'discussion' OR f.community_visible IS DISTINCT FROM false OR f.image_url IS NOT NULL OR coalesce(f.image_urls,'[]'::jsonb)<>'[]'::jsonb OR f.video_url IS NOT NULL OR f.shared_post_id IS NOT NULL
 OR EXISTS(SELECT FROM public.feed_posts WHERE shared_post_id=f.id OR (author_id=uid AND id<>f.id))
 OR EXISTS(SELECT FROM public.feed_poll_votes WHERE post_id=f.id)
 OR EXISTS(SELECT FROM public.feed_post_archives WHERE post_id=f.id)
 OR EXISTS(SELECT FROM public.feed_post_bookmarks WHERE post_id=f.id)
 OR EXISTS(SELECT FROM public.feed_post_checks WHERE post_id=f.id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.approved_sources WHERE post_id=f.id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE post_id=f.id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.publications WHERE post_id=f.id)
 OR EXISTS(SELECT FROM hoopfeed_check_alert_private.source WHERE post_id=f.id)
 OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.source WHERE post_id=f.id OR comment_id=cid OR parent_id=cid)
 OR EXISTS(SELECT FROM hoopfeed_text_receipt_private.claim WHERE post_id=f.id OR comment_id=cid OR parent_id=cid)
 OR EXISTS(SELECT FROM private.story_checks WHERE post_id=f.id)
 OR EXISTS(SELECT FROM private.story_reactions WHERE post_id=f.id)
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE post_id=f.id AND (cid IS NULL OR id IS DISTINCT FROM cid OR author_id IS DISTINCT FROM uid OR parent_id IS NOT NULL))
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE parent_id=cid)
 OR EXISTS(SELECT FROM hoopcheck_comment_checks_private.hoopfeed_checks WHERE comment_id=cid)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media WHERE parent_id=cid OR (post_id=f.id AND (cid IS NULL OR comment_id IS DISTINCT FROM cid OR owner IS DISTINCT FROM uid)))
 THEN RAISE EXCEPTION 'Exact source cascade scope held'; END IF;
 IF cid IS NOT NULL THEN
  SELECT * INTO c FROM public.feed_post_comments WHERE id=cid AND post_id=f.id AND author_id=uid FOR UPDATE NOWAIT;
  IF FOUND THEN
   IF encode(sha256(convert_to(c.body,'UTF8')),'hex') IS DISTINCT FROM v.text_sha THEN RAISE EXCEPTION 'Synthetic comment drift held'; END IF;
   ch:=encode(sha256(convert_to(to_jsonb(c)::text,'UTF8')),'hex');
   SELECT * INTO m FROM hoopcheck_comment_attachment_private.inline_media WHERE post_id=f.id AND comment_id=cid AND owner=uid FOR UPDATE NOWAIT;
   IF FOUND THEN
    IF m.admission_id IS DISTINCT FROM v.admission_id OR m.canonical_sha IS DISTINCT FROM v.canonical_sha OR m.media_type IS DISTINCT FROM 'image/jpeg' OR octet_length(m.media) IS DISTINCT FROM v.media_bytes OR encode(sha256(m.media),'hex') IS DISTINCT FROM v.canonical_sha
     OR (SELECT count(*) FROM hoopcheck_comment_attachment_private.inline_media)<>1
     OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal j WHERE j.admission_id=v.admission_id AND j.object_id=v.object_id AND j.owner=uid AND j.post_id=f.id AND j.comment_id=cid AND j.parent_id IS NULL AND j.inline_transport AND j.stage='committed' AND j.canonical_sha=v.canonical_sha AND j.media_type='image/jpeg' AND j.review_proof=v.id)
     OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits WHERE singleton AND NOT accepted AND used_bytes=v.media_bytes)
    THEN RAISE EXCEPTION 'Synthetic inline attachment drift held'; END IF;
    aid:=v.object_id;ah:=v.canonical_sha;removed:=octet_length(m.media);
   END IF;
   DELETE FROM public.feed_post_comments WHERE id=cid AND post_id=f.id AND author_id=uid;
   IF NOT FOUND THEN RAISE EXCEPTION 'Exact comment removal unconfirmed'; END IF;
  ELSE cid:=NULL;
  END IF;
 END IF;
 IF EXISTS(SELECT FROM public.feed_post_comments WHERE post_id=f.id)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
 OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits WHERE singleton AND NOT accepted AND used_bytes=0)
 THEN RAISE EXCEPTION 'Comment/attachment cleanup not confirmed'; END IF;
 DELETE FROM public.feed_posts WHERE id=f.id AND author_id=uid;
 IF NOT FOUND OR EXISTS(SELECT FROM public.feed_posts WHERE id=f.id)
 OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(uid,p.observer_id))
 THEN RAISE EXCEPTION 'Exact source absence not confirmed'; END IF;
 INSERT INTO hoopcheck_v9_provision_private.source_cleanup_receipt(permit_id,owner_id,post_id,post_sha,comment_id,comment_sha,attachment_id,attachment_sha,removed_media_bytes,cleanup_run,cleanup_revision,catalog_sha)
 VALUES(p.id,uid,f.id,p.source_post_sha,cid,ch,aid,ah,removed,p_cleanup_run,p_cleanup_revision,p_catalog_sha);
 RETURN jsonb_build_object('state','source-cleaned','permit',p.id,'postId',f.id,'commentRemoved',cid IS NOT NULL,'mediaBytesRemoved',removed);
END $f$;
REVOKE ALL ON FUNCTION public.v9_provision_remove_source_exact(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
ROLLBACK;
