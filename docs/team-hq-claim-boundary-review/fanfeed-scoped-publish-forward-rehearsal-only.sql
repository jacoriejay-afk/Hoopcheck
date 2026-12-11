-- Review only; after the scoped-staff foundation and staff-social packages.
-- Directory-bound FanFeed publication (SP-1): storage contract + writer.
-- No live authorization. Rehearsal form: the transaction rolls back.
--
-- Storage contract change: team_fanfeed_posts gains a directory column.
-- The single FK to public.teams is replaced by a directory-aware
-- integrity trigger, because women's club IDs live in public.womens_teams
-- and can never satisfy a teams FK. Men's rows keep an existence +
-- basketball_type='mens' guard so a women's ID cannot be aliased into
-- the men's directory (or the reverse).
--
-- Writer: public.team_hq_publish_moderated_update_scoped mirrors the
-- men's team_hq_publish_moderated_update gates (profile standing,
-- deletion freeze, advisory lock, body/image validation) and replaces
-- the men-only claim/staff authorization with the scoped vocabulary:
-- the canonical approved claim for (directory, club) resolved through
-- private.team_hq_scoped_owner, then owner-or-grant authorization for
-- the explicit actor, plus private.team_hq_scoped_eligible(actor).
BEGIN; SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s';
DO $guard$ BEGIN
IF current_user<>'postgres'
OR to_regprocedure('public.team_hq_can_manage(text,uuid)') IS NULL
OR to_regprocedure('private.team_hq_scoped_owner(text,uuid,uuid)') IS NULL
OR to_regprocedure('public.team_hq_publish_moderated_update(uuid,uuid,text,text)') IS NULL
OR to_regprocedure('public.team_hq_publish_moderated_update_scoped(uuid,text,uuid,text,text)') IS NOT NULL
OR to_regclass('private.team_hq_scoped_grants') IS NULL
OR EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.team_fanfeed_posts'::regclass AND attname='directory' AND NOT attisdropped)
OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.team_fanfeed_posts'::regclass AND conname='team_fanfeed_posts_team_id_fkey')
THEN RAISE EXCEPTION 'Scoped publish prerequisites changed'; END IF;
IF (SELECT pg_get_expr(p.polqual,p.polrelid) FROM pg_policy p WHERE p.polrelid='public.team_fanfeed_posts'::regclass AND p.polname='approved team claimants delete own official updates') NOT LIKE '%team_hq_can_manage_men%'
THEN RAISE EXCEPTION 'Delete policy drift'; END IF;
END $guard$;

ALTER TABLE public.team_fanfeed_posts
  ADD COLUMN directory text NOT NULL DEFAULT 'men';
ALTER TABLE public.team_fanfeed_posts
  ADD CONSTRAINT team_fanfeed_posts_directory_check CHECK (directory IN ('men','women'));
ALTER TABLE public.team_fanfeed_posts
  DROP CONSTRAINT team_fanfeed_posts_team_id_fkey;

CREATE FUNCTION private.team_hq_fanfeed_target_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF NEW.directory='men' THEN
  IF NOT EXISTS(SELECT FROM public.teams t WHERE t.id=NEW.team_id AND t.basketball_type='mens')
  THEN RAISE EXCEPTION 'FanFeed target is not a men''s team' USING ERRCODE='23503'; END IF;
 ELSIF NEW.directory='women' THEN
  IF NOT EXISTS(SELECT FROM public.womens_teams t WHERE t.id=NEW.team_id)
  THEN RAISE EXCEPTION 'FanFeed target is not a women''s team' USING ERRCODE='23503'; END IF;
 ELSE RAISE EXCEPTION 'FanFeed directory invalid' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION private.team_hq_fanfeed_target_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER team_fanfeed_posts_target_guard
 BEFORE INSERT OR UPDATE OF team_id,directory ON public.team_fanfeed_posts
 FOR EACH ROW EXECUTE FUNCTION private.team_hq_fanfeed_target_guard();

CREATE FUNCTION public.team_hq_publish_moderated_update_scoped(p_actor uuid,p_directory text,p_team uuid,p_body text,p_image text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE p public.team_fanfeed_posts%ROWTYPE; c uuid;
BEGIN
 IF p_directory IS NULL OR p_directory NOT IN ('men','women') THEN RAISE EXCEPTION 'Invalid update' USING ERRCODE='22023'; END IF;
 IF p_actor IS NULL OR p_team IS NULL
 OR NOT EXISTS(SELECT FROM public.profiles u WHERE u.id=p_actor AND u.account_type IN ('coach','manager') AND u.is_adult IS TRUE AND u.moderation_status='normal')
 OR EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed'))
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('team-hq:'||p_directory||':'||p_team::text,0));
 SELECT c0.id INTO c FROM public.profile_claim_requests c0
 WHERE c0.entity_type='team' AND c0.team_directory=p_directory AND c0.entity_id=p_team AND c0.status='approved'
 AND private.team_hq_scoped_owner(p_directory,p_team,c0.requester_id)=c0.id;
 IF c IS NULL
 OR private.team_hq_scoped_eligible(p_actor) IS NOT TRUE
 OR NOT (EXISTS(SELECT FROM public.profile_claim_requests WHERE id=c AND requester_id=p_actor)
 OR EXISTS(SELECT FROM private.team_hq_scoped_grants g WHERE g.claim_id=c AND g.user_id=p_actor AND g.revoked_at IS NULL))
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_body IS NULL OR char_length(btrim(p_body)) NOT BETWEEN 1 AND 1000
 OR (p_image IS NOT NULL AND p_image !~ ('^hoopfeed-private-images/team-posts/'||p_team::text||'/'||p_actor::text||'/[0-9a-f-]{36}[.](jpg|png|webp)$'))
 THEN RAISE EXCEPTION 'Invalid update' USING ERRCODE='22023'; END IF;
 INSERT INTO public.team_fanfeed_posts(team_id,directory,author_id,body,image_url,status)
 VALUES(p_team,p_directory,p_actor,btrim(p_body),p_image,'published') RETURNING * INTO p;
 RETURN jsonb_build_object('id',p.id,'team_id',p.team_id,'directory',p.directory,'body',p.body,'image_url',p.image_url,'created_at',p.created_at,'status',p.status);
END $fn$;
REVOKE ALL ON FUNCTION public.team_hq_publish_moderated_update_scoped(uuid,text,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.team_hq_publish_moderated_update_scoped(uuid,text,uuid,text,text) TO service_role;

-- Deletion follows the same directory binding: the men-only manage probe
-- is replaced by a directory-aware one so women's authors can delete
-- their own official updates under the scoped grant, and only those.
DROP POLICY "approved team claimants delete own official updates" ON public.team_fanfeed_posts;
CREATE POLICY "approved team claimants delete own official updates" ON public.team_fanfeed_posts
 FOR DELETE TO authenticated
 USING (author_id=(select auth.uid()) AND ((directory='men' AND public.team_hq_can_manage_men(team_id)) OR (directory='women' AND public.team_hq_can_manage('women',team_id))));
-- FIX (Integrated Acceptance rehearsal, 2026-12-10): the delete policy
-- above calls public.team_hq_can_manage(text,uuid), which the foundation
-- package creates SECURITY INVOKER with EXECUTE revoked from everyone;
-- rehearsal on the production-equivalent restore showed every
-- authenticated DELETE then fails with permission denied. Mirror the
-- sibling packages' public probes (team_hq_can_manage_men): make it
-- SECURITY DEFINER and grant EXECUTE to authenticated.
ALTER FUNCTION public.team_hq_can_manage(text,uuid) SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.team_hq_can_manage(text,uuid) TO authenticated;
ROLLBACK;
