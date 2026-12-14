-- Review-only add-on. Reuse the existing durable device/revision, claims,
-- generic Expo payload, and receipt path. Do not enable a provider.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$ BEGIN
 IF to_regclass('hoopcheck_push_private.provider_tickets') IS NULL
 OR to_regprocedure('hoopcheck_private_group.notification_visible(uuid,uuid,boolean)') IS NULL
 OR to_regprocedure('hoopcheck_push_private.eligible(uuid,uuid,uuid)') IS NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.config WHERE singleton AND NOT enabled)
 THEN RAISE EXCEPTION 'Expected reviewed private group events and disabled shared push infrastructure'; END IF;
END $guard$;
CREATE TABLE hoopcheck_push_private.group_config(
 singleton boolean PRIMARY KEY CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_push_private.group_config VALUES(true,false);
ALTER TABLE hoopcheck_push_private.group_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_push_private.group_config FROM PUBLIC,anon,authenticated,service_role;

-- Keep the previous DM predicate intact. Group delivery needs the same
-- opted-in device, active session, unexpired delivery, and revalidation of
-- the event's current owner, sender, membership, mute, block and read state.
CREATE OR REPLACE FUNCTION hoopcheck_push_private.eligible(p_notice uuid,p_device uuid,p_revision uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT (EXISTS(SELECT FROM hoopcheck_push_private.config WHERE singleton AND enabled) AND EXISTS(
 SELECT FROM hoopcheck_push_private.devices d JOIN hoopcheck_push_private.preferences pref ON pref.owner_id=d.owner_id AND pref.chat_enabled
 JOIN public.notifications n ON n.user_id=d.owner_id
 JOIN public.player_contact_messages m ON m.id=n.id AND m.request_id=n.target_id
 JOIN public.player_contact_requests r ON r.id=m.request_id AND r.status='accepted'
 WHERE d.id=p_device AND d.revision=p_revision AND n.id=p_notice AND n.target_type='conversation' AND n.notification_type='chat_message' AND n.read_at IS NULL
 AND n.created_at>now()-interval '10 minutes' AND n.user_id IN (r.requester_id,r.player_id) AND m.sender_id IN (r.requester_id,r.player_id) AND m.sender_id<>n.user_id
 AND hoopcheck_push_private.session_valid(d.owner_id,d.session_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id IN (d.owner_id,m.sender_id))
 AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE (b.blocker_id=m.sender_id AND b.blocked_id=n.user_id) OR (b.blocker_id=n.user_id AND b.blocked_id=m.sender_id)))) OR (
 EXISTS(SELECT FROM hoopcheck_push_private.config WHERE singleton AND enabled)
 AND EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled)
 AND EXISTS(
   SELECT FROM hoopcheck_push_private.devices d
   JOIN hoopcheck_push_private.preferences p ON p.owner_id=d.owner_id AND p.chat_enabled
   JOIN public.notifications n ON n.user_id=d.owner_id
   WHERE d.id=p_device AND d.revision=p_revision AND n.id=p_notice AND n.target_id=n.id
    AND n.target_type='private_group_event' AND n.notification_type='private_group_message'
    AND n.read_at IS NULL AND n.created_at>now()-interval '10 minutes'
    AND hoopcheck_push_private.session_valid(d.owner_id,d.session_id)
    AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=d.owner_id)
    AND hoopcheck_private_group.notification_visible(d.owner_id,n.id,true)
 ));
$f$;
CREATE FUNCTION hoopcheck_push_private.queue_group_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 INSERT INTO hoopcheck_push_private.deliveries(notice_id,device_id,device_revision)
 SELECT NEW.id,d.id,d.revision FROM hoopcheck_push_private.devices d
 WHERE d.owner_id=NEW.user_id AND hoopcheck_push_private.eligible(NEW.id,d.id,d.revision)
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_push_private.queue_group_notice() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER queue_private_group_os_push AFTER INSERT ON public.notifications
FOR EACH ROW WHEN(NEW.target_type='private_group_event' AND NEW.notification_type='private_group_message')
EXECUTE FUNCTION hoopcheck_push_private.queue_group_notice();
COMMIT;
