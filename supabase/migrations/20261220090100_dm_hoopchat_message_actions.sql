-- HoopChat perfection: message actions — checks, per-member hide, message
-- reports, and the history upgrade that surfaces them (backend).
-- Source: HoopChat Perfection Script 2026-12-20, sections 1 / 4 / 6.
-- Install order: AFTER 20261220090000_dm_hoopchat_requests_privacy.sql (which
-- must itself follow the three DM-1 migrations). The history replacement
-- lives here, not in the requests/privacy migration, because its check
-- columns depend on hoop_dm_private.message_checks created below.
-- Switch posture unchanged: hoop_dm_private.config.enabled is NOT modified.
-- Production application is a separate future owner step.
BEGIN;

-- 1. Check / hide tables -----------------------------------------------------
CREATE TABLE hoop_dm_private.message_checks (
  message_id uuid NOT NULL REFERENCES hoop_dm_private.messages(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (message_id, member_id)
);
ALTER TABLE hoop_dm_private.message_checks ENABLE ROW LEVEL SECURITY;
CREATE TABLE hoop_dm_private.message_hidden (
  message_id uuid NOT NULL REFERENCES hoop_dm_private.messages(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  PRIMARY KEY (message_id, member_id)
);
ALTER TABLE hoop_dm_private.message_hidden ENABLE ROW LEVEL SECURITY;

-- 2. hoop_dm_history: reply threading, checks, per-member hide ---------------
DROP FUNCTION public.hoop_dm_history(uuid,integer,timestamptz,uuid,timestamptz,uuid);
CREATE FUNCTION public.hoop_dm_history(p_conversation_id uuid,p_limit integer DEFAULT 50,p_before_at timestamptz DEFAULT null,p_before_id uuid DEFAULT null,p_after_at timestamptz DEFAULT null,p_after_id uuid DEFAULT null)
RETURNS TABLE(id uuid,conversation_id uuid,sender_id uuid,body text,created_at timestamptz,
 reply_to_id uuid, check_count bigint, checked_by_me boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor();
BEGIN
 PERFORM hoop_dm_private.peer(p_conversation_id,a);
 IF (p_before_at IS NULL) <> (p_before_id IS NULL) OR (p_after_at IS NULL) <> (p_after_id IS NULL)
 OR (p_before_at IS NOT NULL AND p_after_at IS NOT NULL) THEN RAISE EXCEPTION 'Invalid cursor' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT m.id,m.conversation_id,m.sender_id,m.body,m.created_at,m.reply_to_id,
  (SELECT count(*) FROM hoop_dm_private.message_checks mc WHERE mc.message_id=m.id),
  EXISTS(SELECT FROM hoop_dm_private.message_checks mc WHERE mc.message_id=m.id AND mc.member_id=a)
 FROM hoop_dm_private.messages m WHERE m.conversation_id=p_conversation_id
 AND NOT EXISTS(SELECT FROM hoop_dm_private.message_hidden h WHERE h.message_id=m.id AND h.member_id=a)
 AND (p_before_at IS NULL OR (m.created_at,m.id)<(p_before_at,p_before_id))
 AND (p_after_at IS NULL OR (m.created_at,m.id)>(p_after_at,p_after_id))
 ORDER BY CASE WHEN p_after_at IS NOT NULL THEN m.created_at END ASC,
 CASE WHEN p_after_at IS NOT NULL THEN m.id END ASC,m.created_at DESC,m.id DESC
 LIMIT greatest(1,least(coalesce(p_limit,50),100));
END $f$;

-- 3. Checks --------------------------------------------------------------------
-- Checks are read-state adjacent: toggling one signals BOTH participants (the
-- signal carries no content; clients re-read history), unlike decline, which
-- is silent by design.
CREATE FUNCTION public.hoop_dm_check(p_message_id uuid, p_on boolean)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); cid uuid; b uuid; n bigint;
BEGIN
 SELECT m.conversation_id INTO cid FROM hoop_dm_private.messages m
 JOIN hoop_dm_private.conversations c ON c.id=m.conversation_id
 WHERE m.id=p_message_id AND a IN(c.participant_a_id,c.participant_b_id) AND c.status='accepted';
 IF cid IS NULL THEN RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE='42501'; END IF;
 b:=hoop_dm_private.peer(cid,a);
 IF p_on THEN
  INSERT INTO hoop_dm_private.message_checks(message_id,member_id) VALUES(p_message_id,a)
  ON CONFLICT(message_id,member_id) DO NOTHING;
 ELSE
  DELETE FROM hoop_dm_private.message_checks WHERE message_id=p_message_id AND member_id=a;
 END IF;
 SELECT count(*) INTO n FROM hoop_dm_private.message_checks WHERE message_id=p_message_id;
 PERFORM hoop_dm_private.signal(cid,least(a,b));
 PERFORM hoop_dm_private.signal(cid,greatest(a,b));
 RETURN n;
END $f$;

-- 4. Per-member hide -------------------------------------------------------------
CREATE FUNCTION public.hoop_dm_hide_message(p_message_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); ok boolean;
BEGIN
 SELECT true INTO ok FROM hoop_dm_private.messages m
 JOIN hoop_dm_private.conversations c ON c.id=m.conversation_id
 WHERE m.id=p_message_id AND a IN(c.participant_a_id,c.participant_b_id);
 IF ok IS NULL THEN RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO hoop_dm_private.message_hidden(message_id,member_id) VALUES(p_message_id,a)
 ON CONFLICT(message_id,member_id) DO NOTHING;
 RETURN true;
END $f$;

-- 5. Message reports ---------------------------------------------------------------
-- Mirrors hoop_dm_report validation and storage: the report lands on the
-- OTHER participant in public.profile_reports with the '[DM <conversation>]'
-- prefix, so moderation sees the thread via the conversation id, exactly as
-- with conversation reports.
CREATE FUNCTION public.hoop_dm_report_message(p_message_id uuid, p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor(); cid uuid; b uuid; rid uuid;
BEGIN
 SELECT m.conversation_id INTO cid FROM hoop_dm_private.messages m WHERE m.id=p_message_id;
 IF cid IS NULL THEN RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE='42501'; END IF;
 b:=hoop_dm_private.peer(cid,a,true);
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 3 AND 450 THEN
  RAISE EXCEPTION 'Invalid report reason' USING ERRCODE='22023'; END IF;
 INSERT INTO public.profile_reports(profile_id,reporter_id,reason,status)
 VALUES(b,a,'[DM '||cid::text||'] '||btrim(p_reason),'open') RETURNING id INTO rid;
 RETURN rid;
END $f$;

-- 6. Permissions (DM-1 posture) ------------------------------------------------------
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoop_dm_private FROM public,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA hoop_dm_private FROM public,anon,authenticated,service_role;
DO $permissions$
DECLARE f regprocedure;
BEGIN
 FOREACH f IN ARRAY ARRAY[
  'public.hoop_dm_history(uuid,integer,timestamptz,uuid,timestamptz,uuid)'::regprocedure,
  'public.hoop_dm_check(uuid,boolean)'::regprocedure,
  'public.hoop_dm_hide_message(uuid)'::regprocedure,
  'public.hoop_dm_report_message(uuid,text)'::regprocedure
 ] LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM public,anon,authenticated,service_role',f);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f);
 END LOOP;
END $permissions$;
COMMIT;
