-- Review-only recipient-specific in-app Check alerts, no push. Default dark;
-- no backfill. This transaction rolls back. Reconcile with DM2 #1786 allowlists
-- and D5/V9 exact retention before any install/activation.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 IF to_regnamespace('hoopfeed_check_alert_private') IS NOT NULL
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.can_use_unified_hoopfeed()')) IS DISTINCT FROM '3e79ff2a7d973f29e9100135a4216aee'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)')) IS DISTINCT FROM '7d34263290816772c2bb32a89aedd139'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_author(uuid)')) IS DISTINCT FROM '92f7b69a06a0342dc8d023e84f37e399'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.member_ok(uuid)')) IS DISTINCT FROM 'ee511a0b29c4a1f678aa56677bff4b78'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.blocked(uuid,uuid)')) IS DISTINCT FROM '2050d01d2cabebef904e0aa850b5c2dd'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.active_caller_session()')) IS DISTINCT FROM '1361ba8ef698c8941d96aafaa067a4e0'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_security.mfa_satisfied()')) IS DISTINCT FROM 'a33b1ec1ad58e5d6539e8ba490b1392e'
 OR NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname='notifications_notification_type_check' AND pg_get_constraintdef(oid)='CHECK (((notification_type = ANY (ARRAY[''review''::text, ''rating''::text, ''update''::text, ''game_reminder''::text, ''group_request''::text, ''group_approved''::text, ''group_report''::text])) OR (notification_type = ''chat_message''::text) OR (notification_type = ''trust_score''::text) OR (notification_type = ANY (ARRAY[''group_invitation''::text, ''group_channel_message''::text])) OR (notification_type = ''private_group_message''::text) OR (notification_type = ''new_follower''::text)))')
 OR NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname='notifications_target_type_check' AND pg_get_constraintdef(oid)='CHECK (((target_type = ANY (ARRAY[''team''::text, ''coach''::text, ''league''::text, ''game''::text])) OR (target_type = ''conversation''::text) OR (target_type = ANY (ARRAY[''group_invite''::text, ''group_discussion''::text])) OR (target_type = ''private_group_event''::text) OR (target_type = ''follow_event''::text)))')
 THEN RAISE EXCEPTION 'Exact current alert policy parity required'; END IF;
END
$guard$;
CREATE SCHEMA hoopfeed_check_alert_private;
REVOKE ALL ON SCHEMA hoopfeed_check_alert_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopfeed_check_alert_private.config(singleton boolean PRIMARY KEY CHECK(singleton), enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoopfeed_check_alert_private.config VALUES(true,false);
CREATE TABLE hoopfeed_check_alert_private.consent(
 owner_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 granted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE hoopfeed_check_alert_private.source(
 check_id uuid PRIMARY KEY REFERENCES public.feed_post_checks(id) ON DELETE CASCADE,
 post_id uuid NOT NULL REFERENCES public.feed_posts(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE REFERENCES hoopfeed_check_alert_private.consent(owner_id) ON DELETE CASCADE,
 notice_id uuid NOT NULL UNIQUE REFERENCES public.notifications(id) ON DELETE CASCADE,
 CHECK(actor_id<>recipient_id)
);
CREATE INDEX check_alert_source_post ON hoopfeed_check_alert_private.source(post_id);
CREATE INDEX check_alert_source_recipient ON hoopfeed_check_alert_private.source(recipient_id);
CREATE INDEX check_alert_source_actor ON hoopfeed_check_alert_private.source(actor_id);
ALTER TABLE hoopfeed_check_alert_private.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopfeed_check_alert_private.consent ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopfeed_check_alert_private.source ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopfeed_check_alert_private FROM PUBLIC,anon,authenticated,service_role;
-- New allowlist addition only; retain every existing category.
ALTER TABLE public.notifications DROP CONSTRAINT notifications_notification_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_notification_type_check CHECK(notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report','chat_message','trust_score','group_invitation','group_channel_message','private_group_message','new_follower','feed_post_check'));
ALTER TABLE public.notifications DROP CONSTRAINT notifications_target_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_target_type_check CHECK(target_type IN ('team','coach','league','game','conversation','group_invite','group_discussion','private_group_event','follow_event','feed_post'));
ALTER TABLE public.notifications ADD CONSTRAINT hoopfeed_check_alert_pair CHECK((target_type='feed_post')=(notification_type='feed_post_check') AND (target_type<>'feed_post' OR (title='New HoopFeed Check' AND body='Open HoopFeed to view your activity.')));
-- Narrow non-staff subject-specific membership predicate, with the same
-- authoritative ranked membership view as live Feed. Neither caller substitution
-- nor private profile exposure. A staff override is intentionally ineligible.
CREATE FUNCTION hoopfeed_check_alert_private.subject_member(p_subject uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT hoop_dm_private.member_ok(p_subject)
 AND EXISTS(SELECT FROM public.profiles p JOIN public.membership_authorizations s ON s.user_id=p.id
 WHERE p.id=p_subject AND p.account_type IN ('player','fan','coach','scout','agent','club_admin','manager')
 AND s.plan IN ('pro','premium') AND s.status IN ('active','trialing')
 AND coalesce(s.access_status,'active') IN ('active','trialing','pro','premium')
 AND (s.current_period_end IS NULL OR s.current_period_end>now()));
$f$;
-- Explicit arbitrary-subject policy restricted to intact, approved ordinary
-- discussion posts. No stories, Reel or reshare transport, no staff bypass.
CREATE FUNCTION hoopfeed_check_alert_private.subject_post(p_subject uuid,p_post uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT hoopfeed_check_alert_private.subject_member(p_subject) AND EXISTS(
 SELECT FROM public.feed_posts p JOIN public.profiles a ON a.id=p.author_id
 WHERE p.id=p_post AND p.status='approved' AND p.post_kind='discussion'
 AND p.shared_post_id IS NULL AND p.video_url IS NULL
 AND (p.expires_at IS NULL OR p.expires_at>now())
 AND NOT hoop_dm_private.blocked(p_subject,p.author_id)
 AND (p_subject=p.author_id OR (p.community_visible IS TRUE AND a.profile_visibility='public')
 OR EXISTS(SELECT FROM public.follow_relationships f WHERE f.follower_id=p_subject AND f.target_id=p.author_id AND f.target_type IN ('player','fan') AND f.target_type=a.account_type)));
$f$;
CREATE FUNCTION hoopfeed_check_alert_private.recipient_consent(p_recipient uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopfeed_check_alert_private.consent c WHERE c.owner_id=p_recipient)
 AND EXISTS(SELECT FROM public.user_preferences u WHERE u.user_id=p_recipient AND u.notifications_enabled IS TRUE)
 AND EXISTS(SELECT FROM public.profiles p WHERE p.id=p_recipient AND p.notification_preferences->'hoopfeed_activity'='true'::jsonb);
$f$;
CREATE FUNCTION hoopfeed_check_alert_private.eligible(p_check uuid,p_post uuid,p_actor uuid,p_recipient uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled)
 AND p_actor<>p_recipient
 AND EXISTS(SELECT FROM public.feed_post_checks c JOIN public.feed_posts p ON p.id=c.post_id WHERE c.id=p_check AND c.post_id=p_post AND c.user_id=p_actor AND p.author_id=p_recipient)
 AND hoopfeed_check_alert_private.subject_post(p_actor,p_post)
 AND hoopfeed_check_alert_private.subject_post(p_recipient,p_post)
 AND hoopfeed_check_alert_private.recipient_consent(p_recipient);
$f$;
-- Consent is not inferred from historical default true profile JSON. Only a real
-- signed owner can grant/revoke. The gate must be enabled before grant, but
-- revocation remains possible when disabled. Profile/master switches still veto.
CREATE FUNCTION public.hoopfeed_check_alert_consent(p_enabled boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE owner uuid:=auth.uid();
BEGIN
 IF owner IS NULL OR p_enabled IS NULL OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 THEN RAISE EXCEPTION 'Active owner session required' USING ERRCODE='42501'; END IF;
 IF NOT p_enabled THEN
  DELETE FROM hoopfeed_check_alert_private.source WHERE recipient_id=owner;
  DELETE FROM hoopfeed_check_alert_private.consent WHERE owner_id=owner;
  RETURN false;
 END IF;
 IF NOT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled)
 OR NOT hoopfeed_check_alert_private.subject_member(owner)
 OR NOT EXISTS(SELECT FROM public.user_preferences WHERE user_id=owner AND notifications_enabled IS TRUE)
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=owner AND notification_preferences->'hoopfeed_activity'='true'::jsonb)
 THEN RETURN false; END IF;
 INSERT INTO hoopfeed_check_alert_private.consent(owner_id) VALUES(owner) ON CONFLICT DO NOTHING;
 RETURN true;
END $f$;
CREATE FUNCTION public.hoopfeed_check_alert_status()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(auth.uid() IS NOT NULL AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled)
 AND hoopfeed_check_alert_private.recipient_consent(auth.uid()),false);
$f$;
-- Only a same-owner signed receipt is visible, and only while the original exact
-- source remains eligible. Intersect the existing signed RLS helper on read.
CREATE FUNCTION public.hoopfeed_check_alert_visible(p_recipient uuid,p_post uuid,p_notice uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(p_recipient=auth.uid() AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND public.can_use_unified_hoopfeed()
 AND EXISTS(SELECT FROM hoopfeed_check_alert_private.source s JOIN public.feed_posts p ON p.id=s.post_id
 WHERE s.notice_id=p_notice AND s.post_id=p_post AND s.recipient_id=p_recipient
 AND private.hoopfeed_can_read_post_author(p.author_id,p.community_visible)
 AND hoopfeed_check_alert_private.eligible(s.check_id,s.post_id,s.actor_id,s.recipient_id)),false);
$f$;
REVOKE ALL ON FUNCTION public.hoopfeed_check_alert_visible(uuid,uuid,uuid),public.hoopfeed_check_alert_status(),public.hoopfeed_check_alert_consent(boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_check_alert_visible(uuid,uuid,uuid),public.hoopfeed_check_alert_status(),public.hoopfeed_check_alert_consent(boolean) TO authenticated;
CREATE POLICY hoopfeed_check_alert_recipient ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated
 USING(target_type<>'feed_post' OR public.hoopfeed_check_alert_visible(user_id,target_id,id))
 WITH CHECK(target_type<>'feed_post' OR public.hoopfeed_check_alert_visible(user_id,target_id,id));
CREATE FUNCTION hoopfeed_check_alert_private.guard_notice_update()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF (OLD.target_type='feed_post' OR NEW.target_type='feed_post') AND (to_jsonb(OLD)-'read_at') IS DISTINCT FROM (to_jsonb(NEW)-'read_at') THEN
 RAISE EXCEPTION 'Check notice is immutable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER guard_check_notice_update BEFORE UPDATE ON public.notifications FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.guard_notice_update();
-- Exact independently generated notice ID and private source mapping; do not
-- expose source Check UUID, actor ID, name, or content to recipient.
CREATE FUNCTION hoopfeed_check_alert_private.enqueue()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE recipient uuid; notice uuid;
BEGIN
 IF TG_RELID<>'public.feed_post_checks'::regclass OR TG_OP<>'INSERT'
 OR NOT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled)
 OR auth.uid() IS DISTINCT FROM NEW.user_id OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 OR NOT EXISTS(SELECT FROM public.feed_post_checks c WHERE c.id=NEW.id AND to_jsonb(c)=to_jsonb(NEW))
 THEN RETURN NEW; END IF;
 SELECT p.author_id INTO recipient FROM public.feed_posts p WHERE p.id=NEW.post_id;
 -- Serialize opt-out and grant with enqueue. A concurrent consent deletion
 -- either wins before this row lock or cascades the exact derivative.
 PERFORM 1 FROM hoopfeed_check_alert_private.consent WHERE owner_id=recipient FOR KEY SHARE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF recipient IS NULL OR NOT hoopfeed_check_alert_private.eligible(NEW.id,NEW.post_id,NEW.user_id,recipient)
 OR NOT public.can_use_unified_hoopfeed()
 OR NOT EXISTS(SELECT FROM public.feed_posts p WHERE p.id=NEW.post_id AND private.hoopfeed_can_read_post_author(p.author_id,p.community_visible))
 OR EXISTS(SELECT FROM hoopfeed_check_alert_private.source WHERE check_id=NEW.id)
 THEN RETURN NEW; END IF;
 notice:=gen_random_uuid();
 INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body)
 VALUES(notice,recipient,'feed_post',NEW.post_id,'feed_post_check','New HoopFeed Check','Open HoopFeed to view your activity.');
 INSERT INTO hoopfeed_check_alert_private.source VALUES(NEW.id,NEW.post_id,NEW.user_id,recipient,notice);
 RETURN NEW;
END $f$;
CREATE CONSTRAINT TRIGGER enqueue_hoopfeed_check_alert AFTER INSERT ON public.feed_post_checks DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.enqueue();
-- All source FK cascades (post, actor, recipient, Check or notice) retire only
-- the exact derived notification; mismatched identity aborts rather than erases
-- an unrelated notice. Source-side update/withdrawal retires without reissue.
CREATE FUNCTION hoopfeed_check_alert_private.retire_exact()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF EXISTS(SELECT FROM public.notifications n WHERE n.id=OLD.notice_id AND (n.user_id,n.target_id,n.target_type,n.notification_type) IS DISTINCT FROM (OLD.recipient_id,OLD.post_id,'feed_post'::text,'feed_post_check'::text))
 THEN RAISE EXCEPTION 'Check source and notice mismatch' USING ERRCODE='55000'; END IF;
 DELETE FROM public.notifications n WHERE n.id=OLD.notice_id AND n.user_id=OLD.recipient_id AND n.target_id=OLD.post_id AND n.target_type='feed_post' AND n.notification_type='feed_post_check';
 RETURN OLD;
END $f$;
CREATE TRIGGER retire_check_notice AFTER DELETE ON hoopfeed_check_alert_private.source FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.retire_exact();
CREATE FUNCTION hoopfeed_check_alert_private.retire_source_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF TG_RELID='public.feed_post_checks'::regclass THEN
  IF to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW) THEN DELETE FROM hoopfeed_check_alert_private.source WHERE check_id=OLD.id; END IF;
 ELSIF TG_RELID='public.feed_posts'::regclass THEN
  IF (OLD.author_id,OLD.status,OLD.post_kind,OLD.shared_post_id,OLD.video_url,OLD.expires_at,OLD.community_visible)
  IS DISTINCT FROM (NEW.author_id,NEW.status,NEW.post_kind,NEW.shared_post_id,NEW.video_url,NEW.expires_at,NEW.community_visible)
  THEN DELETE FROM hoopfeed_check_alert_private.source WHERE post_id=OLD.id; END IF;
 ELSE RAISE EXCEPTION 'Wrong Check retirement source'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER retire_check_source_update BEFORE UPDATE ON public.feed_post_checks FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.retire_source_update();
CREATE TRIGGER retire_check_post_update BEFORE UPDATE ON public.feed_posts FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.retire_source_update();
-- A user's existing master/category opt-out retires consent and exact old
-- derived rows. Re-enabling the legacy setting alone never grants fresh consent.
CREATE FUNCTION hoopfeed_check_alert_private.retire_consent_on_optout()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF TG_RELID='public.profiles'::regclass THEN
  IF NEW.notification_preferences->'hoopfeed_activity' IS DISTINCT FROM 'true'::jsonb
  THEN DELETE FROM hoopfeed_check_alert_private.consent WHERE owner_id=NEW.id; END IF;
 ELSIF TG_RELID='public.user_preferences'::regclass THEN
  IF TG_OP='DELETE' THEN DELETE FROM hoopfeed_check_alert_private.consent WHERE owner_id=OLD.user_id; RETURN OLD;
  ELSIF NEW.notifications_enabled IS NOT TRUE THEN DELETE FROM hoopfeed_check_alert_private.consent WHERE owner_id=NEW.user_id; END IF;
 ELSE RAISE EXCEPTION 'Wrong Check opt-out source'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER retire_check_category_optout AFTER UPDATE OF notification_preferences ON public.profiles
 FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.retire_consent_on_optout();
CREATE TRIGGER retire_check_master_optout AFTER UPDATE OF notifications_enabled OR DELETE ON public.user_preferences
 FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.retire_consent_on_optout();
-- A new block permanently retires this exact derivative pair, regardless
-- of direction. Unblock alone cannot recreate an old alert.
CREATE FUNCTION hoopfeed_check_alert_private.retire_blocked_pair()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 DELETE FROM hoopfeed_check_alert_private.source
 WHERE (actor_id=NEW.blocker_id AND recipient_id=NEW.blocked_id)
    OR (recipient_id=NEW.blocker_id AND actor_id=NEW.blocked_id);
 RETURN NEW;
END $f$;
CREATE TRIGGER retire_check_blocked_pair AFTER INSERT OR UPDATE ON public.user_blocks
 FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.retire_blocked_pair();
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopfeed_check_alert_private FROM PUBLIC,anon,authenticated,service_role;
ROLLBACK;
