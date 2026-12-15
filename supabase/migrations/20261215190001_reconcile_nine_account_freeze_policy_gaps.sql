-- Extend the existing authenticated account-session restriction to the nine newer client-accessible tables.
-- Does not enable deletion, alter existing policies, grant access, or freeze any account.
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $guard$
DECLARE t text;
BEGIN
 IF md5(pg_get_functiondef('hoopcheck_deletion_private.active_caller_session()'::regprocedure)) <> '29bec7238dad13817146f8eb1585db03'
 OR NOT has_function_privilege('authenticated','hoopcheck_deletion_private.active_caller_session()','EXECUTE')
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE worker_enabled)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts)
 THEN RAISE EXCEPTION 'Production freeze baseline changed'; END IF;
 FOREACH t IN ARRAY ARRAY['apple_billing_config','apple_memberships','hoop_group_post_reads','native2_arena_checkins','native2_highlight_assets','native2_travel_preferences','native2_verification_video_assets','player_team_season_claims','private_scouting_notes'] LOOP
  IF NOT EXISTS(SELECT FROM pg_class c WHERE c.oid=to_regclass('public.'||t) AND c.relrowsecurity AND c.relkind='r')
  OR EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='hoopcheck_deletion_freeze')
  THEN RAISE EXCEPTION 'Unexpected target baseline %',t; END IF;
  EXECUTE format('CREATE POLICY hoopcheck_deletion_freeze ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT hoopcheck_deletion_private.active_caller_session())) WITH CHECK ((SELECT hoopcheck_deletion_private.active_caller_session()))',t);
 END LOOP;
 IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND policyname='hoopcheck_deletion_freeze' AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated']::name[])<>118 THEN RAISE EXCEPTION 'Unexpected freeze coverage'; END IF;
END $guard$;