-- DISCONNECTED FIXTURE-ONLY SOURCE RECOVERY, not a live migration.
-- Exact empty privacy_requests + privacy_request_events shape from read-only
-- public production catalog, no rows copied. Review resource classes held.
-- Test SELECT deliberately limited to existing owner-visible fields.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='3s';
DO $guard$
BEGIN
 IF current_user<>'postgres'
 OR to_regclass('public.app_review_cohort_disconnected_fixture_marker') IS NULL
 OR to_regclass('public.privacy_requests') IS NOT NULL
 OR to_regclass('public.privacy_request_events') IS NOT NULL
 OR to_regprocedure('public.log_privacy_request_event()') IS NOT NULL
 OR NOT EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=to_regclass('auth.users') AND a.attname='id' AND a.atttypid='uuid'::regtype AND a.attnotnull AND NOT a.attisdropped)
 OR EXISTS(SELECT FROM (VALUES
 ('hoopcheck_deletion_private.active_caller_session()','1361ba8ef698c8941d96aafaa067a4e0',true,'{postgres=X/postgres,authenticated=X/postgres}'),
 ('hoopcheck_deletion_private.caller_not_frozen()','eb2143478141fca408e12d3aa5203475',true,'{postgres=X/postgres,authenticated=X/postgres}'),
 ('hoopcheck_security.mfa_satisfied()','a33b1ec1ad58e5d6539e8ba490b1392e',true,'{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}'),
 ('public.is_current_user_admin_or_moderator()','3ab0d7f01cf01c94c66d65befa4bd505',false,'{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}'),
 ('public.app_review_is_subject()','cae515a63cea601a02c536cf224f23e4',true,'{postgres=X/postgres,authenticated=X/postgres}')
 ) x(signature,body,definer,acl) LEFT JOIN pg_proc p ON p.oid=to_regprocedure(x.signature)
 WHERE p.oid IS NULL OR md5(p.prosrc) IS DISTINCT FROM x.body OR p.prosecdef IS DISTINCT FROM x.definer
 OR pg_get_userbyid(p.proowner)<>'postgres' OR p.proconfig IS DISTINCT FROM ARRAY['search_path=""'] OR p.proacl::text IS DISTINCT FROM x.acl)
 OR EXISTS(SELECT FROM (VALUES('auth.uid()','cdef18c69c4f4cbbced2eaf81e628b49'),('auth.jwt()','2db09c3fc855ba90e71d3ae28cfadae3')) x(signature,body)
 LEFT JOIN pg_proc p ON p.oid=to_regprocedure(x.signature) WHERE p.oid IS NULL OR md5(p.prosrc) IS DISTINCT FROM x.body OR p.prosecdef OR p.proconfig IS NOT NULL OR pg_get_userbyid(p.proowner)<>'supabase_auth_admin'
 OR NOT has_function_privilege('authenticated',p.oid,'EXECUTE'))
 THEN RAISE EXCEPTION 'Privacy request recovery fixture preimage held'; END IF;
END $guard$;

CREATE TABLE public.privacy_requests (
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 requester_id uuid NOT NULL,
 request_type text NOT NULL,
 details text NOT NULL,
 status text NOT NULL DEFAULT 'open'::text,
 admin_notes text,
 assigned_to uuid,
 created_at timestamp with time zone NOT NULL DEFAULT now(),
 updated_at timestamp with time zone NOT NULL DEFAULT now(),
 completed_at timestamp with time zone,
 CONSTRAINT privacy_requests_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES auth.users(id) ON DELETE SET NULL,
 CONSTRAINT privacy_requests_details_check CHECK (char_length(details) >= 1 AND char_length(details) <= 5000),
 CONSTRAINT privacy_requests_pkey PRIMARY KEY (id),
 CONSTRAINT privacy_requests_request_type_check CHECK (request_type = ANY (ARRAY['access'::text, 'correction'::text, 'deletion'::text, 'export'::text, 'privacy_question'::text])),
 CONSTRAINT privacy_requests_requester_id_fkey FOREIGN KEY (requester_id) REFERENCES auth.users(id) ON DELETE CASCADE,
 CONSTRAINT privacy_requests_status_check CHECK (status = ANY (ARRAY['open'::text, 'in_progress'::text, 'waiting_on_user'::text, 'completed'::text, 'denied'::text]))
);
CREATE INDEX privacy_requests_assigned_to_idx ON public.privacy_requests USING btree (assigned_to);
CREATE INDEX privacy_requests_requester_idx ON public.privacy_requests USING btree (requester_id, created_at DESC);
CREATE INDEX privacy_requests_status_idx ON public.privacy_requests USING btree (status, updated_at DESC);
ALTER TABLE public.privacy_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "hoopcheck_deletion_freeze" ON public.privacy_requests AS RESTRICTIVE FOR ALL TO authenticated USING (( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)) WITH CHECK (( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session));
CREATE POLICY "hoopcheck_opted_in_mfa" ON public.privacy_requests AS RESTRICTIVE FOR ALL TO authenticated USING (( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)) WITH CHECK (( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied));
CREATE POLICY "privacy request admin update" ON public.privacy_requests AS PERMISSIVE FOR UPDATE TO authenticated USING (public.is_current_user_admin_or_moderator()) WITH CHECK (public.is_current_user_admin_or_moderator());
CREATE POLICY "privacy request owner create" ON public.privacy_requests AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((requester_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "privacy request owner read" ON public.privacy_requests AS PERMISSIVE FOR SELECT TO authenticated USING (((requester_id = ( SELECT auth.uid() AS uid)) OR public.is_current_user_admin_or_moderator()));
-- Review-specific resource proof is not implemented: deny even registered/expired subjects.
CREATE POLICY app_review_privacy_requests_held ON public.privacy_requests AS RESTRICTIVE FOR ALL TO authenticated USING(NOT (SELECT public.app_review_is_subject())) WITH CHECK(NOT (SELECT public.app_review_is_subject()));
REVOKE ALL ON TABLE public.privacy_requests FROM PUBLIC,anon,authenticated,service_role;
-- Actual owner/mobile/web/export projection only: no staff columns exposed.
GRANT SELECT(id,requester_id,request_type,details,status,created_at) ON public.privacy_requests TO authenticated;
GRANT INSERT(requester_id,request_type,details) ON public.privacy_requests TO authenticated;
-- Exact observed admin columns remain subject to Test's intentionally false admin policy.
GRANT UPDATE(status,admin_notes,assigned_to,updated_at,completed_at) ON public.privacy_requests TO authenticated;
-- Exact existing trusted backend table ACL; no new service API or grant to PUBLIC/anon.
GRANT ALL PRIVILEGES ON public.privacy_requests TO service_role;

CREATE TABLE public.privacy_request_events (
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL,
 actor_id uuid,
 event_type text NOT NULL,
 old_status text,
 new_status text,
 old_assigned_to uuid,
 new_assigned_to uuid,
 admin_notes_changed boolean NOT NULL DEFAULT false,
 created_at timestamp with time zone NOT NULL DEFAULT now(),
 CONSTRAINT privacy_request_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL,
 CONSTRAINT privacy_request_events_event_type_check CHECK (event_type = ANY (ARRAY['created'::text, 'status_changed'::text, 'assigned'::text, 'admin_notes_changed'::text])),
 CONSTRAINT privacy_request_events_pkey PRIMARY KEY (id),
 CONSTRAINT privacy_request_events_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.privacy_requests(id) ON DELETE CASCADE
);
CREATE INDEX privacy_request_events_actor_id_idx ON public.privacy_request_events USING btree (actor_id);
CREATE INDEX privacy_request_events_request_created_idx ON public.privacy_request_events USING btree (request_id, created_at DESC);
ALTER TABLE public.privacy_request_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "hoopcheck_deletion_freeze" ON public.privacy_request_events AS RESTRICTIVE FOR ALL TO authenticated USING (( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)) WITH CHECK (( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session));
CREATE POLICY "hoopcheck_opted_in_mfa" ON public.privacy_request_events AS RESTRICTIVE FOR ALL TO authenticated USING (( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied)) WITH CHECK (( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied));
CREATE POLICY "privacy request events admin read" ON public.privacy_request_events AS PERMISSIVE FOR SELECT TO authenticated USING (public.is_current_user_admin_or_moderator());
-- Review-specific resource proof is not implemented: deny even registered/expired subjects.
CREATE POLICY app_review_privacy_request_events_held ON public.privacy_request_events AS RESTRICTIVE FOR ALL TO authenticated USING(NOT (SELECT public.app_review_is_subject())) WITH CHECK(NOT (SELECT public.app_review_is_subject()));
REVOKE ALL ON TABLE public.privacy_request_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.privacy_request_events TO authenticated;
-- Exact existing trusted backend table ACL; no new service API or grant to PUBLIC/anon.
GRANT ALL PRIVILEGES ON public.privacy_request_events TO service_role;

-- Exact tracked 20261009180000 audit function, observed production MD5 c8c296...
CREATE FUNCTION public.log_privacy_request_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $audit$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.privacy_request_events
      (request_id, actor_id, event_type, new_status, new_assigned_to)
    VALUES
      (NEW.id, auth.uid(), 'created', NEW.status, NEW.assigned_to);
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.privacy_request_events
      (request_id, actor_id, event_type, old_status, new_status)
    VALUES
      (NEW.id, auth.uid(), 'status_changed', OLD.status, NEW.status);
  END IF;

  IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
    INSERT INTO public.privacy_request_events
      (request_id, actor_id, event_type, old_assigned_to, new_assigned_to)
    VALUES
      (NEW.id, auth.uid(), 'assigned', OLD.assigned_to, NEW.assigned_to);
  END IF;

  IF NEW.admin_notes IS DISTINCT FROM OLD.admin_notes THEN
    INSERT INTO public.privacy_request_events
      (request_id, actor_id, event_type, admin_notes_changed)
    VALUES
      (NEW.id, auth.uid(), 'admin_notes_changed', true);
  END IF;

  RETURN NEW;
END;
$audit$;
REVOKE ALL ON FUNCTION public.log_privacy_request_event() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.log_privacy_request_event() TO service_role;
CREATE TRIGGER privacy_request_event_log AFTER INSERT OR UPDATE OF status,assigned_to,admin_notes ON public.privacy_requests FOR EACH ROW EXECUTE FUNCTION public.log_privacy_request_event();
ROLLBACK;
