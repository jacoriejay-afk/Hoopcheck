-- Review-only: exercise against a disposable copy; do not run on production.
-- Adds a restrictive gate for new ordinary discussion posts and replies, not
-- a membership or read restriction. Existing safety policies remain additive.
BEGIN;
CREATE SCHEMA hoopgroups_posting_private;
REVOKE ALL ON SCHEMA hoopgroups_posting_private FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION hoopgroups_posting_private.role_matches(p_role text, p_category text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $role$
  SELECT COALESCE(CASE p_category
    WHEN 'players' THEN p_role = 'player'
    WHEN 'fans' THEN p_role = 'fan'
    WHEN 'coaches' THEN p_role = 'coach'
    WHEN 'agents' THEN p_role IN ('agent','scout')
    WHEN 'global' THEN p_role IN ('player','fan','coach','agent','scout','manager','club_admin','admin')
    WHEN 'womens' THEN p_role IN ('player','fan','coach','agent','scout','manager','club_admin','admin')
    ELSE false END, false);
$role$;
CREATE FUNCTION hoopgroups_posting_private.can_write(p_channel uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $check$
  SELECT EXISTS (
    SELECT 1 FROM public.hoop_group_channels c
    JOIN public.hoop_group_spaces g ON g.id = c.space_id
    JOIN public.hoop_group_members m ON m.space_id = g.id AND m.user_id = (SELECT auth.uid())
    JOIN public.profiles p ON p.id = m.user_id
    WHERE c.id = p_channel AND p.moderation_status = 'normal'
      AND hoopgroups_posting_private.role_matches(p.account_type::text,g.category::text)
  );
$check$;
REVOKE ALL ON FUNCTION hoopgroups_posting_private.role_matches(text,text),
  hoopgroups_posting_private.can_write(uuid) FROM PUBLIC, anon, authenticated, service_role;
-- No exposed RPC and neither author nor role is accepted from the client.
GRANT USAGE ON SCHEMA hoopgroups_posting_private TO authenticated;
GRANT EXECUTE ON FUNCTION hoopgroups_posting_private.can_write(uuid) TO authenticated;
CREATE POLICY hoopgroups_role_match_on_insert
  ON public.hoop_group_posts AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (author_id = (SELECT auth.uid()) AND hoopgroups_posting_private.can_write(channel_id));
COMMIT;
