-- Install four standard Comment Checks and exact sharing scopes only. Scoped
-- private Fan Group history keeps its separate backend and rollout flags.
-- Content reads use the existing authenticated policies (non-owner, NOLOGIN,
-- no BYPASSRLS). New Checks stay held until the existing export is on v5.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';
DO $guard$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['feed_posts','feed_post_comments','feed_post_archives','profiles','hoop_group_posts','team_fan_group_posts','team_fan_group_comments','fan_feed_posts','fan_feed_comments'] LOOP
  IF NOT EXISTS (SELECT FROM pg_class WHERE oid=to_regclass('public.'||rel) AND relrowsecurity)
  THEN RAISE EXCEPTION 'Comment visibility baseline missing: %',rel; END IF;
 END LOOP;
 IF to_regprocedure('public.confirm_active_account_session()') IS NULL OR
    to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL OR
    to_regprocedure('private.post16_account_interaction_allowed(uuid)') IS NULL OR
    to_regprocedure('public.can_use_unified_hoopfeed()') IS NULL OR
    to_regprocedure('public.can_view_fan_feed_post(uuid)') IS NULL OR
    NOT EXISTS(SELECT FROM pg_catalog.pg_class c
       WHERE c.oid=to_regclass('public.membership_authorizations') AND c.relkind='v'
         AND c.reloptions @> ARRAY['security_invoker=true'])
 THEN RAISE EXCEPTION 'Comment access predicates missing'; END IF;
END $guard$;
CREATE ROLE hoopcheck_comment_checks_runtime NOLOGIN INHERIT NOBYPASSRLS;
GRANT authenticated TO hoopcheck_comment_checks_runtime;
GRANT hoopcheck_comment_checks_runtime TO postgres;
CREATE SCHEMA hoopcheck_comment_checks_private;
REVOKE ALL ON SCHEMA hoopcheck_comment_checks_private FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE,CREATE ON SCHEMA hoopcheck_comment_checks_private TO hoopcheck_comment_checks_runtime;
GRANT CREATE ON SCHEMA public TO hoopcheck_comment_checks_runtime;

CREATE FUNCTION hoopcheck_comment_checks_private.actor_allowed()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT coalesce(auth.uid() IS NOT NULL AND public.confirm_active_account_session()
  AND hoopcheck_security.mfa_satisfied()
  AND EXISTS(SELECT FROM public.profiles p WHERE p.id=auth.uid() AND p.moderation_status='normal' AND p.is_adult IS TRUE),false)
$f$;
ALTER FUNCTION hoopcheck_comment_checks_private.actor_allowed() OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION hoopcheck_comment_checks_private.actor_allowed() FROM PUBLIC,anon,authenticated,service_role;

-- Only this fully qualified, constant-shape readiness read needs a privileged
-- role. The runtime has no access to private export data, worker or jobs.
CREATE FUNCTION hoopcheck_comment_checks_private.owner_export_ready()
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $ready$
DECLARE ready boolean;
BEGIN
 IF to_regclass('hoopcheck_export_private.policy') IS NULL
 OR to_regprocedure('hoopcheck_export_private.comment_checks_owned(text,uuid)') IS NULL
 THEN RETURN false; END IF;

 -- Serialize policy changes with new personal Check rows, while leaving the
 -- worker implementation and export privileges untouched.
 SELECT enabled AND scope_version='owned-records-v5-comment-checks' INTO ready
 FROM hoopcheck_export_private.policy WHERE singleton FOR SHARE;
 RETURN coalesce(ready,false);
END $ready$;
REVOKE ALL ON FUNCTION hoopcheck_comment_checks_private.owner_export_ready() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_comment_checks_private.owner_export_ready() TO hoopcheck_comment_checks_runtime;

CREATE TABLE hoopcheck_comment_checks_private.hoopfeed_checks (
 comment_id uuid NOT NULL REFERENCES public.feed_post_comments(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 PRIMARY KEY(comment_id,actor_id)
);
CREATE INDEX hoopfeed_comment_checks_actor_idx ON hoopcheck_comment_checks_private.hoopfeed_checks(actor_id);
REVOKE ALL ON hoopcheck_comment_checks_private.hoopfeed_checks FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE hoopcheck_comment_checks_private.hoopfeed_checks ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,DELETE ON hoopcheck_comment_checks_private.hoopfeed_checks TO hoopcheck_comment_checks_runtime;
CREATE POLICY read_visible_actor ON hoopcheck_comment_checks_private.hoopfeed_checks
 FOR SELECT TO hoopcheck_comment_checks_runtime USING (private.post16_account_interaction_allowed(actor_id));
CREATE POLICY insert_own ON hoopcheck_comment_checks_private.hoopfeed_checks
 FOR INSERT TO hoopcheck_comment_checks_runtime WITH CHECK (actor_id=(SELECT auth.uid()));
CREATE POLICY delete_own ON hoopcheck_comment_checks_private.hoopfeed_checks
 FOR DELETE TO hoopcheck_comment_checks_runtime USING (actor_id=(SELECT auth.uid()));

CREATE FUNCTION hoopcheck_comment_checks_private.hoopfeed_visible(p_post uuid,p_ids uuid[])
RETURNS TABLE(id uuid,author_id uuid,parent_id uuid,body text,created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT c.id,c.author_id,c.parent_id,c.body,c.created_at

  FROM public.feed_post_comments c JOIN public.feed_posts p ON p.id=c.post_id
  WHERE p.id=p_post AND c.id=ANY(p_ids) AND p.status='approved'
    AND public.can_use_unified_hoopfeed() IS TRUE
    AND (p.expires_at IS NULL OR p.expires_at>statement_timestamp())
    AND private.post16_account_interaction_allowed(c.author_id)
    AND private.post16_account_interaction_allowed(p.author_id)
    AND NOT EXISTS(SELECT FROM public.feed_post_archives a WHERE a.post_id=p.id AND a.user_id=auth.uid())

$f$;
ALTER FUNCTION hoopcheck_comment_checks_private.hoopfeed_visible(uuid,uuid[]) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION hoopcheck_comment_checks_private.hoopfeed_visible(uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.hoopfeed_comment_check_state(p_post uuid,p_comment_ids uuid[])
RETURNS TABLE(comment_id uuid,total bigint,checked boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NOT hoopcheck_comment_checks_private.actor_allowed()
 OR p_post IS NULL OR p_comment_ids IS NULL OR cardinality(p_comment_ids) NOT BETWEEN 1 AND 100
 OR array_position(p_comment_ids,NULL) IS NOT NULL
 THEN RETURN; END IF;
 RETURN QUERY SELECT v.id,count(r.actor_id),coalesce(bool_or(r.actor_id=auth.uid()),false)
 FROM hoopcheck_comment_checks_private.hoopfeed_visible(p_post,p_comment_ids) v
 LEFT JOIN hoopcheck_comment_checks_private.hoopfeed_checks r ON r.comment_id=v.id GROUP BY v.id;
END $f$;

CREATE FUNCTION public.hoopfeed_exact_comment(p_post uuid,p_comment uuid)
RETURNS TABLE(id uuid,author_id uuid,parent_id uuid,body text,created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT v.* FROM hoopcheck_comment_checks_private.hoopfeed_visible(p_post,ARRAY[p_comment]) v
 WHERE hoopcheck_comment_checks_private.actor_allowed()
$f$;

CREATE FUNCTION public.hoopfeed_set_comment_check(p_post uuid,p_comment uuid,p_checked boolean)
RETURNS TABLE(comment_id uuid,total bigint,checked boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF NOT hoopcheck_comment_checks_private.actor_allowed()
 OR p_post IS NULL OR p_comment IS NULL OR p_checked IS NULL
 THEN RETURN; END IF;
 -- Serialize mutations with the owner deletion freeze, then recheck the
 -- live caller and entitlement before touching any reaction row.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,17001));
 IF NOT hoopcheck_comment_checks_private.actor_allowed() THEN RETURN; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text||':'||p_comment::text,71717));
 IF NOT EXISTS(SELECT FROM hoopcheck_comment_checks_private.hoopfeed_visible(p_post,ARRAY[p_comment])) THEN RETURN; END IF;
 IF p_checked THEN
  IF NOT hoopcheck_comment_checks_private.owner_export_ready() THEN RETURN; END IF;
  INSERT INTO hoopcheck_comment_checks_private.hoopfeed_checks(comment_id,actor_id)
  VALUES(p_comment,actor) ON CONFLICT DO NOTHING;
 ELSE
  DELETE FROM hoopcheck_comment_checks_private.hoopfeed_checks r WHERE r.comment_id=p_comment AND r.actor_id=actor;
 END IF;
 RETURN QUERY SELECT s.* FROM public.hoopfeed_comment_check_state(p_post,ARRAY[p_comment]) s;
END $f$;

ALTER FUNCTION public.hoopfeed_comment_check_state(uuid,uuid[]) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION public.hoopfeed_comment_check_state(uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_check_state(uuid,uuid[]) TO authenticated;
ALTER FUNCTION public.hoopfeed_exact_comment(uuid,uuid) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION public.hoopfeed_exact_comment(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_exact_comment(uuid,uuid) TO authenticated;
ALTER FUNCTION public.hoopfeed_set_comment_check(uuid,uuid,boolean) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION public.hoopfeed_set_comment_check(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_set_comment_check(uuid,uuid,boolean) TO authenticated;
CREATE TABLE hoopcheck_comment_checks_private.hoopgroups_checks (
 comment_id uuid NOT NULL REFERENCES public.hoop_group_posts(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 PRIMARY KEY(comment_id,actor_id)
);
CREATE INDEX hoopgroups_comment_checks_actor_idx ON hoopcheck_comment_checks_private.hoopgroups_checks(actor_id);
REVOKE ALL ON hoopcheck_comment_checks_private.hoopgroups_checks FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE hoopcheck_comment_checks_private.hoopgroups_checks ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,DELETE ON hoopcheck_comment_checks_private.hoopgroups_checks TO hoopcheck_comment_checks_runtime;
CREATE POLICY read_visible_actor ON hoopcheck_comment_checks_private.hoopgroups_checks
 FOR SELECT TO hoopcheck_comment_checks_runtime USING (private.post16_account_interaction_allowed(actor_id));
CREATE POLICY insert_own ON hoopcheck_comment_checks_private.hoopgroups_checks
 FOR INSERT TO hoopcheck_comment_checks_runtime WITH CHECK (actor_id=(SELECT auth.uid()));
CREATE POLICY delete_own ON hoopcheck_comment_checks_private.hoopgroups_checks
 FOR DELETE TO hoopcheck_comment_checks_runtime USING (actor_id=(SELECT auth.uid()));

CREATE FUNCTION hoopcheck_comment_checks_private.hoopgroups_visible(p_post uuid,p_ids uuid[])
RETURNS TABLE(id uuid,author_id uuid,reply_to_id uuid,channel_id uuid,body text,created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT c.id,c.author_id,c.reply_to_id,c.channel_id,c.body,c.created_at

  FROM public.hoop_group_posts c JOIN public.hoop_group_posts p
   ON p.id=c.reply_to_id AND p.channel_id=c.channel_id
  WHERE p.id=p_post AND c.id=ANY(p_ids) AND c.was_reply IS TRUE
    AND c.moderation_status='approved' AND p.moderation_status='approved'
    AND private.post16_account_interaction_allowed(c.author_id)
    AND private.post16_account_interaction_allowed(p.author_id)

$f$;
ALTER FUNCTION hoopcheck_comment_checks_private.hoopgroups_visible(uuid,uuid[]) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION hoopcheck_comment_checks_private.hoopgroups_visible(uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.hoopgroups_comment_check_state(p_post uuid,p_comment_ids uuid[])
RETURNS TABLE(comment_id uuid,total bigint,checked boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NOT hoopcheck_comment_checks_private.actor_allowed()
 OR p_post IS NULL OR p_comment_ids IS NULL OR cardinality(p_comment_ids) NOT BETWEEN 1 AND 100
 OR array_position(p_comment_ids,NULL) IS NOT NULL
 THEN RETURN; END IF;
 RETURN QUERY SELECT v.id,count(r.actor_id),coalesce(bool_or(r.actor_id=auth.uid()),false)
 FROM hoopcheck_comment_checks_private.hoopgroups_visible(p_post,p_comment_ids) v
 LEFT JOIN hoopcheck_comment_checks_private.hoopgroups_checks r ON r.comment_id=v.id GROUP BY v.id;
END $f$;

CREATE FUNCTION public.hoopgroups_exact_comment(p_post uuid,p_comment uuid)
RETURNS TABLE(id uuid,author_id uuid,reply_to_id uuid,channel_id uuid,body text,created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT v.* FROM hoopcheck_comment_checks_private.hoopgroups_visible(p_post,ARRAY[p_comment]) v
 WHERE hoopcheck_comment_checks_private.actor_allowed()
$f$;

CREATE FUNCTION public.hoopgroups_set_comment_check(p_post uuid,p_comment uuid,p_checked boolean)
RETURNS TABLE(comment_id uuid,total bigint,checked boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF NOT hoopcheck_comment_checks_private.actor_allowed()
 OR p_post IS NULL OR p_comment IS NULL OR p_checked IS NULL
 THEN RETURN; END IF;

 -- Serialize mutations with the owner deletion freeze, then recheck the
 -- live caller and entitlement before touching any reaction row.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,17001));
 IF NOT hoopcheck_comment_checks_private.actor_allowed() THEN RETURN; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text||':'||p_comment::text,71717));
 IF NOT EXISTS(SELECT FROM hoopcheck_comment_checks_private.hoopgroups_visible(p_post,ARRAY[p_comment])) THEN RETURN; END IF;
 IF p_checked THEN
  IF NOT hoopcheck_comment_checks_private.owner_export_ready() THEN RETURN; END IF;
  INSERT INTO hoopcheck_comment_checks_private.hoopgroups_checks(comment_id,actor_id)
  VALUES(p_comment,actor) ON CONFLICT DO NOTHING;
 ELSE
  DELETE FROM hoopcheck_comment_checks_private.hoopgroups_checks r WHERE r.comment_id=p_comment AND r.actor_id=actor;
 END IF;
 RETURN QUERY SELECT s.* FROM public.hoopgroups_comment_check_state(p_post,ARRAY[p_comment]) s;
END $f$;

ALTER FUNCTION public.hoopgroups_comment_check_state(uuid,uuid[]) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION public.hoopgroups_comment_check_state(uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopgroups_comment_check_state(uuid,uuid[]) TO authenticated;
ALTER FUNCTION public.hoopgroups_exact_comment(uuid,uuid) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION public.hoopgroups_exact_comment(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopgroups_exact_comment(uuid,uuid) TO authenticated;
ALTER FUNCTION public.hoopgroups_set_comment_check(uuid,uuid,boolean) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION public.hoopgroups_set_comment_check(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopgroups_set_comment_check(uuid,uuid,boolean) TO authenticated;
CREATE TABLE hoopcheck_comment_checks_private.clubgroup_checks (
 comment_id uuid NOT NULL REFERENCES public.team_fan_group_comments(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 PRIMARY KEY(comment_id,actor_id)
);
CREATE INDEX clubgroup_comment_checks_actor_idx ON hoopcheck_comment_checks_private.clubgroup_checks(actor_id);
REVOKE ALL ON hoopcheck_comment_checks_private.clubgroup_checks FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE hoopcheck_comment_checks_private.clubgroup_checks ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,DELETE ON hoopcheck_comment_checks_private.clubgroup_checks TO hoopcheck_comment_checks_runtime;
CREATE POLICY read_visible_actor ON hoopcheck_comment_checks_private.clubgroup_checks
 FOR SELECT TO hoopcheck_comment_checks_runtime USING (private.post16_account_interaction_allowed(actor_id));
CREATE POLICY insert_own ON hoopcheck_comment_checks_private.clubgroup_checks
 FOR INSERT TO hoopcheck_comment_checks_runtime WITH CHECK (actor_id=(SELECT auth.uid()));
CREATE POLICY delete_own ON hoopcheck_comment_checks_private.clubgroup_checks
 FOR DELETE TO hoopcheck_comment_checks_runtime USING (actor_id=(SELECT auth.uid()));

CREATE FUNCTION hoopcheck_comment_checks_private.clubgroup_visible(p_post uuid,p_ids uuid[])
RETURNS TABLE(id uuid,author_id uuid,post_id uuid,body text,created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT c.id,c.author_id,c.post_id,c.body,c.created_at

  FROM public.team_fan_group_comments c JOIN public.team_fan_group_posts p ON p.id=c.post_id
  WHERE p.id=p_post AND c.id=ANY(p_ids) AND p.status='published'
   AND private.post16_account_interaction_allowed(c.author_id)
   AND private.post16_account_interaction_allowed(p.author_id)

$f$;
ALTER FUNCTION hoopcheck_comment_checks_private.clubgroup_visible(uuid,uuid[]) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION hoopcheck_comment_checks_private.clubgroup_visible(uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.clubgroup_comment_check_state(p_post uuid,p_comment_ids uuid[])
RETURNS TABLE(comment_id uuid,total bigint,checked boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NOT hoopcheck_comment_checks_private.actor_allowed()
 OR p_post IS NULL OR p_comment_ids IS NULL OR cardinality(p_comment_ids) NOT BETWEEN 1 AND 100
 OR array_position(p_comment_ids,NULL) IS NOT NULL
 THEN RETURN; END IF;
 RETURN QUERY SELECT v.id,count(r.actor_id),coalesce(bool_or(r.actor_id=auth.uid()),false)
 FROM hoopcheck_comment_checks_private.clubgroup_visible(p_post,p_comment_ids) v
 LEFT JOIN hoopcheck_comment_checks_private.clubgroup_checks r ON r.comment_id=v.id GROUP BY v.id;
END $f$;

CREATE FUNCTION public.clubgroup_exact_comment(p_post uuid,p_comment uuid)
RETURNS TABLE(id uuid,author_id uuid,post_id uuid,body text,created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT v.* FROM hoopcheck_comment_checks_private.clubgroup_visible(p_post,ARRAY[p_comment]) v
 WHERE hoopcheck_comment_checks_private.actor_allowed()
$f$;

CREATE FUNCTION public.clubgroup_set_comment_check(p_post uuid,p_comment uuid,p_checked boolean)
RETURNS TABLE(comment_id uuid,total bigint,checked boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF NOT hoopcheck_comment_checks_private.actor_allowed()
 OR p_post IS NULL OR p_comment IS NULL OR p_checked IS NULL
 THEN RETURN; END IF;
 IF NOT EXISTS(SELECT FROM public.profiles p WHERE p.id=actor AND p.account_type='fan') THEN RETURN; END IF;
 -- Serialize mutations with the owner deletion freeze, then recheck the
 -- live caller and entitlement before touching any reaction row.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,17001));
 IF NOT hoopcheck_comment_checks_private.actor_allowed() THEN RETURN; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text||':'||p_comment::text,71717));
 IF NOT EXISTS(SELECT FROM hoopcheck_comment_checks_private.clubgroup_visible(p_post,ARRAY[p_comment])) THEN RETURN; END IF;
 IF p_checked THEN
  IF NOT hoopcheck_comment_checks_private.owner_export_ready() THEN RETURN; END IF;
  INSERT INTO hoopcheck_comment_checks_private.clubgroup_checks(comment_id,actor_id)
  VALUES(p_comment,actor) ON CONFLICT DO NOTHING;
 ELSE
  DELETE FROM hoopcheck_comment_checks_private.clubgroup_checks r WHERE r.comment_id=p_comment AND r.actor_id=actor;
 END IF;
 RETURN QUERY SELECT s.* FROM public.clubgroup_comment_check_state(p_post,ARRAY[p_comment]) s;
END $f$;

ALTER FUNCTION public.clubgroup_comment_check_state(uuid,uuid[]) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION public.clubgroup_comment_check_state(uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.clubgroup_comment_check_state(uuid,uuid[]) TO authenticated;
ALTER FUNCTION public.clubgroup_exact_comment(uuid,uuid) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION public.clubgroup_exact_comment(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.clubgroup_exact_comment(uuid,uuid) TO authenticated;
ALTER FUNCTION public.clubgroup_set_comment_check(uuid,uuid,boolean) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION public.clubgroup_set_comment_check(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.clubgroup_set_comment_check(uuid,uuid,boolean) TO authenticated;
CREATE TABLE hoopcheck_comment_checks_private.fanfeed_checks (
 comment_id uuid NOT NULL REFERENCES public.fan_feed_comments(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 PRIMARY KEY(comment_id,actor_id)
);
CREATE INDEX fanfeed_comment_checks_actor_idx ON hoopcheck_comment_checks_private.fanfeed_checks(actor_id);
REVOKE ALL ON hoopcheck_comment_checks_private.fanfeed_checks FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE hoopcheck_comment_checks_private.fanfeed_checks ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,DELETE ON hoopcheck_comment_checks_private.fanfeed_checks TO hoopcheck_comment_checks_runtime;
CREATE POLICY read_visible_actor ON hoopcheck_comment_checks_private.fanfeed_checks
 FOR SELECT TO hoopcheck_comment_checks_runtime USING (private.post16_account_interaction_allowed(actor_id));
CREATE POLICY insert_own ON hoopcheck_comment_checks_private.fanfeed_checks
 FOR INSERT TO hoopcheck_comment_checks_runtime WITH CHECK (actor_id=(SELECT auth.uid()));
CREATE POLICY delete_own ON hoopcheck_comment_checks_private.fanfeed_checks
 FOR DELETE TO hoopcheck_comment_checks_runtime USING (actor_id=(SELECT auth.uid()));

CREATE FUNCTION hoopcheck_comment_checks_private.fanfeed_visible(p_post uuid,p_ids uuid[])
RETURNS TABLE(id uuid,author_id uuid,post_id uuid,body text,created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT c.id,c.author_id,c.post_id,c.body,c.created_at

  FROM public.fan_feed_comments c JOIN public.fan_feed_posts p ON p.id=c.post_id
  WHERE p.id=p_post AND c.id=ANY(p_ids) AND public.can_view_fan_feed_post(p.id)
   AND private.post16_account_interaction_allowed(c.author_id)
   AND private.post16_account_interaction_allowed(p.author_id)

$f$;
ALTER FUNCTION hoopcheck_comment_checks_private.fanfeed_visible(uuid,uuid[]) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION hoopcheck_comment_checks_private.fanfeed_visible(uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.fanfeed_comment_check_state(p_post uuid,p_comment_ids uuid[])
RETURNS TABLE(comment_id uuid,total bigint,checked boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NOT hoopcheck_comment_checks_private.actor_allowed()
 OR p_post IS NULL OR p_comment_ids IS NULL OR cardinality(p_comment_ids) NOT BETWEEN 1 AND 100
 OR array_position(p_comment_ids,NULL) IS NOT NULL
 THEN RETURN; END IF;
 RETURN QUERY SELECT v.id,count(r.actor_id),coalesce(bool_or(r.actor_id=auth.uid()),false)
 FROM hoopcheck_comment_checks_private.fanfeed_visible(p_post,p_comment_ids) v
 LEFT JOIN hoopcheck_comment_checks_private.fanfeed_checks r ON r.comment_id=v.id GROUP BY v.id;
END $f$;

CREATE FUNCTION public.fanfeed_exact_comment(p_post uuid,p_comment uuid)
RETURNS TABLE(id uuid,author_id uuid,post_id uuid,body text,created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT v.* FROM hoopcheck_comment_checks_private.fanfeed_visible(p_post,ARRAY[p_comment]) v
 WHERE hoopcheck_comment_checks_private.actor_allowed()
$f$;

CREATE FUNCTION public.fanfeed_set_comment_check(p_post uuid,p_comment uuid,p_checked boolean)
RETURNS TABLE(comment_id uuid,total bigint,checked boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF NOT hoopcheck_comment_checks_private.actor_allowed()
 OR p_post IS NULL OR p_comment IS NULL OR p_checked IS NULL
 THEN RETURN; END IF;
 IF NOT EXISTS(SELECT FROM public.profiles p WHERE p.id=actor AND p.account_type='fan') THEN RETURN; END IF;
 -- Serialize mutations with the owner deletion freeze, then recheck the
 -- live caller and entitlement before touching any reaction row.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,17001));
 IF NOT hoopcheck_comment_checks_private.actor_allowed() THEN RETURN; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text||':'||p_comment::text,71717));
 IF NOT EXISTS(SELECT FROM hoopcheck_comment_checks_private.fanfeed_visible(p_post,ARRAY[p_comment])) THEN RETURN; END IF;
 IF p_checked THEN
  IF NOT hoopcheck_comment_checks_private.owner_export_ready() THEN RETURN; END IF;
  INSERT INTO hoopcheck_comment_checks_private.fanfeed_checks(comment_id,actor_id)
  VALUES(p_comment,actor) ON CONFLICT DO NOTHING;
 ELSE
  DELETE FROM hoopcheck_comment_checks_private.fanfeed_checks r WHERE r.comment_id=p_comment AND r.actor_id=actor;
 END IF;
 RETURN QUERY SELECT s.* FROM public.fanfeed_comment_check_state(p_post,ARRAY[p_comment]) s;
END $f$;

ALTER FUNCTION public.fanfeed_comment_check_state(uuid,uuid[]) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION public.fanfeed_comment_check_state(uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.fanfeed_comment_check_state(uuid,uuid[]) TO authenticated;
ALTER FUNCTION public.fanfeed_exact_comment(uuid,uuid) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION public.fanfeed_exact_comment(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.fanfeed_exact_comment(uuid,uuid) TO authenticated;
ALTER FUNCTION public.fanfeed_set_comment_check(uuid,uuid,boolean) OWNER TO hoopcheck_comment_checks_runtime;
REVOKE ALL ON FUNCTION public.fanfeed_set_comment_check(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.fanfeed_set_comment_check(uuid,uuid,boolean) TO authenticated;
REVOKE CREATE ON SCHEMA public,hoopcheck_comment_checks_private FROM hoopcheck_comment_checks_runtime;
COMMIT;
