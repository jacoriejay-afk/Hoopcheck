-- REVIEW ONLY. Ordinary original discussion text comment and reply in-app
-- alerts. Requires exact #1803 Check subject policy + #1804 signed receipt
-- publication. No OS push, no legacy service-insert alerts, no consent reuse.
-- Ends ROLLBACK. Reconcile exact #1786 combined allowlists, D5/V9 and signed
-- concurrency before any installation/enable. Each category defaults dark.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 IF to_regnamespace('hoopfeed_comment_alert_private') IS NOT NULL
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopfeed_check_alert_private.subject_member(uuid)')) IS DISTINCT FROM '1a12d10abd8a6bb2868ab4b6d674ffa5'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopfeed_check_alert_private.subject_post(uuid,uuid)')) IS DISTINCT FROM '3e1998802ae632c21be862865b6b5fb0'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopfeed_check_alert_private.guard_notice_update()')) IS DISTINCT FROM '2801b42442078d329b6e62f588b402f6'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopfeed_text_receipt_private.target(uuid,uuid)')) IS DISTINCT FROM 'bac050f69f2280fff711dae236471216'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.hoopfeed_publish_text_comment_receipt(uuid,text)')) IS DISTINCT FROM 'f23cd888b6b3bd9b0b51fac5e1a3fd90'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.hoopfeed_record_text_comment_clean(uuid,uuid,text,text)')) IS DISTINCT FROM '2ed5070f8be37e5cee8181705db59c06'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.pair_lock(uuid,uuid)')) IS DISTINCT FROM 'bf68707b0e8e961e48bc8f186a3e65b9'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.active_caller_session()')) IS DISTINCT FROM '1361ba8ef698c8941d96aafaa067a4e0'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_security.mfa_satisfied()')) IS DISTINCT FROM 'a33b1ec1ad58e5d6539e8ba490b1392e'
 OR (SELECT md5(pg_get_constraintdef(oid)) FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname='notifications_notification_type_check') IS DISTINCT FROM 'ddf8849be71cc0961c98bcbbee0089d1'
 OR (SELECT md5(pg_get_constraintdef(oid)) FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname='notifications_target_type_check') IS DISTINCT FROM 'ba7d43310ad684c0f0eae3d4346550b5'
 OR (SELECT md5(pg_get_constraintdef(oid)) FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname='hoopfeed_check_alert_pair') IS DISTINCT FROM '3ec2c62df2d37084235f1a2db9c3a473'
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='hoopfeed_check_alert_recipient' AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name]
 AND qual='((target_type <> ''feed_post''::text) OR hoopfeed_check_alert_visible(user_id, target_id, id))' AND with_check=qual)
 THEN RAISE EXCEPTION 'Exact Check and signed text receipt prerequisite required'; END IF;
END $guard$;
CREATE SCHEMA hoopfeed_comment_alert_private;
REVOKE ALL ON SCHEMA hoopfeed_comment_alert_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopfeed_comment_alert_private.config(singleton boolean PRIMARY KEY CHECK(singleton),comment_enabled boolean NOT NULL DEFAULT false,reply_enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoopfeed_comment_alert_private.config VALUES(true,false,false);
CREATE TABLE hoopfeed_comment_alert_private.consent(
 owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('comment','reply')),
 granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(owner_id,kind)
);
CREATE TABLE hoopfeed_comment_alert_private.source(
 comment_id uuid PRIMARY KEY REFERENCES public.feed_post_comments(id) ON DELETE CASCADE,
 post_id uuid NOT NULL REFERENCES public.feed_posts(id) ON DELETE CASCADE,
 parent_id uuid REFERENCES public.feed_post_comments(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('comment','reply')),
 -- Claim expires on its own TTL. Retain only private random proof identity and
 -- exact source text hash for the derived notice, not raw text/provider data.
 receipt_id uuid NOT NULL UNIQUE,
 text_sha text NOT NULL CHECK(text_sha ~ '^[a-f0-9]{64}$'),
 comment_created_at timestamptz NOT NULL,
 notice_id uuid NOT NULL UNIQUE REFERENCES public.notifications(id) ON DELETE CASCADE,
 FOREIGN KEY(recipient_id,kind) REFERENCES hoopfeed_comment_alert_private.consent(owner_id,kind) ON DELETE CASCADE,
 CHECK(actor_id<>recipient_id),
 CHECK((kind='comment')=(parent_id IS NULL))
);
CREATE INDEX comment_alert_source_post ON hoopfeed_comment_alert_private.source(post_id);
CREATE INDEX comment_alert_source_parent ON hoopfeed_comment_alert_private.source(parent_id);
CREATE INDEX comment_alert_source_actor ON hoopfeed_comment_alert_private.source(actor_id);
CREATE INDEX comment_alert_source_recipient ON hoopfeed_comment_alert_private.source(recipient_id,kind);
ALTER TABLE hoopfeed_comment_alert_private.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopfeed_comment_alert_private.consent ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopfeed_comment_alert_private.source ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopfeed_comment_alert_private FROM PUBLIC,anon,authenticated,service_role;
-- Compose the exact existing Check boundary, not weaken it. Other notification
-- types remain precisely as before; only two additive kinds on feed_post target.
ALTER TABLE public.notifications DROP CONSTRAINT notifications_notification_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_notification_type_check CHECK(notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report','chat_message','trust_score','group_invitation','group_channel_message','private_group_message','new_follower','feed_post_check','feed_post_comment','feed_post_reply'));
ALTER TABLE public.notifications DROP CONSTRAINT hoopfeed_check_alert_pair;
ALTER TABLE public.notifications ADD CONSTRAINT hoopfeed_check_alert_pair CHECK(
 (target_type='feed_post')=(notification_type IN ('feed_post_check','feed_post_comment','feed_post_reply'))
 AND (target_type<>'feed_post' OR (title=CASE notification_type WHEN 'feed_post_check' THEN 'New HoopFeed Check' WHEN 'feed_post_comment' THEN 'New HoopFeed comment' ELSE 'New HoopFeed reply' END AND body='Open HoopFeed to view your activity.')));
ALTER POLICY hoopfeed_check_alert_recipient ON public.notifications TO authenticated
 USING(notification_type<>'feed_post_check' OR public.hoopfeed_check_alert_visible(user_id,target_id,id))
 WITH CHECK(notification_type<>'feed_post_check' OR public.hoopfeed_check_alert_visible(user_id,target_id,id));
CREATE FUNCTION hoopfeed_comment_alert_private.category_enabled(p_kind text)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT coalesce((SELECT CASE p_kind WHEN 'comment' THEN comment_enabled WHEN 'reply' THEN reply_enabled ELSE false END FROM hoopfeed_comment_alert_private.config WHERE singleton),false);
$f$;
CREATE FUNCTION hoopfeed_comment_alert_private.consented(p_owner uuid,p_kind text)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT hoopfeed_comment_alert_private.category_enabled(p_kind)
 AND EXISTS(SELECT FROM hoopfeed_comment_alert_private.consent q WHERE q.owner_id=p_owner AND q.kind=p_kind)
 AND EXISTS(SELECT FROM public.user_preferences u WHERE u.user_id=p_owner AND u.notifications_enabled IS TRUE)
 AND EXISTS(SELECT FROM public.profiles p WHERE p.id=p_owner AND p.notification_preferences->'hoopfeed_activity'='true'::jsonb);
$f$;
-- Exact arbitrary-subject current visibility. Parent author alone receives a
-- reply; original post author alone receives a top-level comment. No duplicate
-- second recipient, no fake JWT, no identity in notice payload.
CREATE FUNCTION hoopfeed_comment_alert_private.eligible(p_comment uuid,p_post uuid,p_parent uuid,p_actor uuid,p_recipient uuid,p_kind text,p_text_sha text,p_created_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT p_actor<>p_recipient AND hoopfeed_comment_alert_private.consented(p_recipient,p_kind)
 AND hoopfeed_check_alert_private.subject_post(p_actor,p_post)
 AND hoopfeed_check_alert_private.subject_post(p_recipient,p_post)
 AND NOT hoop_dm_private.blocked(p_actor,p_recipient)
 AND EXISTS(SELECT FROM public.feed_post_comments c JOIN public.feed_posts p ON p.id=c.post_id
 WHERE c.id=p_comment AND c.post_id=p_post AND c.author_id=p_actor AND c.parent_id IS NOT DISTINCT FROM p_parent
 AND c.created_at=p_created_at AND encode(sha256(convert_to(c.body,'UTF8')),'hex')=p_text_sha
 AND ((p_kind='comment' AND p_parent IS NULL AND p.author_id=p_recipient)
 OR (p_kind='reply' AND p_parent IS NOT NULL AND EXISTS(SELECT FROM public.feed_post_comments parent WHERE parent.id=p_parent AND parent.post_id=p_post AND parent.author_id=p_recipient))));
$f$;
-- Separate current-owner category opt-in; neither old default true JSON nor
-- Check consent nor accepted DM push consent authorizes either category.
CREATE FUNCTION public.hoopfeed_comment_alert_consent(p_kind text,p_enabled boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE owner uuid:=auth.uid();
BEGIN
 IF owner IS NULL OR p_kind IS NULL OR p_kind NOT IN ('comment','reply') OR p_enabled IS NULL
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 THEN RAISE EXCEPTION 'Current owner and exact category required' USING ERRCODE='42501'; END IF;
 IF NOT p_enabled THEN DELETE FROM hoopfeed_comment_alert_private.consent WHERE owner_id=owner AND kind=p_kind; RETURN false; END IF;
 IF NOT hoopfeed_comment_alert_private.category_enabled(p_kind) OR NOT hoopfeed_check_alert_private.subject_member(owner)
 OR NOT EXISTS(SELECT FROM public.user_preferences WHERE user_id=owner AND notifications_enabled IS TRUE)
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=owner AND notification_preferences->'hoopfeed_activity'='true'::jsonb)
 THEN RETURN false; END IF;
 INSERT INTO hoopfeed_comment_alert_private.consent(owner_id,kind) VALUES(owner,p_kind) ON CONFLICT DO NOTHING;
 RETURN true;
END $f$;
CREATE FUNCTION public.hoopfeed_comment_alert_status(p_kind text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(auth.uid() IS NOT NULL AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND hoopfeed_comment_alert_private.consented(auth.uid(),p_kind),false);
$f$;
CREATE FUNCTION public.hoopfeed_comment_alert_visible(p_recipient uuid,p_post uuid,p_notice uuid,p_type text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(p_recipient=auth.uid() AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND public.can_use_unified_hoopfeed()
 AND EXISTS(SELECT FROM hoopfeed_comment_alert_private.source s JOIN public.feed_posts p ON p.id=s.post_id
 WHERE s.notice_id=p_notice AND s.post_id=p_post AND s.recipient_id=p_recipient
 AND p_type=CASE s.kind WHEN 'comment' THEN 'feed_post_comment' ELSE 'feed_post_reply' END
 AND private.hoopfeed_can_read_post_author(p.author_id,p.community_visible)
 AND private.post16_account_interaction_allowed(s.actor_id)
 AND hoopfeed_comment_alert_private.eligible(s.comment_id,s.post_id,s.parent_id,s.actor_id,s.recipient_id,s.kind,s.text_sha,s.comment_created_at)),false);
$f$;
REVOKE ALL ON FUNCTION public.hoopfeed_comment_alert_visible(uuid,uuid,uuid,text),public.hoopfeed_comment_alert_status(text),public.hoopfeed_comment_alert_consent(text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_alert_visible(uuid,uuid,uuid,text),public.hoopfeed_comment_alert_status(text),public.hoopfeed_comment_alert_consent(text,boolean) TO authenticated;
CREATE POLICY hoopfeed_comment_alert_recipient ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated
 USING(notification_type NOT IN ('feed_post_comment','feed_post_reply') OR public.hoopfeed_comment_alert_visible(user_id,target_id,id,notification_type))
 WITH CHECK(notification_type NOT IN ('feed_post_comment','feed_post_reply') OR public.hoopfeed_comment_alert_visible(user_id,target_id,id,notification_type));
-- Deferred so signed publication's same transaction has already consumed its
-- exact actor/session/provider-clean receipt. Never create a notice merely from
-- a service-role direct insert, an unconsumed or foreign/detached receipt, or
-- from client-created notification payload.
CREATE FUNCTION hoopfeed_comment_alert_private.enqueue()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE q hoopfeed_text_receipt_private.claim; v_recipient uuid; v_kind text; notice uuid; v_sha text;
BEGIN
 IF TG_RELID<>'public.feed_post_comments'::regclass OR TG_OP<>'INSERT'
 OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' OR auth.uid() IS DISTINCT FROM NEW.author_id
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 OR NOT EXISTS(SELECT FROM public.feed_post_comments c WHERE c.id=NEW.id AND to_jsonb(c)=to_jsonb(NEW))
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled)
 THEN RETURN NEW; END IF;
 v_kind:=CASE WHEN NEW.parent_id IS NULL THEN 'comment' ELSE 'reply' END;
 IF NOT hoopfeed_comment_alert_private.category_enabled(v_kind) THEN RETURN NEW; END IF;
 v_sha:=encode(sha256(convert_to(NEW.body,'UTF8')),'hex');
 SELECT * INTO q FROM hoopfeed_text_receipt_private.claim w WHERE w.comment_id=NEW.id AND w.owner_id=NEW.author_id AND w.post_id=NEW.post_id
 AND w.parent_id IS NOT DISTINCT FROM NEW.parent_id AND w.session_id::text=auth.jwt()->>'session_id'
 AND w.text_sha=v_sha AND w.provider_sha IS NOT NULL AND w.clean_at IS NOT NULL AND w.consumed_at IS NOT NULL
 AND w.expires_at>clock_timestamp() FOR KEY SHARE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF NEW.parent_id IS NULL THEN
  SELECT p.author_id INTO v_recipient FROM public.feed_posts p WHERE p.id=NEW.post_id;
 ELSE
  SELECT c.author_id INTO v_recipient FROM public.feed_post_comments c WHERE c.id=NEW.parent_id AND c.post_id=NEW.post_id;
 END IF;
 IF v_recipient IS NULL OR v_recipient=NEW.author_id THEN RETURN NEW; END IF;
 -- Existing signed publish has already acquired the shared bilateral pair
 -- lock. Retain it through this deferred producer and opt-out serialization.
 PERFORM hoop_dm_private.pair_lock(NEW.author_id,v_recipient);
 PERFORM 1 FROM hoopfeed_comment_alert_private.consent x WHERE x.owner_id=v_recipient AND x.kind=v_kind FOR KEY SHARE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF NOT hoopfeed_comment_alert_private.eligible(NEW.id,NEW.post_id,NEW.parent_id,NEW.author_id,v_recipient,v_kind,v_sha,NEW.created_at)
 OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.source s WHERE s.comment_id=NEW.id)
 THEN RETURN NEW; END IF;
 notice:=gen_random_uuid();
 INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body)
 VALUES(notice,v_recipient,'feed_post',NEW.post_id,CASE v_kind WHEN 'comment' THEN 'feed_post_comment' ELSE 'feed_post_reply' END,
 CASE v_kind WHEN 'comment' THEN 'New HoopFeed comment' ELSE 'New HoopFeed reply' END,'Open HoopFeed to view your activity.');
 INSERT INTO hoopfeed_comment_alert_private.source VALUES(NEW.id,NEW.post_id,NEW.parent_id,NEW.author_id,v_recipient,v_kind,q.id,v_sha,NEW.created_at,notice);
 RETURN NEW;
END $f$;
CREATE CONSTRAINT TRIGGER enqueue_hoopfeed_comment_alert AFTER INSERT ON public.feed_post_comments DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.enqueue();
-- Check candidate's immutable feed_post update trigger applies to all three
-- notice kinds. This separate exact retirement never touches Check/chat/other.
CREATE FUNCTION hoopfeed_comment_alert_private.retire_exact()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE kind text:=CASE OLD.kind WHEN 'comment' THEN 'feed_post_comment' ELSE 'feed_post_reply' END;
BEGIN
 IF EXISTS(SELECT FROM public.notifications n WHERE n.id=OLD.notice_id AND (n.user_id,n.target_id,n.target_type,n.notification_type) IS DISTINCT FROM (OLD.recipient_id,OLD.post_id,'feed_post'::text,kind))
 THEN RAISE EXCEPTION 'Exact comment notice identity mismatch' USING ERRCODE='55000'; END IF;
 DELETE FROM public.notifications n WHERE n.id=OLD.notice_id AND n.user_id=OLD.recipient_id AND n.target_id=OLD.post_id AND n.target_type='feed_post' AND n.notification_type=kind;
 RETURN OLD;
END $f$;
CREATE TRIGGER retire_comment_alert_notice AFTER DELETE ON hoopfeed_comment_alert_private.source FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_exact();
CREATE FUNCTION hoopfeed_comment_alert_private.retire_source_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF TG_RELID='public.feed_post_comments'::regclass THEN
  IF to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW) THEN
   DELETE FROM hoopfeed_comment_alert_private.source WHERE comment_id=OLD.id OR parent_id=OLD.id;
  END IF;
 ELSIF TG_RELID='public.feed_posts'::regclass THEN
  IF (OLD.author_id,OLD.status,OLD.post_kind,OLD.shared_post_id,OLD.video_url,OLD.expires_at,OLD.community_visible)
   IS DISTINCT FROM (NEW.author_id,NEW.status,NEW.post_kind,NEW.shared_post_id,NEW.video_url,NEW.expires_at,NEW.community_visible)
  THEN DELETE FROM hoopfeed_comment_alert_private.source WHERE post_id=OLD.id; END IF;
 ELSE RAISE EXCEPTION 'Wrong comment alert retirement source'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER retire_comment_alert_source_update BEFORE UPDATE ON public.feed_post_comments FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_source_update();
CREATE TRIGGER retire_comment_alert_post_update BEFORE UPDATE ON public.feed_posts FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_source_update();
CREATE FUNCTION hoopfeed_comment_alert_private.retire_consent_on_optout()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF TG_RELID='public.profiles'::regclass THEN
  IF NEW.notification_preferences->'hoopfeed_activity' IS DISTINCT FROM 'true'::jsonb THEN DELETE FROM hoopfeed_comment_alert_private.consent WHERE owner_id=NEW.id; END IF;
 ELSIF TG_RELID='public.user_preferences'::regclass THEN
  IF TG_OP='DELETE' THEN DELETE FROM hoopfeed_comment_alert_private.consent WHERE owner_id=OLD.user_id; RETURN OLD;
  ELSIF NEW.notifications_enabled IS NOT TRUE THEN DELETE FROM hoopfeed_comment_alert_private.consent WHERE owner_id=NEW.user_id; END IF;
 ELSE RAISE EXCEPTION 'Wrong comment alert opt-out source'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER retire_comment_alert_category_optout AFTER UPDATE OF notification_preferences ON public.profiles FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_consent_on_optout();
CREATE TRIGGER retire_comment_alert_master_optout AFTER UPDATE OF notifications_enabled OR DELETE ON public.user_preferences FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_consent_on_optout();
CREATE FUNCTION hoopfeed_comment_alert_private.retire_block_pair()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE first_id uuid; second_id uuid;
BEGIN
 IF TG_OP='DELETE' THEN first_id:=OLD.blocker_id; second_id:=OLD.blocked_id;
 ELSE first_id:=NEW.blocker_id; second_id:=NEW.blocked_id; END IF;
 PERFORM hoop_dm_private.pair_lock(first_id,second_id);
 DELETE FROM hoopfeed_comment_alert_private.source WHERE (actor_id=first_id AND recipient_id=second_id) OR (recipient_id=first_id AND actor_id=second_id);
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER retire_comment_alert_block_pair AFTER INSERT OR DELETE ON public.user_blocks FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_block_pair();
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopfeed_comment_alert_private FROM PUBLIC,anon,authenticated,service_role;
ROLLBACK;
