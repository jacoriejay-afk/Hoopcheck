-- Review only. Extend the installed DM2 compatibility filter for the iOS
-- Direct Messages inbox. The separate recipient and source policies still apply.
BEGIN;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '15s';
SET LOCAL search_path = public;
LOCK TABLE hoop_dm_private.notice_config IN SHARE MODE NOWAIT;
LOCK TABLE public.notifications IN ACCESS EXCLUSIVE MODE NOWAIT;

DO $guard$
BEGIN
  IF current_user <> 'postgres'
    OR NOT EXISTS (SELECT FROM pg_class WHERE oid = 'public.notifications'::regclass AND relrowsecurity)
    OR (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY policyname)::text)
        FROM pg_policies p WHERE schemaname = 'public' AND tablename = 'notifications')
        IS DISTINCT FROM '68bb4842db57156e21db977f0214bbf0'
    OR NOT EXISTS (SELECT FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'notifications'
          AND policyname = 'hoop_dm_notice_web_client_compatibility'
          AND permissive = 'RESTRICTIVE' AND cmd = 'ALL' AND roles = ARRAY['authenticated'::name])
  THEN RAISE EXCEPTION 'DM2 iOS compatibility preimage changed';
  END IF;
END $guard$;

ALTER POLICY hoop_dm_notice_web_client_compatibility ON public.notifications
USING (target_type <> 'dm2_conversation' OR CASE
  WHEN nullif(current_setting('request.headers', true), '') IS JSON OBJECT WITH UNIQUE KEYS
  THEN (nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-client-info')
       IN ('hoopcheck-web-dm2-v1', 'hoopcheck-ios-dm2-v1')
  ELSE false END)
WITH CHECK (target_type <> 'dm2_conversation' OR CASE
  WHEN nullif(current_setting('request.headers', true), '') IS JSON OBJECT WITH UNIQUE KEYS
  THEN (nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-client-info')
       IN ('hoopcheck-web-dm2-v1', 'hoopcheck-ios-dm2-v1')
  ELSE false END);
ROLLBACK;
