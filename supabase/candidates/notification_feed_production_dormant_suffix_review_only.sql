-- REVIEW ONLY: Production already-active DM2 preserved; Feed-only dormant suffix, no push install.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s'; SET LOCAL search_path=public;
-- Required DDL/FK and active privacy-worker fences; no managed cron locks.
LOCK TABLE hoop_dm_private.notice_config,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state,hoopcheck_export_private.policy,hoopcheck_export_private.jobs IN SHARE MODE NOWAIT;
LOCK TABLE public.profiles,public.user_preferences,public.user_blocks,public.feed_posts,public.feed_post_checks,public.feed_post_comments IN SHARE ROW EXCLUSIVE MODE NOWAIT;
LOCK TABLE public.notifications,hoopcheck_deletion_private.private_rows_receipts IN ACCESS EXCLUSIVE MODE NOWAIT;
DO $production_suffix_before$ BEGIN
 IF current_user<>'postgres'
 OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled)
 OR to_regclass('hoopcheck_push_private.dm2_config') IS NOT NULL
 OR to_regprocedure('hoopcheck_push_private.queue_dm2_notice()') IS NOT NULL
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_push_private.queue_notice()')) IS DISTINCT FROM '1b7e7de2cf17b5b0ec2d17384def5d58'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_push_private.queue_group_notice()')) IS DISTINCT FROM 'e45164731a5255deed82bed4e6e9b8b8'
 OR (SELECT md5(jsonb_agg(jsonb_build_object('schema',n.nspname,'name',p.proname,'sig',pg_get_function_identity_arguments(p.oid),'body',md5(p.prosrc),'acl',p.proacl::text,'definer',p.prosecdef,'owner',pg_get_userbyid(p.proowner),'config',p.proconfig) ORDER BY n.nspname,p.proname)::text) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='hoop_dm_private' AND p.proname LIKE '%notice%') OR (n.nspname='public' AND p.proname LIKE '%dm%notice%')) IS DISTINCT FROM 'fb85a79ad99398a44a6cbde12915840c'
 OR (SELECT md5(jsonb_agg(jsonb_build_object('table',t.tgrelid::regclass::text,'name',t.tgname,'enabled',t.tgenabled,'def',md5(pg_get_triggerdef(t.oid))) ORDER BY t.tgname)::text) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoop_dm_private' AND p.proname LIKE '%notice%' AND NOT t.tgisinternal) IS DISTINCT FROM 'e5a978c48ef0ef068cf55de08a6cb454'
 OR (SELECT md5(jsonb_agg(jsonb_build_object('name',p.proname,'sig',pg_get_function_identity_arguments(p.oid),'body',md5(p.prosrc),'def',md5(pg_get_functiondef(p.oid)),'acl',p.proacl::text,'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,'config',p.proconfig) ORDER BY p.proname,pg_get_function_identity_arguments(p.oid))::text) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN('hoop_dm_open','hoop_dm_send','hoop_dm_accept','hoop_dm_block','hoop_dm_conversation_state')) IS DISTINCT FROM '4cae8f183c0fc0325bc716baa7487773'
 OR (SELECT enabled FROM hoopcheck_push_private.config WHERE singleton) IS DISTINCT FROM true
 OR (SELECT enabled FROM hoopcheck_push_private.group_config WHERE singleton) IS DISTINCT FROM false
 OR (SELECT enabled FROM hoopcheck_private_group.notification_config WHERE singleton) IS DISTINCT FROM false
 OR (SELECT enabled FROM hoopcheck_group_access.alert_config WHERE singleton) IS DISTINCT FROM false
 OR (SELECT enabled FROM hoopcheck_chat_private.notification_config WHERE singleton) IS DISTINCT FROM true
 OR (SELECT enabled FROM hoopcheck_follow_alert_private.config WHERE singleton) IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND enabled AND scope_version='owned-records-v5-comment-checks')
 OR (SELECT enabled FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton) IS DISTINCT FROM false
 OR (SELECT enabled FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton) IS DISTINCT FROM false
 OR (SELECT request_enabled FROM hoopcheck_deletion_private.config WHERE singleton) IS DISTINCT FROM false
 OR (SELECT worker_enabled FROM hoopcheck_deletion_private.worker_config WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>now())
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state NOT IN('ready','expired','cancelled','failed'))
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.notifications'::regclass AND relrowsecurity AND relacl::text='{postgres=arwdDxtm/postgres,authenticated=arwdm/postgres,service_role=arwdDxtm/postgres}')
 OR EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.notifications'::regclass AND attnum>0 AND NOT attisdropped AND attacl IS NOT NULL)
 OR (SELECT md5(to_jsonb(p)::text) FROM pg_policies p WHERE schemaname='public' AND tablename='notifications' AND policyname='hoop_dm_notice_web_client_compatibility') IS DISTINCT FROM 'ec25c62d4687417151bd6a48462a3a42'
 OR EXISTS(SELECT FROM public.notifications WHERE target_type='feed_post' OR notification_type IN('feed_post_check','feed_post_comment','feed_post_reply'))
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='notifications')<>10
 OR (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY policyname)::text) FROM pg_policies p WHERE schemaname='public' AND tablename='notifications' AND policyname<>'hoop_dm_notice_web_client_compatibility') IS DISTINCT FROM 'e43f3864f7132c26410ae228fdeaa8b6'
 OR (SELECT md5(jsonb_agg(jsonb_build_object('name',conname,'def',pg_get_constraintdef(oid)) ORDER BY conname)::text) FROM pg_constraint WHERE conrelid='public.notifications'::regclass) IS DISTINCT FROM 'dd82d2bd1a1afbfc23dfe48d1b1b9468'
 OR (SELECT md5(jsonb_agg(jsonb_build_object('name',t.tgname,'enabled',t.tgenabled,'definition',md5(pg_get_triggerdef(t.oid)),'function',n.nspname||'.'||p.proname,'function_body',md5(p.prosrc),'function_acl',p.proacl::text,'function_owner',pg_get_userbyid(p.proowner),'function_config',p.proconfig,'function_definer',p.prosecdef) ORDER BY t.tgname)::text) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace n ON n.oid=p.pronamespace WHERE t.tgrelid='public.notifications'::regclass AND NOT t.tgisinternal) IS DISTINCT FROM '793b1c7162632353fab3d7b4c599d828'
 THEN RAISE EXCEPTION 'Exact live Feed-only dormant suffix baseline held'; END IF;
END $production_suffix_before$;
CREATE TEMP TABLE hc_feed_suffix_existing_notice ON COMMIT DROP AS
 SELECT count(*) total,md5(coalesce(string_agg(to_jsonb(n)::text,'' ORDER BY id),'')) digest,
 (SELECT md5(jsonb_agg(jsonb_build_object('name',conname,'def',pg_get_constraintdef(oid)) ORDER BY conname)::text) FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname NOT IN('notifications_notification_type_check','notifications_target_type_check')) preserved_constraints
 FROM public.notifications n;

-- Review-only ordinary discussion text comment/reply publication. Default-dark,
-- one-use signed actor claim + trusted service clean receipt + signed finalizer.
-- No notification or provider call from SQL; existing text route remains unchanged
-- with both gates off. Review D5/V9 and expiry scheduler before installation.
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
DO $notification_follow_origin$
DECLARE a text; b text; dark boolean;
BEGIN
 a := (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_author(uuid)'));
 b := (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)'));
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('private.hoopfeed_can_read_author(uuid)') AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}') OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)') AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}') THEN RAISE EXCEPTION 'Notification Follow metadata drift'; END IF;
 IF a='92f7b69a06a0342dc8d023e84f37e399' AND b='7d34263290816772c2bb32a89aedd139' THEN
  IF to_regnamespace('hoopcheck_follow_private') IS NOT NULL OR to_regprocedure('private.hoopcheck_content_owner_allowed(uuid)') IS NOT NULL OR to_regprocedure('public.hoopcheck_account_privacy_policy_active()') IS NOT NULL OR to_regprocedure('public.hoopcheck_account_privacy_enabled()') IS NOT NULL THEN RAISE EXCEPTION 'Notification Follow mixed origin'; END IF;
 ELSIF a='0bf6843b9c14b988a38b2ce6908ea0c3' AND b='8b1eb92dc66ae56f511c7985e5888f3e' THEN
  IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('private.hoopcheck_content_owner_allowed(uuid)') AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres}' AND md5(p.prosrc)='51d4d5a2c56b677102ff9af5ca3c3e00') OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.hoopcheck_account_privacy_policy_active()') AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}' AND md5(p.prosrc)='6f6ec5a0e1acd9f83fc5296e5f549754') OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.hoopcheck_account_privacy_enabled()') AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}' AND md5(p.prosrc)='4f6883f925b6f35e15bdd75db0bbfc52') OR to_regclass('hoopcheck_follow_private.config') IS NULL OR to_regclass('hoopcheck_follow_private.account_modes') IS NULL OR to_regclass('hoopcheck_follow_private.requests') IS NULL THEN RAISE EXCEPTION 'Notification Follow dark dependency drift'; END IF;
  EXECUTE 'LOCK TABLE hoopcheck_follow_private.config, hoopcheck_follow_private.account_modes, hoopcheck_follow_private.requests IN SHARE MODE NOWAIT';
  EXECUTE 'SELECT (SELECT count(*)=1 AND bool_and(singleton IS TRUE AND enabled IS FALSE AND ever_enabled IS FALSE) FROM hoopcheck_follow_private.config) AND NOT EXISTS(SELECT 1 FROM hoopcheck_follow_private.account_modes) AND NOT EXISTS(SELECT 1 FROM hoopcheck_follow_private.requests) AND public.hoopcheck_account_privacy_policy_active() IS FALSE' INTO dark;
  IF dark IS DISTINCT FROM true THEN RAISE EXCEPTION 'Notification Follow policy no longer default-dark'; END IF;
 ELSE RAISE EXCEPTION 'Notification Follow body origin drift'; END IF;
END $notification_follow_origin$;
DO $guard$
BEGIN
 IF to_regnamespace('hoopfeed_text_receipt_private') IS NOT NULL
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.can_use_unified_hoopfeed()')) IS DISTINCT FROM '3e79ff2a7d973f29e9100135a4216aee'

 -- Exact coherent Follow origin verified by the preceding guard.

 -- Exact coherent Follow origin verified by the preceding guard.
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.post16_account_interaction_allowed(uuid)')) IS DISTINCT FROM 'f6ea37f5ba2f8ab667c2223119d64e6a'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.hoopfeed_validate_comment_parent()')) IS DISTINCT FROM '27b3638b690390203f5cb9ce43cbbb35'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.pair_lock(uuid,uuid)')) IS DISTINCT FROM 'bf68707b0e8e961e48bc8f186a3e65b9'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.member_ok(uuid)')) IS DISTINCT FROM 'ee511a0b29c4a1f678aa56677bff4b78'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.active_caller_session()')) IS DISTINCT FROM '1361ba8ef698c8941d96aafaa067a4e0'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_security.mfa_satisfied()')) IS DISTINCT FROM 'a33b1ec1ad58e5d6539e8ba490b1392e'
 OR has_table_privilege('authenticated','public.feed_post_comments','INSERT')
 THEN RAISE EXCEPTION 'Exact text comment privacy baseline required'; END IF;
END $guard$;
CREATE SCHEMA hoopfeed_text_receipt_private;
REVOKE ALL ON SCHEMA hoopfeed_text_receipt_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopfeed_text_receipt_private.policy(singleton boolean PRIMARY KEY CHECK(singleton),enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoopfeed_text_receipt_private.policy VALUES(true,false);
CREATE TABLE hoopfeed_text_receipt_private.claim(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 session_id uuid NOT NULL,
 post_id uuid NOT NULL REFERENCES public.feed_posts(id) ON DELETE CASCADE,
 parent_id uuid REFERENCES public.feed_post_comments(id) ON DELETE CASCADE,
 text_sha text NOT NULL CHECK(text_sha ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 provider_sha text UNIQUE CHECK(provider_sha ~ '^[a-f0-9]{64}$'),
 clean_at timestamptz,
 comment_id uuid UNIQUE REFERENCES public.feed_post_comments(id) ON DELETE CASCADE,
 consumed_at timestamptz,
 CHECK((provider_sha IS NULL)=(clean_at IS NULL)),
 CHECK((comment_id IS NULL)=(consumed_at IS NULL)),
 CHECK(comment_id IS NULL OR clean_at IS NOT NULL)
);
CREATE INDEX text_claim_owner ON hoopfeed_text_receipt_private.claim(owner_id,expires_at);
CREATE INDEX text_claim_expiry ON hoopfeed_text_receipt_private.claim(expires_at);
CREATE INDEX text_claim_post ON hoopfeed_text_receipt_private.claim(post_id);
CREATE INDEX text_claim_parent ON hoopfeed_text_receipt_private.claim(parent_id);
ALTER TABLE hoopfeed_text_receipt_private.policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopfeed_text_receipt_private.claim ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopfeed_text_receipt_private FROM PUBLIC,anon,authenticated,service_role;

-- Genuine current caller only. This narrows to original non-video ordinary
-- discussion posts; current other approved comment paths are not reconfigured.
CREATE FUNCTION hoopfeed_text_receipt_private.target(p_post uuid,p_parent uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT public.confirm_active_account_session() IS TRUE
 AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND hoop_dm_private.member_ok(auth.uid())
 AND EXISTS(SELECT FROM auth.users u WHERE u.id=auth.uid() AND u.email_confirmed_at IS NOT NULL)
 AND public.can_use_unified_hoopfeed()
 AND EXISTS(SELECT FROM public.feed_posts p WHERE p.id=p_post AND p.status='approved'
 AND p.post_kind='discussion' AND p.shared_post_id IS NULL AND p.video_url IS NULL
 AND (p.expires_at IS NULL OR p.expires_at>now())
 AND hoop_dm_private.member_ok(p.author_id)
 AND private.hoopfeed_can_read_post_author(p.author_id,p.community_visible)
 AND private.post16_account_interaction_allowed(p.author_id))
 AND (p_parent IS NULL OR EXISTS(SELECT FROM public.feed_post_comments c
 WHERE c.id=p_parent AND c.post_id=p_post AND hoop_dm_private.member_ok(c.author_id)
 AND private.post16_account_interaction_allowed(c.author_id)));
$f$;
-- The owner hash is a request binding, not evidence of moderation. This does
-- not publish anything or allow the public to set clean_at/provider_sha.
CREATE FUNCTION public.hoopfeed_begin_text_comment_moderation(p_post uuid,p_parent uuid,p_text_sha text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); session uuid; result uuid; now_at timestamptz:=clock_timestamp();
BEGIN
 IF actor IS NULL OR p_post IS NULL OR p_text_sha IS NULL OR p_text_sha !~ '^[a-f0-9]{64}$'
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled)
 OR public.confirm_active_account_session() IS NOT TRUE THEN RETURN NULL; END IF;
 session:=(auth.jwt()->>'session_id')::uuid;
 -- Same owner advisory fence as the D5 frozen-account proof and finalizer.
 PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,17001));
 IF NOT hoopfeed_text_receipt_private.target(p_post,p_parent)
 OR (SELECT count(*) FROM hoopfeed_text_receipt_private.claim q WHERE q.owner_id=actor AND q.expires_at>now_at AND q.comment_id IS NULL)>=16
 OR (SELECT count(*) FROM hoopfeed_text_receipt_private.claim q WHERE q.owner_id=actor AND q.expires_at>now_at)>=100
 THEN RETURN NULL; END IF;
 INSERT INTO hoopfeed_text_receipt_private.claim(owner_id,session_id,post_id,parent_id,text_sha,expires_at)
 VALUES(actor,session,p_post,p_parent,p_text_sha,now_at+interval '5 minutes') RETURNING id INTO result;
 RETURN result;
END $f$;
-- Service may attest only an existing exact signed claim after authentic
-- provider clean. No self-attestation by signed caller, no raw text retained.
CREATE FUNCTION public.hoopfeed_record_text_comment_clean(p_claim uuid,p_owner uuid,p_text_sha text,p_provider_sha text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE q hoopfeed_text_receipt_private.claim;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_owner IS NULL OR p_claim IS NULL
 OR p_text_sha IS NULL OR p_text_sha !~ '^[a-f0-9]{64}$'
 OR p_provider_sha IS NULL OR p_provider_sha !~ '^[a-f0-9]{64}$'
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled)
 THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text,17001));
 SELECT * INTO q FROM hoopfeed_text_receipt_private.claim w WHERE w.id=p_claim AND w.owner_id=p_owner FOR UPDATE;
 IF NOT FOUND OR q.text_sha IS DISTINCT FROM p_text_sha OR q.comment_id IS NOT NULL OR q.expires_at<=clock_timestamp()
 OR NOT hoop_dm_private.member_ok(p_owner)
 OR NOT EXISTS(SELECT FROM auth.sessions s WHERE s.id=q.session_id AND s.user_id=q.owner_id AND (s.not_after IS NULL OR s.not_after>now()))
 THEN RETURN false; END IF;
 IF q.provider_sha IS NOT NULL THEN RETURN q.provider_sha=p_provider_sha; END IF;
 BEGIN
 UPDATE hoopfeed_text_receipt_private.claim SET provider_sha=p_provider_sha,clean_at=clock_timestamp() WHERE id=q.id;
 EXCEPTION WHEN unique_violation THEN RETURN false;
 END;
 RETURN true;
END $f$;
-- Final publication uses the *same signed user/session* from viewerDb, never
-- a service-role actor argument. Lock exact post and parent and existing block
-- pair fence before revalidating. Replaying the exact consumed claim returns
-- only the same still-eligible unchanged comment; it never creates a second.
CREATE FUNCTION public.hoopfeed_publish_text_comment_receipt(p_claim uuid,p_text text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); q hoopfeed_text_receipt_private.claim; result jsonb; author uuid; parent_author uuid; peer uuid; new_comment uuid;
BEGIN
 IF actor IS NULL OR p_claim IS NULL OR p_text IS NULL OR btrim(p_text)='' OR char_length(p_text)>1000
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled)
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 THEN RETURN NULL; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,17001));
 SELECT * INTO q FROM hoopfeed_text_receipt_private.claim w WHERE w.id=p_claim AND w.owner_id=actor FOR UPDATE;
 IF NOT FOUND OR q.session_id::text IS DISTINCT FROM auth.jwt()->>'session_id'
 OR q.text_sha IS DISTINCT FROM encode(sha256(convert_to(p_text,'UTF8')),'hex')
 OR q.clean_at IS NULL OR q.provider_sha IS NULL OR q.expires_at<=clock_timestamp()
 THEN RETURN NULL; END IF;
 SELECT p.author_id INTO author FROM public.feed_posts p WHERE p.id=q.post_id FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF q.parent_id IS NOT NULL THEN
  SELECT c.author_id INTO parent_author FROM public.feed_post_comments c WHERE c.id=q.parent_id AND c.post_id=q.post_id FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 FOR peer IN SELECT DISTINCT u FROM unnest(ARRAY[author,parent_author]) AS u WHERE u IS NOT NULL AND u<>actor ORDER BY u
 LOOP PERFORM hoop_dm_private.pair_lock(actor,peer); END LOOP;
 IF NOT hoopfeed_text_receipt_private.target(q.post_id,q.parent_id) THEN RETURN NULL; END IF;
 IF q.comment_id IS NOT NULL THEN
  SELECT jsonb_build_object('id',c.id,'post_id',c.post_id,'body',c.body,'created_at',c.created_at,'author_id',c.author_id,'parent_id',c.parent_id)
  INTO result FROM public.feed_post_comments c WHERE c.id=q.comment_id AND c.post_id=q.post_id
  AND c.author_id=actor AND c.parent_id IS NOT DISTINCT FROM q.parent_id AND c.body=p_text;
  RETURN result;
 END IF;
 INSERT INTO public.feed_post_comments(post_id,author_id,parent_id,body)
 VALUES(q.post_id,actor,q.parent_id,p_text) RETURNING id INTO new_comment;
 UPDATE hoopfeed_text_receipt_private.claim SET comment_id=new_comment,consumed_at=clock_timestamp() WHERE id=q.id;
 SELECT jsonb_build_object('id',c.id,'post_id',c.post_id,'body',c.body,'created_at',c.created_at,'author_id',c.author_id,'parent_id',c.parent_id)
 INTO result FROM public.feed_post_comments c WHERE c.id=new_comment;
 RETURN result;
END $f$;
-- Bounded expiry, no deletion of actual comments or other data. A protected
-- scheduled route still required before enable; do not run this on production.
CREATE FUNCTION public.hoopfeed_expire_text_comment_receipts(p_limit int DEFAULT 100)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE n int;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RETURN 0; END IF;
 WITH due AS (SELECT id FROM hoopfeed_text_receipt_private.claim WHERE expires_at<=clock_timestamp() ORDER BY expires_at,id LIMIT p_limit FOR UPDATE SKIP LOCKED)
 DELETE FROM hoopfeed_text_receipt_private.claim q USING due WHERE q.id=due.id;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopfeed_text_receipt_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.hoopfeed_begin_text_comment_moderation(uuid,uuid,text),public.hoopfeed_record_text_comment_clean(uuid,uuid,text,text),public.hoopfeed_publish_text_comment_receipt(uuid,text),public.hoopfeed_expire_text_comment_receipts(int) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_begin_text_comment_moderation(uuid,uuid,text),public.hoopfeed_publish_text_comment_receipt(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hoopfeed_record_text_comment_clean(uuid,uuid,text,text),public.hoopfeed_expire_text_comment_receipts(int) TO service_role;

CREATE TEMP TABLE hc_expected_dm2_notice (notification_type text,target_type text, CONSTRAINT expected_type CHECK(notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report','chat_message','trust_score','group_invitation','group_channel_message','private_group_message','new_follower','dm2_message','dm2_request')), CONSTRAINT expected_target CHECK(target_type IN ('team','coach','league','game','conversation','group_invite','group_discussion','private_group_event','follow_event','dm2_conversation'))) ON COMMIT DROP;
-- Review-only recipient-specific in-app Check alerts, no push. Default dark;
-- no backfill. This transaction rolls back. Reconcile with DM2 #1786 allowlists
-- and D5/V9 exact retention before any install/activation.
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
DO $notification_follow_origin$
DECLARE a text; b text; dark boolean;
BEGIN
 a := (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_author(uuid)'));
 b := (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)'));
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('private.hoopfeed_can_read_author(uuid)') AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}') OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)') AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,authenticated=X/postgres}') THEN RAISE EXCEPTION 'Notification Follow metadata drift'; END IF;
 IF a='92f7b69a06a0342dc8d023e84f37e399' AND b='7d34263290816772c2bb32a89aedd139' THEN
  IF to_regnamespace('hoopcheck_follow_private') IS NOT NULL OR to_regprocedure('private.hoopcheck_content_owner_allowed(uuid)') IS NOT NULL OR to_regprocedure('public.hoopcheck_account_privacy_policy_active()') IS NOT NULL OR to_regprocedure('public.hoopcheck_account_privacy_enabled()') IS NOT NULL THEN RAISE EXCEPTION 'Notification Follow mixed origin'; END IF;
 ELSIF a='0bf6843b9c14b988a38b2ce6908ea0c3' AND b='8b1eb92dc66ae56f511c7985e5888f3e' THEN
  IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('private.hoopcheck_content_owner_allowed(uuid)') AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres}' AND md5(p.prosrc)='51d4d5a2c56b677102ff9af5ca3c3e00') OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.hoopcheck_account_privacy_policy_active()') AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}' AND md5(p.prosrc)='6f6ec5a0e1acd9f83fc5296e5f549754') OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.hoopcheck_account_privacy_enabled()') AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='s' AND p.proconfig=ARRAY['search_path=""']::text[] AND p.proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}' AND md5(p.prosrc)='4f6883f925b6f35e15bdd75db0bbfc52') OR to_regclass('hoopcheck_follow_private.config') IS NULL OR to_regclass('hoopcheck_follow_private.account_modes') IS NULL OR to_regclass('hoopcheck_follow_private.requests') IS NULL THEN RAISE EXCEPTION 'Notification Follow dark dependency drift'; END IF;
  EXECUTE 'LOCK TABLE hoopcheck_follow_private.config, hoopcheck_follow_private.account_modes, hoopcheck_follow_private.requests IN SHARE MODE NOWAIT';
  EXECUTE 'SELECT (SELECT count(*)=1 AND bool_and(singleton IS TRUE AND enabled IS FALSE AND ever_enabled IS FALSE) FROM hoopcheck_follow_private.config) AND NOT EXISTS(SELECT 1 FROM hoopcheck_follow_private.account_modes) AND NOT EXISTS(SELECT 1 FROM hoopcheck_follow_private.requests) AND public.hoopcheck_account_privacy_policy_active() IS FALSE' INTO dark;
  IF dark IS DISTINCT FROM true THEN RAISE EXCEPTION 'Notification Follow policy no longer default-dark'; END IF;
 ELSE RAISE EXCEPTION 'Notification Follow body origin drift'; END IF;
END $notification_follow_origin$;
DO $guard$
BEGIN
 IF to_regnamespace('hoopfeed_check_alert_private') IS NOT NULL
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.can_use_unified_hoopfeed()')) IS DISTINCT FROM '3e79ff2a7d973f29e9100135a4216aee'

 -- Exact coherent Follow origin verified by the preceding guard.

 -- Exact coherent Follow origin verified by the preceding guard.
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.member_ok(uuid)')) IS DISTINCT FROM 'ee511a0b29c4a1f678aa56677bff4b78'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.blocked(uuid,uuid)')) IS DISTINCT FROM '2050d01d2cabebef904e0aa850b5c2dd'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.active_caller_session()')) IS DISTINCT FROM '1361ba8ef698c8941d96aafaa067a4e0'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_security.mfa_satisfied()')) IS DISTINCT FROM 'a33b1ec1ad58e5d6539e8ba490b1392e'
 OR NOT EXISTS(SELECT FROM pg_constraint actual JOIN pg_constraint expected ON expected.conrelid='pg_temp.hc_expected_dm2_notice'::regclass AND expected.conname='expected_type' AND expected.contype='c' AND expected.convalidated WHERE actual.conrelid='public.notifications'::regclass AND actual.conname='notifications_notification_type_check' AND actual.contype='c' AND actual.convalidated AND pg_get_constraintdef(actual.oid)=pg_get_constraintdef(expected.oid))
 OR NOT EXISTS(SELECT FROM pg_constraint actual JOIN pg_constraint expected ON expected.conrelid='pg_temp.hc_expected_dm2_notice'::regclass AND expected.conname='expected_target' AND expected.contype='c' AND expected.convalidated WHERE actual.conrelid='public.notifications'::regclass AND actual.conname='notifications_target_type_check' AND actual.contype='c' AND actual.convalidated AND pg_get_constraintdef(actual.oid)=pg_get_constraintdef(expected.oid))
 THEN RAISE EXCEPTION 'Exact current alert policy parity required'; END IF;
END
$guard$;
CREATE SCHEMA hoopfeed_check_alert_private;
REVOKE ALL ON SCHEMA hoopfeed_check_alert_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopfeed_check_alert_private.config(singleton boolean PRIMARY KEY CHECK(singleton), enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoopfeed_check_alert_private.config VALUES(true,false);
CREATE TABLE hoopfeed_check_alert_private.consent(
 owner_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 granted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE hoopfeed_check_alert_private.source(
 check_id uuid PRIMARY KEY REFERENCES public.feed_post_checks(id) ON DELETE CASCADE,
 post_id uuid NOT NULL REFERENCES public.feed_posts(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE REFERENCES hoopfeed_check_alert_private.consent(owner_id) ON DELETE CASCADE,
 notice_id uuid NOT NULL UNIQUE REFERENCES public.notifications(id) ON DELETE CASCADE,
 CHECK(actor_id<>recipient_id)
);
CREATE INDEX check_alert_source_post ON hoopfeed_check_alert_private.source(post_id);
CREATE INDEX check_alert_source_recipient ON hoopfeed_check_alert_private.source(recipient_id);
CREATE INDEX check_alert_source_actor ON hoopfeed_check_alert_private.source(actor_id);
ALTER TABLE hoopfeed_check_alert_private.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopfeed_check_alert_private.consent ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopfeed_check_alert_private.source ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopfeed_check_alert_private FROM PUBLIC,anon,authenticated,service_role;
-- New allowlist addition only; retain every existing category.
ALTER TABLE public.notifications DROP CONSTRAINT notifications_notification_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_notification_type_check CHECK(notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report','chat_message','trust_score','group_invitation','group_channel_message','private_group_message','new_follower','dm2_message','dm2_request','feed_post_check'));
ALTER TABLE public.notifications DROP CONSTRAINT notifications_target_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_target_type_check CHECK(target_type IN ('team','coach','league','game','conversation','group_invite','group_discussion','private_group_event','follow_event','dm2_conversation','feed_post'));
ALTER TABLE public.notifications ADD CONSTRAINT hoopfeed_check_alert_pair CHECK((target_type='feed_post')=(notification_type='feed_post_check') AND (target_type<>'feed_post' OR (title='New HoopFeed Check' AND body='Open HoopFeed to view your activity.')));
-- Narrow non-staff subject-specific membership predicate, with the same
-- authoritative ranked membership view as live Feed. Neither caller substitution
-- nor private profile exposure. A staff override is intentionally ineligible.
CREATE FUNCTION hoopfeed_check_alert_private.subject_member(p_subject uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT hoop_dm_private.member_ok(p_subject)
 AND EXISTS(SELECT FROM public.profiles p JOIN public.membership_authorizations s ON s.user_id=p.id
 WHERE p.id=p_subject AND p.account_type IN ('player','fan','coach','scout','agent','club_admin','manager')
 AND s.plan IN ('pro','premium') AND s.status IN ('active','trialing')
 AND coalesce(s.access_status,'active') IN ('active','trialing','pro','premium')
 AND (s.current_period_end IS NULL OR s.current_period_end>now()));
$f$;
-- Explicit arbitrary-subject policy restricted to intact, approved ordinary
-- discussion posts. No stories, Reel or reshare transport, no staff bypass.
CREATE FUNCTION hoopfeed_check_alert_private.subject_post(p_subject uuid,p_post uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT hoopfeed_check_alert_private.subject_member(p_subject) AND EXISTS(
 SELECT FROM public.feed_posts p JOIN public.profiles a ON a.id=p.author_id
 WHERE p.id=p_post AND p.status='approved' AND p.post_kind='discussion'
 AND p.shared_post_id IS NULL AND p.video_url IS NULL
 AND (p.expires_at IS NULL OR p.expires_at>now())
 AND NOT hoop_dm_private.blocked(p_subject,p.author_id)
 AND (p_subject=p.author_id OR (p.community_visible IS TRUE AND a.profile_visibility='public')
 OR EXISTS(SELECT FROM public.follow_relationships f WHERE f.follower_id=p_subject AND f.target_id=p.author_id AND f.target_type IN ('player','fan') AND f.target_type=a.account_type)));
$f$;
CREATE FUNCTION hoopfeed_check_alert_private.recipient_consent(p_recipient uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopfeed_check_alert_private.consent c WHERE c.owner_id=p_recipient)
 AND EXISTS(SELECT FROM public.user_preferences u WHERE u.user_id=p_recipient AND u.notifications_enabled IS TRUE)
 AND EXISTS(SELECT FROM public.profiles p WHERE p.id=p_recipient AND p.notification_preferences->'hoopfeed_activity'='true'::jsonb);
$f$;
CREATE FUNCTION hoopfeed_check_alert_private.eligible(p_check uuid,p_post uuid,p_actor uuid,p_recipient uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled)
 AND p_actor<>p_recipient
 AND EXISTS(SELECT FROM public.feed_post_checks c JOIN public.feed_posts p ON p.id=c.post_id WHERE c.id=p_check AND c.post_id=p_post AND c.user_id=p_actor AND p.author_id=p_recipient)
 AND hoopfeed_check_alert_private.subject_post(p_actor,p_post)
 AND hoopfeed_check_alert_private.subject_post(p_recipient,p_post)
 AND hoopfeed_check_alert_private.recipient_consent(p_recipient);
$f$;
-- Consent is not inferred from historical default true profile JSON. Only a real
-- signed owner can grant/revoke. The gate must be enabled before grant, but
-- revocation remains possible when disabled. Profile/master switches still veto.
CREATE FUNCTION public.hoopfeed_check_alert_consent(p_enabled boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE owner uuid:=auth.uid();
BEGIN
 IF owner IS NULL OR p_enabled IS NULL OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 THEN RAISE EXCEPTION 'Active owner session required' USING ERRCODE='42501'; END IF;
 IF NOT p_enabled THEN
  DELETE FROM hoopfeed_check_alert_private.source WHERE recipient_id=owner;
  DELETE FROM hoopfeed_check_alert_private.consent WHERE owner_id=owner;
  RETURN false;
 END IF;
 IF NOT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled)
 OR NOT hoopfeed_check_alert_private.subject_member(owner)
 OR NOT EXISTS(SELECT FROM public.user_preferences WHERE user_id=owner AND notifications_enabled IS TRUE)
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=owner AND notification_preferences->'hoopfeed_activity'='true'::jsonb)
 THEN RETURN false; END IF;
 INSERT INTO hoopfeed_check_alert_private.consent(owner_id) VALUES(owner) ON CONFLICT DO NOTHING;
 RETURN true;
END $f$;
CREATE FUNCTION public.hoopfeed_check_alert_status()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(auth.uid() IS NOT NULL AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled)
 AND hoopfeed_check_alert_private.recipient_consent(auth.uid()),false);
$f$;
-- Only a same-owner signed receipt is visible, and only while the original exact
-- source remains eligible. Intersect the existing signed RLS helper on read.
CREATE FUNCTION public.hoopfeed_check_alert_visible(p_recipient uuid,p_post uuid,p_notice uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(p_recipient=auth.uid() AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND public.can_use_unified_hoopfeed()
 AND EXISTS(SELECT FROM hoopfeed_check_alert_private.source s JOIN public.feed_posts p ON p.id=s.post_id
 WHERE s.notice_id=p_notice AND s.post_id=p_post AND s.recipient_id=p_recipient
 AND private.hoopfeed_can_read_post_author(p.author_id,p.community_visible)
 AND hoopfeed_check_alert_private.eligible(s.check_id,s.post_id,s.actor_id,s.recipient_id)),false);
$f$;
REVOKE ALL ON FUNCTION public.hoopfeed_check_alert_visible(uuid,uuid,uuid),public.hoopfeed_check_alert_status(),public.hoopfeed_check_alert_consent(boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_check_alert_visible(uuid,uuid,uuid),public.hoopfeed_check_alert_status(),public.hoopfeed_check_alert_consent(boolean) TO authenticated;
CREATE POLICY hoopfeed_check_alert_recipient ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated
 USING(target_type<>'feed_post' OR public.hoopfeed_check_alert_visible(user_id,target_id,id))
 WITH CHECK(target_type<>'feed_post' OR public.hoopfeed_check_alert_visible(user_id,target_id,id));
CREATE FUNCTION hoopfeed_check_alert_private.guard_notice_update()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF (OLD.target_type='feed_post' OR NEW.target_type='feed_post') AND (to_jsonb(OLD)-'read_at') IS DISTINCT FROM (to_jsonb(NEW)-'read_at') THEN
 RAISE EXCEPTION 'Check notice is immutable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER guard_check_notice_update BEFORE UPDATE ON public.notifications FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.guard_notice_update();
-- Exact independently generated notice ID and private source mapping; do not
-- expose source Check UUID, actor ID, name, or content to recipient.
CREATE FUNCTION hoopfeed_check_alert_private.enqueue()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE recipient uuid; notice uuid;
BEGIN
 IF TG_RELID<>'public.feed_post_checks'::regclass OR TG_OP<>'INSERT'
 OR NOT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled)
 OR auth.uid() IS DISTINCT FROM NEW.user_id OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 OR NOT EXISTS(SELECT FROM public.feed_post_checks c WHERE c.id=NEW.id AND to_jsonb(c)=to_jsonb(NEW))
 THEN RETURN NEW; END IF;
 SELECT p.author_id INTO recipient FROM public.feed_posts p WHERE p.id=NEW.post_id;
 -- Serialize opt-out and grant with enqueue. A concurrent consent deletion
 -- either wins before this row lock or cascades the exact derivative.
 PERFORM 1 FROM hoopfeed_check_alert_private.consent WHERE owner_id=recipient FOR KEY SHARE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF recipient IS NULL OR NOT hoopfeed_check_alert_private.eligible(NEW.id,NEW.post_id,NEW.user_id,recipient)
 OR NOT public.can_use_unified_hoopfeed()
 OR NOT EXISTS(SELECT FROM public.feed_posts p WHERE p.id=NEW.post_id AND private.hoopfeed_can_read_post_author(p.author_id,p.community_visible))
 OR EXISTS(SELECT FROM hoopfeed_check_alert_private.source WHERE check_id=NEW.id)
 THEN RETURN NEW; END IF;
 notice:=gen_random_uuid();
 INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body)
 VALUES(notice,recipient,'feed_post',NEW.post_id,'feed_post_check','New HoopFeed Check','Open HoopFeed to view your activity.');
 INSERT INTO hoopfeed_check_alert_private.source VALUES(NEW.id,NEW.post_id,NEW.user_id,recipient,notice);
 RETURN NEW;
END $f$;
CREATE CONSTRAINT TRIGGER enqueue_hoopfeed_check_alert AFTER INSERT ON public.feed_post_checks DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.enqueue();
-- All source FK cascades (post, actor, recipient, Check or notice) retire only
-- the exact derived notification; mismatched identity aborts rather than erases
-- an unrelated notice. Source-side update/withdrawal retires without reissue.
CREATE FUNCTION hoopfeed_check_alert_private.retire_exact()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF EXISTS(SELECT FROM public.notifications n WHERE n.id=OLD.notice_id AND (n.user_id,n.target_id,n.target_type,n.notification_type) IS DISTINCT FROM (OLD.recipient_id,OLD.post_id,'feed_post'::text,'feed_post_check'::text))
 THEN RAISE EXCEPTION 'Check source and notice mismatch' USING ERRCODE='55000'; END IF;
 DELETE FROM public.notifications n WHERE n.id=OLD.notice_id AND n.user_id=OLD.recipient_id AND n.target_id=OLD.post_id AND n.target_type='feed_post' AND n.notification_type='feed_post_check';
 RETURN OLD;
END $f$;
CREATE TRIGGER retire_check_notice AFTER DELETE ON hoopfeed_check_alert_private.source FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.retire_exact();
CREATE FUNCTION hoopfeed_check_alert_private.retire_source_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF TG_RELID='public.feed_post_checks'::regclass THEN
  IF to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW) THEN DELETE FROM hoopfeed_check_alert_private.source WHERE check_id=OLD.id; END IF;
 ELSIF TG_RELID='public.feed_posts'::regclass THEN
  IF (OLD.author_id,OLD.status,OLD.post_kind,OLD.shared_post_id,OLD.video_url,OLD.expires_at,OLD.community_visible)
  IS DISTINCT FROM (NEW.author_id,NEW.status,NEW.post_kind,NEW.shared_post_id,NEW.video_url,NEW.expires_at,NEW.community_visible)
  THEN DELETE FROM hoopfeed_check_alert_private.source WHERE post_id=OLD.id; END IF;
 ELSE RAISE EXCEPTION 'Wrong Check retirement source'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER retire_check_source_update BEFORE UPDATE ON public.feed_post_checks FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.retire_source_update();
CREATE TRIGGER retire_check_post_update BEFORE UPDATE ON public.feed_posts FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.retire_source_update();
-- A user's existing master/category opt-out retires consent and exact old
-- derived rows. Re-enabling the legacy setting alone never grants fresh consent.
CREATE FUNCTION hoopfeed_check_alert_private.retire_consent_on_optout()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF TG_RELID='public.profiles'::regclass THEN
  IF NEW.notification_preferences->'hoopfeed_activity' IS DISTINCT FROM 'true'::jsonb
  THEN DELETE FROM hoopfeed_check_alert_private.consent WHERE owner_id=NEW.id; END IF;
 ELSIF TG_RELID='public.user_preferences'::regclass THEN
  IF TG_OP='DELETE' THEN DELETE FROM hoopfeed_check_alert_private.consent WHERE owner_id=OLD.user_id; RETURN OLD;
  ELSIF NEW.notifications_enabled IS NOT TRUE THEN DELETE FROM hoopfeed_check_alert_private.consent WHERE owner_id=NEW.user_id; END IF;
 ELSE RAISE EXCEPTION 'Wrong Check opt-out source'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER retire_check_category_optout AFTER UPDATE OF notification_preferences ON public.profiles
 FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.retire_consent_on_optout();
CREATE TRIGGER retire_check_master_optout AFTER UPDATE OF notifications_enabled OR DELETE ON public.user_preferences
 FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.retire_consent_on_optout();
-- A new block permanently retires this exact derivative pair, regardless
-- of direction. Unblock alone cannot recreate an old alert.
CREATE FUNCTION hoopfeed_check_alert_private.retire_blocked_pair()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 DELETE FROM hoopfeed_check_alert_private.source
 WHERE (actor_id=NEW.blocker_id AND recipient_id=NEW.blocked_id)
    OR (recipient_id=NEW.blocker_id AND actor_id=NEW.blocked_id);
 RETURN NEW;
END $f$;
CREATE TRIGGER retire_check_blocked_pair AFTER INSERT OR UPDATE ON public.user_blocks
 FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.retire_blocked_pair();
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopfeed_check_alert_private FROM PUBLIC,anon,authenticated,service_role;

CREATE TEMP TABLE hc_expected_dm2_check_notice (notification_type text,target_type text, CONSTRAINT expected_type CHECK(notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report','chat_message','trust_score','group_invitation','group_channel_message','private_group_message','new_follower','dm2_message','dm2_request','feed_post_check')), CONSTRAINT expected_target CHECK(target_type IN ('team','coach','league','game','conversation','group_invite','group_discussion','private_group_event','follow_event','dm2_conversation','feed_post'))) ON COMMIT DROP;
-- REVIEW ONLY. Ordinary original discussion text comment and reply in-app
-- alerts. Requires exact #1803 Check subject policy + #1804 signed receipt
-- publication. No OS push, no legacy service-insert alerts, no consent reuse.
-- Ends ROLLBACK. Reconcile exact #1786 combined allowlists, D5/V9 and signed
-- concurrency before any installation/enable. Each category defaults dark.
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 IF to_regnamespace('hoopfeed_comment_alert_private') IS NOT NULL
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopfeed_check_alert_private.subject_member(uuid)')) IS DISTINCT FROM '1a12d10abd8a6bb2868ab4b6d674ffa5'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopfeed_check_alert_private.subject_post(uuid,uuid)')) IS DISTINCT FROM '3e1998802ae632c21be862865b6b5fb0'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopfeed_check_alert_private.guard_notice_update()')) IS DISTINCT FROM '2801b42442078d329b6e62f588b402f6'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopfeed_text_receipt_private.target(uuid,uuid)')) IS DISTINCT FROM 'bac050f69f2280fff711dae236471216'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.hoopfeed_publish_text_comment_receipt(uuid,text)')) IS DISTINCT FROM 'f23cd888b6b3bd9b0b51fac5e1a3fd90'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.hoopfeed_record_text_comment_clean(uuid,uuid,text,text)')) IS DISTINCT FROM '2ed5070f8be37e5cee8181705db59c06'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.pair_lock(uuid,uuid)')) IS DISTINCT FROM 'bf68707b0e8e961e48bc8f186a3e65b9'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.active_caller_session()')) IS DISTINCT FROM '1361ba8ef698c8941d96aafaa067a4e0'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_security.mfa_satisfied()')) IS DISTINCT FROM 'a33b1ec1ad58e5d6539e8ba490b1392e'
 OR NOT EXISTS(SELECT FROM pg_constraint actual JOIN pg_constraint expected ON expected.conrelid='pg_temp.hc_expected_dm2_check_notice'::regclass AND expected.conname='expected_type' AND expected.contype='c' AND expected.convalidated WHERE actual.conrelid='public.notifications'::regclass AND actual.conname='notifications_notification_type_check' AND actual.contype='c' AND actual.convalidated AND pg_get_constraintdef(actual.oid)=pg_get_constraintdef(expected.oid))
 OR NOT EXISTS(SELECT FROM pg_constraint actual JOIN pg_constraint expected ON expected.conrelid='pg_temp.hc_expected_dm2_check_notice'::regclass AND expected.conname='expected_target' AND expected.contype='c' AND expected.convalidated WHERE actual.conrelid='public.notifications'::regclass AND actual.conname='notifications_target_type_check' AND actual.contype='c' AND actual.convalidated AND pg_get_constraintdef(actual.oid)=pg_get_constraintdef(expected.oid))
 OR (SELECT md5(pg_get_constraintdef(oid)) FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname='hoopfeed_check_alert_pair') IS DISTINCT FROM '3ec2c62df2d37084235f1a2db9c3a473'
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='hoopfeed_check_alert_recipient' AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name]
 AND qual='((target_type <> ''feed_post''::text) OR hoopfeed_check_alert_visible(user_id, target_id, id))' AND with_check=qual)
 THEN RAISE EXCEPTION 'Exact Check and signed text receipt prerequisite required'; END IF;
END $guard$;
CREATE SCHEMA hoopfeed_comment_alert_private;
REVOKE ALL ON SCHEMA hoopfeed_comment_alert_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopfeed_comment_alert_private.config(singleton boolean PRIMARY KEY CHECK(singleton),comment_enabled boolean NOT NULL DEFAULT false,reply_enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoopfeed_comment_alert_private.config VALUES(true,false,false);
CREATE TABLE hoopfeed_comment_alert_private.consent(
 owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('comment','reply')),
 granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(owner_id,kind)
);
CREATE TABLE hoopfeed_comment_alert_private.source(
 comment_id uuid PRIMARY KEY REFERENCES public.feed_post_comments(id) ON DELETE CASCADE,
 post_id uuid NOT NULL REFERENCES public.feed_posts(id) ON DELETE CASCADE,
 parent_id uuid REFERENCES public.feed_post_comments(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('comment','reply')),
 -- Claim expires on its own TTL. Retain only private random proof identity and
 -- exact source text hash for the derived notice, not raw text/provider data.
 receipt_id uuid NOT NULL UNIQUE,
 text_sha text NOT NULL CHECK(text_sha ~ '^[a-f0-9]{64}$'),
 comment_created_at timestamptz NOT NULL,
 notice_id uuid NOT NULL UNIQUE REFERENCES public.notifications(id) ON DELETE CASCADE,
 FOREIGN KEY(recipient_id,kind) REFERENCES hoopfeed_comment_alert_private.consent(owner_id,kind) ON DELETE CASCADE,
 CHECK(actor_id<>recipient_id),
 CHECK((kind='comment')=(parent_id IS NULL))
);
CREATE INDEX comment_alert_source_post ON hoopfeed_comment_alert_private.source(post_id);
CREATE INDEX comment_alert_source_parent ON hoopfeed_comment_alert_private.source(parent_id);
CREATE INDEX comment_alert_source_actor ON hoopfeed_comment_alert_private.source(actor_id);
CREATE INDEX comment_alert_source_recipient ON hoopfeed_comment_alert_private.source(recipient_id,kind);
ALTER TABLE hoopfeed_comment_alert_private.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopfeed_comment_alert_private.consent ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopfeed_comment_alert_private.source ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopfeed_comment_alert_private FROM PUBLIC,anon,authenticated,service_role;
-- Compose the exact existing Check boundary, not weaken it. Other notification
-- types remain precisely as before; only two additive kinds on feed_post target.
ALTER TABLE public.notifications DROP CONSTRAINT notifications_notification_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_notification_type_check CHECK(notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report','chat_message','trust_score','group_invitation','group_channel_message','private_group_message','new_follower','dm2_message','dm2_request','feed_post_check','feed_post_comment','feed_post_reply'));
ALTER TABLE public.notifications DROP CONSTRAINT hoopfeed_check_alert_pair;
ALTER TABLE public.notifications ADD CONSTRAINT hoopfeed_check_alert_pair CHECK(
 (target_type='feed_post')=(notification_type IN ('feed_post_check','feed_post_comment','feed_post_reply'))
 AND (target_type<>'feed_post' OR (title=CASE notification_type WHEN 'feed_post_check' THEN 'New HoopFeed Check' WHEN 'feed_post_comment' THEN 'New HoopFeed comment' ELSE 'New HoopFeed reply' END AND body='Open HoopFeed to view your activity.')));
ALTER POLICY hoopfeed_check_alert_recipient ON public.notifications TO authenticated
 USING(notification_type<>'feed_post_check' OR public.hoopfeed_check_alert_visible(user_id,target_id,id))
 WITH CHECK(notification_type<>'feed_post_check' OR public.hoopfeed_check_alert_visible(user_id,target_id,id));
CREATE FUNCTION hoopfeed_comment_alert_private.category_enabled(p_kind text)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT coalesce((SELECT CASE p_kind WHEN 'comment' THEN comment_enabled WHEN 'reply' THEN reply_enabled ELSE false END FROM hoopfeed_comment_alert_private.config WHERE singleton),false);
$f$;
CREATE FUNCTION hoopfeed_comment_alert_private.consented(p_owner uuid,p_kind text)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT hoopfeed_comment_alert_private.category_enabled(p_kind)
 AND EXISTS(SELECT FROM hoopfeed_comment_alert_private.consent q WHERE q.owner_id=p_owner AND q.kind=p_kind)
 AND EXISTS(SELECT FROM public.user_preferences u WHERE u.user_id=p_owner AND u.notifications_enabled IS TRUE)
 AND EXISTS(SELECT FROM public.profiles p WHERE p.id=p_owner AND p.notification_preferences->'hoopfeed_activity'='true'::jsonb);
$f$;
-- Exact arbitrary-subject current visibility. Parent author alone receives a
-- reply; original post author alone receives a top-level comment. No duplicate
-- second recipient, no fake JWT, no identity in notice payload.
CREATE FUNCTION hoopfeed_comment_alert_private.eligible(p_comment uuid,p_post uuid,p_parent uuid,p_actor uuid,p_recipient uuid,p_kind text,p_text_sha text,p_created_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT p_actor<>p_recipient AND hoopfeed_comment_alert_private.consented(p_recipient,p_kind)
 AND hoopfeed_check_alert_private.subject_post(p_actor,p_post)
 AND hoopfeed_check_alert_private.subject_post(p_recipient,p_post)
 AND NOT hoop_dm_private.blocked(p_actor,p_recipient)
 AND EXISTS(SELECT FROM public.feed_post_comments c JOIN public.feed_posts p ON p.id=c.post_id
 WHERE c.id=p_comment AND c.post_id=p_post AND c.author_id=p_actor AND c.parent_id IS NOT DISTINCT FROM p_parent
 AND c.created_at=p_created_at AND encode(sha256(convert_to(c.body,'UTF8')),'hex')=p_text_sha
 AND ((p_kind='comment' AND p_parent IS NULL AND p.author_id=p_recipient)
 OR (p_kind='reply' AND p_parent IS NOT NULL AND EXISTS(SELECT FROM public.feed_post_comments parent WHERE parent.id=p_parent AND parent.post_id=p_post AND parent.author_id=p_recipient))));
$f$;
-- Separate current-owner category opt-in; neither old default true JSON nor
-- Check consent nor accepted DM push consent authorizes either category.
CREATE FUNCTION public.hoopfeed_comment_alert_consent(p_kind text,p_enabled boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE owner uuid:=auth.uid();
BEGIN
 IF owner IS NULL OR p_kind IS NULL OR p_kind NOT IN ('comment','reply') OR p_enabled IS NULL
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 THEN RAISE EXCEPTION 'Current owner and exact category required' USING ERRCODE='42501'; END IF;
 IF NOT p_enabled THEN DELETE FROM hoopfeed_comment_alert_private.consent WHERE owner_id=owner AND kind=p_kind; RETURN false; END IF;
 IF NOT hoopfeed_comment_alert_private.category_enabled(p_kind) OR NOT hoopfeed_check_alert_private.subject_member(owner)
 OR NOT EXISTS(SELECT FROM public.user_preferences WHERE user_id=owner AND notifications_enabled IS TRUE)
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=owner AND notification_preferences->'hoopfeed_activity'='true'::jsonb)
 THEN RETURN false; END IF;
 INSERT INTO hoopfeed_comment_alert_private.consent(owner_id,kind) VALUES(owner,p_kind) ON CONFLICT DO NOTHING;
 RETURN true;
END $f$;
CREATE FUNCTION public.hoopfeed_comment_alert_status(p_kind text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(auth.uid() IS NOT NULL AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND hoopfeed_comment_alert_private.consented(auth.uid(),p_kind),false);
$f$;
CREATE FUNCTION public.hoopfeed_comment_alert_visible(p_recipient uuid,p_post uuid,p_notice uuid,p_type text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(p_recipient=auth.uid() AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND public.can_use_unified_hoopfeed()
 AND EXISTS(SELECT FROM hoopfeed_comment_alert_private.source s JOIN public.feed_posts p ON p.id=s.post_id
 WHERE s.notice_id=p_notice AND s.post_id=p_post AND s.recipient_id=p_recipient
 AND p_type=CASE s.kind WHEN 'comment' THEN 'feed_post_comment' ELSE 'feed_post_reply' END
 AND private.hoopfeed_can_read_post_author(p.author_id,p.community_visible)
 AND private.post16_account_interaction_allowed(s.actor_id)
 AND hoopfeed_comment_alert_private.eligible(s.comment_id,s.post_id,s.parent_id,s.actor_id,s.recipient_id,s.kind,s.text_sha,s.comment_created_at)),false);
$f$;
REVOKE ALL ON FUNCTION public.hoopfeed_comment_alert_visible(uuid,uuid,uuid,text),public.hoopfeed_comment_alert_status(text),public.hoopfeed_comment_alert_consent(text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_alert_visible(uuid,uuid,uuid,text),public.hoopfeed_comment_alert_status(text),public.hoopfeed_comment_alert_consent(text,boolean) TO authenticated;
CREATE POLICY hoopfeed_comment_alert_recipient ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated
 USING(notification_type NOT IN ('feed_post_comment','feed_post_reply') OR public.hoopfeed_comment_alert_visible(user_id,target_id,id,notification_type))
 WITH CHECK(notification_type NOT IN ('feed_post_comment','feed_post_reply') OR public.hoopfeed_comment_alert_visible(user_id,target_id,id,notification_type));
-- Deferred so signed publication's same transaction has already consumed its
-- exact actor/session/provider-clean receipt. Never create a notice merely from
-- a service-role direct insert, an unconsumed or foreign/detached receipt, or
-- from client-created notification payload.
CREATE FUNCTION hoopfeed_comment_alert_private.enqueue()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE q hoopfeed_text_receipt_private.claim; v_recipient uuid; v_kind text; notice uuid; v_sha text;
BEGIN
 IF TG_RELID<>'public.feed_post_comments'::regclass OR TG_OP<>'INSERT'
 OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' OR auth.uid() IS DISTINCT FROM NEW.author_id
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 OR NOT EXISTS(SELECT FROM public.feed_post_comments c WHERE c.id=NEW.id AND to_jsonb(c)=to_jsonb(NEW))
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled)
 THEN RETURN NEW; END IF;
 v_kind:=CASE WHEN NEW.parent_id IS NULL THEN 'comment' ELSE 'reply' END;
 IF NOT hoopfeed_comment_alert_private.category_enabled(v_kind) THEN RETURN NEW; END IF;
 v_sha:=encode(sha256(convert_to(NEW.body,'UTF8')),'hex');
 SELECT * INTO q FROM hoopfeed_text_receipt_private.claim w WHERE w.comment_id=NEW.id AND w.owner_id=NEW.author_id AND w.post_id=NEW.post_id
 AND w.parent_id IS NOT DISTINCT FROM NEW.parent_id AND w.session_id::text=auth.jwt()->>'session_id'
 AND w.text_sha=v_sha AND w.provider_sha IS NOT NULL AND w.clean_at IS NOT NULL AND w.consumed_at IS NOT NULL
 AND w.expires_at>clock_timestamp() FOR KEY SHARE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF NEW.parent_id IS NULL THEN
  SELECT p.author_id INTO v_recipient FROM public.feed_posts p WHERE p.id=NEW.post_id;
 ELSE
  SELECT c.author_id INTO v_recipient FROM public.feed_post_comments c WHERE c.id=NEW.parent_id AND c.post_id=NEW.post_id;
 END IF;
 IF v_recipient IS NULL OR v_recipient=NEW.author_id THEN RETURN NEW; END IF;
 -- Existing signed publish has already acquired the shared bilateral pair
 -- lock. Retain it through this deferred producer and opt-out serialization.
 PERFORM hoop_dm_private.pair_lock(NEW.author_id,v_recipient);
 PERFORM 1 FROM hoopfeed_comment_alert_private.consent x WHERE x.owner_id=v_recipient AND x.kind=v_kind FOR KEY SHARE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF NOT hoopfeed_comment_alert_private.eligible(NEW.id,NEW.post_id,NEW.parent_id,NEW.author_id,v_recipient,v_kind,v_sha,NEW.created_at)
 OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.source s WHERE s.comment_id=NEW.id)
 THEN RETURN NEW; END IF;
 notice:=gen_random_uuid();
 INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body)
 VALUES(notice,v_recipient,'feed_post',NEW.post_id,CASE v_kind WHEN 'comment' THEN 'feed_post_comment' ELSE 'feed_post_reply' END,
 CASE v_kind WHEN 'comment' THEN 'New HoopFeed comment' ELSE 'New HoopFeed reply' END,'Open HoopFeed to view your activity.');
 INSERT INTO hoopfeed_comment_alert_private.source VALUES(NEW.id,NEW.post_id,NEW.parent_id,NEW.author_id,v_recipient,v_kind,q.id,v_sha,NEW.created_at,notice);
 RETURN NEW;
END $f$;
CREATE CONSTRAINT TRIGGER enqueue_hoopfeed_comment_alert AFTER INSERT ON public.feed_post_comments DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.enqueue();
-- Check candidate's immutable feed_post update trigger applies to all three
-- notice kinds. This separate exact retirement never touches Check/chat/other.
CREATE FUNCTION hoopfeed_comment_alert_private.retire_exact()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE kind text:=CASE OLD.kind WHEN 'comment' THEN 'feed_post_comment' ELSE 'feed_post_reply' END;
BEGIN
 IF EXISTS(SELECT FROM public.notifications n WHERE n.id=OLD.notice_id AND (n.user_id,n.target_id,n.target_type,n.notification_type) IS DISTINCT FROM (OLD.recipient_id,OLD.post_id,'feed_post'::text,kind))
 THEN RAISE EXCEPTION 'Exact comment notice identity mismatch' USING ERRCODE='55000'; END IF;
 DELETE FROM public.notifications n WHERE n.id=OLD.notice_id AND n.user_id=OLD.recipient_id AND n.target_id=OLD.post_id AND n.target_type='feed_post' AND n.notification_type=kind;
 RETURN OLD;
END $f$;
CREATE TRIGGER retire_comment_alert_notice AFTER DELETE ON hoopfeed_comment_alert_private.source FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_exact();
CREATE FUNCTION hoopfeed_comment_alert_private.retire_source_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF TG_RELID='public.feed_post_comments'::regclass THEN
  IF to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW) THEN
   DELETE FROM hoopfeed_comment_alert_private.source WHERE comment_id=OLD.id OR parent_id=OLD.id;
  END IF;
 ELSIF TG_RELID='public.feed_posts'::regclass THEN
  IF (OLD.author_id,OLD.status,OLD.post_kind,OLD.shared_post_id,OLD.video_url,OLD.expires_at,OLD.community_visible)
   IS DISTINCT FROM (NEW.author_id,NEW.status,NEW.post_kind,NEW.shared_post_id,NEW.video_url,NEW.expires_at,NEW.community_visible)
  THEN DELETE FROM hoopfeed_comment_alert_private.source WHERE post_id=OLD.id; END IF;
 ELSE RAISE EXCEPTION 'Wrong comment alert retirement source'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER retire_comment_alert_source_update BEFORE UPDATE ON public.feed_post_comments FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_source_update();
CREATE TRIGGER retire_comment_alert_post_update BEFORE UPDATE ON public.feed_posts FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_source_update();
CREATE FUNCTION hoopfeed_comment_alert_private.retire_consent_on_optout()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF TG_RELID='public.profiles'::regclass THEN
  IF NEW.notification_preferences->'hoopfeed_activity' IS DISTINCT FROM 'true'::jsonb THEN DELETE FROM hoopfeed_comment_alert_private.consent WHERE owner_id=NEW.id; END IF;
 ELSIF TG_RELID='public.user_preferences'::regclass THEN
  IF TG_OP='DELETE' THEN DELETE FROM hoopfeed_comment_alert_private.consent WHERE owner_id=OLD.user_id; RETURN OLD;
  ELSIF NEW.notifications_enabled IS NOT TRUE THEN DELETE FROM hoopfeed_comment_alert_private.consent WHERE owner_id=NEW.user_id; END IF;
 ELSE RAISE EXCEPTION 'Wrong comment alert opt-out source'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER retire_comment_alert_category_optout AFTER UPDATE OF notification_preferences ON public.profiles FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_consent_on_optout();
CREATE TRIGGER retire_comment_alert_master_optout AFTER UPDATE OF notifications_enabled OR DELETE ON public.user_preferences FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_consent_on_optout();
CREATE FUNCTION hoopfeed_comment_alert_private.retire_block_pair()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE first_id uuid; second_id uuid;
BEGIN
 IF TG_OP='DELETE' THEN first_id:=OLD.blocker_id; second_id:=OLD.blocked_id;
 ELSE first_id:=NEW.blocker_id; second_id:=NEW.blocked_id; END IF;
 PERFORM hoop_dm_private.pair_lock(first_id,second_id);
 DELETE FROM hoopfeed_comment_alert_private.source WHERE (actor_id=first_id AND recipient_id=second_id) OR (recipient_id=first_id AND actor_id=second_id);
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER retire_comment_alert_block_pair AFTER INSERT OR DELETE ON public.user_blocks FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_block_pair();
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopfeed_comment_alert_private FROM PUBLIC,anon,authenticated,service_role;

-- REVIEW ONLY: notification-owned D5/V9 scope bridge. Default-off composed
-- notification candidates must already be installed in the same disposable
-- review transaction. This file does not alter any existing worker, RPC,
-- export section, policy, gate, approval or retention rule. ROLLBACK only.
-- The existing D5 step-8 worker must explicitly call the private retirement
-- helper before receipting, record its returned count-only census, and assert
-- absence at step 10. The V5/V9 snapshot must explicitly project the private
-- owner-scoped export helper. Coordinate those hooks with the deletion owner.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 IF to_regprocedure('hoopcheck_deletion_private.notification_activity_census(uuid)') IS NOT NULL
 OR to_regprocedure('hoopcheck_deletion_private.retire_notification_activity(uuid,uuid,uuid,text)') IS NOT NULL
 OR to_regprocedure('hoopcheck_export_private.notification_activity_owned(uuid)') IS NOT NULL
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid)')) IS DISTINCT FROM '02f235f4ed732a718aa04e328bd79a83'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean)')) IS DISTINCT FROM '4997f6f30d83a9471ab9b931dfadb4c8'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)')) IS DISTINCT FROM '61b4b208c031433e936df39b131c3ab8'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one()')) IS DISTINCT FROM '253468c3fe889dc23b06f3e03936e3c6'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one_comment_v9()')) IS DISTINCT FROM '8bdec4de45461dfae6fcab5ec6f3455a'
 OR EXISTS(SELECT FROM (VALUES
 ('hoopfeed_check_alert_private.retire_exact()','34b8fa7fcd07d97f2974380139e97815'),
 ('hoopfeed_comment_alert_private.retire_exact()','b27d52d4054c6d566f1bbaff9ed970c8'),
 ('hoop_dm_private.retire_dm2_source_notice(uuid,uuid,uuid)','6e3b680779d95bee167fec386646e9a7')
 ) x(fn,digest) WHERE NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(x.fn)
  AND md5(p.prosrc)=x.digest AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
  AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE') AND NOT has_function_privilege('service_role',p.oid,'EXECUTE')))
 OR NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid=to_regclass('hoopfeed_check_alert_private.source')
  AND t.tgname='retire_check_notice' AND t.tgenabled='O' AND NOT t.tgisinternal
  AND t.tgfoid=to_regprocedure('hoopfeed_check_alert_private.retire_exact()') AND t.tgtype=9 AND NOT t.tgdeferrable)
 OR NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid=to_regclass('hoopfeed_comment_alert_private.source')
  AND t.tgname='retire_comment_alert_notice' AND t.tgenabled='O' AND NOT t.tgisinternal
  AND t.tgfoid=to_regprocedure('hoopfeed_comment_alert_private.retire_exact()') AND t.tgtype=9 AND NOT t.tgdeferrable)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled IS TRUE)
 OR to_regclass('hoopcheck_push_private.dm2_config') IS NOT NULL OR to_regprocedure('hoopcheck_push_private.queue_dm2_notice()') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopfeed_comment_alert_private.config WHERE singleton AND comment_enabled IS FALSE AND reply_enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled IS FALSE)
 THEN RAISE EXCEPTION 'Exact notification activity D5/V9 prerequisites require review'; END IF;
END $guard$;

-- Count only the new notification-owned data. Existing recipient notification
-- rows, messaging content, billing history, legacy push registry and other D5
-- steps remain governed by their current contracts.
CREATE FUNCTION hoopcheck_deletion_private.notification_activity_census(p_owner uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT CASE WHEN p_owner IS NULL THEN NULL ELSE jsonb_build_object(
 'check_consent',(SELECT count(*) FROM hoopfeed_check_alert_private.consent WHERE owner_id=p_owner),
 'check_source',(SELECT count(*) FROM hoopfeed_check_alert_private.source WHERE actor_id=p_owner OR recipient_id=p_owner),
 'comment_consent',(SELECT count(*) FROM hoopfeed_comment_alert_private.consent WHERE owner_id=p_owner),
 'comment_source',(SELECT count(*) FROM hoopfeed_comment_alert_private.source WHERE actor_id=p_owner OR recipient_id=p_owner),
 'text_receipt',(SELECT count(*) FROM hoopfeed_text_receipt_private.claim WHERE owner_id=p_owner),
 'dm2_actor_notice',(SELECT count(*) FROM public.notifications n JOIN hoop_dm_private.messages m ON m.id=n.id WHERE m.sender_id=p_owner AND n.target_type='dm2_conversation')
 ) END
$f$;
CREATE FUNCTION hoopcheck_deletion_private.notification_activity_absent(p_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT coalesce(p_owner IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM jsonb_each_text(hoopcheck_deletion_private.notification_activity_census(p_owner)) x
 WHERE x.value::bigint<>0),false)
$f$;
CREATE FUNCTION hoopcheck_deletion_private.retire_notification_activity(p_request uuid,p_owner uuid,p_fence uuid,p_policy text)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE version text; before_counts jsonb; source record; recipient uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100 THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM hoopcheck_deletion_private.worker_state w
 JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=8 FOR UPDATE OF r,w;
 IF NOT FOUND OR version IS DISTINCT FROM p_policy OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.private_rows_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 THEN RETURN NULL; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.private_rows_approvals a WHERE a.request_id=p_request AND a.policy_version=version
 AND a.owner_rows_cleared AND a.dependency_review_cleared AND a.apple_receipt_retention_cleared AND a.legal_hold_cleared FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts r WHERE r.request_id=p_request AND r.step_number=6 AND r.receipt='apple_revocations_verified')
 OR EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
 THEN RETURN NULL; END IF;
 before_counts:=hoopcheck_deletion_private.notification_activity_census(p_owner);
 -- Retire exactly the sender-derived DM2 notices, never a conversation or
 -- message. Existing D5 erasure and recipient-notice logic remain separate.
 FOR source IN SELECT m.id,m.conversation_id,m.sender_id,c.participant_a_id,c.participant_b_id,n.target_id
 FROM hoop_dm_private.messages m JOIN public.notifications n ON n.id=m.id AND n.target_type='dm2_conversation'
 LEFT JOIN hoop_dm_private.conversations c ON c.id=m.conversation_id
 WHERE m.sender_id=p_owner ORDER BY m.id
 LOOP
  IF source.target_id IS DISTINCT FROM source.conversation_id OR source.participant_a_id IS NULL OR source.participant_b_id IS NULL
  OR source.sender_id NOT IN(source.participant_a_id,source.participant_b_id)
  THEN RAISE EXCEPTION 'Ambiguous DM2 derivative in notification retirement' USING ERRCODE='55000'; END IF;
  recipient:=CASE WHEN source.sender_id=source.participant_a_id THEN source.participant_b_id ELSE source.participant_a_id END;
  PERFORM hoop_dm_private.retire_dm2_source_notice(source.id,source.conversation_id,recipient);
 END LOOP;
 -- Both source delete triggers check exact derivative identity and fail closed
 -- on an ambiguous notice. Do not erase another user's underlying Feed post
 -- or comment. A claim expiry or erasure never erases its published comment.
 DELETE FROM hoopfeed_check_alert_private.source WHERE actor_id=p_owner OR recipient_id=p_owner;
 DELETE FROM hoopfeed_comment_alert_private.source WHERE actor_id=p_owner OR recipient_id=p_owner;
 DELETE FROM hoopfeed_check_alert_private.consent WHERE owner_id=p_owner;
 DELETE FROM hoopfeed_comment_alert_private.consent WHERE owner_id=p_owner;
 DELETE FROM hoopfeed_text_receipt_private.claim WHERE owner_id=p_owner;
 IF NOT hoopcheck_deletion_private.notification_activity_absent(p_owner)
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Notification activity retirement not verified'; END IF;
 -- Existing D5 worker must persist these aggregate counts in its reviewed
 -- receipt contract before advancing. No new retention store is created here.
 RETURN before_counts;
END $f$;

-- Private export projection for the existing owner-scoped worker snapshot.
-- The current V5/V9 paths already include notification_metadata and actual
-- authored comments/checks. Consent and temporary receipt status are additive;
-- no raw text/peer IDs, claim ID, session, text/provider hashes or tokens.
CREATE FUNCTION hoopcheck_export_private.notification_activity_owned(p_owner uuid)
RETURNS TABLE(section text,payload jsonb) LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT 'notification_activity_consent'::text,jsonb_build_object('category','check','enabled',true,'granted_at',c.granted_at)
 FROM hoopfeed_check_alert_private.consent c WHERE c.owner_id=p_owner
 UNION ALL SELECT 'notification_activity_consent'::text,jsonb_build_object('category',c.kind,'enabled',true,'granted_at',c.granted_at)
 FROM hoopfeed_comment_alert_private.consent c WHERE c.owner_id=p_owner
 UNION ALL SELECT 'comment_moderation_receipt_status'::text,jsonb_build_object('created_at',c.created_at,'expires_at',c.expires_at,'clean_at',c.clean_at,'consumed_at',c.consumed_at)
 FROM hoopfeed_text_receipt_private.claim c WHERE c.owner_id=p_owner
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.notification_activity_census(uuid),
 hoopcheck_deletion_private.notification_activity_absent(uuid),
 hoopcheck_deletion_private.retire_notification_activity(uuid,uuid,uuid,text),
 hoopcheck_export_private.notification_activity_owned(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- REVIEW ONLY; execute after the composed notification producers and retention bridge
-- in the same disposable rollback transaction. Not an automatic migration.
-- Exact production V5/V9 workers are required in both environments. An older
-- isolated export worker is deliberately refused; reconcile the existing export
-- candidates first. The isolated Step 10 comment-erasure variant is preserved.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $notification_hook_before$
BEGIN
 IF EXISTS(SELECT FROM (VALUES
 ('hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid)','02f235f4ed732a718aa04e328bd79a83','02f235f4ed732a718aa04e328bd79a83',false,false),
 ('hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean)','4997f6f30d83a9471ab9b931dfadb4c8','4997f6f30d83a9471ab9b931dfadb4c8',true,true),
 ('hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)','61b4b208c031433e936df39b131c3ab8','a9be3c0bccad82768aa76e00b3f03cc4',true,true),
 ('hoopcheck_export_private.work_one()','253468c3fe889dc23b06f3e03936e3c6','253468c3fe889dc23b06f3e03936e3c6',true,true),
 ('hoopcheck_export_private.work_one_comment_v9()','8bdec4de45461dfae6fcab5ec6f3455a','8bdec4de45461dfae6fcab5ec6f3455a',true,false),
 ('hoopcheck_deletion_private.notification_activity_census(uuid)','b603b19d6e350fad4c0435214a6f734b','b603b19d6e350fad4c0435214a6f734b',false,false),
 ('hoopcheck_deletion_private.notification_activity_absent(uuid)','61cc05ed5abb36949645527acc3f9f93','61cc05ed5abb36949645527acc3f9f93',false,false),
 ('hoopcheck_deletion_private.retire_notification_activity(uuid,uuid,uuid,text)','08a3c1d8712d77d73996da1b4efe5da3','08a3c1d8712d77d73996da1b4efe5da3',false,false),
 ('hoopcheck_export_private.notification_activity_owned(uuid)','c012ef661eee97c90a2259b0a55f3c3a','c012ef661eee97c90a2259b0a55f3c3a',false,false)
 ) x(sig,prod_hash,test_hash,definer,service_execute)
 WHERE NOT EXISTS(SELECT FROM pg_catalog.pg_proc p
 WHERE p.oid=pg_catalog.to_regprocedure(x.sig)
 AND pg_catalog.md5(p.prosrc) IN (x.prod_hash,x.test_hash)
 AND p.proowner='postgres'::regrole AND p.prosecdef=x.definer
 AND p.proconfig=ARRAY['search_path=""']::text[]
 AND NOT pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
 AND NOT pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE')
 AND pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE')=x.service_execute
 AND NOT EXISTS(SELECT FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE')))
 THEN RAISE EXCEPTION 'Notification privacy hook function parity failed'; END IF;
 IF NOT EXISTS(SELECT FROM pg_catalog.pg_class c WHERE c.oid='hoopcheck_deletion_private.private_rows_receipts'::regclass
 AND c.relowner='postgres'::regrole AND c.relrowsecurity
 AND c.relacl=ARRAY['postgres=arwdDxtm/postgres']::aclitem[])
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_class c WHERE c.oid='hoopcheck_export_private.records'::regclass
 AND c.relowner='postgres'::regrole AND c.relrowsecurity
 AND c.relacl=ARRAY['postgres=arwdDxtm/postgres']::aclitem[])
 THEN RAISE EXCEPTION 'Notification receipt/export table ACL parity failed'; END IF;
 IF NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled IS TRUE)
 OR to_regclass('hoopcheck_push_private.dm2_config') IS NOT NULL OR to_regprocedure('hoopcheck_push_private.queue_dm2_notice()') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopfeed_comment_alert_private.config WHERE singleton AND comment_enabled IS FALSE AND reply_enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled IS FALSE)
 THEN RAISE EXCEPTION 'Notification privacy hooks require dark gates'; END IF;
END $notification_hook_before$;

DO $receipt_shape$
BEGIN
 IF (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_catalog.pg_attribute
 WHERE attrelid='hoopcheck_deletion_private.private_rows_receipts'::regclass
 AND attnum>0 AND NOT attisdropped) IS DISTINCT FROM
 ARRAY['request_id','policy_version','notifications','saved_posts','archived_posts','group_memberships','apple_receipts']::text[]
 THEN RAISE EXCEPTION 'Existing private receipt shape differs'; END IF;
END $receipt_shape$;
-- Extend the existing private step-8 receipt only. Historical receipts remain
-- NULL (not retroactive evidence). New worker writes six nonnegative counts
-- atomically, without raw IDs, user content, new retention store, or new grants.
ALTER TABLE hoopcheck_deletion_private.private_rows_receipts
 ADD COLUMN notification_activity_counts jsonb,
 ADD CONSTRAINT notification_activity_counts_shape CHECK (
 notification_activity_counts IS NULL OR (
 jsonb_typeof(notification_activity_counts)='object'
 AND notification_activity_counts ?& ARRAY['check_consent','check_source','comment_consent','comment_source','text_receipt','dm2_actor_notice']::text[]
 AND notification_activity_counts - ARRAY['check_consent','check_source','comment_consent','comment_source','text_receipt','dm2_actor_notice']::text[] = '{}'::jsonb
 AND jsonb_typeof(notification_activity_counts->'check_consent')='number' AND notification_activity_counts->>'check_consent' ~ '^(0|[1-9][0-9]*)$'
 AND jsonb_typeof(notification_activity_counts->'check_source')='number' AND notification_activity_counts->>'check_source' ~ '^(0|[1-9][0-9]*)$'
 AND jsonb_typeof(notification_activity_counts->'comment_consent')='number' AND notification_activity_counts->>'comment_consent' ~ '^(0|[1-9][0-9]*)$'
 AND jsonb_typeof(notification_activity_counts->'comment_source')='number' AND notification_activity_counts->>'comment_source' ~ '^(0|[1-9][0-9]*)$'
 AND jsonb_typeof(notification_activity_counts->'text_receipt')='number' AND notification_activity_counts->>'text_receipt' ~ '^(0|[1-9][0-9]*)$'
 AND jsonb_typeof(notification_activity_counts->'dm2_actor_notice')='number' AND notification_activity_counts->>'dm2_actor_notice' ~ '^(0|[1-9][0-9]*)$'
 ) IS TRUE);
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.restricted_rows_absent(p_request uuid, p_owner uuid)
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 SELECT NOT EXISTS(SELECT FROM public.notifications WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.feed_post_bookmarks WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.feed_post_archives WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM public.hoop_group_members WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_revocation_receipts WHERE request_id=p_request)
 AND NOT EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
 AND hoopcheck_deletion_private.notification_activity_absent(p_owner)
$function$;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.restricted_rows_step(p_request uuid, p_owner uuid, p_fence uuid, p_policy text, p_verify boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE version text; notif bigint; saved bigint; archived bigint; groups_count bigint; apple_count bigint; activity_counts jsonb;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_verify IS NULL OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100 THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM hoopcheck_deletion_private.worker_state w
 JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=(CASE WHEN p_verify THEN 10 ELSE 8 END)
 FOR UPDATE OF r,w;
 IF NOT FOUND OR version IS DISTINCT FROM p_policy OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.private_rows_receipts e WHERE e.request_id=p_request AND e.policy_version=version) THEN
  RETURN hoopcheck_deletion_private.restricted_rows_absent(p_request,p_owner)
    AND coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
 END IF;
 IF p_verify THEN RETURN false; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.private_rows_approvals a WHERE a.request_id=p_request AND a.policy_version=version
 AND a.owner_rows_cleared AND a.dependency_review_cleared AND a.apple_receipt_retention_cleared AND a.legal_hold_cleared FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts r
  WHERE r.request_id=p_request AND r.step_number=6 AND r.receipt='apple_revocations_verified')
 OR EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
 THEN RETURN false; END IF;
 -- Exactly the four existing owner-local categories. Never erase a group's
 -- content, records about other users, subscriptions, or lawful billing history.
 SELECT count(*) INTO notif FROM public.notifications WHERE user_id=p_owner;
 activity_counts:=hoopcheck_deletion_private.retire_notification_activity(p_request,p_owner,p_fence,version);
 IF activity_counts IS NULL THEN RAISE EXCEPTION 'Notification activity retirement not authorized'; END IF;
 DELETE FROM public.notifications WHERE user_id=p_owner;
 DELETE FROM public.feed_post_bookmarks WHERE user_id=p_owner;
 GET DIAGNOSTICS saved=ROW_COUNT;
 DELETE FROM public.feed_post_archives WHERE user_id=p_owner;
 GET DIAGNOSTICS archived=ROW_COUNT;
 DELETE FROM public.hoop_group_members WHERE user_id=p_owner;
 GET DIAGNOSTICS groups_count=ROW_COUNT;
 -- Apple already acknowledged every authorization in step 6. Keep the
 -- aggregate count, never the private provider subject or envelope digest.
 DELETE FROM hoopcheck_deletion_private.apple_revocation_receipts WHERE request_id=p_request;
 GET DIAGNOSTICS apple_count=ROW_COUNT;
 IF NOT hoopcheck_deletion_private.restricted_rows_absent(p_request,p_owner)
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Restricted erasure not verified'; END IF;
 INSERT INTO hoopcheck_deletion_private.private_rows_receipts
 (request_id,policy_version,notifications,saved_posts,archived_posts,group_memberships,apple_receipts,notification_activity_counts)
 VALUES(p_request,version,notif,saved,archived,groups_count,apple_count,activity_counts);
 DELETE FROM hoopcheck_deletion_private.private_rows_approvals WHERE request_id=p_request;
 RETURN true;
END $function$;
DO $step10_install$
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)'))='61b4b208c031433e936df39b131c3ab8' THEN
 EXECUTE $production_step10$
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.verify_known_account_absence(p_request uuid, p_owner uuid, p_fence uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE version text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=10 FOR UPDATE OF r,w;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.export_cleanup_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.review_retention_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.reel_erasure_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,771));
 RETURN
 NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM auth.sessions WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM auth.identities WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.reviews WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.womens_team_reviews WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.notifications WHERE user_id=p_owner)
 AND hoopcheck_deletion_private.notification_activity_absent(p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.feed_post_bookmarks WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.feed_post_archives WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.hoop_group_members WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.fan_feed_archives WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.fan_live_game_reminders WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.user_preferences WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.user_watchlists WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_export_private.jobs WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_reel_submission_private.work WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_reel_submission_private.requests WHERE owner_id=p_owner)
 AND coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
END $function$;
$production_step10$;
 ELSIF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)'))='a9be3c0bccad82768aa76e00b3f03cc4' THEN
 EXECUTE $isolated_step10$
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.verify_known_account_absence(p_request uuid, p_owner uuid, p_fence uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE version text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=10 FOR UPDATE OF r,w;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.export_cleanup_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.review_retention_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.reel_erasure_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.feed_comment_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,771));
 RETURN
 NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM auth.sessions WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM auth.identities WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.reviews WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.womens_team_reviews WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.notifications WHERE user_id=p_owner)
 AND hoopcheck_deletion_private.notification_activity_absent(p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.feed_post_bookmarks WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.feed_post_archives WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.hoop_group_members WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.fan_feed_archives WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.fan_live_game_reminders WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.user_preferences WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.user_watchlists WHERE user_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.feed_post_comments WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.fan_feed_comments WHERE author_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_export_private.jobs WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_reel_submission_private.work WHERE owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_reel_submission_private.requests WHERE owner_id=p_owner)
 AND coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
END $function$;
$isolated_step10$;
 ELSE RAISE EXCEPTION 'Step 10 definition drift'; END IF;
END $step10_install$;
CREATE OR REPLACE FUNCTION hoopcheck_export_private.work_one()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE pol hoopcheck_export_private.policy%ROWTYPE; j hoopcheck_export_private.jobs%ROWTYPE; n bigint; attachment_receipt jsonb; expired_id uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT pol FROM hoopcheck_export_private.policy WHERE singleton FOR SHARE;
 -- Expiration remains available after disabling new fulfillment.
 FOR expired_id IN SELECT id FROM hoopcheck_export_private.jobs WHERE state='ready' AND expires_at<=clock_timestamp() ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
  PERFORM hoopcheck_export_private.expire_job(expired_id);
 END LOOP;
 IF NOT pol.enabled THEN RETURN 'disabled'; END IF;
 SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE scope_version IS DISTINCT FROM 'owned-records-v9-comment-media' AND state='queued' AND next_attempt<=clock_timestamp() ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN 'idle'; END IF;
 -- Cleanup takes the owner fence BEFORE job rows. The snapshot already
 -- holds a job row, so try rather than wait and invert lock order.
 IF j.scope_version IN ('owned-records-v4-chat-attachments','owned-records-v5-comment-checks')
  AND NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(j.owner_id::text,17001))
 THEN RETURN 'idle'; END IF;
 IF j.scope_version IS DISTINCT FROM pol.scope_version
 OR (j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks') AND EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=j.owner_id))
 OR NOT EXISTS(SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=j.owner_id AND p.moderation_status IN ('normal','warned','flagged') AND u.email_confirmed_at IS NOT NULL)
 THEN
  UPDATE hoopcheck_export_private.jobs SET state='failed',finished_at=clock_timestamp() WHERE id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'failed'); RETURN 'failed';
 END IF;
 UPDATE hoopcheck_export_private.jobs SET attempts=attempts+1 WHERE id=j.id RETURNING * INTO j;
 BEGIN
  INSERT INTO hoopcheck_export_private.records(job_id,ordinal,section,payload)
  SELECT j.id,row_number() OVER(ORDER BY q.section,q.payload::text),q.section,q.payload FROM (
 SELECT 'profile'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,display_name,username,first_name,last_name,bio,account_type,country,current_country,current_team,years_pro,profile_visibility,free_agent,hometown,nationality,birthdate,gender,created_at,updated_at,agreed_to_terms,terms_accepted_at,terms_version,theme_preference,preferred_language,height FROM public.profiles WHERE id=j.owner_id) r
 UNION ALL
 SELECT 'reviews'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,title,body,status,overall_rating,communication_rating,professionalism_rating,development_rating,payment_rating,player_season,team_id,coach_id,league_id,is_anonymous,created_at,updated_at,pay_on_time_rating,housing_rating,medical_support_rating,coaching_quality_rating,facilities_rating,playing_time_honesty_rating FROM public.reviews WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'womens_reviews'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,title,body,status,overall_rating,communication_rating,professionalism_rating,development_rating,payment_rating,womens_team_id,is_anonymous,created_at FROM public.womens_team_reviews WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'player_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,body,status,created_at,expires_at,post_kind,post_location,location_country,poll_options FROM public.feed_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'fan_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,team_id,womens_team_id,body,status,created_at,expires_at FROM public.fan_feed_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'feed_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,body,created_at,parent_id FROM public.feed_post_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'fan_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,body,created_at FROM public.fan_feed_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'review_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,review_id,body,status,created_at FROM public.review_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'sent_messages'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,request_id,body,created_at FROM public.player_contact_messages WHERE sender_id=j.owner_id) r
 UNION ALL
 SELECT 'outgoing_contact_requests'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,message,status,created_at,responded_at FROM public.player_contact_requests WHERE requester_id=j.owner_id) r
 UNION ALL
 SELECT 'group_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,channel_id,body,created_at FROM public.hoop_group_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'group_memberships'::text AS section, to_jsonb(r) AS payload FROM (SELECT space_id,joined_at FROM public.hoop_group_members WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'owned_groups'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,slug,name,description,category,created_at,accent_color,icon_key FROM public.hoop_group_spaces WHERE owner_id=j.owner_id) r
 UNION ALL
 SELECT 'club_group_memberships'::text AS section, to_jsonb(r) AS payload FROM (SELECT team_id,joined_at FROM public.team_fan_group_members WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'club_group_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,team_id,body,created_at,status FROM public.team_fan_group_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'club_group_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,body,created_at FROM public.team_fan_group_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'subscriptions'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,plan,status,access_status,current_period_end,cancel_at_period_end,billing_interval,created_at,updated_at FROM public.subscriptions WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'notification_metadata'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,target_type,notification_type,read_at,created_at FROM public.notifications WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.notification_activity_owned(j.owner_id) x WHERE j.scope_version='owned-records-v5-comment-checks'
 UNION ALL
 SELECT 'privacy_requests'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,request_type,status,created_at,updated_at,completed_at FROM public.privacy_requests WHERE requester_id=j.owner_id) r
 UNION ALL
 SELECT 'support_requests'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,subject,category,status,description,created_at,updated_at,resolved_at FROM public.support_tickets WHERE requester_id=j.owner_id) r
 UNION ALL
 SELECT 'support_messages'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,ticket_id,body,created_at FROM public.support_ticket_messages WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'career_history'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,team_id,team_name,league_name,country,seasons,stop_order,is_public,created_at,updated_at FROM public.player_career_stops WHERE player_id=j.owner_id) r
 UNION ALL
 SELECT 'bookmarks'::text AS section, to_jsonb(r) AS payload FROM (SELECT post_id,created_at FROM public.feed_post_bookmarks WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'checks'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,created_at FROM public.feed_post_checks WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'poll_votes'::text AS section, to_jsonb(r) AS payload FROM (SELECT post_id,option_index,created_at FROM public.feed_poll_votes WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'posting_activity'::text AS section, to_jsonb(r) AS payload FROM (SELECT activity_date,created_at FROM public.feed_posting_activity WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'live_chat_messages'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,game_id,body,created_at FROM public.fan_live_chat_messages WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'arena_personal_attendance'::text, jsonb_build_object('id',e.id,'attended_on',e.attended_on,'game_label',e.game_label,'venue_label',e.venue_label,'recorded_at',e.recorded_at,'mode','personal_unverified') FROM hoopcheck_arena_personal.entries e WHERE j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks') AND e.owner_id=j.owner_id
 UNION ALL
 SELECT 'arena_self_attendance'::text, jsonb_build_object('game_id',s.game_id,'recorded_at',s.recorded_at,'mode','self_reported') FROM public.native2_arena_self_checkins s WHERE j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks') AND s.user_id=j.owner_id
 UNION ALL
 SELECT 'arena_venue_attendance'::text, jsonb_build_object('id',v.id,'game_id',v.game_id,'venue_id',v.venue_id,'checked_in_at',v.checked_in_at,'consent_recorded_at',v.consent_recorded_at,'status',v.status) FROM public.native2_arena_checkins v WHERE j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks') AND v.user_id=j.owner_id
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.group_chat_owned(CASE WHEN j.scope_version IN ('owned-records-v4-chat-attachments','owned-records-v5-comment-checks')
   THEN 'owned-records-v3-group-chat' ELSE j.scope_version END,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.chat_attachments_owned(CASE WHEN j.scope_version='owned-records-v5-comment-checks' THEN 'owned-records-v4-chat-attachments' ELSE j.scope_version END,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.comment_checks_owned(j.scope_version,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.historical_career_v5_owned(j.scope_version,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.achievement_claims_v5_owned(j.scope_version,j.owner_id) x
  ) q LIMIT pol.max_rows+1;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n>pol.max_rows THEN RAISE EXCEPTION 'Export exceeds approved row limit'; END IF;
  IF j.scope_version IN ('owned-records-v4-chat-attachments','owned-records-v5-comment-checks') THEN
   SELECT r.payload INTO STRICT attachment_receipt FROM hoopcheck_export_private.records r
    WHERE r.job_id=j.id AND r.section='chat_attachment_scope_receipt';
   IF (attachment_receipt->>'owned_dm_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='sent_dm_attachment_metadata')
   OR (attachment_receipt->>'owned_group_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='sent_group_attachment_metadata')
   OR (SELECT sum(octet_length(section)+octet_length(payload::text)) FROM hoopcheck_export_private.records WHERE job_id=j.id)>16777216
   THEN RAISE EXCEPTION 'Export attachment receipt or total byte bound not verified'; END IF;
  END IF;
  UPDATE hoopcheck_export_private.jobs SET state='ready',row_count=n,finished_at=clock_timestamp(),expires_at=clock_timestamp()+pol.download_ttl WHERE id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'ready');
  RETURN 'ready';
 EXCEPTION WHEN OTHERS THEN
  -- Inner transaction rolls back all records. Never log SQLERRM or payload.
  UPDATE hoopcheck_export_private.jobs SET state=CASE WHEN attempts>=pol.max_attempts THEN 'failed' ELSE 'queued' END,
    next_attempt=clock_timestamp()+pol.retry_delay,finished_at=CASE WHEN attempts>=pol.max_attempts THEN clock_timestamp() ELSE NULL END WHERE id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,CASE WHEN j.attempts>=pol.max_attempts THEN 'failed' ELSE 'retry' END);
  RETURN CASE WHEN j.attempts>=pol.max_attempts THEN 'failed' ELSE 'retry' END;
 END;
END $function$;
CREATE OR REPLACE FUNCTION hoopcheck_export_private.work_one_comment_v9()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE pol hoopcheck_export_private.policy%ROWTYPE; v9_on boolean; j hoopcheck_export_private.jobs%ROWTYPE; n bigint; attachment_receipt jsonb; expired_id uuid; comment_item record; cap integer;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT pol FROM hoopcheck_export_private.policy WHERE singleton FOR SHARE;
 SELECT enabled INTO v9_on FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton FOR SHARE;
 SELECT max_objects INTO cap FROM hoopcheck_export_private.inline_comment_policy WHERE singleton AND enabled AND accepted_scope='owned-records-v9-comment-media' FOR SHARE;
 IF cap IS NULL OR v9_on IS NOT TRUE OR NOT pol.enabled OR pol.scope_version IS DISTINCT FROM 'owned-records-v5-comment-checks'
 THEN RETURN 'disabled'; END IF;
 -- Expiration remains available after disabling new fulfillment.
 FOR expired_id IN SELECT id FROM hoopcheck_export_private.jobs WHERE scope_version='owned-records-v9-comment-media' AND state='ready' AND expires_at<=clock_timestamp() ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
  PERFORM hoopcheck_export_private.expire_job(expired_id);
 END LOOP;
 IF NOT pol.enabled THEN RETURN 'disabled'; END IF;
 SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE scope_version='owned-records-v9-comment-media' AND state='queued' AND next_attempt<=clock_timestamp() ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN 'idle'; END IF;
 -- Cleanup takes the owner fence BEFORE job rows. The snapshot already
 -- holds a job row, so try rather than wait and invert lock order.
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(j.owner_id::text,17001))
 THEN RETURN 'idle'; END IF;
 IF j.scope_version IS DISTINCT FROM 'owned-records-v9-comment-media'
 OR EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=j.owner_id)
 OR NOT EXISTS(SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=j.owner_id AND p.moderation_status IN ('normal','warned','flagged') AND u.email_confirmed_at IS NOT NULL)
 THEN
  UPDATE hoopcheck_export_private.jobs SET state='failed',finished_at=clock_timestamp() WHERE id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'failed'); RETURN 'failed';
 END IF;
 UPDATE hoopcheck_export_private.jobs SET attempts=attempts+1 WHERE id=j.id RETURNING * INTO j;
 BEGIN
  INSERT INTO hoopcheck_export_private.records(job_id,ordinal,section,payload)
  SELECT j.id,row_number() OVER(ORDER BY q.section,q.payload::text),q.section,q.payload FROM (
 SELECT 'profile'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,display_name,username,first_name,last_name,bio,account_type,country,current_country,current_team,years_pro,profile_visibility,free_agent,hometown,nationality,birthdate,gender,created_at,updated_at,agreed_to_terms,terms_accepted_at,terms_version,theme_preference,preferred_language,height FROM public.profiles WHERE id=j.owner_id) r
 UNION ALL
 SELECT 'reviews'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,title,body,status,overall_rating,communication_rating,professionalism_rating,development_rating,payment_rating,player_season,team_id,coach_id,league_id,is_anonymous,created_at,updated_at,pay_on_time_rating,housing_rating,medical_support_rating,coaching_quality_rating,facilities_rating,playing_time_honesty_rating FROM public.reviews WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'womens_reviews'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,title,body,status,overall_rating,communication_rating,professionalism_rating,development_rating,payment_rating,womens_team_id,is_anonymous,created_at FROM public.womens_team_reviews WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'player_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,body,status,created_at,expires_at,post_kind,post_location,location_country,poll_options FROM public.feed_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'fan_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,team_id,womens_team_id,body,status,created_at,expires_at FROM public.fan_feed_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'feed_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,body,created_at,parent_id FROM public.feed_post_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'fan_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,body,created_at FROM public.fan_feed_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'review_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,review_id,body,status,created_at FROM public.review_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'sent_messages'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,request_id,body,created_at FROM public.player_contact_messages WHERE sender_id=j.owner_id) r
 UNION ALL
 SELECT 'outgoing_contact_requests'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,message,status,created_at,responded_at FROM public.player_contact_requests WHERE requester_id=j.owner_id) r
 UNION ALL
 SELECT 'group_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,channel_id,body,created_at FROM public.hoop_group_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'group_memberships'::text AS section, to_jsonb(r) AS payload FROM (SELECT space_id,joined_at FROM public.hoop_group_members WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'owned_groups'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,slug,name,description,category,created_at,accent_color,icon_key FROM public.hoop_group_spaces WHERE owner_id=j.owner_id) r
 UNION ALL
 SELECT 'club_group_memberships'::text AS section, to_jsonb(r) AS payload FROM (SELECT team_id,joined_at FROM public.team_fan_group_members WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'club_group_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,team_id,body,created_at,status FROM public.team_fan_group_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'club_group_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,body,created_at FROM public.team_fan_group_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'subscriptions'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,plan,status,access_status,current_period_end,cancel_at_period_end,billing_interval,created_at,updated_at FROM public.subscriptions WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'notification_metadata'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,target_type,notification_type,read_at,created_at FROM public.notifications WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.notification_activity_owned(j.owner_id) x
 UNION ALL
 SELECT 'privacy_requests'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,request_type,status,created_at,updated_at,completed_at FROM public.privacy_requests WHERE requester_id=j.owner_id) r
 UNION ALL
 SELECT 'support_requests'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,subject,category,status,description,created_at,updated_at,resolved_at FROM public.support_tickets WHERE requester_id=j.owner_id) r
 UNION ALL
 SELECT 'support_messages'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,ticket_id,body,created_at FROM public.support_ticket_messages WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'career_history'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,team_id,team_name,league_name,country,seasons,stop_order,is_public,created_at,updated_at FROM public.player_career_stops WHERE player_id=j.owner_id) r
 UNION ALL
 SELECT 'bookmarks'::text AS section, to_jsonb(r) AS payload FROM (SELECT post_id,created_at FROM public.feed_post_bookmarks WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'checks'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,created_at FROM public.feed_post_checks WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'poll_votes'::text AS section, to_jsonb(r) AS payload FROM (SELECT post_id,option_index,created_at FROM public.feed_poll_votes WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'posting_activity'::text AS section, to_jsonb(r) AS payload FROM (SELECT activity_date,created_at FROM public.feed_posting_activity WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'live_chat_messages'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,game_id,body,created_at FROM public.fan_live_chat_messages WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'arena_personal_attendance'::text, jsonb_build_object('id',e.id,'attended_on',e.attended_on,'game_label',e.game_label,'venue_label',e.venue_label,'recorded_at',e.recorded_at,'mode','personal_unverified') FROM hoopcheck_arena_personal.entries e WHERE e.owner_id=j.owner_id
 UNION ALL
 SELECT 'arena_self_attendance'::text, jsonb_build_object('game_id',s.game_id,'recorded_at',s.recorded_at,'mode','self_reported') FROM public.native2_arena_self_checkins s WHERE s.user_id=j.owner_id
 UNION ALL
 SELECT 'arena_venue_attendance'::text, jsonb_build_object('id',v.id,'game_id',v.game_id,'venue_id',v.venue_id,'checked_in_at',v.checked_in_at,'consent_recorded_at',v.consent_recorded_at,'status',v.status) FROM public.native2_arena_checkins v WHERE v.user_id=j.owner_id
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.group_chat_owned('owned-records-v3-group-chat',j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.chat_attachments_owned('owned-records-v4-chat-attachments',j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.comment_checks_owned('owned-records-v5-comment-checks',j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.historical_career_v5_owned('owned-records-v5-comment-checks',j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.achievement_claims_v5_owned('owned-records-v5-comment-checks',j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.own_inline_comment_records_v9(j.owner_id) x
  ) q LIMIT pol.max_rows+1;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n>pol.max_rows THEN RAISE EXCEPTION 'Export exceeds approved row limit'; END IF;
  -- Keep the exact earlier photo/chat attachment receipt and total cap.
   SELECT r.payload INTO STRICT attachment_receipt FROM hoopcheck_export_private.records r
    WHERE r.job_id=j.id AND r.section='chat_attachment_scope_receipt';
   IF (attachment_receipt->>'owned_dm_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='sent_dm_attachment_metadata')
   OR (attachment_receipt->>'owned_group_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='sent_group_attachment_metadata')
   OR (SELECT sum(octet_length(section)+octet_length(payload::text)) FROM hoopcheck_export_private.records WHERE job_id=j.id)>16777216
   THEN RAISE EXCEPTION 'Export attachment receipt or total byte bound not verified'; END IF;
  IF NOT EXISTS(SELECT FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=j.owner_id AND p.moderation_status IN ('normal','warned','flagged') AND u.email_confirmed_at IS NOT NULL)
   OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=j.owner_id)
  THEN RAISE EXCEPTION 'Export owner unavailable'; END IF;
  UPDATE hoopcheck_export_private.jobs SET state='ready',row_count=n,finished_at=clock_timestamp(),expires_at=clock_timestamp()+pol.download_ttl WHERE id=j.id;
  -- Same transaction as snapshot; failed receipts roll back the job row, records,
  -- and sidecar together. Never accept a locator or attachment from the client.
  IF (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='own_comment_attachments')>cap
  THEN RAISE EXCEPTION 'Comment export exceeds approved attachment limit'; END IF;
  FOR comment_item IN SELECT payload FROM hoopcheck_export_private.records
    WHERE job_id=j.id AND section='own_comment_attachments' ORDER BY ordinal LOOP
   IF hoopcheck_export_private.record_inline_comment_approval(j.owner_id,j.id,(comment_item.payload->>'attachment_id')::uuid) IS NULL
   THEN RAISE EXCEPTION 'Comment export source changed or was not approved'; END IF;
  END LOOP;
  IF (SELECT count(*) FROM hoopcheck_export_private.inline_comment_items WHERE job_id=j.id)
    <>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='own_comment_attachments')
  OR EXISTS(SELECT 1 FROM hoopcheck_export_private.records r WHERE r.job_id=j.id AND r.section='own_comment_attachments'
   AND NOT EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items i WHERE i.job_id=r.job_id
    AND i.attachment_id=(r.payload->>'attachment_id')::uuid AND i.post_id=(r.payload->>'post_id')::uuid
    AND i.comment_id=(r.payload->>'comment_id')::uuid AND i.media_type=r.payload->>'media_type'))
  THEN RAISE EXCEPTION 'Comment export receipt mismatch'; END IF;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'ready');
  RETURN 'ready';
 EXCEPTION WHEN OTHERS THEN
  -- Inner transaction rolls back all records. Never log SQLERRM or payload.
  UPDATE hoopcheck_export_private.jobs SET state=CASE WHEN attempts>=pol.max_attempts THEN 'failed' ELSE 'queued' END,
    next_attempt=clock_timestamp()+pol.retry_delay,finished_at=CASE WHEN attempts>=pol.max_attempts THEN clock_timestamp() ELSE NULL END WHERE id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,CASE WHEN j.attempts>=pol.max_attempts THEN 'failed' ELSE 'retry' END);
  RETURN CASE WHEN j.attempts>=pol.max_attempts THEN 'failed' ELSE 'retry' END;
 END;
END $function$;
DO $notification_hook_after$
BEGIN
 IF EXISTS(SELECT FROM (VALUES
 ('hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid)','de2d51ce0e5377959905197d131310a8','de2d51ce0e5377959905197d131310a8',false,false),
 ('hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean)','d31a93edd49ed3bfa8a8f882b5dee5b0','d31a93edd49ed3bfa8a8f882b5dee5b0',true,true),
 ('hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)','bb194bb2ffdd737cee2ff704e9e0efab','fa8ab8c6727feb5c134a58c11b08f092',true,true),
 ('hoopcheck_export_private.work_one()','10995aee34cf78b7f7f7628e61d7ccd6','10995aee34cf78b7f7f7628e61d7ccd6',true,true),
 ('hoopcheck_export_private.work_one_comment_v9()','7e2ab9ba705f5a5fc794cf2e375b7e6f','7e2ab9ba705f5a5fc794cf2e375b7e6f',true,false),
 ('hoopcheck_deletion_private.notification_activity_census(uuid)','b603b19d6e350fad4c0435214a6f734b','b603b19d6e350fad4c0435214a6f734b',false,false),
 ('hoopcheck_deletion_private.notification_activity_absent(uuid)','61cc05ed5abb36949645527acc3f9f93','61cc05ed5abb36949645527acc3f9f93',false,false),
 ('hoopcheck_deletion_private.retire_notification_activity(uuid,uuid,uuid,text)','08a3c1d8712d77d73996da1b4efe5da3','08a3c1d8712d77d73996da1b4efe5da3',false,false),
 ('hoopcheck_export_private.notification_activity_owned(uuid)','c012ef661eee97c90a2259b0a55f3c3a','c012ef661eee97c90a2259b0a55f3c3a',false,false)
 ) x(sig,prod_hash,test_hash,definer,service_execute)
 WHERE NOT EXISTS(SELECT FROM pg_catalog.pg_proc p
 WHERE p.oid=pg_catalog.to_regprocedure(x.sig)
 AND pg_catalog.md5(p.prosrc) IN (x.prod_hash,x.test_hash)
 AND p.proowner='postgres'::regrole AND p.prosecdef=x.definer
 AND p.proconfig=ARRAY['search_path=""']::text[]
 AND NOT pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
 AND NOT pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE')
 AND pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE')=x.service_execute
 AND NOT EXISTS(SELECT FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE')))
 THEN RAISE EXCEPTION 'Notification privacy hook function parity failed'; END IF;
 IF NOT EXISTS(SELECT FROM pg_catalog.pg_class c WHERE c.oid='hoopcheck_deletion_private.private_rows_receipts'::regclass
 AND c.relowner='postgres'::regrole AND c.relrowsecurity
 AND c.relacl=ARRAY['postgres=arwdDxtm/postgres']::aclitem[])
 OR NOT EXISTS(SELECT FROM pg_catalog.pg_class c WHERE c.oid='hoopcheck_export_private.records'::regclass
 AND c.relowner='postgres'::regrole AND c.relrowsecurity
 AND c.relacl=ARRAY['postgres=arwdDxtm/postgres']::aclitem[])
 THEN RAISE EXCEPTION 'Notification receipt/export table ACL parity failed'; END IF;
 IF NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled IS TRUE)
 OR to_regclass('hoopcheck_push_private.dm2_config') IS NOT NULL OR to_regprocedure('hoopcheck_push_private.queue_dm2_notice()') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopfeed_comment_alert_private.config WHERE singleton AND comment_enabled IS FALSE AND reply_enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled IS FALSE)
 THEN RAISE EXCEPTION 'Notification privacy hooks require dark gates'; END IF;
END $notification_hook_after$;

CREATE TEMP TABLE hc_expected_final_notice (notification_type text,target_type text, CONSTRAINT expected_type CHECK(notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report','chat_message','trust_score','group_invitation','group_channel_message','private_group_message','new_follower','dm2_message','dm2_request','feed_post_check','feed_post_comment','feed_post_reply')), CONSTRAINT expected_target CHECK(target_type IN ('team','coach','league','game','conversation','group_invite','group_discussion','private_group_event','follow_event','dm2_conversation','feed_post'))) ON COMMIT DROP;
DO $production_suffix_after$ BEGIN
 IF false
 OR NOT EXISTS(SELECT FROM pg_constraint actual JOIN pg_constraint expected ON expected.conrelid='pg_temp.hc_expected_final_notice'::regclass AND expected.conname='expected_type' AND expected.contype='c' AND expected.convalidated WHERE actual.conrelid='public.notifications'::regclass AND actual.conname='notifications_notification_type_check' AND actual.contype='c' AND actual.convalidated AND pg_get_constraintdef(actual.oid)=pg_get_constraintdef(expected.oid)) OR NOT EXISTS(SELECT FROM pg_constraint actual JOIN pg_constraint expected ON expected.conrelid='pg_temp.hc_expected_final_notice'::regclass AND expected.conname='expected_target' AND expected.contype='c' AND expected.convalidated WHERE actual.conrelid='public.notifications'::regclass AND actual.conname='notifications_target_type_check' AND actual.contype='c' AND actual.convalidated AND pg_get_constraintdef(actual.oid)=pg_get_constraintdef(expected.oid))
 OR current_user<>'postgres'
 OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled)
 OR to_regclass('hoopcheck_push_private.dm2_config') IS NOT NULL
 OR to_regprocedure('hoopcheck_push_private.queue_dm2_notice()') IS NOT NULL
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_push_private.queue_notice()')) IS DISTINCT FROM '1b7e7de2cf17b5b0ec2d17384def5d58'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_push_private.queue_group_notice()')) IS DISTINCT FROM 'e45164731a5255deed82bed4e6e9b8b8'
 OR (SELECT md5(jsonb_agg(jsonb_build_object('schema',n.nspname,'name',p.proname,'sig',pg_get_function_identity_arguments(p.oid),'body',md5(p.prosrc),'acl',p.proacl::text,'definer',p.prosecdef,'owner',pg_get_userbyid(p.proowner),'config',p.proconfig) ORDER BY n.nspname,p.proname)::text) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='hoop_dm_private' AND p.proname LIKE '%notice%') OR (n.nspname='public' AND p.proname LIKE '%dm%notice%')) IS DISTINCT FROM 'fb85a79ad99398a44a6cbde12915840c'
 OR (SELECT md5(jsonb_agg(jsonb_build_object('table',t.tgrelid::regclass::text,'name',t.tgname,'enabled',t.tgenabled,'def',md5(pg_get_triggerdef(t.oid))) ORDER BY t.tgname)::text) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoop_dm_private' AND p.proname LIKE '%notice%' AND NOT t.tgisinternal) IS DISTINCT FROM 'e5a978c48ef0ef068cf55de08a6cb454'
 OR (SELECT md5(jsonb_agg(jsonb_build_object('name',p.proname,'sig',pg_get_function_identity_arguments(p.oid),'body',md5(p.prosrc),'def',md5(pg_get_functiondef(p.oid)),'acl',p.proacl::text,'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,'config',p.proconfig) ORDER BY p.proname,pg_get_function_identity_arguments(p.oid))::text) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN('hoop_dm_open','hoop_dm_send','hoop_dm_accept','hoop_dm_block','hoop_dm_conversation_state')) IS DISTINCT FROM '4cae8f183c0fc0325bc716baa7487773'
 OR (SELECT enabled FROM hoopcheck_push_private.config WHERE singleton) IS DISTINCT FROM true
 OR (SELECT enabled FROM hoopcheck_push_private.group_config WHERE singleton) IS DISTINCT FROM false
 OR (SELECT enabled FROM hoopcheck_private_group.notification_config WHERE singleton) IS DISTINCT FROM false
 OR (SELECT enabled FROM hoopcheck_group_access.alert_config WHERE singleton) IS DISTINCT FROM false
 OR (SELECT enabled FROM hoopcheck_chat_private.notification_config WHERE singleton) IS DISTINCT FROM true
 OR (SELECT enabled FROM hoopcheck_follow_alert_private.config WHERE singleton) IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND enabled AND scope_version='owned-records-v5-comment-checks')
 OR (SELECT enabled FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton) IS DISTINCT FROM false
 OR (SELECT enabled FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton) IS DISTINCT FROM false
 OR (SELECT request_enabled FROM hoopcheck_deletion_private.config WHERE singleton) IS DISTINCT FROM false
 OR (SELECT worker_enabled FROM hoopcheck_deletion_private.worker_config WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>now())
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state NOT IN('ready','expired','cancelled','failed'))
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.notifications'::regclass AND relrowsecurity AND relacl::text='{postgres=arwdDxtm/postgres,authenticated=arwdm/postgres,service_role=arwdDxtm/postgres}')
 OR EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.notifications'::regclass AND attnum>0 AND NOT attisdropped AND attacl IS NOT NULL)
 OR (SELECT md5(to_jsonb(p)::text) FROM pg_policies p WHERE schemaname='public' AND tablename='notifications' AND policyname='hoop_dm_notice_web_client_compatibility') IS DISTINCT FROM 'ec25c62d4687417151bd6a48462a3a42'
 OR EXISTS(SELECT FROM public.notifications WHERE target_type='feed_post' OR notification_type IN('feed_post_check','feed_post_comment','feed_post_reply'))
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='notifications')<>12
 OR (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY policyname)::text) FROM pg_policies p WHERE schemaname='public' AND tablename='notifications' AND policyname NOT IN('hoop_dm_notice_web_client_compatibility','hoopfeed_check_alert_recipient','hoopfeed_comment_alert_recipient')) IS DISTINCT FROM 'e43f3864f7132c26410ae228fdeaa8b6'
 OR (SELECT md5(jsonb_agg(jsonb_build_object('name',t.tgname,'enabled',t.tgenabled,'definition',md5(pg_get_triggerdef(t.oid)),'function',n.nspname||'.'||p.proname,'function_body',md5(p.prosrc),'function_acl',p.proacl::text,'function_owner',pg_get_userbyid(p.proowner),'function_config',p.proconfig,'function_definer',p.prosecdef) ORDER BY t.tgname)::text) FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace n ON n.oid=p.pronamespace WHERE t.tgrelid='public.notifications'::regclass AND NOT t.tgisinternal AND t.tgname<>'guard_check_notice_update') IS DISTINCT FROM '793b1c7162632353fab3d7b4c599d828'
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopfeed_comment_alert_private.config WHERE singleton AND NOT comment_enabled AND NOT reply_enabled)
 OR EXISTS(SELECT FROM hoopfeed_text_receipt_private.claim) OR EXISTS(SELECT FROM hoopfeed_check_alert_private.consent) OR EXISTS(SELECT FROM hoopfeed_check_alert_private.source) OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.consent) OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.source)
 OR (SELECT preserved_constraints FROM pg_temp.hc_feed_suffix_existing_notice) IS DISTINCT FROM (SELECT md5(jsonb_agg(jsonb_build_object('name',conname,'def',pg_get_constraintdef(oid)) ORDER BY conname)::text) FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname NOT IN('notifications_notification_type_check','notifications_target_type_check','hoopfeed_check_alert_pair'))
 OR (SELECT total FROM pg_temp.hc_feed_suffix_existing_notice) IS DISTINCT FROM (SELECT count(*) FROM public.notifications)
 OR (SELECT digest FROM pg_temp.hc_feed_suffix_existing_notice) IS DISTINCT FROM (SELECT md5(coalesce(string_agg(to_jsonb(n)::text,'' ORDER BY id),'')) FROM public.notifications n)
 THEN RAISE EXCEPTION 'Feed-only dormant suffix postimage held'; END IF;
END $production_suffix_after$;

ROLLBACK;
