-- Owner HQ narrow operations only. Requires existing reviewed owner/session/admin authority. No role or owner record changes.
BEGIN;
DO $owner_ops_guard$ BEGIN
  IF to_regnamespace('private') IS NULL OR to_regclass('public.feed_posts') IS NULL OR to_regclass('public.fan_feed_posts') IS NULL
    OR to_regclass('public.hc_public_announcement') IS NOT NULL OR to_regclass('public.hc_runtime_controls') IS NOT NULL
    OR to_regclass('public.hc_announcement_audit') IS NOT NULL OR to_regclass('public.hc_runtime_controls_audit') IS NOT NULL
    OR to_regprocedure('private.hc_record_announcement_change()') IS NOT NULL OR to_regprocedure('private.hc_record_runtime_control_change()') IS NOT NULL
    OR to_regprocedure('private.hc_guard_new_feed_publication()') IS NOT NULL
    OR to_regclass('hoopcheck_security.owner_accounts') IS NULL
    OR md5(pg_get_functiondef(to_regprocedure('public.confirm_active_account_session()'))) IS DISTINCT FROM 'd6f85c8c11635218e426131638268f52'
    OR md5(pg_get_functiondef(to_regprocedure('public.get_current_user_admin_role()'))) IS DISTINCT FROM '852fc7b7151ab5ea082585709f20a249'
    OR md5(pg_get_functiondef(to_regprocedure('public.is_approved_claim_owner()'))) IS DISTINCT FROM '88b68d6ef6326fcc8f28510501679da3'
    OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_security.is_approved_owner()'))) IS DISTINCT FROM '269ef43c8e13e9f8d5134dbcd0fa7d6c'
    OR EXISTS(SELECT 1 FROM pg_trigger WHERE (tgrelid='public.feed_posts'::regclass AND tgname='hc_guard_new_feed_publication') OR (tgrelid='public.fan_feed_posts'::regclass AND tgname='hc_guard_new_fan_feed_publication'))
  THEN RAISE EXCEPTION 'Owner operations catalog must match the reviewed baseline'; END IF;
END $owner_ops_guard$;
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

-- Defaults: announcement hidden; both publication controls unpaused.
COMMIT;
