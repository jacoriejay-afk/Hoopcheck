-- REVIEW ONLY. Distinct iOS DM2 compatibility marker; not policy activation.
-- Existing recipient/source/session/MFA policy remains mandatory. The marker
-- is a compatibility condition only, not an authentication or authority proof.
-- Exact Production metadata observed on 2026-12-29, project ucbdceaieyenljcwlhnj.
-- Apply nothing until an independently reviewed matching iOS client is delivered
-- and the owner authorizes the exact compatibility change. Terminal ROLLBACK.
BEGIN;
DO $native_compat$
DECLARE
 old_qual text;
 old_check text;
 expected_qual text;
 expected_check text;
BEGIN
 IF current_user <> 'postgres' THEN RAISE EXCEPTION 'DM2 native compatibility owner held'; END IF;
 LOCK TABLE public.notifications IN ACCESS EXCLUSIVE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM pg_class WHERE oid='public.notifications'::regclass AND relrowsecurity AND pg_get_userbyid(relowner)='postgres'
    AND relacl::text='{postgres=arwdDxtm/postgres,authenticated=arwdm/postgres,service_role=arwdDxtm/postgres}')
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='notifications')<>12
 OR (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY policyname)::text) FROM pg_policies p WHERE schemaname='public' AND tablename='notifications' AND policyname<>'hoop_dm_notice_web_client_compatibility') IS DISTINCT FROM '7811e550242256cc8a41647ccd147f0f'
 OR (SELECT md5(jsonb_agg(jsonb_build_object('name',conname,'def',pg_get_constraintdef(oid)) ORDER BY conname)::text) FROM pg_constraint WHERE conrelid='public.notifications'::regclass) IS DISTINCT FROM '264d667d979e505d5518ac2ec9f9ac56'
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='hoop_dm_notice_recipient' AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name] AND md5(coalesce(qual,'')||coalesce(with_check,''))='54cdd9dcb8aa13faf04c7c38b11eb999')
 THEN RAISE EXCEPTION 'DM2 native compatibility preimage held'; END IF;
 SELECT qual,with_check INTO STRICT old_qual,old_check FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='hoop_dm_notice_web_client_compatibility'
 AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name] AND md5(coalesce(qual,'')||coalesce(with_check,''))='609972f7de8085cb110e2180fa330118';
 expected_qual:=replace(old_qual, ' = ''hoopcheck-web-dm2-v1''::text', ' = ANY (ARRAY[''hoopcheck-web-dm2-v1''::text, ''hoopcheck-native-dm2-v1''::text])');
 expected_check:=replace(old_check, ' = ''hoopcheck-web-dm2-v1''::text', ' = ANY (ARRAY[''hoopcheck-web-dm2-v1''::text, ''hoopcheck-native-dm2-v1''::text])');
 IF expected_qual=old_qual OR expected_check=old_check THEN RAISE EXCEPTION 'DM2 native compatibility predicate held'; END IF;
 ALTER POLICY hoop_dm_notice_web_client_compatibility ON public.notifications
 USING (target_type <> 'dm2_conversation' OR CASE WHEN nullif(current_setting('request.headers',true),'') IS JSON OBJECT WITH UNIQUE KEYS THEN coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-client-info','') = ANY (ARRAY['hoopcheck-web-dm2-v1'::text,'hoopcheck-native-dm2-v1'::text]) ELSE false END)
 WITH CHECK (target_type <> 'dm2_conversation' OR CASE WHEN nullif(current_setting('request.headers',true),'') IS JSON OBJECT WITH UNIQUE KEYS THEN coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-client-info','') = ANY (ARRAY['hoopcheck-web-dm2-v1'::text,'hoopcheck-native-dm2-v1'::text]) ELSE false END);
 IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='notifications')<>12
 OR (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY policyname)::text) FROM pg_policies p WHERE schemaname='public' AND tablename='notifications' AND policyname<>'hoop_dm_notice_web_client_compatibility') IS DISTINCT FROM '7811e550242256cc8a41647ccd147f0f'
 OR (SELECT md5(jsonb_agg(jsonb_build_object('name',conname,'def',pg_get_constraintdef(oid)) ORDER BY conname)::text) FROM pg_constraint WHERE conrelid='public.notifications'::regclass) IS DISTINCT FROM '264d667d979e505d5518ac2ec9f9ac56'
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='hoop_dm_notice_recipient' AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name] AND md5(coalesce(qual,'')||coalesce(with_check,''))='54cdd9dcb8aa13faf04c7c38b11eb999')
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='hoop_dm_notice_web_client_compatibility' AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name] AND qual=expected_qual AND with_check=expected_check)
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.notifications'::regclass AND relrowsecurity AND pg_get_userbyid(relowner)='postgres'
    AND relacl::text='{postgres=arwdDxtm/postgres,authenticated=arwdm/postgres,service_role=arwdDxtm/postgres}')
 THEN RAISE EXCEPTION 'DM2 native compatibility postimage held'; END IF;
END $native_compat$;
ROLLBACK;
