-- REVIEW ONLY. DM2 web client compatibility filter; not activation.
-- The marker is NOT an authorization credential. Existing recipient/source,
-- owner, live session, MFA, mute/block and preference policies remain unchanged.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='15s'; SET LOCAL search_path=public;
-- Fixed order; both NOWAIT. SHARE blocks config UPDATE/enable; ACCESS
-- EXCLUSIVE matches policy DDL and excludes concurrent notice writes/reads.
-- Any conflicting transaction aborts this rehearsal rather than waiting.
LOCK TABLE hoop_dm_private.notice_config IN SHARE MODE NOWAIT;
LOCK TABLE public.notifications IN ACCESS EXCLUSIVE MODE NOWAIT;
DO $guard$ BEGIN
 IF current_user<>'postgres' OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.notifications'::regclass AND relrowsecurity AND relacl::text='{postgres=arwdDxtm/postgres,authenticated=arwdm/postgres,service_role=arwdDxtm/postgres}')
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='notifications')<>9
 OR (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY policyname)::text) FROM pg_policies p WHERE schemaname='public' AND tablename='notifications') IS DISTINCT FROM 'e43f3864f7132c26410ae228fdeaa8b6'
 OR (SELECT md5(jsonb_agg(jsonb_build_object('name',conname,'def',pg_get_constraintdef(oid)) ORDER BY conname)::text) FROM pg_constraint WHERE conrelid='public.notifications'::regclass) IS DISTINCT FROM 'dd82d2bd1a1afbfc23dfe48d1b1b9468'
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='hoop_dm_notice_recipient' AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name] AND md5(coalesce(qual,'')||coalesce(with_check,''))='54cdd9dcb8aa13faf04c7c38b11eb999')
 OR EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='hoop_dm_notice_web_client_compatibility')
 OR EXISTS(SELECT FROM public.notifications WHERE target_type='dm2_conversation' OR notification_type IN('dm2_message','dm2_request'))
 THEN RAISE EXCEPTION 'DM2 web compatibility preimage held'; END IF;
END $guard$;
CREATE POLICY hoop_dm_notice_web_client_compatibility ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated
 USING (target_type <> 'dm2_conversation' OR CASE WHEN nullif(current_setting('request.headers',true),'') IS JSON OBJECT WITH UNIQUE KEYS THEN coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-client-info','')='hoopcheck-web-dm2-v1' ELSE false END)
 WITH CHECK (target_type <> 'dm2_conversation' OR CASE WHEN nullif(current_setting('request.headers',true),'') IS JSON OBJECT WITH UNIQUE KEYS THEN coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-client-info','')='hoopcheck-web-dm2-v1' ELSE false END);

DO $post$ BEGIN
 IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='notifications')<>10
 OR (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY policyname)::text) FROM pg_policies p WHERE schemaname='public' AND tablename='notifications' AND policyname<>'hoop_dm_notice_web_client_compatibility') IS DISTINCT FROM 'e43f3864f7132c26410ae228fdeaa8b6'
 OR (SELECT md5(jsonb_agg(jsonb_build_object('name',conname,'def',pg_get_constraintdef(oid)) ORDER BY conname)::text) FROM pg_constraint WHERE conrelid='public.notifications'::regclass) IS DISTINCT FROM 'dd82d2bd1a1afbfc23dfe48d1b1b9468'
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='hoop_dm_notice_web_client_compatibility' AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name])
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='hoop_dm_notice_recipient' AND md5(coalesce(qual,'')||coalesce(with_check,''))='54cdd9dcb8aa13faf04c7c38b11eb999')
 OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT FROM public.notifications WHERE target_type='dm2_conversation' OR notification_type IN('dm2_message','dm2_request'))
 THEN RAISE EXCEPTION 'DM2 web compatibility postimage held'; END IF;
END $post$;
ROLLBACK;
