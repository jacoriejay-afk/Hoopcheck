-- REVIEW ONLY. No API grants, routing, notifications, or production rollout.
BEGIN;
DO $prerequisites$
BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_group_access.active()') AND p.prosecdef AND md5(p.prosrc)='5d3c35d56b5c6bcbb5daa19b37d58d66')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_group_access.enabled()') AND p.prosecdef AND md5(p.prosrc)='182e6a3ce0fae6f4b2559656c79aef59')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_group_access.contact(uuid)') AND p.prosecdef AND md5(p.prosrc)='7ecb8832354c3ed74f525e6995689548')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_group_access.bilateral_block(uuid,uuid)') AND p.prosecdef AND md5(p.prosrc)='1b7117df69e6d95503e651b4081c39f4')
 THEN RAISE EXCEPTION 'Unexpected Group Credits security baseline'; END IF;
END $prerequisites$;
CREATE SCHEMA hoopcheck_group_credits;
REVOKE ALL ON SCHEMA hoopcheck_group_credits FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_group_credits.control(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_group_credits.control DEFAULT VALUES;
CREATE TABLE hoopcheck_group_credits.credits(
 post_id uuid NOT NULL REFERENCES public.hoop_group_posts(id) ON DELETE CASCADE,
 author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 partner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
 kind text NOT NULL DEFAULT 'credit' CHECK(kind IN ('credit','tag')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL DEFAULT (clock_timestamp()+interval '24 hours'),
 state text NOT NULL CHECK(state IN ('pending','accepted','closed')),
 PRIMARY KEY(post_id,partner_id,kind),
 CHECK(author_id<>partner_id)
);
CREATE INDEX group_credits_author_recent ON hoopcheck_group_credits.credits(author_id,created_at DESC);
CREATE INDEX group_credits_pending_recipient ON hoopcheck_group_credits.credits(partner_id,expires_at,id) WHERE state='pending';
ALTER TABLE hoopcheck_group_credits.control ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_group_credits.credits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_group_credits FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_group_credits.eligible(p_space uuid,p_channel uuid,p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(
   SELECT FROM public.hoop_group_channels c JOIN public.hoop_group_spaces s ON s.id=c.space_id
   JOIN public.hoop_group_members m ON m.space_id=s.id AND m.user_id=p_user
   JOIN public.profiles p ON p.id=p_user
   WHERE s.id=p_space AND c.id=p_channel AND s.visibility='public' AND c.visibility='public'
   AND p.moderation_status IN ('normal','warned','flagged')
   AND NOT EXISTS(SELECT FROM hoopcheck_group_access.bans b WHERE b.space_id=s.id AND b.user_id=p_user)
   AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_user))
$f$;

-- Strict cap of three lifetime credit invitations for one approved top-level
-- post. Recipient comes from the existing accepted contact relationship, never
-- a general people lookup. No message or post content is copied or changed.
CREATE FUNCTION hoopcheck_group_credits.apply(p_space uuid,p_channel uuid,p_post uuid,p_partner uuid,p_intent text,p_kind text DEFAULT 'credit')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); author uuid; current_state text; current_expiry timestamptz;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_group_credits.control WHERE singleton AND enabled FOR SHARE)
 OR NOT hoopcheck_group_access.active() OR NOT hoopcheck_group_access.enabled()
 OR p_kind IS NULL OR p_kind NOT IN ('credit','tag')
 OR p_partner IS NULL OR p_intent IS NULL OR p_intent NOT IN ('invite','accept','decline','remove')
 OR NOT hoopcheck_group_credits.eligible(p_space,p_channel,actor)
 THEN RETURN false; END IF;
 IF p_intent='invite' THEN PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,41073)); END IF;
 SELECT p.author_id INTO author FROM public.hoop_group_posts p
 WHERE p.id=p_post AND p.channel_id=p_channel AND p.moderation_status='approved'
 AND p.reply_to_id IS NULL FOR UPDATE;
 IF NOT FOUND OR author=p_partner OR (actor<>author AND actor<>p_partner) THEN RETURN false; END IF;
 SELECT state,expires_at INTO current_state,current_expiry FROM hoopcheck_group_credits.credits
 WHERE post_id=p_post AND partner_id=p_partner AND author_id=author AND kind=p_kind FOR UPDATE;
 IF p_intent='decline' OR p_intent='remove' THEN
  IF (p_intent='decline' AND actor<>p_partner) OR current_state IS NULL THEN RETURN false; END IF;
  UPDATE hoopcheck_group_credits.credits SET state='closed' WHERE post_id=p_post AND partner_id=p_partner AND author_id=author AND kind=p_kind;
  RETURN true;
 END IF;
 IF NOT hoopcheck_group_credits.eligible(p_space,p_channel,author)
 OR NOT hoopcheck_group_credits.eligible(p_space,p_channel,p_partner)
 OR NOT hoopcheck_group_access.contact(CASE WHEN actor=author THEN p_partner ELSE author END)
 OR NOT EXISTS(SELECT FROM public.profiles p WHERE p.id=p_partner AND p.profile_visibility='public' AND nullif(btrim(p.display_name),'') IS NOT NULL)
 THEN RETURN false; END IF;
 IF p_intent='invite' THEN
  IF actor<>author THEN RETURN false; END IF;
  IF current_state='accepted' OR (current_state='pending' AND current_expiry>clock_timestamp()) THEN RETURN true; END IF;
  IF current_state IS NOT NULL OR (SELECT count(*) FROM hoopcheck_group_credits.credits WHERE post_id=p_post)>=3
   OR (SELECT count(*) FROM hoopcheck_group_credits.credits WHERE author_id=actor AND created_at>clock_timestamp()-interval '1 hour')>=8 THEN RETURN false; END IF;
  INSERT INTO hoopcheck_group_credits.credits(post_id,author_id,partner_id,kind,state) VALUES(p_post,author,p_partner,p_kind,'pending');
 ELSE
  IF actor<>p_partner OR current_state IS NULL OR current_state='closed' OR (current_state='pending' AND current_expiry<=clock_timestamp()) THEN RETURN false; END IF;
  UPDATE hoopcheck_group_credits.credits SET state='accepted' WHERE post_id=p_post AND partner_id=p_partner AND author_id=author AND kind=p_kind;
 END IF;
 RETURN true;
END $f$;

-- Rendering surface returns display labels only, never an identifier,
-- pending recipient, profile link, or independent discoverable roster.
CREATE FUNCTION hoopcheck_group_credits.labels(p_space uuid,p_channel uuid,p_post uuid,p_kind text DEFAULT 'credit')
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(array_agg(left(btrim(pr.display_name),80) ORDER BY pr.display_name,pr.id),ARRAY[]::text[])
 FROM hoopcheck_group_credits.credits cc
 JOIN public.hoop_group_posts p ON p.id=cc.post_id AND p.author_id=cc.author_id
 JOIN public.profiles pr ON pr.id=cc.partner_id
 WHERE EXISTS(SELECT FROM hoopcheck_group_credits.control WHERE singleton AND enabled)
 AND hoopcheck_group_access.active() AND hoopcheck_group_access.enabled()
 AND p.id=p_post AND p.channel_id=p_channel AND p.moderation_status='approved' AND p.reply_to_id IS NULL
 AND cc.kind=p_kind AND cc.state='accepted' AND pr.profile_visibility='public' AND nullif(btrim(pr.display_name),'') IS NOT NULL
 AND hoopcheck_group_credits.eligible(p_space,p_channel,auth.uid())
 AND hoopcheck_group_credits.eligible(p_space,p_channel,cc.author_id)
 AND hoopcheck_group_credits.eligible(p_space,p_channel,cc.partner_id)
 AND NOT hoopcheck_group_access.bilateral_block(auth.uid(),cc.author_id)
 AND NOT hoopcheck_group_access.bilateral_block(auth.uid(),cc.partner_id)
 AND NOT hoopcheck_group_access.bilateral_block(cc.author_id,cc.partner_id)
$f$;
-- Exact same-group recipient inbox, bounded and opaque. No author or subject
-- identifiers, display names, text, links or account discovery.
CREATE FUNCTION hoopcheck_group_credits.pending(p_space uuid,p_channel uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.expires_at,q.invite_token),'[]'::jsonb)
 FROM (SELECT cc.id AS invite_token,cc.post_id,cc.kind,cc.expires_at
  FROM hoopcheck_group_credits.credits cc JOIN public.hoop_group_posts p ON p.id=cc.post_id AND p.author_id=cc.author_id
  WHERE EXISTS(SELECT FROM hoopcheck_group_credits.control WHERE singleton AND enabled)
  AND hoopcheck_group_access.active() AND hoopcheck_group_access.enabled()
  AND cc.partner_id=auth.uid() AND cc.state='pending' AND cc.expires_at>clock_timestamp()
  AND p.channel_id=p_channel AND p.moderation_status='approved' AND p.reply_to_id IS NULL
  AND hoopcheck_group_credits.eligible(p_space,p_channel,auth.uid())
  AND hoopcheck_group_credits.eligible(p_space,p_channel,cc.author_id)
  AND EXISTS(SELECT FROM public.profiles r WHERE r.id=auth.uid() AND r.profile_visibility='public' AND nullif(btrim(r.display_name),'') IS NOT NULL)
  AND hoopcheck_group_access.contact(cc.author_id)
  ORDER BY cc.expires_at,cc.id LIMIT 20) q
$f$;
CREATE FUNCTION hoopcheck_group_credits.respond(p_space uuid,p_channel uuid,p_invite_token uuid,p_intent text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE invitation hoopcheck_group_credits.credits%ROWTYPE;
BEGIN
 IF p_intent IS NULL OR p_intent NOT IN ('accept','decline') OR NOT hoopcheck_group_access.active() THEN RETURN false; END IF;
 SELECT * INTO invitation FROM hoopcheck_group_credits.credits
 WHERE id=p_invite_token AND partner_id=auth.uid() AND state='pending' AND expires_at>clock_timestamp();
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN hoopcheck_group_credits.apply(p_space,p_channel,invitation.post_id,auth.uid(),p_intent,invitation.kind);
END $f$;
-- One caller-bound SQL snapshot for both display kinds. Keep private and
-- ungranted until the reviewed publishable-key endpoint rollout.
CREATE FUNCTION hoopcheck_group_credits.projection(p_space uuid,p_channel uuid,p_post uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(jsonb_agg(jsonb_build_object('kind',r.kind,'displayName',r.label) ORDER BY r.kind,r.ordinal),'[]'::jsonb)
 FROM (
  SELECT 'collaboration'::text AS kind,label,ordinal FROM unnest(hoopcheck_group_credits.labels(p_space,p_channel,p_post,'credit')) WITH ORDINALITY as c(label,ordinal)
  UNION ALL
  SELECT 'tag'::text,label,ordinal FROM unnest(hoopcheck_group_credits.labels(p_space,p_channel,p_post,'tag')) WITH ORDINALITY as t(label,ordinal)
 ) r
$f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_group_credits FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
