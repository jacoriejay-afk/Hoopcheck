-- REVIEW ONLY: stage on verified disposable PG17.12 restore AFTER canonical
-- active-session, MFA and deletion/freeze prerequisites. Never replay #685.
-- Intentionally fails if this relation already exists. No hosted execution.
DO $guard$ BEGIN
 IF to_regclass('public.native2_travel_preferences') IS NOT NULL
 OR to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 THEN RAISE EXCEPTION 'Travel reconciliation requires absent table and reviewed session/MFA prerequisites'; END IF;
END $guard$;
CREATE TABLE public.native2_travel_preferences (
 user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false,
 country_code text,
 selection_mode text NOT NULL DEFAULT 'manual' CHECK (selection_mode='manual'),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT native2_travel_manual_opt_in CHECK (
 (enabled AND country_code IS NOT NULL AND country_code ~ '^[A-Z]{2}$')
 OR (NOT enabled AND country_code IS NULL))
);
ALTER TABLE public.native2_travel_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.native2_travel_preferences FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.native2_travel_preferences FROM PUBLIC,anon,authenticated,service_role;
-- Native upsert explicitly supplies the owner key, so the immutable-owner
-- boundary is enforced by both RLS predicates rather than a column denial.
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.native2_travel_preferences TO authenticated;
CREATE POLICY native2_travel_owner_session ON public.native2_travel_preferences
 FOR ALL TO authenticated
 USING (
 user_id=(SELECT auth.uid())
 AND (SELECT auth.jwt()->>'role')='authenticated'
 AND (SELECT coalesce(auth.jwt()->>'is_anonymous','false'))='false'
 AND NOT (SELECT auth.jwt() ? 'client_id')
 AND (SELECT public.confirm_active_account_session()) IS TRUE
 AND (SELECT hoopcheck_security.mfa_satisfied()) IS TRUE
 )
 WITH CHECK (
 user_id=(SELECT auth.uid())
 AND (SELECT auth.jwt()->>'role')='authenticated'
 AND (SELECT coalesce(auth.jwt()->>'is_anonymous','false'))='false'
 AND NOT (SELECT auth.jwt() ? 'client_id')
 AND (SELECT public.confirm_active_account_session()) IS TRUE
 AND (SELECT hoopcheck_security.mfa_satisfied()) IS TRUE
 );
-- Deliberately no service-role grant or release flag change. Deletion/export
-- worker integration, actual grants and pre-request/freeze checks remain gates.
