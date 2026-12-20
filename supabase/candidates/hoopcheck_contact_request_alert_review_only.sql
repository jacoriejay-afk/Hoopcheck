-- Review only. Do not apply as a production migration or enable this switch
-- without isolated role, real signed-client, privacy and deployment acceptance.
-- No push, backfill, new membership rules or DM2 changes.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 IF to_regclass('public.notifications') IS NULL
 OR to_regclass('public.player_contact_requests') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR to_regprocedure('hoopcheck_deletion_private.active_caller_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.notifications'::regclass AND relrowsecurity)
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.player_contact_requests'::regclass AND relrowsecurity)
 OR NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='public.player_contact_requests'::regclass AND polname='eligible subscribers can request players' AND polcmd='a')
 OR NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='public.player_contact_requests'::regclass AND polname='players can respond to requests' AND polcmd='w')
 OR NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='public.player_contact_requests'::regclass AND polname='post16_contact_pair_block_guard' AND NOT polpermissive)
 OR NOT has_table_privilege('authenticated','public.player_contact_requests','INSERT')
 OR NOT has_table_privilege('authenticated','public.player_contact_requests','SELECT')
 OR NOT has_table_privilege('service_role','public.player_contact_requests','UPDATE')
 OR has_table_privilege('anon','public.player_contact_requests','UPDATE')
 THEN RAISE EXCEPTION 'Request notice baseline changed; review without applying'; END IF;
END $guard$;
-- Preserve existing entitlement, participant, block, session and MFA policies.
-- The older status-only ACL review is completed here without broadening grants.
REVOKE UPDATE ON TABLE public.player_contact_requests FROM authenticated;
GRANT UPDATE(status,responded_at) ON TABLE public.player_contact_requests TO authenticated;
CREATE POLICY contact_request_must_start_pending ON public.player_contact_requests
 AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK (requester_id=(SELECT auth.uid()) AND requester_id<>player_id AND status='pending' AND responded_at IS NULL);
CREATE POLICY contact_request_response_once ON public.player_contact_requests
 AS RESTRICTIVE FOR UPDATE TO authenticated
 USING (player_id=(SELECT auth.uid()) AND status='pending')
 WITH CHECK (player_id=(SELECT auth.uid()) AND status IN ('accepted','rejected') AND responded_at IS NOT NULL);
DO $acl$
BEGIN
 IF has_table_privilege('authenticated','public.player_contact_requests','UPDATE')
 OR has_column_privilege('authenticated','public.player_contact_requests','id','UPDATE')
 OR has_column_privilege('authenticated','public.player_contact_requests','requester_id','UPDATE')
 OR has_column_privilege('authenticated','public.player_contact_requests','player_id','UPDATE')
 OR has_column_privilege('authenticated','public.player_contact_requests','message','UPDATE')
 OR has_column_privilege('authenticated','public.player_contact_requests','created_at','UPDATE')
 OR NOT has_column_privilege('authenticated','public.player_contact_requests','status','UPDATE')
 OR NOT has_column_privilege('authenticated','public.player_contact_requests','responded_at','UPDATE')
 THEN RAISE EXCEPTION 'Contact response ACL did not narrow; stop'; END IF;
END $acl$;

CREATE SCHEMA hoopcheck_request_alert_private;
REVOKE ALL ON SCHEMA hoopcheck_request_alert_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_request_alert_private.config(singleton boolean PRIMARY KEY CHECK(singleton),enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoopcheck_request_alert_private.config VALUES(true,false);
ALTER TABLE hoopcheck_request_alert_private.config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_request_alert_private.config FROM PUBLIC,anon,authenticated,service_role;

-- Extend, never replace, installed notice kinds. Generic content is immutable.
DO $extend$ DECLARE c record; extra text;
BEGIN
 FOR c IN SELECT conname,pg_get_expr(conbin,conrelid) AS expression FROM pg_constraint
 WHERE conrelid='public.notifications'::regclass AND conname IN ('notifications_target_type_check','notifications_notification_type_check') AND contype='c' AND convalidated
 LOOP
  extra:=CASE c.conname WHEN 'notifications_target_type_check' THEN 'target_type = ''contact_request''' ELSE 'notification_type = ''new_contact_request''' END;
  EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT %I, ADD CONSTRAINT %I CHECK ((%s) OR (%s))',c.conname,c.conname,c.expression,extra);
 END LOOP;
 IF (SELECT count(*) FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname IN ('notifications_target_type_check','notifications_notification_type_check') AND contype='c' AND convalidated)<>2
 THEN RAISE EXCEPTION 'Notification constraint baseline changed'; END IF;
END $extend$;
ALTER TABLE public.notifications ADD CONSTRAINT hoopcheck_contact_notice_pair CHECK (
 (target_type='contact_request')=(notification_type='new_contact_request')
 AND (target_type<>'contact_request' OR (title='New HoopChat request' AND body='Open HoopChat to review your request.'))
);
CREATE UNIQUE INDEX hoopcheck_contact_notice_once ON public.notifications(target_id) WHERE target_type='contact_request';
CREATE FUNCTION hoopcheck_request_alert_private.eligible(actor uuid,recipient uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT actor IS NOT NULL AND recipient IS NOT NULL AND actor<>recipient AND EXISTS(
  SELECT FROM public.profiles a JOIN public.profiles b ON b.id=recipient
  LEFT JOIN public.user_preferences pref ON pref.user_id=b.id
  WHERE a.id=actor AND a.moderation_status='normal' AND b.moderation_status='normal'
  AND b.account_type='player' AND b.profile_visibility='public'
  AND COALESCE(pref.notifications_enabled,true) IS TRUE
  AND NOT EXISTS(SELECT FROM public.user_blocks x WHERE (x.blocker_id=actor AND x.blocked_id=recipient) OR (x.blocker_id=recipient AND x.blocked_id=actor))
  AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts x WHERE x.owner_id IN(actor,recipient))
 )
$f$;
REVOKE ALL ON FUNCTION hoopcheck_request_alert_private.eligible(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_request_alert_private.visible(recipient uuid,event_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT recipient=(SELECT auth.uid())
 AND hoopcheck_deletion_private.active_caller_session() IS TRUE
 AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND EXISTS(SELECT FROM public.player_contact_requests r WHERE r.id=event_id AND r.player_id=recipient AND r.status='pending'
  AND hoopcheck_request_alert_private.eligible(r.requester_id,recipient))
$f$;
REVOKE ALL ON FUNCTION hoopcheck_request_alert_private.visible(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_request_alert_private.visible(uuid,uuid) TO authenticated;
CREATE POLICY hoopcheck_contact_notice_owner_pending ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated
 USING (target_type<>'contact_request' OR hoopcheck_request_alert_private.visible(user_id,target_id))
 WITH CHECK (target_type<>'contact_request' OR hoopcheck_request_alert_private.visible(user_id,target_id));

CREATE FUNCTION hoopcheck_request_alert_private.guard_notice()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF (OLD.target_type='contact_request' OR NEW.target_type='contact_request')
 AND (to_jsonb(OLD)-'read_at') IS DISTINCT FROM (to_jsonb(NEW)-'read_at')
 THEN RAISE EXCEPTION 'Contact notice identity is immutable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_request_alert_private.guard_notice() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hoopcheck_contact_notice_immutable BEFORE UPDATE ON public.notifications FOR EACH ROW EXECUTE FUNCTION hoopcheck_request_alert_private.guard_notice();

CREATE FUNCTION hoopcheck_request_alert_private.notify_pending()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NEW.status='pending' AND NEW.requester_id=(SELECT auth.uid())
 AND EXISTS(SELECT FROM hoopcheck_request_alert_private.config WHERE singleton AND enabled)
 AND hoopcheck_deletion_private.active_caller_session() IS TRUE
 AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND hoopcheck_request_alert_private.eligible(NEW.requester_id,NEW.player_id)
 THEN
  INSERT INTO public.notifications(user_id,target_type,target_id,notification_type,title,body)
  VALUES(NEW.player_id,'contact_request',NEW.id,'new_contact_request','New HoopChat request','Open HoopChat to review your request.')
  ON CONFLICT(target_id) WHERE target_type='contact_request' DO NOTHING;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_request_alert_private.notify_pending() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hoopcheck_contact_notice_after_insert AFTER INSERT ON public.player_contact_requests FOR EACH ROW EXECUTE FUNCTION hoopcheck_request_alert_private.notify_pending();

CREATE FUNCTION hoopcheck_request_alert_private.clear_resolved_notice()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF TG_OP='DELETE' THEN
  DELETE FROM public.notifications WHERE target_type='contact_request' AND target_id=OLD.id;
  RETURN OLD;
 END IF;
 IF NEW.status<>'pending' THEN DELETE FROM public.notifications WHERE target_type='contact_request' AND target_id=NEW.id; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_request_alert_private.clear_resolved_notice() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hoopcheck_contact_notice_clear AFTER UPDATE OF status OR DELETE ON public.player_contact_requests FOR EACH ROW EXECUTE FUNCTION hoopcheck_request_alert_private.clear_resolved_notice();
COMMIT;
