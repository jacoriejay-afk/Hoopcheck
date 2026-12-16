-- REVIEW ONLY: not a migration. Apply to an isolated acceptance database first.
BEGIN;
CREATE TABLE public.hc_public_announcement (
  id integer PRIMARY KEY CHECK (id = 1),
  enabled boolean NOT NULL DEFAULT false,
  title text NOT NULL DEFAULT '' CHECK (char_length(title) <= 100),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 500),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  CHECK (NOT enabled OR (length(btrim(title)) > 0 AND length(btrim(body)) > 0))
);
INSERT INTO public.hc_public_announcement (id) VALUES (1);
ALTER TABLE public.hc_public_announcement ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hc_public_announcement FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.hc_public_announcement TO anon, authenticated;
GRANT UPDATE (enabled, title, body, revision) ON public.hc_public_announcement TO authenticated;
CREATE POLICY hc_announcement_public_read ON public.hc_public_announcement FOR SELECT TO anon, authenticated USING (enabled);
CREATE POLICY hc_announcement_owner_read ON public.hc_public_announcement FOR SELECT TO authenticated USING (
  auth.uid() IS NOT NULL AND (SELECT public.confirm_active_account_session()) IS TRUE AND auth.jwt()->>'aal' = 'aal2' AND public.get_current_user_admin_role() = 'admin' AND public.is_approved_claim_owner()
);
CREATE POLICY hc_announcement_owner_update ON public.hc_public_announcement FOR UPDATE TO authenticated
USING (auth.uid() IS NOT NULL AND (SELECT public.confirm_active_account_session()) IS TRUE AND auth.jwt()->>'aal' = 'aal2' AND public.get_current_user_admin_role() = 'admin' AND public.is_approved_claim_owner())
WITH CHECK (auth.uid() IS NOT NULL AND (SELECT public.confirm_active_account_session()) IS TRUE AND auth.jwt()->>'aal' = 'aal2' AND public.get_current_user_admin_role() = 'admin' AND public.is_approved_claim_owner());
CREATE TABLE public.hc_announcement_audit (
  revision integer PRIMARY KEY,
  actor uuid NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  previous_value jsonb NOT NULL,
  next_value jsonb NOT NULL
);
ALTER TABLE public.hc_announcement_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hc_announcement_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.hc_announcement_audit TO authenticated;
CREATE POLICY hc_announcement_owner_audit_read ON public.hc_announcement_audit FOR SELECT TO authenticated USING (
  auth.uid() IS NOT NULL AND (SELECT public.confirm_active_account_session()) IS TRUE AND auth.jwt()->>'aal' = 'aal2' AND public.get_current_user_admin_role() = 'admin' AND public.is_approved_claim_owner()
);
-- Existing private schema is not exposed through the Data API. Audit insertion is
-- deliberately not granted to clients; the trigger inserts in the same transaction.
CREATE FUNCTION private.hc_record_announcement_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.confirm_active_account_session() IS DISTINCT FROM true OR (auth.jwt()->>'aal') IS DISTINCT FROM 'aal2'
    OR public.get_current_user_admin_role() IS DISTINCT FROM 'admin'
    OR public.is_approved_claim_owner() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Owner MFA required' USING ERRCODE = '42501';
  END IF;
  IF NEW.revision <> OLD.revision + 1 THEN
    RAISE EXCEPTION 'Stale revision' USING ERRCODE = '40001';
  END IF;
  INSERT INTO public.hc_announcement_audit(revision, actor, previous_value, next_value)
  VALUES (NEW.revision, auth.uid(), to_jsonb(OLD), to_jsonb(NEW));
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.hc_record_announcement_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER hc_announcement_audit BEFORE UPDATE ON public.hc_public_announcement
FOR EACH ROW EXECUTE FUNCTION private.hc_record_announcement_change();
-- Rollback-only recovery; reconcile actual schema and lifecycle before preparing an approved migration.
ROLLBACK;
