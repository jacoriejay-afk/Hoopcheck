-- HOOPCHECK TEST ONLY: PROPOSED dormant privacy shell reconciliation; requires separate owner approval.
-- Actual rollback rehearsal PASS: commit 746ec158a98eea3a1d34ba4288bdacc43d5a5730 / blob b60a4f377f99c7f798ffa2115c98bb1cabf9347b.
-- Persistent install preserves reviewer hold; no reviewer access, no privacy request creation, no deletion.
-- Canonical recovered source blob a2b41fa28fb30415b65fb5e292d1fbaf81eec11c; do not replay CREATE TABLE.
-- This is not a general migration. Exact Test catalog preimage and separate owner approval required.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='35s';
DO $cluster$
BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres' OR (SELECT oid FROM pg_database WHERE datname=current_database())<>5
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR to_regclass('public.privacy_requests') IS NULL
 OR to_regclass('public.privacy_request_events') IS NOT NULL
 OR to_regprocedure('public.log_privacy_request_event()') IS NOT NULL
 OR to_regclass('public.privacy_requests_assigned_to_idx') IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.enrollments)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.lease_keys)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.resources)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.apple_operations)
 THEN RAISE EXCEPTION 'Exact dormant isolated Test and empty shell required'; END IF;
END $cluster$;
LOCK TABLE public.privacy_requests IN ACCESS EXCLUSIVE MODE;
DO $guard$
DECLARE r record;
BEGIN
 IF (SELECT md5(jsonb_build_object(
 'relation',jsonb_build_object('owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'force',c.relforcerowsecurity,'acl',c.relacl::text),
 'columns',(SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),a.attacl::text) ORDER BY a.attnum) FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
 'constraints',(SELECT jsonb_agg(jsonb_build_array(p.conname,pg_get_constraintdef(p.oid)) ORDER BY p.conname) FROM pg_constraint p WHERE p.conrelid=c.oid),
 'indexes',(SELECT jsonb_agg(jsonb_build_array(i.indexrelid::regclass::text,pg_get_indexdef(i.indexrelid)) ORDER BY i.indexrelid::regclass::text) FROM pg_index i WHERE i.indrelid=c.oid),
 'policy_count',(SELECT count(*) FROM pg_policy p WHERE p.polrelid=c.oid),
 'trigger_count',(SELECT count(*) FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal)
 )::text) FROM pg_class c WHERE c.oid=to_regclass('public.privacy_requests')) IS DISTINCT FROM 'e699543f23c5208dd3835b802cbec295'
 OR EXISTS(SELECT 1 FROM public.privacy_requests)
 OR NOT has_table_privilege('postgres','auth.users','REFERENCES')
 THEN RAISE EXCEPTION 'Existing empty privacy shell drift'; END IF;
 FOR r IN SELECT * FROM (VALUES
 ('hoopcheck_deletion_private.active_caller_session()','29bec7238dad13817146f8eb1585db03','postgres',true,'{postgres=X/postgres,authenticated=X/postgres}'),
 ('hoopcheck_deletion_private.caller_not_frozen()','e322a4ef0553bbcca948a94d28a8f1dc','postgres',true,'{postgres=X/postgres,authenticated=X/postgres}'),
 ('hoopcheck_security.mfa_satisfied()','86be516e80772e4a4f5f098424ccf1a0','postgres',true,'{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}'),
 ('public.is_current_user_admin_or_moderator()','760afd651818a60d8005fbee70c5c1d3','postgres',false,'{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}'),
 ('public.app_review_is_subject()','80536f0aa322db547e0447a57d3fd7cc','hoopcheck_app_review_broker',true,'{hoopcheck_app_review_broker=X/hoopcheck_app_review_broker,authenticated=X/hoopcheck_app_review_broker}')
 ) v(signature,hash,owner,definer,acl) LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(r.signature) AND md5(pg_get_functiondef(p.oid))=r.hash AND pg_get_userbyid(p.proowner)=r.owner AND p.prosecdef=r.definer AND p.proacl::text=r.acl) THEN RAISE EXCEPTION 'Helper drift: %',r.signature; END IF;
 END LOOP;
 IF md5(pg_get_functiondef('auth.uid()'::regprocedure)) IS DISTINCT FROM 'ea3b41bf29e2ad573067939329aa088e'
 OR md5(pg_get_functiondef('auth.jwt()'::regprocedure)) IS DISTINCT FROM '20054548ba2003f61a6bcb472175700b'
 OR md5(pg_get_functiondef('public.apple_take_purchase_intent(uuid)'::regprocedure)) IS DISTINCT FROM '16bb0d7777dbaa36b669152bd5f6b8b7'
 OR md5(pg_get_functiondef('public.apple_record_membership(uuid,text,text,jsonb,jsonb)'::regprocedure)) IS DISTINCT FROM 'bbbf548b32299f0652d1cb81e9bf71f6'
 THEN RAISE EXCEPTION 'Auth or dormant Apple writer drift'; END IF;
END $guard$;
CREATE INDEX privacy_requests_assigned_to_idx ON public.privacy_requests USING btree (assigned_to);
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
DO $assert$
BEGIN
 IF EXISTS(SELECT 1 FROM public.privacy_requests)
 OR EXISTS(SELECT 1 FROM public.privacy_request_events)
 OR (SELECT count(*) FROM pg_policy WHERE polrelid='public.privacy_requests'::regclass)<>6
 OR (SELECT count(*) FROM pg_policy WHERE polrelid='public.privacy_request_events'::regclass)<>4
 OR NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid='public.privacy_requests'::regclass AND polname='app_review_privacy_requests_held' AND NOT polpermissive)
 OR NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid='public.privacy_request_events'::regclass AND polname='app_review_privacy_request_events_held' AND NOT polpermissive)
 OR has_any_column_privilege('anon','public.privacy_requests','SELECT')
 OR has_any_column_privilege('anon','public.privacy_request_events','SELECT')
 OR has_column_privilege('authenticated','public.privacy_requests','admin_notes','SELECT')
 OR has_column_privilege('authenticated','public.privacy_requests','assigned_to','SELECT')
 OR NOT has_column_privilege('authenticated','public.privacy_requests','details','SELECT')
 OR NOT has_column_privilege('authenticated','public.privacy_requests','details','INSERT')
 OR has_column_privilege('authenticated','public.privacy_requests','status','INSERT')
 OR has_function_privilege('authenticated','public.log_privacy_request_event()','EXECUTE')
 THEN RAISE EXCEPTION 'Privacy shell recovery invariant failed'; END IF;
END $assert$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{}',true);
DO $deny$
BEGIN
 IF (SELECT count(id) FROM public.privacy_requests)<>0 OR (SELECT count(*) FROM public.privacy_request_events)<>0
 THEN RAISE EXCEPTION 'Unbound privacy visibility not empty'; END IF;
END $deny$;
RESET ROLE;
DO $dormant$
BEGIN
 IF EXISTS(SELECT 1 FROM public.privacy_requests) OR EXISTS(SELECT 1 FROM public.privacy_request_events)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.subjects)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.enrollments)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.lease_keys)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.resources)
 OR EXISTS(SELECT 1 FROM hoopcheck_app_review_private.apple_operations)
 THEN RAISE EXCEPTION 'Dormant review privacy install invariant failed'; END IF;
END $dormant$;
SELECT 'PASS: exact Test privacy shell and audit structure; reviewer hold preserved; zero rows' AS dormant_install;
COMMIT;
