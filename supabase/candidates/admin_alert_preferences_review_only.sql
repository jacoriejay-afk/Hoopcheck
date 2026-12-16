-- REVIEW ONLY. No production application or migration history modification.
BEGIN;
CREATE TABLE public.hc_admin_alert_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  inbox_filter text NOT NULL DEFAULT 'all' CHECK (inbox_filter IN ('all','urgent','security','billing'))
);
ALTER TABLE public.hc_admin_alert_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hc_admin_alert_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.hc_admin_alert_preferences TO authenticated;
GRANT UPDATE (inbox_filter) ON public.hc_admin_alert_preferences TO authenticated;
CREATE POLICY hc_admin_alert_pref_select ON public.hc_admin_alert_preferences FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) AND (SELECT public.is_current_user_admin_or_moderator()) AND (SELECT public.confirm_active_account_session()) IS TRUE AND (SELECT hoopcheck_security.mfa_satisfied()) IS TRUE);
CREATE POLICY hc_admin_alert_pref_insert ON public.hc_admin_alert_preferences FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.is_current_user_admin_or_moderator()) AND (SELECT public.confirm_active_account_session()) IS TRUE AND (SELECT hoopcheck_security.mfa_satisfied()) IS TRUE);
CREATE POLICY hc_admin_alert_pref_update ON public.hc_admin_alert_preferences FOR UPDATE TO authenticated
USING (user_id = (SELECT auth.uid()) AND (SELECT public.is_current_user_admin_or_moderator()) AND (SELECT public.confirm_active_account_session()) IS TRUE AND (SELECT hoopcheck_security.mfa_satisfied()) IS TRUE)
WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.is_current_user_admin_or_moderator()) AND (SELECT public.confirm_active_account_session()) IS TRUE AND (SELECT hoopcheck_security.mfa_satisfied()) IS TRUE);
-- Rollback-only recovery; reconcile actual schema and lifecycle before preparing an approved migration.
ROLLBACK;
