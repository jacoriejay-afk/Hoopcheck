-- REVIEW ONLY: exact isolated partial follower prerequisite, after the first #1918 baseline repair.
-- Reuses reviewed hoopcheck_follower_alert_review_only.sql producer, not a new producer.
-- Existing exact pair and unique index are retained; only an EMPTY three-column
-- isolated table is completed. No table/schema privilege is expanded for signed actors.
-- No live install or activation authority. Rollback by construction.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
-- Independently construct the expected rendered post-stage-one CHECK expressions.
CREATE TEMP TABLE hc_follow_stage_chat_expected(notification_type text,target_type text,
 CONSTRAINT expected_type CHECK ((notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report')) OR notification_type='chat_message'),
 CONSTRAINT expected_target CHECK ((target_type IN ('team','coach','league','game')) OR target_type='conversation')) ON COMMIT DROP;
LOCK TABLE public.notifications, public.follow_relationships, hoopcheck_deletion_private.worker_state,
 hoopcheck_push_private.group_config, hoopcheck_private_group.notification_config IN SHARE MODE;
DO $scope$ BEGIN
 IF current_user <> 'postgres'
 OR to_regnamespace('hoopcheck_follow_alert_private') IS NOT NULL
 OR to_regnamespace('hoopcheck_follow_private') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND enabled IS FALSE)
 OR EXISTS(SELECT FROM public.notifications)
 OR EXISTS(SELECT FROM public.follow_relationships)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>now())
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.follow_relationships'::regclass AND relrowsecurity
  AND relowner='postgres'::regrole AND relacl::text='{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}')
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.notifications'::regclass AND relrowsecurity
  AND NOT has_table_privilege('anon',oid,'INSERT') AND NOT has_table_privilege('authenticated',oid,'INSERT'))
 OR (SELECT count(*) FROM pg_attribute WHERE attrelid='public.follow_relationships'::regclass AND attnum>0 AND NOT attisdropped)<>3
 OR EXISTS(SELECT FROM (VALUES ('follower_id','uuid'),('target_id','uuid'),('target_type','text')) x(n,t)
  WHERE NOT EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid='public.follow_relationships'::regclass
   AND a.attname=x.n AND a.atttypid=to_regtype(x.t) AND NOT a.attnotnull AND NOT a.atthasdef AND NOT a.attisdropped))
 OR (SELECT count(*) FROM pg_constraint WHERE conrelid='public.follow_relationships'::regclass)<>2
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.follow_relationships'::regclass
  AND conname='follow_relationships_follower_id_fkey' AND convalidated
  AND pg_get_constraintdef(oid)='FOREIGN KEY (follower_id) REFERENCES auth.users(id) ON DELETE CASCADE')
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.follow_relationships'::regclass
  AND conname='follow_relationships_target_type_check' AND convalidated
  AND pg_get_constraintdef(oid)='CHECK ((target_type = ANY (ARRAY[''team''::text, ''player''::text, ''league''::text, ''fan''::text])))')
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='follow_relationships')<>2
 OR EXISTS(SELECT FROM (VALUES ('followers manage own','PERMISSIVE','1d5cd85657bc0449e94bc67f2375a743'),
  ('hoopcheck_deletion_freeze','RESTRICTIVE','85eb96461b5bafa26751b073dc664ebb')) x(n,mode,digest)
  WHERE NOT EXISTS(SELECT FROM pg_policies p WHERE p.schemaname='public' AND p.tablename='follow_relationships' AND p.policyname=x.n
   AND p.permissive=x.mode AND p.cmd='ALL' AND p.roles=ARRAY['authenticated'::name]
   AND md5(coalesce(p.qual,'')||coalesce(p.with_check,''))=x.digest))
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='isolated_conversation_only'
  AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name]
  AND md5(coalesce(qual,'')||coalesce(with_check,''))='fc86d64050e8ec5c2064d84aaea03d1e')
 OR EXISTS(SELECT FROM (VALUES ('notifications_notification_type_check','expected_type'),('notifications_target_type_check','expected_target')) x(actual,expected)
  WHERE NOT EXISTS(SELECT FROM pg_constraint a JOIN pg_constraint e ON e.conrelid='pg_temp.hc_follow_stage_chat_expected'::regclass
   AND e.conname=x.expected AND e.contype='c' AND e.convalidated
   WHERE a.conrelid='public.notifications'::regclass AND a.conname=x.actual AND a.contype='c' AND a.convalidated
    AND pg_get_constraintdef(a.oid)=pg_get_constraintdef(e.oid)))
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.notifications'::regclass
  AND conname='hoopcheck_follow_alert_pair' AND contype='c' AND convalidated AND md5(pg_get_constraintdef(oid))='f6e32b028cbed223948c570b318062d1')
 OR NOT EXISTS(SELECT FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid WHERE i.indrelid='public.notifications'::regclass
  AND c.relname='hoopcheck_follow_alert_once' AND i.indisvalid AND i.indisready AND i.indisunique
  AND md5(pg_get_indexdef(i.indexrelid))='40201b873b8362412dc0c227bea1f984')
 OR EXISTS(SELECT FROM pg_trigger WHERE (tgrelid='public.notifications'::regclass AND tgname='hoopcheck_follow_alert_immutable')
  OR (tgrelid='public.follow_relationships'::regclass AND tgname='hoopcheck_follow_alert_after_insert'))
 OR EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='hoopcheck_follow_alert_recipient_only')
 THEN RAISE EXCEPTION 'Exact isolated follower prerequisite differs; no changes authorized'; END IF;
END $scope$;

-- Exact canonical identity and defaults from the existing Build 9 follow
-- prerequisite. Keep the existing Auth FK; add the profile FK as an additional
-- restriction. Do not add the held 'account' target or make an existing user
-- into a follower. Empty-only check above forbids touching historical follows.
ALTER TABLE public.follow_relationships
 ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid(),
 ADD COLUMN notify_reviews boolean NOT NULL DEFAULT true,
 ADD COLUMN notify_ratings boolean NOT NULL DEFAULT false,
 ADD COLUMN notify_updates boolean NOT NULL DEFAULT true,
 ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
 ALTER COLUMN follower_id SET NOT NULL,
 ALTER COLUMN target_id SET NOT NULL,
 ALTER COLUMN target_type SET NOT NULL,
 ADD CONSTRAINT follow_relationships_pkey PRIMARY KEY (id),
 ADD CONSTRAINT follow_relationships_follower_id_target_type_target_id_key UNIQUE (follower_id,target_type,target_id),
 ADD CONSTRAINT follow_relationships_isolated_profile_fkey FOREIGN KEY (follower_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
 ADD CONSTRAINT follow_relationships_no_self CHECK (follower_id<>target_id OR target_type NOT IN ('player','fan'));

-- Existing reviewed follower source, excluding its already-present exact
-- pair constraint and index. Only the new follower category is added.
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

DO $readback$ BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_follow_alert_private.config WHERE singleton AND enabled IS FALSE)
 OR (SELECT count(*) FROM hoopcheck_follow_alert_private.config)<>1
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.follow_relationships'::regclass AND relrowsecurity
  AND relowner='postgres'::regrole AND relacl::text='{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}')
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='isolated_conversation_only'
  AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name]
  AND md5(coalesce(qual,'')||coalesce(with_check,''))='fc86d64050e8ec5c2064d84aaea03d1e')
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND enabled IS FALSE)
 OR EXISTS(SELECT FROM public.follow_relationships)
 OR EXISTS(SELECT FROM public.notifications)
 OR EXISTS(SELECT FROM (VALUES
  ('hoopcheck_follow_alert_private.create_follow_alert()','e26a00e346f414c28d934e9c2d8ea2d8',true,'v','{postgres=X/postgres}'),
  ('hoopcheck_follow_alert_private.eligible(uuid,uuid,text)','2024e058b0cf189df0a90180b47e8833',true,'s','{postgres=X/postgres}'),
  ('hoopcheck_follow_alert_private.follow_alert_visible(uuid,uuid)','a9a6118546a4b01557610f200ddc741a',true,'s','{postgres=X/postgres,authenticated=X/postgres}'),
  ('hoopcheck_follow_alert_private.guard_follow_alert_update()','5a0592b1cee541e6158bdd87c6c75a0f',false,'v','{postgres=X/postgres}')
 ) x(fn,digest,definer,volatility,acl) WHERE NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(x.fn)
  AND md5(p.prosrc)=x.digest AND p.proowner='postgres'::regrole AND p.prosecdef=x.definer AND p.provolatile::text=x.volatility
  AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text=x.acl))
 THEN RAISE EXCEPTION 'Exact follower preparation readback differs'; END IF;
END $readback$;
ROLLBACK;
