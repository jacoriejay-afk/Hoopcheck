-- REVIEW ONLY. HoopCheck-Isolated-Acceptance only. No automatic migration.
-- DORMANT web compatibility proof successor after exact two historical sealed runs; one source request only.
-- New private namespace and RPC; never update/delete historical ledger, old
-- actor, physical proof or recovery authorization. No new permit, gate,
-- user, service grant, provider or dispatch; separate owner approval required.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
SET LOCAL search_path=public;
DO $entry$ BEGIN
 IF current_user<>'postgres' OR to_regnamespace('hoopcheck_notification_web_compat_private') IS NOT NULL
 OR to_regprocedure('public.notification_dm2_web_compat_once(uuid,bigint,text,text,jsonb)') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND requests_enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.dm2_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT FROM public.notifications)
 OR EXISTS(SELECT FROM pg_trigger WHERE NOT tgisinternal AND tgrelid='public.notifications'::regclass AND (tgtype&2)=2 AND (tgtype&4)=4)
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.notice_eligible(uuid,uuid,uuid,text)')) IS DISTINCT FROM 'b4d7aba1819387610f110f79823ac800'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.notice_eligible(uuid,uuid,uuid,text)')) IS DISTINCT FROM '08861e3f5c820888ef572ab83c87d33a'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.enqueue_dm2_notice()')) IS DISTINCT FROM 'f17aec9c7c15598c69324acd0739553c'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.actor()')) IS DISTINCT FROM '87f93b2213e75504f5ddbe3924f56586'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.member_ok(uuid)')) IS DISTINCT FROM 'ee511a0b29c4a1f678aa56677bff4b78'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.hoop_dm_open(uuid)')) IS DISTINCT FROM 'd18c1c3ffa8185c898a1e08700123239'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.hoop_dm_send(uuid,uuid,text,uuid)')) IS DISTINCT FROM '6c48fa924a28d31cbcb0b1a404ffb811'
 THEN RAISE EXCEPTION 'Exact DM2 qualification installation preimage held'; END IF;
END $entry$;
CREATE SCHEMA hoopcheck_notification_web_compat_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA hoopcheck_notification_web_compat_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_notification_web_compat_private.history_pin(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 permit_md5 text NOT NULL CHECK(permit_md5~'^[0-9a-f]{32}$'),
 actor_md5 text NOT NULL CHECK(actor_md5~'^[0-9a-f]{32}$'),
 recovery_md5 text NOT NULL CHECK(recovery_md5~'^[0-9a-f]{32}$'), signed_permit_md5 text NOT NULL, signed_actor_md5 text NOT NULL, signed_proof_md5 text NOT NULL, signed_history_pin_md5 text NOT NULL
);
ALTER TABLE hoopcheck_notification_web_compat_private.history_pin ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_notification_web_compat_private.history_pin FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_notification_web_compat_private.history_preimage_ok()
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT
 EXISTS(SELECT FROM hoopcheck_notification_qualification_private.permit p WHERE singleton AND p.permit_id='bd6fdac8-81dd-4055-925b-dfe9acc20568' AND p.github_run=52234814218 AND p.revision='956dfb5825fdbb1648165c65b9bf008ec38fd58f'
   AND p.state='sealed' AND NOT p.scope_installed AND p.conversation_id IS NULL AND NOT p.proof_complete
   AND p.scope_sha256 IS NULL AND p.fixture_hash IS NULL AND p.isolation_hash IS NULL AND p.legacy_hash IS NULL
   AND p.expires_at<=clock_timestamp() AND (SELECT count(DISTINCT z) FROM unnest(p.message_ids) z)=5)
 AND (SELECT count(*) FROM hoopcheck_notification_qualification_private.permit)=1
 AND (SELECT count(*) FROM hoopcheck_notification_qualification_private.actor)=3
 AND NOT EXISTS(SELECT FROM hoopcheck_notification_qualification_private.actor a WHERE a.owner_id IS NOT NULL OR a.session_id IS NOT NULL OR a.expected_email IS DISTINCT FROM 'hc-notification-bd6fdac8-81dd-4055-925b-dfe9acc20568-'||lower(a.slot)||'@example.invalid')
 AND NOT EXISTS(SELECT FROM hoopcheck_notification_qualification_private.physical_proof)
 AND (SELECT count(*) FROM hoopcheck_notification_qualification_private.recovery_approval)=1
 AND EXISTS(SELECT FROM hoopcheck_notification_qualification_private.recovery_approval r WHERE singleton AND r.claimed_at IS NOT NULL AND r.claimed_at<=r.expires_at AND r.github_run<>52234814218 AND r.revision~'^[0-9a-f]{40}$' AND md5(r.owner_id::text)='1a12c0496738a5dd1ac71a0bcfdd7920')
 AND (SELECT count(*) FROM auth.users u WHERE u.raw_app_meta_data->>'hc_notification_fixture_permit'='bd6fdac8-81dd-4055-925b-dfe9acc20568')=1
 AND EXISTS(SELECT FROM auth.users u JOIN hoopcheck_notification_qualification_private.recovery_approval r ON r.owner_id=u.id
   WHERE md5(u.id::text)='1a12c0496738a5dd1ac71a0bcfdd7920'
   AND u.raw_app_meta_data->>'hc_notification_fixture_permit'='bd6fdac8-81dd-4055-925b-dfe9acc20568'
   AND u.raw_app_meta_data->>'hc_notification_fixture_slot'='A'
   AND u.email='hc-notification-bd6fdac8-81dd-4055-925b-dfe9acc20568-a@example.invalid' AND u.email_confirmed_at IS NOT NULL AND NOT u.is_anonymous
   AND u.role='authenticated' AND u.banned_until>clock_timestamp())
 AND NOT EXISTS(SELECT FROM auth.sessions s JOIN hoopcheck_notification_qualification_private.recovery_approval r ON s.user_id=r.owner_id)
 AND NOT EXISTS(SELECT FROM auth.refresh_tokens t JOIN hoopcheck_notification_qualification_private.recovery_approval r ON t.user_id::text=r.owner_id::text)
 AND NOT EXISTS(SELECT FROM auth.mfa_factors f JOIN hoopcheck_notification_qualification_private.recovery_approval r ON f.user_id=r.owner_id)
 AND NOT EXISTS(SELECT FROM public.profiles p JOIN hoopcheck_notification_qualification_private.recovery_approval r ON p.id=r.owner_id)
 AND NOT EXISTS(SELECT FROM public.admin_roles a JOIN hoopcheck_notification_qualification_private.recovery_approval r ON a.user_id=r.owner_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts a JOIN hoopcheck_notification_qualification_private.recovery_approval r ON a.owner_id=r.owner_id)
 AND NOT EXISTS(SELECT FROM public.notifications n JOIN hoopcheck_notification_qualification_private.recovery_approval r ON n.user_id=r.owner_id)
 AND NOT EXISTS(SELECT FROM hoop_dm_private.conversations c JOIN hoopcheck_notification_qualification_private.recovery_approval r ON r.owner_id IN(c.participant_a_id,c.participant_b_id,c.started_by))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.messages m JOIN hoopcheck_notification_qualification_private.recovery_approval r ON m.sender_id=r.owner_id)
 AND NOT EXISTS(SELECT FROM public.user_blocks b JOIN hoopcheck_notification_qualification_private.recovery_approval r ON r.owner_id IN(b.blocker_id,b.blocked_id))
 AND NOT EXISTS(SELECT FROM public.player_contact_requests c JOIN hoopcheck_notification_qualification_private.recovery_approval r ON r.owner_id IN(c.requester_id,c.player_id))
 AND NOT EXISTS(SELECT FROM public.player_contact_messages m JOIN hoopcheck_notification_qualification_private.recovery_approval r ON m.sender_id=r.owner_id)
 AND NOT EXISTS(SELECT FROM public.hoop_dm_signals h JOIN hoopcheck_notification_qualification_private.recovery_approval r ON h.member_id=r.owner_id)
 AND NOT EXISTS(SELECT FROM public.notifications n JOIN hoopcheck_notification_qualification_private.permit p ON n.id=ANY(p.message_ids))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.messages m JOIN hoopcheck_notification_qualification_private.permit p ON m.id=ANY(p.message_ids))
 AND NOT EXISTS(SELECT FROM hoopcheck_push_private.deliveries d JOIN hoopcheck_notification_qualification_private.permit p ON d.notice_id=ANY(p.message_ids))
 AND EXISTS(SELECT FROM pg_proc f WHERE f.oid=to_regprocedure('public.notification_dm2_qualification_once(uuid,bigint,text,text,jsonb)')
  AND md5(f.prosrc)='ba9adb2786ea7914c33d8809b8cd19f4' AND f.proowner='postgres'::regrole AND f.prosecdef
  AND f.proconfig=ARRAY['search_path=""'] AND f.proacl::text='{postgres=X/postgres}')
 AND EXISTS(SELECT FROM pg_proc f WHERE f.oid=to_regprocedure('public.notification_dm2_recovery_authorize(bigint,text,text)')
  AND md5(f.prosrc)='2d00fba632b2905af10416c80a902e2f' AND f.proowner='postgres'::regrole AND f.prosecdef
  AND f.proconfig=ARRAY['search_path=""'] AND f.proacl::text='{postgres=X/postgres}'
  AND NOT EXISTS(SELECT FROM aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE'))
 AND has_function_privilege('service_role',to_regprocedure('public.notification_dm2_qualification_once(uuid,bigint,text,text,jsonb)'),'EXECUTE') IS FALSE
 AND has_function_privilege('authenticated',to_regprocedure('public.notification_dm2_qualification_once(uuid,bigint,text,text,jsonb)'),'EXECUTE') IS FALSE
 AND has_function_privilege('anon',to_regprocedure('public.notification_dm2_qualification_once(uuid,bigint,text,text,jsonb)'),'EXECUTE') IS FALSE
 AND has_function_privilege('service_role',to_regprocedure('public.notification_dm2_recovery_authorize(bigint,text,text)'),'EXECUTE') IS FALSE
 AND has_function_privilege('authenticated',to_regprocedure('public.notification_dm2_recovery_authorize(bigint,text,text)'),'EXECUTE') IS FALSE
 AND has_function_privilege('anon',to_regprocedure('public.notification_dm2_recovery_authorize(bigint,text,text)'),'EXECUTE') IS FALSE
 AND NOT EXISTS(SELECT FROM pg_trigger t JOIN pg_proc f ON f.oid=t.tgfoid WHERE NOT t.tgisinternal AND f.pronamespace=to_regnamespace('hoopcheck_notification_qualification_private'))
 AND hoopcheck_notification_retry_private.history_unchanged() IS TRUE
 AND EXISTS(SELECT FROM hoopcheck_notification_retry_private.permit p WHERE singleton AND p.permit_id='5e1e6751-10fd-4a75-aad2-2301e322be85' AND p.github_run=52241359460 AND p.revision='b3cc1a517bb5edc596381429f78528fabebf2554' AND p.state='sealed' AND p.proof_complete AND NOT p.scope_installed AND p.conversation_id IS NOT NULL)
 AND (SELECT count(*) FROM hoopcheck_notification_retry_private.actor WHERE owner_id IS NOT NULL AND session_id IS NOT NULL)=3
 AND (SELECT count(*) FROM hoopcheck_notification_retry_private.physical_proof)=5
 AND NOT EXISTS(SELECT FROM hoopcheck_notification_retry_private.permit p CROSS JOIN LATERAL unnest(p.message_ids) WITH ORDINALITY x(id,n) WHERE NOT EXISTS(SELECT FROM hoopcheck_notification_retry_private.physical_proof f WHERE f.message_id=x.id AND f.source_present=(x.n<>5) AND f.notice_present=(x.n IN(1,2,4))))
 AND NOT EXISTS(SELECT FROM hoopcheck_notification_retry_private.actor a LEFT JOIN auth.users u ON u.id=a.owner_id LEFT JOIN public.profiles pr ON pr.id=a.owner_id WHERE u.id IS NULL OR u.raw_app_meta_data->>'hc_notification_fixture_permit' IS DISTINCT FROM '5e1e6751-10fd-4a75-aad2-2301e322be85' OR u.raw_app_meta_data->>'hc_notification_fixture_slot' IS DISTINCT FROM a.slot OR u.email IS DISTINCT FROM a.expected_email OR u.banned_until IS NULL OR u.banned_until<=clock_timestamp() OR pr.id IS NULL OR pr.profile_visibility IS DISTINCT FROM 'private')
 AND NOT EXISTS(SELECT FROM auth.sessions s JOIN hoopcheck_notification_retry_private.actor a ON a.owner_id=s.user_id)
 AND NOT EXISTS(SELECT FROM auth.refresh_tokens t JOIN hoopcheck_notification_retry_private.actor a ON a.owner_id::text=t.user_id::text)
 AND NOT EXISTS(SELECT FROM public.notifications n JOIN hoopcheck_notification_retry_private.actor a ON n.user_id=a.owner_id)
 AND NOT EXISTS(SELECT FROM hoop_dm_private.conversations c JOIN hoopcheck_notification_retry_private.actor a ON a.owner_id IN(c.participant_a_id,c.participant_b_id,c.started_by))
 AND NOT EXISTS(SELECT FROM hoop_dm_private.messages m JOIN hoopcheck_notification_retry_private.actor a ON m.sender_id=a.owner_id)
 AND NOT EXISTS(SELECT FROM public.user_blocks b JOIN hoopcheck_notification_retry_private.actor a ON a.owner_id IN(b.blocker_id,b.blocked_id))
 AND NOT EXISTS(SELECT FROM pg_trigger t JOIN pg_proc f ON f.oid=t.tgfoid WHERE NOT t.tgisinternal AND f.pronamespace=to_regnamespace('hoopcheck_notification_retry_private'))
 AND EXISTS(SELECT FROM pg_proc f WHERE f.oid=to_regprocedure('public.notification_dm2_qualification_retry_once(uuid,bigint,text,text,jsonb)') AND md5(f.prosrc)='d0530e6590eec1cd035ff69151b76ca5' AND f.proowner='postgres'::regrole AND f.prosecdef AND f.proconfig=ARRAY['search_path=""'] AND f.proacl::text='{postgres=X/postgres}')
 AND has_function_privilege('service_role',to_regprocedure('public.notification_dm2_qualification_retry_once(uuid,bigint,text,text,jsonb)'),'EXECUTE') IS FALSE
 AND has_function_privilege('anon',to_regprocedure('public.notification_dm2_qualification_retry_once(uuid,bigint,text,text,jsonb)'),'EXECUTE') IS FALSE
 AND has_function_privilege('authenticated',to_regprocedure('public.notification_dm2_qualification_retry_once(uuid,bigint,text,text,jsonb)'),'EXECUTE') IS FALSE
 AND hoopcheck_notification_qualification_private.core_ok() IS TRUE AND hoopcheck_notification_qualification_private.other_holds() IS TRUE;
$f$;
-- The exact marker is excluded only in this narrowly bounded pre-reserve census.
-- All other marked users (including slot-only/mixed or untrusted markers) fail.
CREATE FUNCTION hoopcheck_notification_web_compat_private.only_historical_marker()
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT (SELECT count(*) FROM auth.users WHERE raw_app_meta_data ? 'hc_notification_fixture_permit' OR raw_app_meta_data ? 'hc_notification_fixture_slot')=4
 AND NOT EXISTS(SELECT FROM auth.users u WHERE (u.raw_app_meta_data ? 'hc_notification_fixture_permit' OR u.raw_app_meta_data ? 'hc_notification_fixture_slot')
 AND NOT EXISTS(SELECT FROM hoopcheck_notification_qualification_private.recovery_approval r WHERE r.owner_id=u.id AND md5(r.owner_id::text)='1a12c0496738a5dd1ac71a0bcfdd7920') AND NOT EXISTS(SELECT FROM hoopcheck_notification_retry_private.actor a WHERE a.owner_id=u.id));
$f$;
CREATE FUNCTION hoopcheck_notification_web_compat_private.history_unchanged()
RETURNS boolean LANGUAGE sql STABLE SET search_path='' SET timezone='UTC' AS $f$
 SELECT hoopcheck_notification_web_compat_private.history_preimage_ok() IS TRUE AND EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.history_pin h WHERE singleton
 AND h.permit_md5=(SELECT md5(to_jsonb(p)::text) FROM hoopcheck_notification_qualification_private.permit p WHERE singleton)
 AND h.actor_md5=(SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_qualification_private.actor a)
 AND h.recovery_md5=(SELECT md5(to_jsonb(r)::text) FROM hoopcheck_notification_qualification_private.recovery_approval r WHERE singleton)
 AND h.signed_permit_md5=(SELECT md5(to_jsonb(p)::text) FROM hoopcheck_notification_retry_private.permit p WHERE singleton)
 AND h.signed_actor_md5=(SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_retry_private.actor a)
 AND h.signed_proof_md5=(SELECT md5(jsonb_agg(to_jsonb(f) ORDER BY f.message_id)::text) FROM hoopcheck_notification_retry_private.physical_proof f)
 AND h.signed_history_pin_md5=(SELECT md5(to_jsonb(hp)::text) FROM hoopcheck_notification_retry_private.history_pin hp WHERE singleton));
$f$;
DO $historical_install$ BEGIN
 IF hoopcheck_notification_web_compat_private.history_preimage_ok() IS DISTINCT FROM true OR hoopcheck_notification_web_compat_private.only_historical_marker() IS DISTINCT FROM true OR hoopcheck_notification_qualification_private.policy_pins_ok(false) IS DISTINCT FROM true OR hoopcheck_notification_qualification_private.retirement_graph_ok() IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Exact failed historical qualifier not sealed; fresh rearm held'; END IF;
END $historical_install$;
SET LOCAL timezone='UTC';
INSERT INTO hoopcheck_notification_web_compat_private.history_pin(permit_md5,actor_md5,recovery_md5,signed_permit_md5,signed_actor_md5,signed_proof_md5,signed_history_pin_md5)
SELECT (SELECT md5(to_jsonb(p)::text) FROM hoopcheck_notification_qualification_private.permit p WHERE singleton),
 (SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_qualification_private.actor a),
 (SELECT md5(to_jsonb(r)::text) FROM hoopcheck_notification_qualification_private.recovery_approval r WHERE singleton),
 (SELECT md5(to_jsonb(p)::text) FROM hoopcheck_notification_retry_private.permit p WHERE singleton),
 (SELECT md5(jsonb_agg(to_jsonb(a) ORDER BY a.slot)::text) FROM hoopcheck_notification_retry_private.actor a),
 (SELECT md5(jsonb_agg(to_jsonb(f) ORDER BY f.message_id)::text) FROM hoopcheck_notification_retry_private.physical_proof f),
 (SELECT md5(to_jsonb(hp)::text) FROM hoopcheck_notification_retry_private.history_pin hp WHERE singleton);
REVOKE ALL ON FUNCTION hoopcheck_notification_web_compat_private.history_preimage_ok(),hoopcheck_notification_web_compat_private.only_historical_marker(),hoopcheck_notification_web_compat_private.history_unchanged() FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE hoopcheck_notification_web_compat_private.permit (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), permit_id uuid UNIQUE NOT NULL CHECK(permit_id NOT IN('bd6fdac8-81dd-4055-925b-dfe9acc20568','5e1e6751-10fd-4a75-aad2-2301e322be85')),
 github_run bigint NOT NULL CHECK(github_run>0 AND github_run NOT IN(52234814218,52238010582,52241359460)), revision text NOT NULL CHECK(revision~'^[0-9a-f]{40}$' AND revision NOT IN('956dfb5825fdbb1648165c65b9bf008ec38fd58f','b23816139e4942a0f812c38f35378bcd089c433d','b3cc1a517bb5edc596381429f78528fabebf2554')),
 expires_at timestamptz NOT NULL, state text NOT NULL DEFAULT 'prepared' CHECK(state IN('prepared','reserved','provisioned','bound','armed','cleaning','sealed','held')),
 message_ids uuid[] NOT NULL CHECK(cardinality(message_ids)=1 AND array_position(message_ids,NULL) IS NULL),
 conversation_id uuid, scope_sha256 text, fixture_hash text, isolation_hash text, legacy_hash text, capability_hash text,
 scope_installed boolean NOT NULL DEFAULT false, browser_passed boolean NOT NULL DEFAULT false, recovery_claimed boolean NOT NULL DEFAULT false, proof_complete boolean NOT NULL DEFAULT false
);
CREATE TABLE hoopcheck_notification_web_compat_private.actor (
 slot text PRIMARY KEY CHECK(slot IN('A','B','C')), owner_id uuid UNIQUE, session_id uuid UNIQUE,
 expected_email text NOT NULL UNIQUE, CHECK(session_id IS NULL OR owner_id IS NOT NULL)
);
CREATE TABLE hoopcheck_notification_web_compat_private.physical_proof(message_id uuid PRIMARY KEY,source_present boolean NOT NULL,notice_present boolean NOT NULL,checked_at timestamptz NOT NULL DEFAULT clock_timestamp());
ALTER TABLE hoopcheck_notification_web_compat_private.physical_proof ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_notification_web_compat_private.permit ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_notification_web_compat_private.actor ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_notification_web_compat_private FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_notification_web_compat_private.marker_scope_ok(p_permit uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT (SELECT count(*) FROM auth.users WHERE raw_app_meta_data->>'hc_notification_fixture_permit'=p_permit::text)<=3
 AND NOT EXISTS(SELECT FROM auth.users u
 WHERE (u.raw_app_meta_data ? 'hc_notification_fixture_permit' OR u.raw_app_meta_data ? 'hc_notification_fixture_slot')
 AND NOT EXISTS(SELECT FROM hoopcheck_notification_qualification_private.recovery_approval r WHERE r.owner_id=u.id)
 AND NOT EXISTS(SELECT FROM hoopcheck_notification_retry_private.actor h WHERE h.owner_id=u.id)
 AND NOT EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor a WHERE u.raw_app_meta_data->>'hc_notification_fixture_permit'=p_permit::text
   AND u.raw_app_meta_data->>'hc_notification_fixture_slot'=a.slot AND u.email=a.expected_email AND (a.owner_id IS NULL OR a.owner_id=u.id)))
 AND NOT EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor a JOIN hoopcheck_notification_qualification_private.recovery_approval r ON r.owner_id=a.owner_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor a JOIN hoopcheck_notification_retry_private.actor h ON h.owner_id=a.owner_id);
$f$;
REVOKE ALL ON FUNCTION hoopcheck_notification_web_compat_private.marker_scope_ok(uuid) FROM PUBLIC,anon,authenticated,service_role;


-- Catalog output must match the reviewed public search-path rendering.
CREATE FUNCTION hoopcheck_notification_web_compat_private.policy_pins_ok(armed boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO pg_catalog,public AS $f$
 SELECT EXISTS(SELECT FROM pg_catalog.pg_class WHERE oid='public.notifications'::regclass AND relrowsecurity AND relowner='postgres'::regrole AND relacl::text='{postgres=arwdDxtm/postgres}')
 AND (SELECT count(*) FROM pg_catalog.pg_policies WHERE schemaname='public' AND tablename='notifications')=CASE WHEN armed THEN 13 ELSE 11 END
 AND NOT EXISTS(SELECT FROM (VALUES
 ('hoop_dm_notice_recipient','RESTRICTIVE','ALL','54cdd9dcb8aa13faf04c7c38b11eb999'),
 ('hoopchat_notification_visibility','RESTRICTIVE','ALL','20806592b9f909b544d2990c2aa09695'),
 ('hoopcheck_deletion_freeze','RESTRICTIVE','ALL','85eb96461b5bafa26751b073dc664ebb'),
 ('hoopcheck_follow_alert_recipient_only','RESTRICTIVE','ALL','857aa7d961ea79dea1ab5288045ace3d'),
 ('hoopcheck_opted_in_mfa','RESTRICTIVE','ALL','4467bc05e37b0cca84dd502eb12e01c5'),
 ('hoopfeed_check_alert_recipient','RESTRICTIVE','ALL','8e2e07450192a4160408c28eab2bc911'),
 ('hoopfeed_comment_alert_recipient','RESTRICTIVE','ALL','2c4bb3ba364fd2b84189cc2289719921'),
 ('isolated_conversation_only','RESTRICTIVE','ALL','fc86d64050e8ec5c2064d84aaea03d1e'),
 ('notifications_select_own','PERMISSIVE','SELECT','ff452c766f1dd1d84c376129b36406c1'),
 ('notifications_update_own','PERMISSIVE','UPDATE','87d8cade3ee0570b6011de4891c3b477'),
 ('private_group_notice_guard','RESTRICTIVE','ALL','06eb2fb9b118250d514303acbe1e6464')
 ) p(n,m,c,h) WHERE (NOT armed OR p.n NOT IN('isolated_conversation_only','hoopchat_notification_visibility'))
 AND NOT EXISTS(SELECT FROM pg_catalog.pg_policies x WHERE x.schemaname='public' AND x.tablename='notifications' AND x.policyname=p.n AND x.permissive=p.m AND x.cmd=p.c AND x.roles=ARRAY['authenticated'::name] AND md5(coalesce(x.qual,'')||coalesce(x.with_check,''))=p.h))
 AND (armed OR NOT EXISTS(SELECT FROM pg_catalog.pg_attribute a WHERE a.attrelid='public.notifications'::regclass AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL));
$f$;
CREATE FUNCTION hoopcheck_notification_web_compat_private.policy_digest(name text)
RETURNS text LANGUAGE sql STABLE SET search_path TO pg_catalog,public AS $f$
 SELECT md5(coalesce(p.qual,'')||coalesce(p.with_check,'')) FROM pg_catalog.pg_policies p WHERE p.schemaname='public' AND p.tablename='notifications' AND p.policyname=name AND p.permissive='RESTRICTIVE' AND p.cmd='ALL' AND p.roles=ARRAY['authenticated'::name];
$f$;
CREATE FUNCTION hoopcheck_notification_web_compat_private.other_holds()
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>now())
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled)
 AND EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND NOT enabled)
 AND NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state NOT IN('cancelled','failed','expired'))
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.sessions)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.apple_operations)
 AND EXISTS(SELECT FROM hoopcheck_push_private.dm2_config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_follow_alert_private.config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopfeed_comment_alert_private.config WHERE singleton AND NOT comment_enabled AND NOT reply_enabled)
 AND NOT EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR jobname ILIKE '%push%' OR jobname ILIKE '%story%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'));
$f$;
CREATE FUNCTION hoopcheck_notification_web_compat_private.signed_slot(which text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor a JOIN auth.sessions s ON s.id=a.session_id AND s.user_id=a.owner_id
 JOIN auth.users u ON u.id=a.owner_id
 WHERE a.slot=which AND a.owner_id=auth.uid() AND a.session_id::text=auth.jwt()->>'session_id'
 AND auth.jwt()->>'role'='authenticated' AND auth.jwt()->>'aal'='aal2' AND s.aal::text='aal2' AND (s.not_after IS NULL OR s.not_after>clock_timestamp())
 AND u.email=a.expected_email AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp())
 AND NOT u.is_anonymous AND u.raw_app_meta_data->>'hc_notification_fixture_slot'=a.slot
 AND u.raw_app_meta_data->>'hc_notification_fixture_permit'=(SELECT permit_id::text FROM hoopcheck_notification_web_compat_private.permit WHERE singleton));
$f$;
-- Only DM2 inserts are intercepted. Other categories and nonfixture DM sends
-- retain original behavior. Exact actor/session/source predicate; expired or
-- absent permit suppresses every DM2 insertion while fixture guard installed.
CREATE FUNCTION hoopcheck_notification_web_compat_private.notice_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_notification_web_compat_private.permit%ROWTYPE; a uuid; b uuid;
BEGIN
 IF NEW.target_type<>'dm2_conversation' THEN RETURN NEW; END IF;
 SELECT * INTO p FROM hoopcheck_notification_web_compat_private.permit WHERE singleton;
 SELECT owner_id INTO a FROM hoopcheck_notification_web_compat_private.actor WHERE slot='A';
 SELECT owner_id INTO b FROM hoopcheck_notification_web_compat_private.actor WHERE slot='B';
 IF p.state IS DISTINCT FROM 'armed' OR p.expires_at<=clock_timestamp() OR a IS NULL OR b IS NULL
 OR NOT hoopcheck_notification_web_compat_private.signed_slot('A')
 OR NEW.user_id IS DISTINCT FROM b OR NEW.target_id IS DISTINCT FROM p.conversation_id
 OR NOT coalesce(NEW.id=ANY(p.message_ids),false)
 OR NEW.notification_type IS DISTINCT FROM (CASE WHEN NEW.id=p.message_ids[1] THEN 'dm2_request' ELSE 'dm2_message' END)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.messages m WHERE m.id=NEW.id AND m.conversation_id=p.conversation_id AND m.sender_id=a AND m.body='NOTIFICATION-SYNTHETIC' AND m.reply_to_id IS NULL)
 THEN RETURN NULL; END IF;
 RETURN NEW;
END $f$;
-- Reject only activity that attempts to involve a marked fixture actor.
CREATE FUNCTION hoopcheck_notification_web_compat_private.conversation_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_notification_web_compat_private.permit%ROWTYPE; a uuid; b uuid; fixture boolean;
BEGIN
 SELECT * INTO p FROM hoopcheck_notification_web_compat_private.permit WHERE singleton;
 SELECT owner_id INTO a FROM hoopcheck_notification_web_compat_private.actor WHERE slot='A';
 SELECT owner_id INTO b FROM hoopcheck_notification_web_compat_private.actor WHERE slot='B';
 IF TG_OP='DELETE' THEN
  fixture:=EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor x WHERE x.owner_id IN(OLD.participant_a_id,OLD.participant_b_id));
  IF NOT fixture THEN RETURN OLD; END IF;
  IF p.state='cleaning' AND auth.jwt()->>'role'='service_role' AND OLD.id=p.conversation_id AND OLD.participant_a_id=least(a,b) AND OLD.participant_b_id=greatest(a,b) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Fixture conversation deletion held' USING ERRCODE='42501';
 END IF;
 fixture:=EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor x WHERE x.owner_id IN(NEW.participant_a_id,NEW.participant_b_id) OR (TG_OP='UPDATE' AND x.owner_id IN(OLD.participant_a_id,OLD.participant_b_id)));
 IF NOT fixture THEN RETURN NEW; END IF;
 SELECT * INTO p FROM hoopcheck_notification_web_compat_private.permit WHERE singleton FOR UPDATE NOWAIT;
 IF a IS NULL OR b IS NULL OR NEW.participant_a_id<>least(a,b) OR NEW.participant_b_id<>greatest(a,b) OR NEW.started_by<>a OR p.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Fixture conversation scope held' USING ERRCODE='42501'; END IF;
 IF TG_OP='INSERT' AND p.state='provisioned' AND p.conversation_id IS NULL AND hoopcheck_notification_web_compat_private.signed_slot('A') AND NEW.status='pending' THEN
  UPDATE hoopcheck_notification_web_compat_private.permit SET conversation_id=NEW.id WHERE singleton; RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND p.state='armed' AND NEW.id=p.conversation_id AND OLD.status='pending' AND NEW.status='pending' AND hoopcheck_notification_web_compat_private.signed_slot('A') THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Fixture conversation phase held' USING ERRCODE='42501';
END $f$;
CREATE FUNCTION hoopcheck_notification_web_compat_private.message_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_notification_web_compat_private.permit%ROWTYPE; a uuid; fixture boolean;
BEGIN
 SELECT * INTO p FROM hoopcheck_notification_web_compat_private.permit WHERE singleton;
 SELECT owner_id INTO a FROM hoopcheck_notification_web_compat_private.actor WHERE slot='A';
 IF TG_OP='DELETE' THEN
  fixture:=OLD.conversation_id=p.conversation_id OR EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor x WHERE x.owner_id=OLD.sender_id);
  IF fixture IS NOT TRUE THEN RETURN OLD; END IF;
  IF p.state='cleaning' AND auth.jwt()->>'role'='service_role' AND OLD.conversation_id=p.conversation_id AND OLD.id=ANY(p.message_ids) AND OLD.sender_id=a AND OLD.body='NOTIFICATION-SYNTHETIC' AND OLD.reply_to_id IS NULL THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Fixture message deletion held' USING ERRCODE='42501';
 END IF;
 fixture:=NEW.conversation_id=p.conversation_id OR EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor x WHERE x.owner_id=NEW.sender_id OR (TG_OP='UPDATE' AND x.owner_id=OLD.sender_id)) OR (TG_OP='UPDATE' AND OLD.conversation_id=p.conversation_id);
 IF fixture IS NOT TRUE THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' AND p.state='armed' AND p.expires_at>clock_timestamp() AND NEW.conversation_id=p.conversation_id AND NEW.id=ANY(p.message_ids) AND NEW.sender_id=a AND NEW.body='NOTIFICATION-SYNTHETIC' AND NEW.reply_to_id IS NULL AND hoopcheck_notification_web_compat_private.signed_slot('A') THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Fixture message scope held' USING ERRCODE='42501';
END $f$;
CREATE FUNCTION hoopcheck_notification_web_compat_private.block_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_notification_web_compat_private.permit%ROWTYPE; a uuid; b uuid; x uuid; y uuid;
BEGIN
 SELECT * INTO p FROM hoopcheck_notification_web_compat_private.permit WHERE singleton;
 SELECT owner_id INTO a FROM hoopcheck_notification_web_compat_private.actor WHERE slot='A';
 SELECT owner_id INTO b FROM hoopcheck_notification_web_compat_private.actor WHERE slot='B';
 IF TG_OP='DELETE' THEN x:=OLD.blocker_id;y:=OLD.blocked_id; ELSE x:=NEW.blocker_id;y:=NEW.blocked_id; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor s WHERE s.owner_id IN(x,y) OR (TG_OP='UPDATE' AND s.owner_id IN(OLD.blocker_id,OLD.blocked_id))) THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 RAISE EXCEPTION 'Fixture block scope held' USING ERRCODE='42501';
END $f$;
CREATE FUNCTION hoopcheck_notification_web_compat_private.legacy_contact_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor a WHERE a.owner_id IN(NEW.requester_id,NEW.player_id)) THEN RAISE EXCEPTION 'Fixture legacy contact held' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER aa_notification_fixture_notice_guard BEFORE INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION hoopcheck_notification_web_compat_private.notice_guard();
CREATE TRIGGER aa_notification_fixture_conversation_guard BEFORE INSERT OR UPDATE OR DELETE ON hoop_dm_private.conversations FOR EACH ROW EXECUTE FUNCTION hoopcheck_notification_web_compat_private.conversation_guard();
CREATE TRIGGER aa_notification_fixture_message_guard BEFORE INSERT OR UPDATE OR DELETE ON hoop_dm_private.messages FOR EACH ROW EXECUTE FUNCTION hoopcheck_notification_web_compat_private.message_guard();
CREATE TRIGGER aa_notification_fixture_block_guard BEFORE INSERT OR UPDATE OR DELETE ON public.user_blocks FOR EACH ROW EXECUTE FUNCTION hoopcheck_notification_web_compat_private.block_guard();
CREATE TRIGGER aa_notification_fixture_legacy_guard BEFORE INSERT OR UPDATE ON public.player_contact_requests FOR EACH ROW EXECUTE FUNCTION hoopcheck_notification_web_compat_private.legacy_contact_guard();
CREATE FUNCTION hoopcheck_notification_web_compat_private.fences_ok() RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT NOT EXISTS(SELECT FROM (VALUES ('public.notifications','aa_notification_fixture_notice_guard','hoopcheck_notification_web_compat_private.notice_guard()',7),
 ('hoop_dm_private.conversations','aa_notification_fixture_conversation_guard','hoopcheck_notification_web_compat_private.conversation_guard()',31),
 ('hoop_dm_private.messages','aa_notification_fixture_message_guard','hoopcheck_notification_web_compat_private.message_guard()',31),
 ('public.user_blocks','aa_notification_fixture_block_guard','hoopcheck_notification_web_compat_private.block_guard()',31),
 ('public.player_contact_requests','aa_notification_fixture_legacy_guard','hoopcheck_notification_web_compat_private.legacy_contact_guard()',23)) v(rel,n,sig,tgt)
 WHERE NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid=to_regclass(v.rel) AND t.tgname=v.n AND t.tgfoid=to_regprocedure(v.sig) AND t.tgtype=v.tgt AND t.tgenabled='O' AND NOT t.tgisinternal AND t.tgqual IS NULL AND t.tgnargs=0))
 AND NOT EXISTS(SELECT FROM (VALUES ('hoopcheck_notification_web_compat_private.notice_guard()','bf1fc021e0464f73d287ed4b26d211fa'),
 ('hoopcheck_notification_web_compat_private.conversation_guard()','aeaf9abb4b421bcb22d102e0e9c66bcb'),
 ('hoopcheck_notification_web_compat_private.message_guard()','f912ae940ec0066b73ef562c01b985f9'),
 ('hoopcheck_notification_web_compat_private.block_guard()','a2dc6ee2e3e35d691545c50bb6970783'),
 ('hoopcheck_notification_web_compat_private.legacy_contact_guard()','3380cac4570570615a7c4419bbcb4197'),
 ('hoopcheck_notification_web_compat_private.signed_slot(text)','1d9aa8a371ec3ff589500348b5ae2a7b')) v(sig,h)
 WHERE NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(v.sig) AND md5(p.prosrc)=v.h AND p.proowner='postgres'::regrole AND p.prosecdef AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres}'));
$f$;
CREATE FUNCTION hoopcheck_notification_web_compat_private.core_ok() RETURNS boolean LANGUAGE sql STABLE SET search_path TO pg_catalog,public AS $f$
 SELECT NOT EXISTS(SELECT FROM (VALUES ('hoop_dm_private.notice_eligible(uuid,uuid,uuid,text)','b4d7aba1819387610f110f79823ac800','08861e3f5c820888ef572ab83c87d33a',true,'s','{postgres=X/postgres}'),
 ('hoop_dm_private.enqueue_dm2_notice()','2719147701e28ef9934fe9f0d09ea16e','f17aec9c7c15598c69324acd0739553c',true,'v','{postgres=X/postgres}'),
 ('hoop_dm_private.actor()','87f93b2213e75504f5ddbe3924f56586','64f2610eba4cd7eb6911f5c98462670b',false,'s','{postgres=X/postgres}'),
 ('hoop_dm_private.member_ok(uuid)','ee511a0b29c4a1f678aa56677bff4b78','c72ba616f5e756aeecbc1edeba5d21be',false,'s','{postgres=X/postgres}'),
 ('public.hoop_dm_open(uuid)','d18c1c3ffa8185c898a1e08700123239','7fce2d549036c568d13bf6bd59f14219',true,'v','{postgres=X/postgres,authenticated=X/postgres}'),
 ('public.hoop_dm_send(uuid,uuid,text,uuid)','6c48fa924a28d31cbcb0b1a404ffb811','5fe16f2cde73813599a5b6a206d71651',true,'v','{postgres=X/postgres,authenticated=X/postgres}'),
 ('public.hoop_dm_block(uuid)','c8550c1074d3f89c473a5867e5fc1265','eefc9a686dda0b7b81f9ab630c04f0ad',true,'v','{postgres=X/postgres,authenticated=X/postgres}'),
 ('public.hoop_dm_accept(uuid)','f934e1313c70bed766407d0179651f26','f15f512dbb1afabc7efb3cd0ae5ff94f',true,'v','{postgres=X/postgres,authenticated=X/postgres}'),
 ('public.hoop_dm_conversation_state(uuid,boolean,boolean,boolean,boolean)','eee12a049a23e8f84874a896dca94619','b2815f79424704408e57a1e8d00dd139',true,'v','{postgres=X/postgres,authenticated=X/postgres}')) v(sig,h,d,def,v,acl)
 WHERE NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(v.sig) AND md5(p.prosrc)=v.h AND md5(pg_get_functiondef(p.oid))=v.d AND p.proowner='postgres'::regrole AND p.prosecdef=v.def AND p.provolatile::text=v.v AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text=v.acl));
$f$;
CREATE FUNCTION hoopcheck_notification_web_compat_private.retirement_graph_ok()
RETURNS boolean LANGUAGE sql STABLE SET search_path TO pg_catalog,public AS $f$
 WITH RECURSIVE rels(oid) AS (
 SELECT unnest(ARRAY['hoop_dm_private.conversations'::regclass,'hoop_dm_private.messages'::regclass,'public.notifications'::regclass,'public.user_blocks'::regclass]::oid[])
 UNION SELECT c.conrelid FROM pg_constraint c JOIN rels r ON c.confrelid=r.oid WHERE c.contype='f' AND c.confdeltype IN ('c','n','d')
 ), keys AS (SELECT c.conrelid::regclass::text tbl,c.conname::text,pg_get_constraintdef(c.oid,true) def FROM pg_constraint c WHERE c.contype='f' AND c.confrelid IN(SELECT oid FROM rels)),
 expected_keys(tbl,conname,def) AS (VALUES ('hoop_dm_private.machine_scans','machine_scans_attachment_id_fkey','FOREIGN KEY (attachment_id) REFERENCES hoop_dm_private.message_attachments(id) ON DELETE CASCADE'),
('hoop_dm_private.message_attachments','message_attachments_conversation_id_fkey','FOREIGN KEY (conversation_id) REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE'),
('hoop_dm_private.message_attachments','message_attachments_message_id_fkey','FOREIGN KEY (message_id) REFERENCES hoop_dm_private.messages(id) ON DELETE CASCADE'),
('hoop_dm_private.message_checks','message_checks_message_id_fkey','FOREIGN KEY (message_id) REFERENCES hoop_dm_private.messages(id) ON DELETE CASCADE'),
('hoop_dm_private.message_hidden','message_hidden_message_id_fkey','FOREIGN KEY (message_id) REFERENCES hoop_dm_private.messages(id) ON DELETE CASCADE'),
('hoop_dm_private.messages','messages_conversation_id_fkey','FOREIGN KEY (conversation_id) REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE'),
('hoop_dm_private.messages','messages_reply_to_id_fkey','FOREIGN KEY (reply_to_id) REFERENCES hoop_dm_private.messages(id) ON DELETE SET NULL'),
('hoop_dm_private.participant_state','participant_state_conversation_id_fkey','FOREIGN KEY (conversation_id) REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE'),
('hoop_dm_signals','hoop_dm_signals_conversation_id_fkey','FOREIGN KEY (conversation_id) REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE'),
('hoopcheck_push_private.deliveries','deliveries_notice_id_fkey','FOREIGN KEY (notice_id) REFERENCES notifications(id) ON DELETE CASCADE'),
('hoopcheck_push_private.provider_tickets','provider_tickets_notice_id_device_id_fkey','FOREIGN KEY (notice_id, device_id) REFERENCES hoopcheck_push_private.deliveries(notice_id, device_id) ON DELETE CASCADE'),
('hoopfeed_check_alert_private.source','source_notice_id_fkey','FOREIGN KEY (notice_id) REFERENCES notifications(id) ON DELETE CASCADE'),
('hoopfeed_comment_alert_private.source','source_notice_id_fkey','FOREIGN KEY (notice_id) REFERENCES notifications(id) ON DELETE CASCADE')),
 trigs AS (SELECT t.tgrelid::regclass::text tbl,t.tgname::text,t.tgenabled::text,pg_get_triggerdef(t.oid,true) def,p.oid::regprocedure::text func,md5(p.prosrc) body,md5(pg_get_functiondef(p.oid)) full_def FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE NOT t.tgisinternal AND t.tgrelid IN (SELECT oid FROM rels) AND (t.tgtype&8)=8 AND p.pronamespace IS DISTINCT FROM to_regnamespace('hoopcheck_notification_web_compat_private')),
 expected_trigs(tbl,tgname,tgenabled,def,func,body,full_def) AS (VALUES ('hoop_dm_private.conversations','retire_dm2_conversation_notices','O','CREATE TRIGGER retire_dm2_conversation_notices BEFORE DELETE ON hoop_dm_private.conversations FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.retire_dm2_conversation_notices()','hoop_dm_private.retire_dm2_conversation_notices()','048fed41e96b2f4f7de6d407a8beb009','86b1b4734946b366b1955bd49f2b7f4e'),
('hoop_dm_private.messages','retire_dm2_deleted_message_notice','O','CREATE TRIGGER retire_dm2_deleted_message_notice BEFORE DELETE ON hoop_dm_private.messages FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.retire_dm2_deleted_message_notice()','hoop_dm_private.retire_dm2_deleted_message_notice()','1733f79bcbf4357fa051328e70c60305','8b0668408369aa70d9b568b254c85500'),
('hoopfeed_check_alert_private.source','retire_check_notice','O','CREATE TRIGGER retire_check_notice AFTER DELETE ON hoopfeed_check_alert_private.source FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.retire_exact()','hoopfeed_check_alert_private.retire_exact()','34b8fa7fcd07d97f2974380139e97815','7ef4cb7a6a6c3d9928f09a1133a86167'),
('hoopfeed_comment_alert_private.source','retire_comment_alert_notice','O','CREATE TRIGGER retire_comment_alert_notice AFTER DELETE ON hoopfeed_comment_alert_private.source FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_exact()','hoopfeed_comment_alert_private.retire_exact()','b27d52d4054c6d566f1bbaff9ed970c8','4e34a78065309891d90ee67ea3a5b9ed'),
('user_blocks','hoop_dm_block_changed','O','CREATE TRIGGER hoop_dm_block_changed AFTER INSERT OR DELETE ON user_blocks FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.block_changed()','hoop_dm_private.block_changed()','772dbc1d09bf3e01002cf4cbec956bb1','7cba90ed9e1816f12764e669240bae27'),
('user_blocks','retire_comment_alert_block_pair','O','CREATE TRIGGER retire_comment_alert_block_pair AFTER INSERT OR DELETE ON user_blocks FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_block_pair()','hoopfeed_comment_alert_private.retire_block_pair()','9f522335749195895cc242ecadcb9ea0','d334c457ea6fc65b9aa5ca6005aceb01'))
 SELECT NOT EXISTS((SELECT * FROM keys EXCEPT SELECT * FROM expected_keys) UNION ALL (SELECT * FROM expected_keys EXCEPT SELECT * FROM keys))
 AND NOT EXISTS((SELECT * FROM trigs EXCEPT SELECT * FROM expected_trigs) UNION ALL (SELECT * FROM expected_trigs EXCEPT SELECT * FROM trigs))
 AND (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.retire_dm2_source_notice(uuid,uuid,uuid)')) IS NOT DISTINCT FROM '98b73259f856e336436b89f0198480b3';
$f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_notification_web_compat_private FROM PUBLIC,anon,authenticated,service_role;
-- Only fixed, bound service actions; no arbitrary SQL, no caller-qualified DDL.
CREATE FUNCTION public.notification_dm2_web_compat_once(p_permit uuid,p_run bigint,p_revision text,p_action text,p_args jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_notification_web_compat_private.permit%ROWTYPE; x hoopcheck_notification_web_compat_private.actor%ROWTYPE; a uuid; b uuid; v_owner uuid; v_session uuid; v_slot text; pairs text; rowscope text; fence text; ans jsonb; msg uuid; has_source boolean; has_notice boolean; arm_hash text; c uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_args IS NULL OR jsonb_typeof(p_args)<>'object' OR p_action NOT IN('reserve','actor','provisioned','bind','arm','physical','browser','disarm','resolve','restore','clean','seal') THEN RAISE EXCEPTION 'Held' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT p FROM hoopcheck_notification_web_compat_private.permit WHERE singleton AND permit_id=p_permit AND github_run=p_run AND revision=p_revision FOR UPDATE NOWAIT;
 IF p.state IN('sealed','held') OR (p.recovery_claimed AND p_action NOT IN('disarm','resolve','restore','clean','seal')) OR (p_action NOT IN('disarm','resolve','restore','clean','seal') AND p.expires_at<=clock_timestamp()) THEN RAISE EXCEPTION 'Permit sealed or expired' USING ERRCODE='42501'; END IF;
 IF p_action IN('reserve','actor','provisioned','bind','arm','physical','browser','seal') AND hoopcheck_notification_web_compat_private.history_unchanged() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Historical proof drift; fresh run held' USING ERRCODE='42501'; END IF;
 IF p_action IN('actor','provisioned','bind','arm','physical','browser','seal') AND hoopcheck_notification_web_compat_private.marker_scope_ok(p_permit) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Unexpected marker scope; fresh run held' USING ERRCODE='42501'; END IF;
 SELECT s.owner_id INTO a FROM hoopcheck_notification_web_compat_private.actor s WHERE s.slot='A';
 SELECT s.owner_id INTO b FROM hoopcheck_notification_web_compat_private.actor s WHERE s.slot='B';
 ans:=jsonb_build_object('project','oibsppyngtbfaitlxlvl','permit',p_permit,'run',p_run::text,'revision',p_revision);
 IF p_action='reserve' THEN
  IF (SELECT count(*) FROM jsonb_object_keys(p_args))<>1 OR p_args->>'expiresAt' IS DISTINCT FROM to_char(p.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') OR p.state<>'prepared' OR p.expires_at>clock_timestamp()+interval '15 minutes' OR p.conversation_id IS NOT NULL OR p.scope_installed OR p.browser_passed OR p.recovery_claimed OR p.proof_complete
  OR (SELECT count(DISTINCT z) FROM unnest(p.message_ids) z)<>1
  OR EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor) OR EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.physical_proof)
  OR hoopcheck_notification_web_compat_private.history_unchanged() IS DISTINCT FROM true OR hoopcheck_notification_web_compat_private.only_historical_marker() IS DISTINCT FROM true
  OR EXISTS(SELECT FROM hoopcheck_notification_qualification_private.permit h WHERE h.permit_id=p_permit OR h.github_run=p_run OR h.revision=p_revision OR h.message_ids&&p.message_ids)
  OR EXISTS(SELECT FROM hoopcheck_notification_qualification_private.recovery_approval r WHERE r.github_run=p_run OR r.revision=p_revision)
  OR EXISTS(SELECT FROM hoopcheck_notification_retry_private.permit h WHERE h.permit_id=p_permit OR h.github_run=p_run OR h.revision=p_revision OR h.message_ids&&p.message_ids)
  OR EXISTS(SELECT FROM public.notifications)
  OR EXISTS(SELECT FROM hoop_dm_private.messages WHERE id=ANY(p.message_ids))
  OR NOT hoopcheck_notification_web_compat_private.policy_pins_ok(false) OR NOT hoopcheck_notification_web_compat_private.fences_ok() OR NOT hoopcheck_notification_web_compat_private.core_ok()
  OR hoopcheck_notification_web_compat_private.retirement_graph_ok() IS DISTINCT FROM true OR NOT hoopcheck_notification_web_compat_private.other_holds()
  OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled)
  THEN RAISE EXCEPTION 'Reservation held'; END IF;
  INSERT INTO hoopcheck_notification_web_compat_private.actor(slot,expected_email)
  SELECT v,'hc-notification-'||p_permit::text||'-'||lower(v)||'@example.invalid' FROM unnest(ARRAY['A','B','C']) v;
  UPDATE hoopcheck_notification_web_compat_private.permit SET state='reserved' WHERE singleton;
  RETURN ans||jsonb_build_object('state','reserved','expiresAt',to_char(p.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'messageIds',p.message_ids,'allNoticeGatesDark',true,'dm2OsOff',true,'groupsOff',true,'producerFencePresent',true);
 END IF;
 IF p_action='actor' THEN
  IF p.state<>'reserved' OR (SELECT count(*) FROM jsonb_object_keys(p_args))<>3 THEN RAISE EXCEPTION 'Actor scope held'; END IF;
  v_slot:=p_args->>'slot';v_owner:=(p_args->>'owner')::uuid;v_session:=(p_args->>'session')::uuid;
  SELECT * INTO STRICT x FROM hoopcheck_notification_web_compat_private.actor s WHERE s.slot=v_slot FOR UPDATE;
  IF x.owner_id IS NOT NULL OR v_owner IS NULL OR v_session IS NULL
   OR NOT EXISTS(SELECT FROM auth.users u JOIN auth.sessions s ON s.user_id=u.id WHERE u.id=v_owner AND s.id=v_session AND s.aal::text='aal2' AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) AND u.email=x.expected_email AND u.email_confirmed_at IS NOT NULL AND u.role='authenticated' AND NOT u.is_anonymous AND u.raw_app_meta_data->>'hc_notification_fixture_permit'=p_permit::text AND u.raw_app_meta_data->>'hc_notification_fixture_slot'=v_slot)
   OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=v_owner AND s.id<>v_session)
   OR EXISTS(SELECT FROM public.profiles pr WHERE pr.id=v_owner)
   OR EXISTS(SELECT FROM public.admin_roles r WHERE r.user_id=v_owner)
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=v_owner)
   THEN RAISE EXCEPTION 'Actual synthetic actor proof held'; END IF;
  UPDATE hoopcheck_notification_web_compat_private.actor s SET owner_id=v_owner,session_id=v_session WHERE s.slot=v_slot;
  INSERT INTO public.profiles(id,display_name,account_type,profile_visibility,is_adult,moderation_status) VALUES(v_owner,'NOTIFICATION-SYNTHETIC-'||v_slot,'player',CASE WHEN v_slot='C' THEN 'private' ELSE 'public' END,true,'normal');
  RETURN ans||jsonb_build_object('state','actor_bound','slot',v_slot);
 END IF;
 IF p_action='provisioned' THEN
  IF p_args<>'{}'::jsonb OR p.state<>'reserved' OR (SELECT count(*) FROM hoopcheck_notification_web_compat_private.actor WHERE owner_id IS NOT NULL AND session_id IS NOT NULL)<>3
  OR EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor s WHERE NOT EXISTS(SELECT FROM public.profiles pr WHERE pr.id=s.owner_id AND pr.is_adult AND pr.moderation_status='normal' AND pr.profile_visibility=CASE WHEN s.slot='C' THEN 'private' ELSE 'public' END AND pr.account_type='player'))
  THEN RAISE EXCEPTION 'Provisioned proof held'; END IF;
  UPDATE hoopcheck_notification_web_compat_private.permit SET state='provisioned' WHERE singleton;
  RETURN ans||jsonb_build_object('state','provisioned');
 END IF;
 IF p_action='bind' THEN
  c:=(p_args->>'conversation')::uuid;
  IF p.state<>'provisioned' OR (SELECT count(*) FROM jsonb_object_keys(p_args))<>3 OR c IS DISTINCT FROM p.conversation_id OR (p_args->>'actor')::uuid IS DISTINCT FROM a OR (p_args->>'recipient')::uuid IS DISTINCT FROM b
   OR NOT EXISTS(SELECT FROM hoop_dm_private.conversations z WHERE z.id=c AND z.participant_a_id=least(a,b) AND z.participant_b_id=greatest(a,b) AND z.started_by=a AND z.status='pending')
   OR EXISTS(SELECT FROM hoop_dm_private.messages WHERE conversation_id=c)
   THEN RAISE EXCEPTION 'Conversation bind held'; END IF;
  UPDATE hoopcheck_notification_web_compat_private.permit SET state='bound' WHERE singleton;
  RETURN ans||jsonb_build_object('state','bound','conversation',c,'actor',a,'recipient',b);
 END IF;
 IF p_action='arm' THEN
  arm_hash:=p_args->>'scopeSha256';
  IF p.state<>'bound' OR (SELECT count(*) FROM jsonb_object_keys(p_args))<>1 OR arm_hash IS NULL OR arm_hash!~'^[a-f0-9]{64}$'
  OR NOT hoopcheck_notification_web_compat_private.other_holds() OR NOT hoopcheck_notification_web_compat_private.policy_pins_ok(false) OR NOT hoopcheck_notification_web_compat_private.fences_ok() OR NOT hoopcheck_notification_web_compat_private.core_ok()
  OR EXISTS(SELECT FROM public.notifications) OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled)
  THEN RAISE EXCEPTION 'Arm held'; END IF;
  LOCK TABLE public.notifications IN ACCESS EXCLUSIVE MODE NOWAIT;
  SELECT string_agg(format('(auth.uid()=%L::uuid AND auth.jwt()->>''session_id''=%L)',s.owner_id,s.session_id),' OR ' ORDER BY s.slot) INTO pairs FROM hoopcheck_notification_web_compat_private.actor s;
  SELECT string_agg(format('(user_id=%L::uuid AND id=%L::uuid AND target_id=%L::uuid AND notification_type=%L AND target_type=''dm2_conversation'')',b,z.id,p.conversation_id,CASE WHEN z.ord=1 THEN 'dm2_request' ELSE 'dm2_message' END),' OR ' ORDER BY z.ord) INTO rowscope FROM unnest(p.message_ids) WITH ORDINALITY z(id,ord);
  fence:=format('(clock_timestamp()<%L::timestamptz AND (%s) AND user_id=auth.uid() AND (%s))',p.expires_at,pairs,rowscope);
  EXECUTE 'CREATE POLICY notification_qualification_exact_fixture ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated USING ('||fence||') WITH CHECK ('||fence||')';
  EXECUTE 'ALTER POLICY isolated_conversation_only ON public.notifications USING ((target_type=''conversation'' AND notification_type=''chat_message'') OR '||fence||') WITH CHECK ((target_type=''conversation'' AND notification_type=''chat_message'') OR '||fence||')';
  ALTER POLICY hoopchat_notification_visibility ON public.notifications USING (target_type<>'conversation') WITH CHECK (target_type<>'conversation');
  CREATE POLICY hoop_dm_notice_web_client_compatibility ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated
   USING (target_type <> 'dm2_conversation' OR CASE WHEN nullif(current_setting('request.headers',true),'') IS JSON OBJECT WITH UNIQUE KEYS THEN coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-client-info','')='hoopcheck-web-dm2-v1' ELSE false END)
   WITH CHECK (target_type <> 'dm2_conversation' OR CASE WHEN nullif(current_setting('request.headers',true),'') IS JSON OBJECT WITH UNIQUE KEYS THEN coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-client-info','')='hoopcheck-web-dm2-v1' ELSE false END);
  GRANT SELECT(id,user_id,target_type,target_id,notification_type,title,body,read_at,created_at), UPDATE(read_at) ON public.notifications TO authenticated;
  IF NOT hoopcheck_notification_web_compat_private.policy_pins_ok(true)
   OR hoopcheck_notification_web_compat_private.policy_digest('hoop_dm_notice_web_client_compatibility') IS DISTINCT FROM '609972f7de8085cb110e2180fa330118'
   OR has_table_privilege('authenticated','public.notifications','SELECT') OR has_table_privilege('authenticated','public.notifications','UPDATE') OR has_table_privilege('authenticated','public.notifications','INSERT') OR has_table_privilege('authenticated','public.notifications','DELETE') THEN RAISE EXCEPTION 'Scope postcondition held'; END IF;
  IF EXISTS(SELECT FROM pg_attribute q WHERE q.attrelid='public.notifications'::regclass AND q.attnum>0 AND NOT q.attisdropped AND (has_column_privilege('authenticated',q.attrelid,q.attnum,'SELECT') IS DISTINCT FROM (q.attname=ANY(ARRAY['id','user_id','target_type','target_id','notification_type','title','body','read_at','created_at'])) OR has_column_privilege('authenticated',q.attrelid,q.attnum,'UPDATE') IS DISTINCT FROM (q.attname='read_at'))) THEN RAISE EXCEPTION 'Exact column scope held'; END IF;
  UPDATE hoopcheck_notification_web_compat_private.permit SET state='armed',scope_sha256=arm_hash,scope_installed=true,fixture_hash=hoopcheck_notification_web_compat_private.policy_digest('notification_qualification_exact_fixture'),isolation_hash=hoopcheck_notification_web_compat_private.policy_digest('isolated_conversation_only'),legacy_hash=hoopcheck_notification_web_compat_private.policy_digest('hoopchat_notification_visibility'),capability_hash=hoopcheck_notification_web_compat_private.policy_digest('hoop_dm_notice_web_client_compatibility') WHERE singleton;
  UPDATE hoop_dm_private.notice_config SET enabled=true WHERE singleton AND NOT enabled;
  RETURN ans||jsonb_build_object('state','armed','scopeSha256',arm_hash,'dm2InAppOnly',true,'unrelatedDm2NoticeSuppressed',true,'dm2OsOff',true,'groupsOff',true);
 END IF;
 IF p_action='physical' THEN
  msg:=(p_args->>'message')::uuid;
  IF p.state<>'armed' OR NOT hoopcheck_notification_web_compat_private.fences_ok() OR NOT hoopcheck_notification_web_compat_private.core_ok() OR NOT hoopcheck_notification_web_compat_private.other_holds() OR (SELECT count(*) FROM jsonb_object_keys(p_args))<>1 OR NOT coalesce(msg=ANY(p.message_ids),false) THEN RAISE EXCEPTION 'Physical proof held'; END IF;
  IF EXISTS(SELECT FROM hoop_dm_private.messages m WHERE m.id=msg AND (m.conversation_id<>p.conversation_id OR m.sender_id<>a OR m.body<>'NOTIFICATION-SYNTHETIC' OR m.reply_to_id IS NOT NULL))
  OR EXISTS(SELECT FROM public.notifications n WHERE n.id=msg AND (n.target_id<>p.conversation_id OR n.user_id<>b OR n.target_type<>'dm2_conversation' OR n.notification_type<>(CASE WHEN msg=p.message_ids[1] THEN 'dm2_request' ELSE 'dm2_message' END))) THEN RAISE EXCEPTION 'Physical source mismatch'; END IF;
  SELECT EXISTS(SELECT FROM hoop_dm_private.messages m WHERE m.id=msg),EXISTS(SELECT FROM public.notifications n WHERE n.id=msg) INTO has_source,has_notice;
  INSERT INTO hoopcheck_notification_web_compat_private.physical_proof(message_id,source_present,notice_present) VALUES(msg,has_source,has_notice);
  RETURN ans||jsonb_build_object('state','physical','message',msg,'sourcePresent',has_source,'noticePresent',has_notice);
 END IF;
 IF p_action='browser' THEN
  IF p.state<>'armed' OR p.browser_passed OR (SELECT count(*) FROM jsonb_object_keys(p_args))<>2 OR (p_args->>'message')::uuid IS DISTINCT FROM p.message_ids[1] OR p_args->>'receipt' IS DISTINCT FROM 'actual_browser_cors_header_recipient_badge_mark_pass'
  OR NOT EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.physical_proof WHERE message_id=p.message_ids[1] AND source_present AND notice_present)
  OR NOT EXISTS(SELECT FROM public.notifications WHERE id=p.message_ids[1] AND user_id=b AND target_id=p.conversation_id AND target_type='dm2_conversation' AND notification_type='dm2_request' AND read_at IS NOT NULL)
  OR hoopcheck_notification_web_compat_private.other_holds() IS DISTINCT FROM true OR hoopcheck_notification_web_compat_private.fences_ok() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Browser proof held'; END IF;
  UPDATE hoopcheck_notification_web_compat_private.permit SET browser_passed=true WHERE singleton;
  RETURN ans||jsonb_build_object('state','browser_proved','message',p.message_ids[1]);
 END IF;
 IF p_action='disarm' THEN
  IF p_args<>'{}'::jsonb OR p.state NOT IN('reserved','provisioned','bound','armed') THEN RAISE EXCEPTION 'Disarm held'; END IF;
  UPDATE hoop_dm_private.notice_config SET enabled=false WHERE singleton;
  UPDATE hoopcheck_notification_web_compat_private.permit SET state='cleaning' WHERE singleton;
  RETURN ans||jsonb_build_object('state','cleaning');
 END IF;
 IF p_action='resolve' THEN
  IF p.state<>'cleaning' OR p_args<>'{}'::jsonb OR EXISTS(SELECT FROM auth.users u WHERE u.raw_app_meta_data->>'hc_notification_fixture_permit'=p_permit::text AND NOT EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor s WHERE u.email=s.expected_email AND u.raw_app_meta_data->>'hc_notification_fixture_slot'=s.slot AND (s.owner_id IS NULL OR s.owner_id=u.id))) THEN RAISE EXCEPTION 'Actor recovery scope held'; END IF;
  RETURN ans||jsonb_build_object('state','resolved','actors',coalesce((SELECT jsonb_agg(jsonb_build_object('slot',s.slot,'owner',u.id) ORDER BY s.slot) FROM hoopcheck_notification_web_compat_private.actor s JOIN auth.users u ON u.email=s.expected_email AND u.raw_app_meta_data->>'hc_notification_fixture_permit'=p_permit::text AND u.raw_app_meta_data->>'hc_notification_fixture_slot'=s.slot AND (s.owner_id IS NULL OR s.owner_id=u.id)),'[]'::jsonb));
 END IF;
 IF p_action='restore' THEN
  IF p_args<>'{}'::jsonb OR p.state<>'cleaning' OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled) THEN RAISE EXCEPTION 'Clean held'; END IF;
  LOCK TABLE public.notifications IN ACCESS EXCLUSIVE MODE NOWAIT;
  IF p.scope_installed THEN
   IF NOT hoopcheck_notification_web_compat_private.policy_pins_ok(true) OR p.fixture_hash IS NULL OR p.isolation_hash IS NULL OR p.legacy_hash IS NULL OR p.capability_hash IS NULL OR hoopcheck_notification_web_compat_private.policy_digest('hoop_dm_notice_web_client_compatibility') IS DISTINCT FROM p.capability_hash OR hoopcheck_notification_web_compat_private.policy_digest('notification_qualification_exact_fixture') IS DISTINCT FROM p.fixture_hash OR hoopcheck_notification_web_compat_private.policy_digest('isolated_conversation_only') IS DISTINCT FROM p.isolation_hash OR hoopcheck_notification_web_compat_private.policy_digest('hoopchat_notification_visibility') IS DISTINCT FROM p.legacy_hash THEN RAISE EXCEPTION 'Restore preimage held'; END IF;
   REVOKE SELECT(id,user_id,target_type,target_id,notification_type,title,body,read_at,created_at), UPDATE(read_at) ON public.notifications FROM authenticated;
   ALTER POLICY isolated_conversation_only ON public.notifications USING ((target_type='conversation' AND notification_type='chat_message')) WITH CHECK ((target_type='conversation' AND notification_type='chat_message'));
   ALTER POLICY hoopchat_notification_visibility ON public.notifications USING ((target_type<>'conversation' OR (user_id=(SELECT auth.uid()) AND (SELECT public.confirm_active_account_session()) AND (SELECT hoopcheck_security.mfa_satisfied()) AND EXISTS(SELECT FROM public.player_contact_messages m JOIN public.player_contact_requests r ON r.id=m.request_id WHERE m.id=notifications.id AND m.request_id=notifications.target_id AND m.sender_id<>notifications.user_id AND r.status='accepted' AND (notifications.user_id=r.requester_id OR notifications.user_id=r.player_id))))) WITH CHECK ((target_type<>'conversation' OR (user_id=(SELECT auth.uid()) AND (SELECT public.confirm_active_account_session()) AND (SELECT hoopcheck_security.mfa_satisfied()) AND EXISTS(SELECT FROM public.player_contact_messages m JOIN public.player_contact_requests r ON r.id=m.request_id WHERE m.id=notifications.id AND m.request_id=notifications.target_id AND m.sender_id<>notifications.user_id AND r.status='accepted' AND (notifications.user_id=r.requester_id OR notifications.user_id=r.player_id)))));
   DROP POLICY notification_qualification_exact_fixture ON public.notifications;
   DROP POLICY hoop_dm_notice_web_client_compatibility ON public.notifications;
  END IF;
  IF NOT hoopcheck_notification_web_compat_private.policy_pins_ok(false) THEN RAISE EXCEPTION 'Original policy/ACL restoration held'; END IF;
  UPDATE hoopcheck_notification_web_compat_private.permit SET scope_installed=false WHERE singleton;
  RETURN ans||jsonb_build_object('state','restored');
 END IF;
 IF p_action='clean' THEN
  IF p_args<>'{}'::jsonb OR p.state<>'cleaning' OR p.scope_installed OR NOT hoopcheck_notification_web_compat_private.policy_pins_ok(false) OR NOT hoopcheck_notification_web_compat_private.fences_ok() OR NOT hoopcheck_notification_web_compat_private.core_ok() OR hoopcheck_notification_web_compat_private.retirement_graph_ok() IS DISTINCT FROM true OR NOT hoopcheck_notification_web_compat_private.other_holds() OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled) THEN RAISE EXCEPTION 'Clean held'; END IF;
  IF p.conversation_id IS NOT NULL THEN
   IF EXISTS(SELECT FROM hoop_dm_private.conversations z WHERE z.id=p.conversation_id AND (z.participant_a_id<>least(a,b) OR z.participant_b_id<>greatest(a,b) OR z.started_by<>a))
    OR EXISTS(SELECT FROM hoop_dm_private.messages m WHERE m.conversation_id=p.conversation_id AND (NOT m.id=ANY(p.message_ids) OR m.sender_id<>a OR m.body<>'NOTIFICATION-SYNTHETIC' OR m.reply_to_id IS NOT NULL))
    OR EXISTS(SELECT FROM hoop_dm_private.messages WHERE reply_to_id=ANY(p.message_ids) AND conversation_id<>p.conversation_id)
    OR EXISTS(SELECT FROM hoop_dm_private.message_attachments WHERE conversation_id=p.conversation_id OR message_id=ANY(p.message_ids))
    OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.source WHERE notice_id=ANY(p.message_ids) OR actor_id IN(a,b) OR recipient_id IN(a,b))
    OR EXISTS(SELECT FROM hoopfeed_check_alert_private.source WHERE notice_id=ANY(p.message_ids) OR actor_id IN(a,b) OR recipient_id IN(a,b))
    OR EXISTS(SELECT FROM hoop_dm_private.message_checks WHERE message_id=ANY(p.message_ids))
    OR EXISTS(SELECT FROM hoop_dm_private.message_hidden WHERE message_id=ANY(p.message_ids))
    OR EXISTS(SELECT FROM public.hoop_dm_signals WHERE conversation_id=p.conversation_id AND member_id NOT IN(a,b))
    OR EXISTS(SELECT FROM hoopcheck_push_private.deliveries WHERE notice_id=ANY(p.message_ids))
    THEN RAISE EXCEPTION 'Exact fixture source disposition held'; END IF;
   IF EXISTS(SELECT FROM public.user_blocks WHERE blocker_id IN(a,b) OR blocked_id IN(a,b)) THEN RAISE EXCEPTION 'Unexpected web compatibility fixture block held'; END IF;
   DELETE FROM hoop_dm_private.conversations WHERE id=p.conversation_id AND participant_a_id=least(a,b) AND participant_b_id=greatest(a,b);
  END IF;
  IF EXISTS(SELECT FROM public.notifications WHERE id=ANY(p.message_ids)) OR EXISTS(SELECT FROM hoop_dm_private.messages WHERE id=ANY(p.message_ids)) OR EXISTS(SELECT FROM hoop_dm_private.conversations WHERE id=p.conversation_id) THEN RAISE EXCEPTION 'Exact source absence held'; END IF;
  UPDATE public.profiles pr SET profile_visibility='private' WHERE pr.id IN(SELECT s.owner_id FROM hoopcheck_notification_web_compat_private.actor s WHERE s.owner_id IS NOT NULL);
  UPDATE hoopcheck_notification_web_compat_private.permit SET scope_installed=false WHERE singleton;
  RETURN ans||jsonb_build_object('state','cleaned');
 END IF;
 IF p_action='seal' THEN
  IF p_args<>'{}'::jsonb OR p.state<>'cleaning' OR p.scope_installed OR NOT hoopcheck_notification_web_compat_private.policy_pins_ok(false) OR NOT hoopcheck_notification_web_compat_private.fences_ok() OR NOT hoopcheck_notification_web_compat_private.core_ok() OR hoopcheck_notification_web_compat_private.retirement_graph_ok() IS DISTINCT FROM true OR NOT hoopcheck_notification_web_compat_private.other_holds()
   OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled)
   OR EXISTS(SELECT FROM auth.users u WHERE u.raw_app_meta_data->>'hc_notification_fixture_permit'=p_permit::text AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp() OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=u.id) OR EXISTS(SELECT FROM auth.refresh_tokens t WHERE t.user_id::text=u.id::text)))
   OR EXISTS(SELECT FROM public.notifications WHERE id=ANY(p.message_ids) OR user_id IN(SELECT owner_id FROM hoopcheck_notification_web_compat_private.actor WHERE owner_id IS NOT NULL)) OR EXISTS(SELECT FROM hoop_dm_private.messages WHERE id=ANY(p.message_ids)) OR EXISTS(SELECT FROM hoop_dm_private.conversations WHERE id=p.conversation_id OR participant_a_id IN(SELECT owner_id FROM hoopcheck_notification_web_compat_private.actor WHERE owner_id IS NOT NULL) OR participant_b_id IN(SELECT owner_id FROM hoopcheck_notification_web_compat_private.actor WHERE owner_id IS NOT NULL))
   OR EXISTS(SELECT FROM public.profiles pr JOIN hoopcheck_notification_web_compat_private.actor s ON s.owner_id=pr.id WHERE pr.profile_visibility IS DISTINCT FROM 'private') OR EXISTS(SELECT FROM public.player_contact_requests z WHERE z.requester_id IN(SELECT owner_id FROM hoopcheck_notification_web_compat_private.actor WHERE owner_id IS NOT NULL) OR z.player_id IN(SELECT owner_id FROM hoopcheck_notification_web_compat_private.actor WHERE owner_id IS NOT NULL))
   THEN RAISE EXCEPTION 'Seal proof held'; END IF;
  DROP TRIGGER aa_notification_fixture_notice_guard ON public.notifications;
  DROP TRIGGER aa_notification_fixture_conversation_guard ON hoop_dm_private.conversations;
  DROP TRIGGER aa_notification_fixture_message_guard ON hoop_dm_private.messages;
  DROP TRIGGER aa_notification_fixture_block_guard ON public.user_blocks;
  DROP TRIGGER aa_notification_fixture_legacy_guard ON public.player_contact_requests;
  UPDATE hoopcheck_notification_web_compat_private.permit SET state='sealed',proof_complete=p.browser_passed AND NOT p.recovery_claimed AND (SELECT count(*)=1 AND bool_and(q.message_id=p.message_ids[1] AND q.source_present AND q.notice_present) FROM hoopcheck_notification_web_compat_private.physical_proof q) WHERE singleton;
  REVOKE EXECUTE ON FUNCTION public.notification_dm2_web_compat_once(uuid,bigint,text,text,jsonb) FROM service_role;
  IF has_function_privilege('service_role','public.notification_dm2_web_compat_once(uuid,bigint,text,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Temporary execute remains'; END IF;
  RETURN ans||jsonb_build_object('state','sealed','physicalProofComplete',(SELECT proof_complete FROM hoopcheck_notification_web_compat_private.permit WHERE singleton),'allGatesDark',true,'originalPoliciesAndAclRestored',true,'exactSourcesAndNoticesAbsent',true,'syntheticSessionsRevoked',true,'temporaryPrivilegesAbsent',true,'noActiveLeases',true);
 END IF;
 RAISE EXCEPTION 'Held';
END $f$;
REVOKE ALL ON FUNCTION public.notification_dm2_web_compat_once(uuid,bigint,text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
-- No service EXECUTE at dormant install; separate exact arming approval required.
DO $exit$ BEGIN
 IF hoopcheck_notification_web_compat_private.history_unchanged() IS DISTINCT FROM true OR hoopcheck_notification_web_compat_private.only_historical_marker() IS DISTINCT FROM true OR has_function_privilege('service_role','public.notification_dm2_web_compat_once(uuid,bigint,text,text,jsonb)','EXECUTE') OR NOT hoopcheck_notification_web_compat_private.policy_pins_ok(false) OR NOT hoopcheck_notification_web_compat_private.other_holds() OR NOT hoopcheck_notification_web_compat_private.fences_ok() OR NOT hoopcheck_notification_web_compat_private.core_ok() OR hoopcheck_notification_web_compat_private.retirement_graph_ok() IS DISTINCT FROM true OR EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.permit) OR EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.actor) OR EXISTS(SELECT FROM hoopcheck_notification_web_compat_private.physical_proof)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled) THEN RAISE EXCEPTION 'Dormant installation held'; END IF;
END $exit$;
ROLLBACK;
