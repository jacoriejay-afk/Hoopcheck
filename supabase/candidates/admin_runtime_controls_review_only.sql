-- REVIEW ONLY. Never apply automatically. No existing migration is modified.
BEGIN;
CREATE TABLE public.hc_runtime_controls (
  id integer PRIMARY KEY CHECK (id = 1),
  feed_publication_paused boolean NOT NULL DEFAULT false,
  fan_feed_publication_paused boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0)
);
INSERT INTO public.hc_runtime_controls(id) VALUES (1);
ALTER TABLE public.hc_runtime_controls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hc_runtime_controls FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.hc_runtime_controls TO anon, authenticated;
GRANT UPDATE (feed_publication_paused,fan_feed_publication_paused,revision) ON public.hc_runtime_controls TO authenticated;
-- This singleton contains public availability information only, never drafts or secrets.
CREATE POLICY hc_runtime_read ON public.hc_runtime_controls FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY hc_runtime_owner_update ON public.hc_runtime_controls FOR UPDATE TO authenticated
USING (auth.uid() IS NOT NULL AND (SELECT public.confirm_active_account_session()) IS TRUE AND auth.jwt()->>'aal' = 'aal2' AND public.get_current_user_admin_role() = 'admin' AND public.is_approved_claim_owner())
WITH CHECK (auth.uid() IS NOT NULL AND (SELECT public.confirm_active_account_session()) IS TRUE AND auth.jwt()->>'aal' = 'aal2' AND public.get_current_user_admin_role() = 'admin' AND public.is_approved_claim_owner());
CREATE TABLE public.hc_runtime_controls_audit (
  revision integer PRIMARY KEY, actor uuid NOT NULL, changed_at timestamptz NOT NULL DEFAULT now(),
  previous_value boolean NOT NULL, next_value boolean NOT NULL,
  previous_fan_feed boolean NOT NULL, next_fan_feed boolean NOT NULL
);
ALTER TABLE public.hc_runtime_controls_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hc_runtime_controls_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.hc_runtime_controls_audit TO authenticated;
CREATE POLICY hc_runtime_owner_audit ON public.hc_runtime_controls_audit FOR SELECT TO authenticated USING (
  auth.uid() IS NOT NULL AND (SELECT public.confirm_active_account_session()) IS TRUE AND auth.jwt()->>'aal' = 'aal2' AND public.get_current_user_admin_role() = 'admin' AND public.is_approved_claim_owner());
CREATE FUNCTION private.hc_record_runtime_control_change() RETURNS trigger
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
  INSERT INTO public.hc_runtime_controls_audit(revision,actor,previous_value,next_value,previous_fan_feed,next_fan_feed)
  VALUES (NEW.revision,auth.uid(),OLD.feed_publication_paused,NEW.feed_publication_paused,OLD.fan_feed_publication_paused,NEW.fan_feed_publication_paused);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.hc_record_runtime_control_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER hc_runtime_controls_audit BEFORE UPDATE ON public.hc_runtime_controls
FOR EACH ROW EXECUTE FUNCTION private.hc_record_runtime_control_change();
-- A database-level insert guard also covers service-role and RPC publication paths.
-- It does not change existing SELECT, UPDATE, DELETE, membership, or moderation policies.
CREATE FUNCTION private.hc_guard_new_feed_publication() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE paused boolean;
BEGIN
  SELECT CASE TG_TABLE_NAME WHEN 'feed_posts' THEN feed_publication_paused WHEN 'fan_feed_posts' THEN fan_feed_publication_paused ELSE true END INTO STRICT paused FROM public.hc_runtime_controls WHERE id = 1 FOR SHARE;
  IF paused THEN
    IF TG_TABLE_NAME = 'fan_feed_posts' THEN RAISE EXCEPTION 'New FanFeed publications temporarily paused' USING ERRCODE = '55000'; END IF;
    RAISE EXCEPTION 'New HoopFeed publications temporarily paused' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.hc_guard_new_feed_publication() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER hc_guard_new_feed_publication BEFORE INSERT ON public.feed_posts
FOR EACH ROW EXECUTE FUNCTION private.hc_guard_new_feed_publication();
CREATE TRIGGER hc_guard_new_fan_feed_publication BEFORE INSERT ON public.fan_feed_posts
FOR EACH ROW EXECUTE FUNCTION private.hc_guard_new_feed_publication();
-- Rollback-only recovery; reconcile actual schema and lifecycle before preparing an approved migration.
ROLLBACK;
