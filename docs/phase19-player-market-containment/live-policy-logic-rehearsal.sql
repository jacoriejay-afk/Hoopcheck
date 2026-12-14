-- Synthetic test project only; never execute in production.
BEGIN;
SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='60s';
DO $pre$ BEGIN IF to_regnamespace('hoopcheck_player_market') IS NOT NULL OR to_regclass('public.account_deletion_requests') IS NOT NULL OR to_regclass('public.user_blocks') IS NOT NULL OR to_regprocedure('public.player_market_execute(jsonb)') IS NOT NULL THEN RAISE EXCEPTION 'Test fixture conflict'; END IF; END $pre$;
CREATE SCHEMA hoopcheck_player_market;
REVOKE ALL ON SCHEMA hoopcheck_player_market FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA hoopcheck_player_market TO authenticated;
CREATE TABLE hoopcheck_player_market."alert_preferences" (id integer); ALTER TABLE hoopcheck_player_market."alert_preferences" ENABLE ROW LEVEL SECURITY; ALTER TABLE hoopcheck_player_market."alert_preferences" FORCE ROW LEVEL SECURITY; REVOKE ALL ON hoopcheck_player_market."alert_preferences" FROM PUBLIC,anon,authenticated;
CREATE TABLE hoopcheck_player_market."applications" (id integer); ALTER TABLE hoopcheck_player_market."applications" ENABLE ROW LEVEL SECURITY; ALTER TABLE hoopcheck_player_market."applications" FORCE ROW LEVEL SECURITY; REVOKE ALL ON hoopcheck_player_market."applications" FROM PUBLIC,anon,authenticated;
CREATE TABLE hoopcheck_player_market."availability" (id integer); ALTER TABLE hoopcheck_player_market."availability" ENABLE ROW LEVEL SECURITY; ALTER TABLE hoopcheck_player_market."availability" FORCE ROW LEVEL SECURITY; REVOKE ALL ON hoopcheck_player_market."availability" FROM PUBLIC,anon,authenticated;
CREATE TABLE hoopcheck_player_market."dismissed_alerts" (id integer); ALTER TABLE hoopcheck_player_market."dismissed_alerts" ENABLE ROW LEVEL SECURITY; ALTER TABLE hoopcheck_player_market."dismissed_alerts" FORCE ROW LEVEL SECURITY; REVOKE ALL ON hoopcheck_player_market."dismissed_alerts" FROM PUBLIC,anon,authenticated;
CREATE TABLE hoopcheck_player_market."operation_background_counters" (id integer); ALTER TABLE hoopcheck_player_market."operation_background_counters" ENABLE ROW LEVEL SECURITY; ALTER TABLE hoopcheck_player_market."operation_background_counters" FORCE ROW LEVEL SECURITY; REVOKE ALL ON hoopcheck_player_market."operation_background_counters" FROM PUBLIC,anon,authenticated;
CREATE TABLE hoopcheck_player_market."operation_quota_counters" (id integer); ALTER TABLE hoopcheck_player_market."operation_quota_counters" ENABLE ROW LEVEL SECURITY; ALTER TABLE hoopcheck_player_market."operation_quota_counters" FORCE ROW LEVEL SECURITY; REVOKE ALL ON hoopcheck_player_market."operation_quota_counters" FROM PUBLIC,anon,authenticated;
CREATE TABLE hoopcheck_player_market."operation_quota_limits" (id integer); ALTER TABLE hoopcheck_player_market."operation_quota_limits" ENABLE ROW LEVEL SECURITY; ALTER TABLE hoopcheck_player_market."operation_quota_limits" FORCE ROW LEVEL SECURITY; REVOKE ALL ON hoopcheck_player_market."operation_quota_limits" FROM PUBLIC,anon,authenticated;
CREATE TABLE hoopcheck_player_market."opportunities" (id integer); ALTER TABLE hoopcheck_player_market."opportunities" ENABLE ROW LEVEL SECURITY; ALTER TABLE hoopcheck_player_market."opportunities" FORCE ROW LEVEL SECURITY; REVOKE ALL ON hoopcheck_player_market."opportunities" FROM PUBLIC,anon,authenticated;
CREATE TABLE hoopcheck_player_market."recruiter_authorizations" (id integer); ALTER TABLE hoopcheck_player_market."recruiter_authorizations" ENABLE ROW LEVEL SECURITY; ALTER TABLE hoopcheck_player_market."recruiter_authorizations" FORCE ROW LEVEL SECURITY; REVOKE ALL ON hoopcheck_player_market."recruiter_authorizations" FROM PUBLIC,anon,authenticated;
CREATE TABLE hoopcheck_player_market."recruiter_publish_opt_in" (id integer); ALTER TABLE hoopcheck_player_market."recruiter_publish_opt_in" ENABLE ROW LEVEL SECURITY; ALTER TABLE hoopcheck_player_market."recruiter_publish_opt_in" FORCE ROW LEVEL SECURITY; REVOKE ALL ON hoopcheck_player_market."recruiter_publish_opt_in" FROM PUBLIC,anon,authenticated;
CREATE TABLE hoopcheck_player_market."saved_opportunities" (id integer); ALTER TABLE hoopcheck_player_market."saved_opportunities" ENABLE ROW LEVEL SECURITY; ALTER TABLE hoopcheck_player_market."saved_opportunities" FORCE ROW LEVEL SECURITY; REVOKE ALL ON hoopcheck_player_market."saved_opportunities" FROM PUBLIC,anon,authenticated;
CREATE TABLE hoopcheck_player_market."saved_players" (id integer); ALTER TABLE hoopcheck_player_market."saved_players" ENABLE ROW LEVEL SECURITY; ALTER TABLE hoopcheck_player_market."saved_players" FORCE ROW LEVEL SECURITY; REVOKE ALL ON hoopcheck_player_market."saved_players" FROM PUBLIC,anon,authenticated;
GRANT INSERT, SELECT, UPDATE, DELETE ON hoopcheck_player_market."alert_preferences" TO authenticated;
GRANT INSERT, SELECT, UPDATE ON hoopcheck_player_market."applications" TO authenticated;
GRANT INSERT, SELECT, UPDATE, DELETE ON hoopcheck_player_market."availability" TO authenticated;
GRANT INSERT, SELECT, UPDATE, DELETE ON hoopcheck_player_market."dismissed_alerts" TO authenticated;
GRANT INSERT, SELECT, UPDATE ON hoopcheck_player_market."operation_background_counters" TO authenticated;
GRANT INSERT, SELECT, UPDATE ON hoopcheck_player_market."operation_quota_counters" TO authenticated;
GRANT SELECT ON hoopcheck_player_market."operation_quota_limits" TO authenticated;
GRANT INSERT, SELECT, UPDATE ON hoopcheck_player_market."opportunities" TO authenticated;
GRANT SELECT ON hoopcheck_player_market."recruiter_authorizations" TO authenticated;
GRANT INSERT, SELECT, DELETE ON hoopcheck_player_market."recruiter_publish_opt_in" TO authenticated;
GRANT INSERT, SELECT, UPDATE, DELETE ON hoopcheck_player_market."saved_opportunities" TO authenticated;
GRANT INSERT, SELECT, UPDATE, DELETE ON hoopcheck_player_market."saved_players" TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."actor"() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."actor"() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."actor"() TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."apply"(p_job uuid, p_share boolean) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."apply"(p_job uuid, p_share boolean) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."apply"(p_job uuid, p_share boolean) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."close_job"(p_job uuid, p_filled boolean) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."close_job"(p_job uuid, p_filled boolean) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."close_job"(p_job uuid, p_filled boolean) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."consume_background_refresh"(p_action text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."consume_background_refresh"(p_action text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."consume_background_refresh"(p_action text) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."consume_operation_quota"(p_action text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."consume_operation_quota"(p_action text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."consume_operation_quota"(p_action text) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."discover"(p_position text, p_region text, p_limit integer, p_offset integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."discover"(p_position text, p_region text, p_limit integer, p_offset integer) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."discover"(p_position text, p_region text, p_limit integer, p_offset integer) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."dismiss_alert"(p_job uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."dismiss_alert"(p_job uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."dismiss_alert"(p_job uuid) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."draft_job"(p_team uuid, p_title text, p_position text, p_description text, p_deadline timestamp with time zone) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."draft_job"(p_team uuid, p_title text, p_position text, p_description text, p_deadline timestamp with time zone) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."draft_job"(p_team uuid, p_title text, p_position text, p_description text, p_deadline timestamp with time zone) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."eligible"(p_id uuid, p_roles text[]) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."eligible"(p_id uuid, p_roles text[]) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."eligible"(p_id uuid, p_roles text[]) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."execute_operation"(p_operation jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."execute_operation"(p_operation jsonb) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."execute_operation"(p_operation jsonb) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."job_visible"(p_job uuid, p_viewer uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."job_visible"(p_job uuid, p_viewer uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."job_visible"(p_job uuid, p_viewer uuid) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."jobs"(p_position text, p_limit integer, p_offset integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."jobs"(p_position text, p_limit integer, p_offset integer) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."jobs"(p_position text, p_limit integer, p_offset integer) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."my_alert_preferences"() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."my_alert_preferences"() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."my_alert_preferences"() TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."my_applications"() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."my_applications"() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."my_applications"() TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."my_matching_alerts"(p_limit integer, p_offset integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."my_matching_alerts"(p_limit integer, p_offset integer) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."my_matching_alerts"(p_limit integer, p_offset integer) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."pm_public_recruiter_card"(p_recruiter uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."pm_public_recruiter_card"(p_recruiter uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."pm_public_recruiter_card"(p_recruiter uuid) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."recruiter_applicants"(p_job uuid, p_limit integer, p_offset integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."recruiter_applicants"(p_job uuid, p_limit integer, p_offset integer) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."recruiter_applicants"(p_job uuid, p_limit integer, p_offset integer) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."recruiter_eligible"(p_recruiter uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."recruiter_eligible"(p_recruiter uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."recruiter_eligible"(p_recruiter uuid) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."recruiter_for"(p_team uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."recruiter_for"(p_team uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."recruiter_for"(p_team uuid) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."recruiter_jobs"(p_limit integer, p_offset integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."recruiter_jobs"(p_limit integer, p_offset integer) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."recruiter_jobs"(p_limit integer, p_offset integer) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."recruiter_publishable"(p_recruiter uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."recruiter_publishable"(p_recruiter uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."recruiter_publishable"(p_recruiter uuid) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."recruiter_teams"() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."recruiter_teams"() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."recruiter_teams"() TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."recruiter_transition"(p_application uuid, p_status text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."recruiter_transition"(p_application uuid, p_status text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."recruiter_transition"(p_application uuid, p_status text) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."save_job"(p_job uuid, p_save boolean) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."save_job"(p_job uuid, p_save boolean) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."save_job"(p_job uuid, p_save boolean) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."save_player"(p_player uuid, p_save boolean) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."save_player"(p_player uuid, p_save boolean) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."save_player"(p_player uuid, p_save boolean) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."set_alert_preferences"(p_enabled boolean, p_position text, p_country text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."set_alert_preferences"(p_enabled boolean, p_position text, p_country text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."set_alert_preferences"(p_enabled boolean, p_position text, p_country text) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."set_availability"(p_days integer, p_regions text[], p_from date) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."set_availability"(p_days integer, p_regions text[], p_from date) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."set_availability"(p_days integer, p_regions text[], p_from date) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."set_publish_opt_in"(p_publish boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."set_publish_opt_in"(p_publish boolean) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."set_publish_opt_in"(p_publish boolean) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."unblocked"(a uuid, b uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."unblocked"(a uuid, b uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."unblocked"(a uuid, b uuid) TO authenticated;
CREATE FUNCTION "hoopcheck_player_market"."withdraw"(p_application uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "hoopcheck_player_market"."withdraw"(p_application uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION "hoopcheck_player_market"."withdraw"(p_application uuid) TO authenticated;
CREATE FUNCTION "public"."player_market_execute"(p_operation jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT '{}'::jsonb $fn$; REVOKE ALL ON FUNCTION "public"."player_market_execute"(p_operation jsonb) FROM PUBLIC,anon,authenticated,service_role; GRANT EXECUTE ON FUNCTION "public"."player_market_execute"(p_operation jsonb) TO authenticated;
CREATE POLICY fixture_0 ON hoopcheck_player_market."alert_preferences" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_1 ON hoopcheck_player_market."applications" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_2 ON hoopcheck_player_market."availability" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_3 ON hoopcheck_player_market."dismissed_alerts" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_4 ON hoopcheck_player_market."operation_background_counters" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_5 ON hoopcheck_player_market."operation_quota_counters" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_6 ON hoopcheck_player_market."operation_quota_limits" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_7 ON hoopcheck_player_market."opportunities" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_8 ON hoopcheck_player_market."recruiter_authorizations" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_9 ON hoopcheck_player_market."recruiter_publish_opt_in" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_10 ON hoopcheck_player_market."saved_opportunities" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_11 ON hoopcheck_player_market."saved_players" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_12 ON hoopcheck_player_market."alert_preferences" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_13 ON hoopcheck_player_market."applications" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_14 ON hoopcheck_player_market."availability" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_15 ON hoopcheck_player_market."dismissed_alerts" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_16 ON hoopcheck_player_market."operation_background_counters" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_17 ON hoopcheck_player_market."operation_quota_counters" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_18 ON hoopcheck_player_market."operation_quota_limits" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_19 ON hoopcheck_player_market."opportunities" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_20 ON hoopcheck_player_market."recruiter_authorizations" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_21 ON hoopcheck_player_market."recruiter_publish_opt_in" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_22 ON hoopcheck_player_market."saved_opportunities" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_23 ON hoopcheck_player_market."saved_players" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_24 ON hoopcheck_player_market."alert_preferences" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_25 ON hoopcheck_player_market."applications" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_26 ON hoopcheck_player_market."availability" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_27 ON hoopcheck_player_market."dismissed_alerts" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_28 ON hoopcheck_player_market."operation_background_counters" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_29 ON hoopcheck_player_market."operation_quota_counters" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_30 ON hoopcheck_player_market."operation_quota_limits" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_31 ON hoopcheck_player_market."opportunities" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_32 ON hoopcheck_player_market."recruiter_authorizations" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_33 ON hoopcheck_player_market."recruiter_publish_opt_in" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_34 ON hoopcheck_player_market."saved_opportunities" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_35 ON hoopcheck_player_market."saved_players" FOR SELECT TO authenticated USING(false);
CREATE POLICY fixture_36 ON hoopcheck_player_market."alert_preferences" FOR SELECT TO authenticated USING(false);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

DO $safe$ BEGIN IF EXISTS(SELECT 1 FROM pg_namespace WHERE nspname IN ('phase19_qa_auth','phase19_qa_deletion','phase19_qa_security')) THEN RAISE EXCEPTION 'Fixture namespace collision'; END IF; END $safe$;
CREATE SCHEMA phase19_qa_auth;
CREATE SCHEMA phase19_qa_deletion;
CREATE SCHEMA phase19_qa_security;
REVOKE ALL ON SCHEMA phase19_qa_auth,phase19_qa_deletion,phase19_qa_security FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA phase19_qa_auth,phase19_qa_deletion,phase19_qa_security TO authenticated;
CREATE TABLE phase19_qa_auth.users(id uuid PRIMARY KEY,role text,banned_until timestamptz);
CREATE TABLE phase19_qa_auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz);
CREATE TABLE phase19_qa_auth.mfa_factors(user_id uuid,status text);
CREATE TABLE phase19_qa_auth.admin_roles(user_id uuid,role text);
CREATE TABLE phase19_qa_deletion.frozen_accounts(owner_id uuid);
ALTER TABLE phase19_qa_auth.admin_roles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA phase19_qa_auth,phase19_qa_deletion FROM PUBLIC,anon,authenticated;
GRANT SELECT ON phase19_qa_auth.admin_roles TO authenticated;
REVOKE ALL ON public.account_deletion_requests,public.user_blocks FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.account_deletion_requests TO authenticated;
GRANT SELECT,INSERT,DELETE ON public.user_blocks TO authenticated;
CREATE OR REPLACE FUNCTION phase19_qa_deletion.caller_not_frozen()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT auth.uid() IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM phase19_qa_deletion.frozen_accounts f WHERE f.owner_id=auth.uid())
$function$
;
CREATE OR REPLACE FUNCTION phase19_qa_deletion.active_caller_session()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT coalesce(
  auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated'
  AND coalesce(auth.jwt()->>'is_anonymous','false')='false'
  AND NOT (auth.jwt() ? 'client_id')
  AND phase19_qa_deletion.caller_not_frozen()
  AND EXISTS(SELECT 1 FROM phase19_qa_auth.sessions s JOIN phase19_qa_auth.users u ON u.id=s.user_id
    WHERE s.id::text=auth.jwt()->>'session_id' AND s.user_id=auth.uid()
      AND (s.not_after IS NULL OR s.not_after>now())
      AND u.role='authenticated' AND (u.banned_until IS NULL OR u.banned_until<=now())),
  false)
$function$
;
CREATE OR REPLACE FUNCTION phase19_qa_security.mfa_satisfied()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
    WHEN coalesce(auth.jwt()->>'aal', 'aal1') NOT IN ('aal1', 'aal2') THEN false
    WHEN auth.jwt()->>'aal' = 'aal2' THEN true
    ELSE NOT EXISTS (
      SELECT 1 FROM phase19_qa_auth.mfa_factors f
      WHERE f.user_id = (SELECT auth.uid()) AND f.status = 'verified'
    )
  END;
$function$
;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA phase19_qa_deletion,phase19_qa_security FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA phase19_qa_deletion,phase19_qa_security TO authenticated;
CREATE POLICY "Admins can read deletion requests" ON public."account_deletion_requests" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM phase19_qa_auth.admin_roles ar
  WHERE ((ar.user_id = ( SELECT auth.uid() AS uid)) AND (TRIM(BOTH FROM lower(ar.role)) = 'admin'::text)))));
CREATE POLICY "Users can read their own deletion request" ON public."account_deletion_requests" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "account_deletion_requests_pm_eligibility_read" ON public."account_deletion_requests" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'failed'::text, 'completed'::text])));
CREATE POLICY "hoopcheck_deletion_freeze" ON public."account_deletion_requests" AS RESTRICTIVE FOR ALL TO "authenticated" USING (( SELECT phase19_qa_deletion.active_caller_session() AS active_caller_session)) WITH CHECK (( SELECT phase19_qa_deletion.active_caller_session() AS active_caller_session));
CREATE POLICY "admin_roles_own_read" ON phase19_qa_auth."admin_roles" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "hoopcheck_deletion_freeze" ON phase19_qa_auth."admin_roles" AS RESTRICTIVE FOR ALL TO "authenticated" USING (( SELECT phase19_qa_deletion.active_caller_session() AS active_caller_session)) WITH CHECK (( SELECT phase19_qa_deletion.active_caller_session() AS active_caller_session));
CREATE POLICY "hoopcheck_opted_in_mfa" ON phase19_qa_auth."admin_roles" AS RESTRICTIVE FOR ALL TO "authenticated" USING (( SELECT phase19_qa_security.mfa_satisfied() AS mfa_satisfied)) WITH CHECK (( SELECT phase19_qa_security.mfa_satisfied() AS mfa_satisfied));
CREATE POLICY "hoopcheck_deletion_freeze" ON public."user_blocks" AS RESTRICTIVE FOR ALL TO "authenticated" USING (( SELECT phase19_qa_deletion.active_caller_session() AS active_caller_session)) WITH CHECK (( SELECT phase19_qa_deletion.active_caller_session() AS active_caller_session));
CREATE POLICY "hoopcheck_opted_in_mfa" ON public."user_blocks" AS RESTRICTIVE FOR ALL TO "authenticated" USING (( SELECT phase19_qa_security.mfa_satisfied() AS mfa_satisfied)) WITH CHECK (( SELECT phase19_qa_security.mfa_satisfied() AS mfa_satisfied));
CREATE POLICY "user blocks own delete" ON public."user_blocks" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((blocker_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "user blocks own insert" ON public."user_blocks" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((blocker_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "user blocks own select" ON public."user_blocks" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((blocker_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "user_blocks_pm_bilateral_read" ON public."user_blocks" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((blocked_id = auth.uid()));
INSERT INTO phase19_qa_auth.users VALUES ('11111111-1111-4111-8111-111111111111','authenticated',NULL),('22222222-2222-4222-8222-222222222222','authenticated',NULL),('33333333-3333-4333-8333-333333333333','authenticated',NULL);
INSERT INTO phase19_qa_auth.sessions VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111',NULL),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222',NULL),('cccccccc-cccc-4ccc-8ccc-cccccccccccc','33333333-3333-4333-8333-333333333333',NULL);
INSERT INTO phase19_qa_auth.mfa_factors VALUES ('11111111-1111-4111-8111-111111111111','verified'),('33333333-3333-4333-8333-333333333333','verified');
INSERT INTO phase19_qa_auth.admin_roles VALUES ('33333333-3333-4333-8333-333333333333','admin');
INSERT INTO public.account_deletion_requests VALUES ('11111111-1111-4111-8111-111111111111','pending'),('22222222-2222-4222-8222-222222222222','processing'),('33333333-3333-4333-8333-333333333333','completed');
INSERT INTO public.user_blocks VALUES ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'),('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111'),('33333333-3333-4333-8333-333333333333','22222222-2222-4222-8222-222222222222');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: initial owner'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>3 THEN RAISE EXCEPTION 'Deletion visibility mismatch: initial owner'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>2 THEN RAISE EXCEPTION 'Blocks visibility mismatch: initial owner'; END IF;

END $probe$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal1"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: initial MFA required'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>3 THEN RAISE EXCEPTION 'Deletion visibility mismatch: initial MFA required'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>0 THEN RAISE EXCEPTION 'Blocks visibility mismatch: initial MFA required'; END IF;

END $probe$;
RESET ROLE;
SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s';
DO $guard$ BEGIN
IF current_user<>'postgres' OR (SELECT count(*) FROM pg_policies WHERE schemaname='hoopcheck_player_market')<>37 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind IN ('r','p','v','m','f','S') AND (c.relkind<>'r' OR NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')) OR EXISTS(SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND a.attacl IS NOT NULL) OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')) AND (p.prokind<>'f' OR pg_get_userbyid(p.proowner)<>'postgres')) THEN RAISE EXCEPTION 'Object topology drift'; END IF;
IF (jsonb_build_object('schema',(SELECT nspacl::text FROM pg_namespace WHERE nspname='hoopcheck_player_market'),'tables',(SELECT jsonb_agg(jsonb_build_array(c.relname,c.relacl::text) ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind='r'),'functions',(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),p.proacl::text,p.prosecdef) ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')))) IS DISTINCT FROM '{"schema":"{postgres=UC/postgres,authenticated=U/postgres}","tables":[["alert_preferences","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"],["applications","{postgres=arwdDxtm/postgres,authenticated=arw/postgres}"],["availability","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"],["dismissed_alerts","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"],["operation_background_counters","{postgres=arwdDxtm/postgres,authenticated=arw/postgres}"],["operation_quota_counters","{postgres=arwdDxtm/postgres,authenticated=arw/postgres}"],["operation_quota_limits","{postgres=arwdDxtm/postgres,authenticated=r/postgres}"],["opportunities","{postgres=arwdDxtm/postgres,authenticated=arw/postgres}"],["recruiter_authorizations","{postgres=arwdDxtm/postgres,authenticated=r/postgres}"],["recruiter_publish_opt_in","{postgres=arwdDxtm/postgres,authenticated=ard/postgres}"],["saved_opportunities","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"],["saved_players","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"]],"functions":[["hoopcheck_player_market","actor","","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","apply","p_job uuid, p_share boolean","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","close_job","p_job uuid, p_filled boolean","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","consume_background_refresh","p_action text","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","consume_operation_quota","p_action text","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","discover","p_position text, p_region text, p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","dismiss_alert","p_job uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","draft_job","p_team uuid, p_title text, p_position text, p_description text, p_deadline timestamp with time zone","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","eligible","p_id uuid, p_roles text[]","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","execute_operation","p_operation jsonb","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","job_visible","p_job uuid, p_viewer uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","jobs","p_position text, p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","my_alert_preferences","","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","my_applications","","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","my_matching_alerts","p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","pm_public_recruiter_card","p_recruiter uuid","{postgres=X/postgres,authenticated=X/postgres}",true],["hoopcheck_player_market","recruiter_applicants","p_job uuid, p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","recruiter_eligible","p_recruiter uuid","{postgres=X/postgres,authenticated=X/postgres}",true],["hoopcheck_player_market","recruiter_for","p_team uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","recruiter_jobs","p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","recruiter_publishable","p_recruiter uuid","{postgres=X/postgres,authenticated=X/postgres}",true],["hoopcheck_player_market","recruiter_teams","","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","recruiter_transition","p_application uuid, p_status text","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","save_job","p_job uuid, p_save boolean","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","save_player","p_player uuid, p_save boolean","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","set_alert_preferences","p_enabled boolean, p_position text, p_country text","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","set_availability","p_days integer, p_regions text[], p_from date","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","set_publish_opt_in","p_publish boolean","{postgres=X/postgres,authenticated=X/postgres}",true],["hoopcheck_player_market","unblocked","a uuid, b uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","withdraw","p_application uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["public","player_market_execute","p_operation jsonb","{postgres=X/postgres,authenticated=X/postgres}",false]]}'::jsonb THEN RAISE EXCEPTION 'Exact ACL snapshot mismatch'; END IF;
IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND ((tablename='account_deletion_requests' AND policyname IN ('Admins can read deletion requests','Users can read their own deletion request')) OR (tablename='user_blocks' AND policyname='user blocks own select')))<>3 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename IN ('account_deletion_requests','user_blocks') AND policyname='hoopcheck_deletion_freeze' AND permissive='RESTRICTIVE')<>2 OR NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='user_blocks' AND policyname='hoopcheck_opted_in_mfa' AND permissive='RESTRICTIVE') THEN RAISE EXCEPTION 'Shared protections absent'; END IF;
IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND ((tablename='account_deletion_requests' AND policyname='account_deletion_requests_pm_eligibility_read' AND qual=$q$(status = ANY (ARRAY['pending'::text, 'processing'::text, 'failed'::text, 'completed'::text]))$q$) OR (tablename='user_blocks' AND policyname='user_blocks_pm_bilateral_read' AND qual='(blocked_id = auth.uid())')) AND cmd='SELECT' AND permissive='PERMISSIVE' AND roles=ARRAY['authenticated']::name[])<>2 THEN RAISE EXCEPTION 'Target policy drift'; END IF;
END $guard$;

REVOKE ALL PRIVILEGES ON FUNCTION public.player_market_execute(jsonb) FROM PUBLIC, anon, authenticated RESTRICT;
REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA hoopcheck_player_market FROM PUBLIC, anon, authenticated RESTRICT;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA hoopcheck_player_market FROM PUBLIC, anon, authenticated RESTRICT;
REVOKE ALL PRIVILEGES ON SCHEMA hoopcheck_player_market FROM PUBLIC, anon, authenticated RESTRICT;
DROP POLICY account_deletion_requests_pm_eligibility_read ON public.account_deletion_requests;
DROP POLICY user_blocks_pm_bilateral_read ON public.user_blocks;
DO $guard$ BEGIN
IF current_user<>'postgres' OR (SELECT count(*) FROM pg_policies WHERE schemaname='hoopcheck_player_market')<>37 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind IN ('r','p','v','m','f','S') AND (c.relkind<>'r' OR NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')) OR EXISTS(SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND a.attacl IS NOT NULL) OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')) AND (p.prokind<>'f' OR pg_get_userbyid(p.proowner)<>'postgres')) THEN RAISE EXCEPTION 'Object topology drift'; END IF;
IF (jsonb_build_object('schema',(SELECT nspacl::text FROM pg_namespace WHERE nspname='hoopcheck_player_market'),'tables',(SELECT jsonb_agg(jsonb_build_array(c.relname,c.relacl::text) ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind='r'),'functions',(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),p.proacl::text,p.prosecdef) ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')))) IS DISTINCT FROM '{"schema":"{postgres=UC/postgres}","tables":[["alert_preferences","{postgres=arwdDxtm/postgres}"],["applications","{postgres=arwdDxtm/postgres}"],["availability","{postgres=arwdDxtm/postgres}"],["dismissed_alerts","{postgres=arwdDxtm/postgres}"],["operation_background_counters","{postgres=arwdDxtm/postgres}"],["operation_quota_counters","{postgres=arwdDxtm/postgres}"],["operation_quota_limits","{postgres=arwdDxtm/postgres}"],["opportunities","{postgres=arwdDxtm/postgres}"],["recruiter_authorizations","{postgres=arwdDxtm/postgres}"],["recruiter_publish_opt_in","{postgres=arwdDxtm/postgres}"],["saved_opportunities","{postgres=arwdDxtm/postgres}"],["saved_players","{postgres=arwdDxtm/postgres}"]],"functions":[["hoopcheck_player_market","actor","","{postgres=X/postgres}",false],["hoopcheck_player_market","apply","p_job uuid, p_share boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","close_job","p_job uuid, p_filled boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","consume_background_refresh","p_action text","{postgres=X/postgres}",false],["hoopcheck_player_market","consume_operation_quota","p_action text","{postgres=X/postgres}",false],["hoopcheck_player_market","discover","p_position text, p_region text, p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","dismiss_alert","p_job uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","draft_job","p_team uuid, p_title text, p_position text, p_description text, p_deadline timestamp with time zone","{postgres=X/postgres}",false],["hoopcheck_player_market","eligible","p_id uuid, p_roles text[]","{postgres=X/postgres}",false],["hoopcheck_player_market","execute_operation","p_operation jsonb","{postgres=X/postgres}",false],["hoopcheck_player_market","job_visible","p_job uuid, p_viewer uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","jobs","p_position text, p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","my_alert_preferences","","{postgres=X/postgres}",false],["hoopcheck_player_market","my_applications","","{postgres=X/postgres}",false],["hoopcheck_player_market","my_matching_alerts","p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","pm_public_recruiter_card","p_recruiter uuid","{postgres=X/postgres}",true],["hoopcheck_player_market","recruiter_applicants","p_job uuid, p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_eligible","p_recruiter uuid","{postgres=X/postgres}",true],["hoopcheck_player_market","recruiter_for","p_team uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_jobs","p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_publishable","p_recruiter uuid","{postgres=X/postgres}",true],["hoopcheck_player_market","recruiter_teams","","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_transition","p_application uuid, p_status text","{postgres=X/postgres}",false],["hoopcheck_player_market","save_job","p_job uuid, p_save boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","save_player","p_player uuid, p_save boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","set_alert_preferences","p_enabled boolean, p_position text, p_country text","{postgres=X/postgres}",false],["hoopcheck_player_market","set_availability","p_days integer, p_regions text[], p_from date","{postgres=X/postgres}",false],["hoopcheck_player_market","set_publish_opt_in","p_publish boolean","{postgres=X/postgres}",true],["hoopcheck_player_market","unblocked","a uuid, b uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","withdraw","p_application uuid","{postgres=X/postgres}",false],["public","player_market_execute","p_operation jsonb","{postgres=X/postgres}",false]]}'::jsonb THEN RAISE EXCEPTION 'Exact ACL snapshot mismatch'; END IF;
IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND ((tablename='account_deletion_requests' AND policyname IN ('Admins can read deletion requests','Users can read their own deletion request')) OR (tablename='user_blocks' AND policyname='user blocks own select')))<>3 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename IN ('account_deletion_requests','user_blocks') AND policyname='hoopcheck_deletion_freeze' AND permissive='RESTRICTIVE')<>2 OR NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='user_blocks' AND policyname='hoopcheck_opted_in_mfa' AND permissive='RESTRICTIVE') THEN RAISE EXCEPTION 'Shared protections absent'; END IF;
IF EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND ((tablename='account_deletion_requests' AND policyname='account_deletion_requests_pm_eligibility_read') OR (tablename='user_blocks' AND policyname='user_blocks_pm_bilateral_read'))) THEN RAISE EXCEPTION 'Shared market policy remains'; END IF;IF EXISTS(SELECT 1 FROM (VALUES ('anon'),('authenticated')) r(role) WHERE has_schema_privilege(r.role,'hoopcheck_player_market','USAGE,CREATE') OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')) AND has_function_privilege(r.role,p.oid,'EXECUTE')) OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind='r' AND (has_table_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))) THEN RAISE EXCEPTION 'Effective market permissions remain'; END IF;
END $guard$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: owner'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>1 THEN RAISE EXCEPTION 'Deletion visibility mismatch: owner'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>1 THEN RAISE EXCEPTION 'Blocks visibility mismatch: owner'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: owner'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true),set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","session_id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","aal":"aal1"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '22222222-2222-4222-8222-222222222222'::uuid THEN RAISE EXCEPTION 'Identity mismatch: non-MFA owner'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>1 THEN RAISE EXCEPTION 'Deletion visibility mismatch: non-MFA owner'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>1 THEN RAISE EXCEPTION 'Blocks visibility mismatch: non-MFA owner'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: non-MFA owner'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true),set_config('request.jwt.claims','{"sub":"33333333-3333-4333-8333-333333333333","session_id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated","aal":"aal2"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '33333333-3333-4333-8333-333333333333'::uuid THEN RAISE EXCEPTION 'Identity mismatch: admin'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>3 THEN RAISE EXCEPTION 'Deletion visibility mismatch: admin'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>1 THEN RAISE EXCEPTION 'Blocks visibility mismatch: admin'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: admin'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true),set_config('request.jwt.claims','{"sub":"33333333-3333-4333-8333-333333333333","session_id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated","aal":"aal1"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '33333333-3333-4333-8333-333333333333'::uuid THEN RAISE EXCEPTION 'Identity mismatch: admin without MFA'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>1 THEN RAISE EXCEPTION 'Deletion visibility mismatch: admin without MFA'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>0 THEN RAISE EXCEPTION 'Blocks visibility mismatch: admin without MFA'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: admin without MFA'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal1"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: MFA required'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>1 THEN RAISE EXCEPTION 'Deletion visibility mismatch: MFA required'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>0 THEN RAISE EXCEPTION 'Blocks visibility mismatch: MFA required'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: MFA required'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","aal":"aal2"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: replacement session'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>0 THEN RAISE EXCEPTION 'Deletion visibility mismatch: replacement session'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>0 THEN RAISE EXCEPTION 'Blocks visibility mismatch: replacement session'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: replacement session'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2","is_anonymous":true}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: anonymous claim'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>0 THEN RAISE EXCEPTION 'Deletion visibility mismatch: anonymous claim'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>0 THEN RAISE EXCEPTION 'Blocks visibility mismatch: anonymous claim'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: anonymous claim'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

INSERT INTO phase19_qa_deletion.frozen_accounts VALUES ('11111111-1111-4111-8111-111111111111');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: frozen'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>0 THEN RAISE EXCEPTION 'Deletion visibility mismatch: frozen'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>0 THEN RAISE EXCEPTION 'Blocks visibility mismatch: frozen'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: frozen'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

DELETE FROM phase19_qa_deletion.frozen_accounts WHERE owner_id='11111111-1111-4111-8111-111111111111';
UPDATE phase19_qa_auth.sessions SET not_after=now()-interval '1 second' WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: expired'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>0 THEN RAISE EXCEPTION 'Deletion visibility mismatch: expired'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>0 THEN RAISE EXCEPTION 'Blocks visibility mismatch: expired'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: expired'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

UPDATE phase19_qa_auth.sessions SET not_after=NULL WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

DO $guard$ BEGIN
IF current_user<>'postgres' OR (SELECT count(*) FROM pg_policies WHERE schemaname='hoopcheck_player_market')<>37 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind IN ('r','p','v','m','f','S') AND (c.relkind<>'r' OR NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')) OR EXISTS(SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND a.attacl IS NOT NULL) OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')) AND (p.prokind<>'f' OR pg_get_userbyid(p.proowner)<>'postgres')) THEN RAISE EXCEPTION 'Object topology drift'; END IF;
IF (jsonb_build_object('schema',(SELECT nspacl::text FROM pg_namespace WHERE nspname='hoopcheck_player_market'),'tables',(SELECT jsonb_agg(jsonb_build_array(c.relname,c.relacl::text) ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind='r'),'functions',(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),p.proacl::text,p.prosecdef) ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')))) IS DISTINCT FROM '{"schema":"{postgres=UC/postgres}","tables":[["alert_preferences","{postgres=arwdDxtm/postgres}"],["applications","{postgres=arwdDxtm/postgres}"],["availability","{postgres=arwdDxtm/postgres}"],["dismissed_alerts","{postgres=arwdDxtm/postgres}"],["operation_background_counters","{postgres=arwdDxtm/postgres}"],["operation_quota_counters","{postgres=arwdDxtm/postgres}"],["operation_quota_limits","{postgres=arwdDxtm/postgres}"],["opportunities","{postgres=arwdDxtm/postgres}"],["recruiter_authorizations","{postgres=arwdDxtm/postgres}"],["recruiter_publish_opt_in","{postgres=arwdDxtm/postgres}"],["saved_opportunities","{postgres=arwdDxtm/postgres}"],["saved_players","{postgres=arwdDxtm/postgres}"]],"functions":[["hoopcheck_player_market","actor","","{postgres=X/postgres}",false],["hoopcheck_player_market","apply","p_job uuid, p_share boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","close_job","p_job uuid, p_filled boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","consume_background_refresh","p_action text","{postgres=X/postgres}",false],["hoopcheck_player_market","consume_operation_quota","p_action text","{postgres=X/postgres}",false],["hoopcheck_player_market","discover","p_position text, p_region text, p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","dismiss_alert","p_job uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","draft_job","p_team uuid, p_title text, p_position text, p_description text, p_deadline timestamp with time zone","{postgres=X/postgres}",false],["hoopcheck_player_market","eligible","p_id uuid, p_roles text[]","{postgres=X/postgres}",false],["hoopcheck_player_market","execute_operation","p_operation jsonb","{postgres=X/postgres}",false],["hoopcheck_player_market","job_visible","p_job uuid, p_viewer uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","jobs","p_position text, p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","my_alert_preferences","","{postgres=X/postgres}",false],["hoopcheck_player_market","my_applications","","{postgres=X/postgres}",false],["hoopcheck_player_market","my_matching_alerts","p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","pm_public_recruiter_card","p_recruiter uuid","{postgres=X/postgres}",true],["hoopcheck_player_market","recruiter_applicants","p_job uuid, p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_eligible","p_recruiter uuid","{postgres=X/postgres}",true],["hoopcheck_player_market","recruiter_for","p_team uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_jobs","p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_publishable","p_recruiter uuid","{postgres=X/postgres}",true],["hoopcheck_player_market","recruiter_teams","","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_transition","p_application uuid, p_status text","{postgres=X/postgres}",false],["hoopcheck_player_market","save_job","p_job uuid, p_save boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","save_player","p_player uuid, p_save boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","set_alert_preferences","p_enabled boolean, p_position text, p_country text","{postgres=X/postgres}",false],["hoopcheck_player_market","set_availability","p_days integer, p_regions text[], p_from date","{postgres=X/postgres}",false],["hoopcheck_player_market","set_publish_opt_in","p_publish boolean","{postgres=X/postgres}",true],["hoopcheck_player_market","unblocked","a uuid, b uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","withdraw","p_application uuid","{postgres=X/postgres}",false],["public","player_market_execute","p_operation jsonb","{postgres=X/postgres}",false]]}'::jsonb THEN RAISE EXCEPTION 'Exact ACL snapshot mismatch'; END IF;
IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND ((tablename='account_deletion_requests' AND policyname IN ('Admins can read deletion requests','Users can read their own deletion request')) OR (tablename='user_blocks' AND policyname='user blocks own select')))<>3 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename IN ('account_deletion_requests','user_blocks') AND policyname='hoopcheck_deletion_freeze' AND permissive='RESTRICTIVE')<>2 OR NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='user_blocks' AND policyname='hoopcheck_opted_in_mfa' AND permissive='RESTRICTIVE') THEN RAISE EXCEPTION 'Shared protections absent'; END IF;
IF EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND ((tablename='account_deletion_requests' AND policyname='account_deletion_requests_pm_eligibility_read') OR (tablename='user_blocks' AND policyname='user_blocks_pm_bilateral_read'))) THEN RAISE EXCEPTION 'Shared market policy remains'; END IF;
END $guard$;

GRANT USAGE ON SCHEMA hoopcheck_player_market TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA hoopcheck_player_market TO authenticated;
GRANT EXECUTE ON FUNCTION public.player_market_execute(jsonb) TO authenticated;
GRANT INSERT, SELECT, UPDATE, DELETE ON hoopcheck_player_market."alert_preferences" TO authenticated;
GRANT INSERT, SELECT, UPDATE ON hoopcheck_player_market."applications" TO authenticated;
GRANT INSERT, SELECT, UPDATE, DELETE ON hoopcheck_player_market."availability" TO authenticated;
GRANT INSERT, SELECT, UPDATE, DELETE ON hoopcheck_player_market."dismissed_alerts" TO authenticated;
GRANT INSERT, SELECT, UPDATE ON hoopcheck_player_market."operation_background_counters" TO authenticated;
GRANT INSERT, SELECT, UPDATE ON hoopcheck_player_market."operation_quota_counters" TO authenticated;
GRANT SELECT ON hoopcheck_player_market."operation_quota_limits" TO authenticated;
GRANT INSERT, SELECT, UPDATE ON hoopcheck_player_market."opportunities" TO authenticated;
GRANT SELECT ON hoopcheck_player_market."recruiter_authorizations" TO authenticated;
GRANT INSERT, SELECT, DELETE ON hoopcheck_player_market."recruiter_publish_opt_in" TO authenticated;
GRANT INSERT, SELECT, UPDATE, DELETE ON hoopcheck_player_market."saved_opportunities" TO authenticated;
GRANT INSERT, SELECT, UPDATE, DELETE ON hoopcheck_player_market."saved_players" TO authenticated;
CREATE POLICY account_deletion_requests_pm_eligibility_read ON public.account_deletion_requests FOR SELECT TO authenticated USING (status = ANY (ARRAY['pending'::text,'processing'::text,'failed'::text,'completed'::text]));
CREATE POLICY user_blocks_pm_bilateral_read ON public.user_blocks FOR SELECT TO authenticated USING (blocked_id = auth.uid());

DO $guard$ BEGIN
IF current_user<>'postgres' OR (SELECT count(*) FROM pg_policies WHERE schemaname='hoopcheck_player_market')<>37 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind IN ('r','p','v','m','f','S') AND (c.relkind<>'r' OR NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')) OR EXISTS(SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND a.attacl IS NOT NULL) OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')) AND (p.prokind<>'f' OR pg_get_userbyid(p.proowner)<>'postgres')) THEN RAISE EXCEPTION 'Object topology drift'; END IF;
IF (jsonb_build_object('schema',(SELECT nspacl::text FROM pg_namespace WHERE nspname='hoopcheck_player_market'),'tables',(SELECT jsonb_agg(jsonb_build_array(c.relname,c.relacl::text) ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind='r'),'functions',(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),p.proacl::text,p.prosecdef) ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')))) IS DISTINCT FROM '{"schema":"{postgres=UC/postgres,authenticated=U/postgres}","tables":[["alert_preferences","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"],["applications","{postgres=arwdDxtm/postgres,authenticated=arw/postgres}"],["availability","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"],["dismissed_alerts","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"],["operation_background_counters","{postgres=arwdDxtm/postgres,authenticated=arw/postgres}"],["operation_quota_counters","{postgres=arwdDxtm/postgres,authenticated=arw/postgres}"],["operation_quota_limits","{postgres=arwdDxtm/postgres,authenticated=r/postgres}"],["opportunities","{postgres=arwdDxtm/postgres,authenticated=arw/postgres}"],["recruiter_authorizations","{postgres=arwdDxtm/postgres,authenticated=r/postgres}"],["recruiter_publish_opt_in","{postgres=arwdDxtm/postgres,authenticated=ard/postgres}"],["saved_opportunities","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"],["saved_players","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"]],"functions":[["hoopcheck_player_market","actor","","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","apply","p_job uuid, p_share boolean","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","close_job","p_job uuid, p_filled boolean","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","consume_background_refresh","p_action text","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","consume_operation_quota","p_action text","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","discover","p_position text, p_region text, p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","dismiss_alert","p_job uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","draft_job","p_team uuid, p_title text, p_position text, p_description text, p_deadline timestamp with time zone","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","eligible","p_id uuid, p_roles text[]","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","execute_operation","p_operation jsonb","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","job_visible","p_job uuid, p_viewer uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","jobs","p_position text, p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","my_alert_preferences","","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","my_applications","","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","my_matching_alerts","p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","pm_public_recruiter_card","p_recruiter uuid","{postgres=X/postgres,authenticated=X/postgres}",true],["hoopcheck_player_market","recruiter_applicants","p_job uuid, p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","recruiter_eligible","p_recruiter uuid","{postgres=X/postgres,authenticated=X/postgres}",true],["hoopcheck_player_market","recruiter_for","p_team uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","recruiter_jobs","p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","recruiter_publishable","p_recruiter uuid","{postgres=X/postgres,authenticated=X/postgres}",true],["hoopcheck_player_market","recruiter_teams","","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","recruiter_transition","p_application uuid, p_status text","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","save_job","p_job uuid, p_save boolean","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","save_player","p_player uuid, p_save boolean","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","set_alert_preferences","p_enabled boolean, p_position text, p_country text","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","set_availability","p_days integer, p_regions text[], p_from date","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","set_publish_opt_in","p_publish boolean","{postgres=X/postgres,authenticated=X/postgres}",true],["hoopcheck_player_market","unblocked","a uuid, b uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","withdraw","p_application uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["public","player_market_execute","p_operation jsonb","{postgres=X/postgres,authenticated=X/postgres}",false]]}'::jsonb THEN RAISE EXCEPTION 'Exact ACL snapshot mismatch'; END IF;
IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND ((tablename='account_deletion_requests' AND policyname IN ('Admins can read deletion requests','Users can read their own deletion request')) OR (tablename='user_blocks' AND policyname='user blocks own select')))<>3 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename IN ('account_deletion_requests','user_blocks') AND policyname='hoopcheck_deletion_freeze' AND permissive='RESTRICTIVE')<>2 OR NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='user_blocks' AND policyname='hoopcheck_opted_in_mfa' AND permissive='RESTRICTIVE') THEN RAISE EXCEPTION 'Shared protections absent'; END IF;
IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND ((tablename='account_deletion_requests' AND policyname='account_deletion_requests_pm_eligibility_read' AND qual=$q$(status = ANY (ARRAY['pending'::text, 'processing'::text, 'failed'::text, 'completed'::text]))$q$) OR (tablename='user_blocks' AND policyname='user_blocks_pm_bilateral_read' AND qual='(blocked_id = auth.uid())')) AND cmd='SELECT' AND permissive='PERMISSIVE' AND roles=ARRAY['authenticated']::name[])<>2 THEN RAISE EXCEPTION 'Target policy drift'; END IF;
END $guard$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: initial owner'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>3 THEN RAISE EXCEPTION 'Deletion visibility mismatch: initial owner'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>2 THEN RAISE EXCEPTION 'Blocks visibility mismatch: initial owner'; END IF;

END $probe$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal1"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: initial MFA required'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>3 THEN RAISE EXCEPTION 'Deletion visibility mismatch: initial MFA required'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>0 THEN RAISE EXCEPTION 'Blocks visibility mismatch: initial MFA required'; END IF;

END $probe$;
RESET ROLE;

SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s';
DO $guard$ BEGIN
IF current_user<>'postgres' OR (SELECT count(*) FROM pg_policies WHERE schemaname='hoopcheck_player_market')<>37 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind IN ('r','p','v','m','f','S') AND (c.relkind<>'r' OR NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')) OR EXISTS(SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND a.attacl IS NOT NULL) OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')) AND (p.prokind<>'f' OR pg_get_userbyid(p.proowner)<>'postgres')) THEN RAISE EXCEPTION 'Object topology drift'; END IF;
IF (jsonb_build_object('schema',(SELECT nspacl::text FROM pg_namespace WHERE nspname='hoopcheck_player_market'),'tables',(SELECT jsonb_agg(jsonb_build_array(c.relname,c.relacl::text) ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind='r'),'functions',(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),p.proacl::text,p.prosecdef) ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')))) IS DISTINCT FROM '{"schema":"{postgres=UC/postgres,authenticated=U/postgres}","tables":[["alert_preferences","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"],["applications","{postgres=arwdDxtm/postgres,authenticated=arw/postgres}"],["availability","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"],["dismissed_alerts","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"],["operation_background_counters","{postgres=arwdDxtm/postgres,authenticated=arw/postgres}"],["operation_quota_counters","{postgres=arwdDxtm/postgres,authenticated=arw/postgres}"],["operation_quota_limits","{postgres=arwdDxtm/postgres,authenticated=r/postgres}"],["opportunities","{postgres=arwdDxtm/postgres,authenticated=arw/postgres}"],["recruiter_authorizations","{postgres=arwdDxtm/postgres,authenticated=r/postgres}"],["recruiter_publish_opt_in","{postgres=arwdDxtm/postgres,authenticated=ard/postgres}"],["saved_opportunities","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"],["saved_players","{postgres=arwdDxtm/postgres,authenticated=arwd/postgres}"]],"functions":[["hoopcheck_player_market","actor","","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","apply","p_job uuid, p_share boolean","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","close_job","p_job uuid, p_filled boolean","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","consume_background_refresh","p_action text","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","consume_operation_quota","p_action text","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","discover","p_position text, p_region text, p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","dismiss_alert","p_job uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","draft_job","p_team uuid, p_title text, p_position text, p_description text, p_deadline timestamp with time zone","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","eligible","p_id uuid, p_roles text[]","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","execute_operation","p_operation jsonb","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","job_visible","p_job uuid, p_viewer uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","jobs","p_position text, p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","my_alert_preferences","","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","my_applications","","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","my_matching_alerts","p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","pm_public_recruiter_card","p_recruiter uuid","{postgres=X/postgres,authenticated=X/postgres}",true],["hoopcheck_player_market","recruiter_applicants","p_job uuid, p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","recruiter_eligible","p_recruiter uuid","{postgres=X/postgres,authenticated=X/postgres}",true],["hoopcheck_player_market","recruiter_for","p_team uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","recruiter_jobs","p_limit integer, p_offset integer","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","recruiter_publishable","p_recruiter uuid","{postgres=X/postgres,authenticated=X/postgres}",true],["hoopcheck_player_market","recruiter_teams","","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","recruiter_transition","p_application uuid, p_status text","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","save_job","p_job uuid, p_save boolean","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","save_player","p_player uuid, p_save boolean","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","set_alert_preferences","p_enabled boolean, p_position text, p_country text","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","set_availability","p_days integer, p_regions text[], p_from date","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","set_publish_opt_in","p_publish boolean","{postgres=X/postgres,authenticated=X/postgres}",true],["hoopcheck_player_market","unblocked","a uuid, b uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["hoopcheck_player_market","withdraw","p_application uuid","{postgres=X/postgres,authenticated=X/postgres}",false],["public","player_market_execute","p_operation jsonb","{postgres=X/postgres,authenticated=X/postgres}",false]]}'::jsonb THEN RAISE EXCEPTION 'Exact ACL snapshot mismatch'; END IF;
IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND ((tablename='account_deletion_requests' AND policyname IN ('Admins can read deletion requests','Users can read their own deletion request')) OR (tablename='user_blocks' AND policyname='user blocks own select')))<>3 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename IN ('account_deletion_requests','user_blocks') AND policyname='hoopcheck_deletion_freeze' AND permissive='RESTRICTIVE')<>2 OR NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='user_blocks' AND policyname='hoopcheck_opted_in_mfa' AND permissive='RESTRICTIVE') THEN RAISE EXCEPTION 'Shared protections absent'; END IF;
IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND ((tablename='account_deletion_requests' AND policyname='account_deletion_requests_pm_eligibility_read' AND qual=$q$(status = ANY (ARRAY['pending'::text, 'processing'::text, 'failed'::text, 'completed'::text]))$q$) OR (tablename='user_blocks' AND policyname='user_blocks_pm_bilateral_read' AND qual='(blocked_id = auth.uid())')) AND cmd='SELECT' AND permissive='PERMISSIVE' AND roles=ARRAY['authenticated']::name[])<>2 THEN RAISE EXCEPTION 'Target policy drift'; END IF;
END $guard$;

REVOKE ALL PRIVILEGES ON FUNCTION public.player_market_execute(jsonb) FROM PUBLIC, anon, authenticated RESTRICT;
REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA hoopcheck_player_market FROM PUBLIC, anon, authenticated RESTRICT;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA hoopcheck_player_market FROM PUBLIC, anon, authenticated RESTRICT;
REVOKE ALL PRIVILEGES ON SCHEMA hoopcheck_player_market FROM PUBLIC, anon, authenticated RESTRICT;
DROP POLICY account_deletion_requests_pm_eligibility_read ON public.account_deletion_requests;
DROP POLICY user_blocks_pm_bilateral_read ON public.user_blocks;
DO $guard$ BEGIN
IF current_user<>'postgres' OR (SELECT count(*) FROM pg_policies WHERE schemaname='hoopcheck_player_market')<>37 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind IN ('r','p','v','m','f','S') AND (c.relkind<>'r' OR NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')) OR EXISTS(SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND a.attacl IS NOT NULL) OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')) AND (p.prokind<>'f' OR pg_get_userbyid(p.proowner)<>'postgres')) THEN RAISE EXCEPTION 'Object topology drift'; END IF;
IF (jsonb_build_object('schema',(SELECT nspacl::text FROM pg_namespace WHERE nspname='hoopcheck_player_market'),'tables',(SELECT jsonb_agg(jsonb_build_array(c.relname,c.relacl::text) ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind='r'),'functions',(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),p.proacl::text,p.prosecdef) ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')))) IS DISTINCT FROM '{"schema":"{postgres=UC/postgres}","tables":[["alert_preferences","{postgres=arwdDxtm/postgres}"],["applications","{postgres=arwdDxtm/postgres}"],["availability","{postgres=arwdDxtm/postgres}"],["dismissed_alerts","{postgres=arwdDxtm/postgres}"],["operation_background_counters","{postgres=arwdDxtm/postgres}"],["operation_quota_counters","{postgres=arwdDxtm/postgres}"],["operation_quota_limits","{postgres=arwdDxtm/postgres}"],["opportunities","{postgres=arwdDxtm/postgres}"],["recruiter_authorizations","{postgres=arwdDxtm/postgres}"],["recruiter_publish_opt_in","{postgres=arwdDxtm/postgres}"],["saved_opportunities","{postgres=arwdDxtm/postgres}"],["saved_players","{postgres=arwdDxtm/postgres}"]],"functions":[["hoopcheck_player_market","actor","","{postgres=X/postgres}",false],["hoopcheck_player_market","apply","p_job uuid, p_share boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","close_job","p_job uuid, p_filled boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","consume_background_refresh","p_action text","{postgres=X/postgres}",false],["hoopcheck_player_market","consume_operation_quota","p_action text","{postgres=X/postgres}",false],["hoopcheck_player_market","discover","p_position text, p_region text, p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","dismiss_alert","p_job uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","draft_job","p_team uuid, p_title text, p_position text, p_description text, p_deadline timestamp with time zone","{postgres=X/postgres}",false],["hoopcheck_player_market","eligible","p_id uuid, p_roles text[]","{postgres=X/postgres}",false],["hoopcheck_player_market","execute_operation","p_operation jsonb","{postgres=X/postgres}",false],["hoopcheck_player_market","job_visible","p_job uuid, p_viewer uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","jobs","p_position text, p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","my_alert_preferences","","{postgres=X/postgres}",false],["hoopcheck_player_market","my_applications","","{postgres=X/postgres}",false],["hoopcheck_player_market","my_matching_alerts","p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","pm_public_recruiter_card","p_recruiter uuid","{postgres=X/postgres}",true],["hoopcheck_player_market","recruiter_applicants","p_job uuid, p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_eligible","p_recruiter uuid","{postgres=X/postgres}",true],["hoopcheck_player_market","recruiter_for","p_team uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_jobs","p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_publishable","p_recruiter uuid","{postgres=X/postgres}",true],["hoopcheck_player_market","recruiter_teams","","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_transition","p_application uuid, p_status text","{postgres=X/postgres}",false],["hoopcheck_player_market","save_job","p_job uuid, p_save boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","save_player","p_player uuid, p_save boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","set_alert_preferences","p_enabled boolean, p_position text, p_country text","{postgres=X/postgres}",false],["hoopcheck_player_market","set_availability","p_days integer, p_regions text[], p_from date","{postgres=X/postgres}",false],["hoopcheck_player_market","set_publish_opt_in","p_publish boolean","{postgres=X/postgres}",true],["hoopcheck_player_market","unblocked","a uuid, b uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","withdraw","p_application uuid","{postgres=X/postgres}",false],["public","player_market_execute","p_operation jsonb","{postgres=X/postgres}",false]]}'::jsonb THEN RAISE EXCEPTION 'Exact ACL snapshot mismatch'; END IF;
IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND ((tablename='account_deletion_requests' AND policyname IN ('Admins can read deletion requests','Users can read their own deletion request')) OR (tablename='user_blocks' AND policyname='user blocks own select')))<>3 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename IN ('account_deletion_requests','user_blocks') AND policyname='hoopcheck_deletion_freeze' AND permissive='RESTRICTIVE')<>2 OR NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='user_blocks' AND policyname='hoopcheck_opted_in_mfa' AND permissive='RESTRICTIVE') THEN RAISE EXCEPTION 'Shared protections absent'; END IF;
IF EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND ((tablename='account_deletion_requests' AND policyname='account_deletion_requests_pm_eligibility_read') OR (tablename='user_blocks' AND policyname='user_blocks_pm_bilateral_read'))) THEN RAISE EXCEPTION 'Shared market policy remains'; END IF;IF EXISTS(SELECT 1 FROM (VALUES ('anon'),('authenticated')) r(role) WHERE has_schema_privilege(r.role,'hoopcheck_player_market','USAGE,CREATE') OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')) AND has_function_privilege(r.role,p.oid,'EXECUTE')) OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind='r' AND (has_table_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))) THEN RAISE EXCEPTION 'Effective market permissions remain'; END IF;
END $guard$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: owner'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>1 THEN RAISE EXCEPTION 'Deletion visibility mismatch: owner'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>1 THEN RAISE EXCEPTION 'Blocks visibility mismatch: owner'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: owner'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true),set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","session_id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","aal":"aal1"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '22222222-2222-4222-8222-222222222222'::uuid THEN RAISE EXCEPTION 'Identity mismatch: non-MFA owner'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>1 THEN RAISE EXCEPTION 'Deletion visibility mismatch: non-MFA owner'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>1 THEN RAISE EXCEPTION 'Blocks visibility mismatch: non-MFA owner'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: non-MFA owner'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true),set_config('request.jwt.claims','{"sub":"33333333-3333-4333-8333-333333333333","session_id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated","aal":"aal2"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '33333333-3333-4333-8333-333333333333'::uuid THEN RAISE EXCEPTION 'Identity mismatch: admin'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>3 THEN RAISE EXCEPTION 'Deletion visibility mismatch: admin'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>1 THEN RAISE EXCEPTION 'Blocks visibility mismatch: admin'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: admin'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true),set_config('request.jwt.claims','{"sub":"33333333-3333-4333-8333-333333333333","session_id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated","aal":"aal1"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '33333333-3333-4333-8333-333333333333'::uuid THEN RAISE EXCEPTION 'Identity mismatch: admin without MFA'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>1 THEN RAISE EXCEPTION 'Deletion visibility mismatch: admin without MFA'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>0 THEN RAISE EXCEPTION 'Blocks visibility mismatch: admin without MFA'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: admin without MFA'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal1"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: MFA required'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>1 THEN RAISE EXCEPTION 'Deletion visibility mismatch: MFA required'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>0 THEN RAISE EXCEPTION 'Blocks visibility mismatch: MFA required'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: MFA required'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","aal":"aal2"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: replacement session'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>0 THEN RAISE EXCEPTION 'Deletion visibility mismatch: replacement session'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>0 THEN RAISE EXCEPTION 'Blocks visibility mismatch: replacement session'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: replacement session'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2","is_anonymous":true}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: anonymous claim'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>0 THEN RAISE EXCEPTION 'Deletion visibility mismatch: anonymous claim'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>0 THEN RAISE EXCEPTION 'Blocks visibility mismatch: anonymous claim'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: anonymous claim'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

INSERT INTO phase19_qa_deletion.frozen_accounts VALUES ('11111111-1111-4111-8111-111111111111');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: frozen'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>0 THEN RAISE EXCEPTION 'Deletion visibility mismatch: frozen'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>0 THEN RAISE EXCEPTION 'Blocks visibility mismatch: frozen'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: frozen'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

DELETE FROM phase19_qa_deletion.frozen_accounts WHERE owner_id='11111111-1111-4111-8111-111111111111';
UPDATE phase19_qa_auth.sessions SET not_after=now()-interval '1 second' WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true),set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","aal":"aal2"}',true);
DO $probe$ BEGIN
IF auth.uid() IS DISTINCT FROM '11111111-1111-4111-8111-111111111111'::uuid THEN RAISE EXCEPTION 'Identity mismatch: expired'; END IF;
IF (SELECT count(*) FROM public.account_deletion_requests)<>0 THEN RAISE EXCEPTION 'Deletion visibility mismatch: expired'; END IF;
IF (SELECT count(*) FROM public.user_blocks)<>0 THEN RAISE EXCEPTION 'Blocks visibility mismatch: expired'; END IF;
BEGIN PERFORM public.player_market_execute('{}'::jsonb); RAISE EXCEPTION 'Wrapper access: expired'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $probe$;
RESET ROLE;

UPDATE phase19_qa_auth.sessions SET not_after=NULL WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

SELECT 'actual shared policy/helper logic: owner, admin, MFA, revoked, anonymous, frozen and expired sessions passed' AS result;
ROLLBACK;
