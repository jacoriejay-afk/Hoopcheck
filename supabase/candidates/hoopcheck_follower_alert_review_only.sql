-- Review only. Not a deployment migration. No backfill, device push, or requests.
BEGIN;
CREATE SCHEMA hoopcheck_follow_alert_private;
REVOKE ALL ON SCHEMA hoopcheck_follow_alert_private FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE hoopcheck_follow_alert_private.config (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_follow_alert_private.config DEFAULT VALUES;
REVOKE ALL ON hoopcheck_follow_alert_private.config FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE hoopcheck_follow_alert_private.config ENABLE ROW LEVEL SECURITY;

-- Preserve all currently installed notification variants instead of replacing their values.
DO $extend$
DECLARE name text; original text; extra text;
BEGIN
  FOREACH name IN ARRAY ARRAY['notifications_notification_type_check','notifications_target_type_check']
  LOOP
    SELECT pg_get_expr(conbin,conrelid) INTO STRICT original
    FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname=name AND contype='c';
    extra := CASE name WHEN 'notifications_notification_type_check'
      THEN 'notification_type = ''new_follower''' ELSE 'target_type = ''follow_event''' END;
    EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT %I, ADD CONSTRAINT %I CHECK ((%s) OR (%s))',name,name,original,extra);
  END LOOP;
END $extend$;

ALTER TABLE public.notifications ADD CONSTRAINT hoopcheck_follow_alert_pair CHECK (
  (notification_type='new_follower') = (target_type='follow_event')
  AND (target_type<>'follow_event' OR (title='New follower' AND body='You have a new follower on HoopCheck.'))
);
CREATE UNIQUE INDEX hoopcheck_follow_alert_once ON public.notifications(target_id)
  WHERE target_type='follow_event';

CREATE FUNCTION hoopcheck_follow_alert_private.eligible(actor uuid, recipient uuid, target_kind text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $check$
  SELECT actor IS NOT NULL AND recipient IS NOT NULL AND actor<>recipient AND EXISTS (
    SELECT 1 FROM public.profiles sender
      JOIN public.profiles receiver ON receiver.id=recipient
      LEFT JOIN public.user_preferences pref ON pref.user_id=receiver.id
    WHERE sender.id=actor AND sender.profile_visibility='public' AND receiver.profile_visibility='public'
      AND sender.moderation_status='normal' AND receiver.moderation_status='normal'
      AND ((target_kind='player' AND receiver.account_type::text='player')
        OR (target_kind='fan' AND receiver.account_type::text='fan'))
      -- Missing preference rows use the existing settings/database default (in-app only).
      AND COALESCE(pref.notifications_enabled,true) IS TRUE
      -- Profile account settings also expose a separate new-follower opt-out.
      -- Honor the schema/UI default when the key is absent; malformed values fail closed.
      AND COALESCE(receiver.notification_preferences->'new_follower','true'::jsonb)='true'::jsonb
      AND NOT EXISTS (SELECT 1 FROM public.user_blocks b
        WHERE (b.blocker_id=actor AND b.blocked_id=recipient) OR (b.blocker_id=recipient AND b.blocked_id=actor))
      AND NOT EXISTS (SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id IN (actor, recipient))
  )
$check$;
REVOKE ALL ON FUNCTION hoopcheck_follow_alert_private.eligible(uuid,uuid,text)
 FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION hoopcheck_follow_alert_private.follow_alert_visible(recipient uuid, event_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $visible$
  SELECT recipient=(SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.follow_relationships f
    WHERE f.id=event_id AND f.target_id=recipient AND f.target_type IN ('player','fan')
      AND hoopcheck_follow_alert_private.eligible(f.follower_id,recipient,f.target_type)
  )
$visible$;
REVOKE ALL ON FUNCTION hoopcheck_follow_alert_private.follow_alert_visible(uuid,uuid)
 FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_follow_alert_private.follow_alert_visible(uuid,uuid) TO authenticated;

CREATE POLICY hoopcheck_follow_alert_recipient_only ON public.notifications
 AS RESTRICTIVE FOR ALL TO authenticated
 USING (target_type<>'follow_event' OR hoopcheck_follow_alert_private.follow_alert_visible(user_id,target_id))
 WITH CHECK (target_type<>'follow_event' OR hoopcheck_follow_alert_private.follow_alert_visible(user_id,target_id));

-- Existing notifications may only change read_at, not become another follow event.
CREATE FUNCTION hoopcheck_follow_alert_private.guard_follow_alert_update()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $guard$
BEGIN
  IF (OLD.target_type='follow_event' OR NEW.target_type='follow_event')
     AND (to_jsonb(OLD)-'read_at') IS DISTINCT FROM (to_jsonb(NEW)-'read_at')
  THEN RAISE EXCEPTION 'Follower alert identity is immutable' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION hoopcheck_follow_alert_private.guard_follow_alert_update()
 FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER hoopcheck_follow_alert_immutable BEFORE UPDATE ON public.notifications
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_follow_alert_private.guard_follow_alert_update();

CREATE FUNCTION hoopcheck_follow_alert_private.create_follow_alert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $notify$
BEGIN
  IF NEW.target_type IN ('player','fan') AND NEW.follower_id=(SELECT auth.uid())
     AND (SELECT enabled FROM hoopcheck_follow_alert_private.config WHERE singleton)
     AND hoopcheck_deletion_private.active_caller_session() AND hoopcheck_security.mfa_satisfied()
     AND hoopcheck_follow_alert_private.eligible(NEW.follower_id,NEW.target_id,NEW.target_type)
  THEN
    INSERT INTO public.notifications(user_id,target_type,target_id,notification_type,title,body)
      VALUES (NEW.target_id,'follow_event',NEW.id,'new_follower','New follower','You have a new follower on HoopCheck.')
      ON CONFLICT (target_id) WHERE target_type='follow_event' DO NOTHING;
  END IF;
  RETURN NEW;
END
$notify$;
REVOKE ALL ON FUNCTION hoopcheck_follow_alert_private.create_follow_alert()
 FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER hoopcheck_follow_alert_after_insert AFTER INSERT ON public.follow_relationships
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_follow_alert_private.create_follow_alert();
COMMIT;
