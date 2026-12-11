-- Review only; reverses fanfeed-scoped-publish-forward-rehearsal-only.sql
-- when the scoped publish package has not been used (no women's rows and
-- no scoped-writer posts exist). Rehearsal form: the transaction rolls
-- back. If women's posts already exist, STOP: this rollback would orphan
-- them; a data migration must be designed instead.
BEGIN; SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s';
DO $guard$ BEGIN
IF current_user<>'postgres'
OR inet_server_addr() IS NOT NULL
OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
OR to_regprocedure('public.team_hq_publish_moderated_update_scoped(uuid,text,uuid,text,text)') IS NULL
OR NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.team_fanfeed_posts'::regclass AND attname='directory' AND NOT attisdropped)
OR EXISTS(SELECT FROM public.team_fanfeed_posts WHERE directory='women')
THEN RAISE EXCEPTION 'Scoped publish rollback prerequisites changed'; END IF;
END $guard$;

DROP POLICY "approved team claimants delete own official updates" ON public.team_fanfeed_posts;
DROP POLICY team_fanfeed_womens_read_hold ON public.team_fanfeed_posts;
CREATE POLICY "approved team claimants delete own official updates" ON public.team_fanfeed_posts
 FOR DELETE TO authenticated
 USING (author_id=(select auth.uid()) AND public.team_hq_can_manage_men(team_id));

DROP FUNCTION public.team_hq_publish_moderated_update_scoped(uuid,text,uuid,text,text);
DROP TRIGGER team_fanfeed_posts_target_guard ON public.team_fanfeed_posts;
DROP FUNCTION private.team_hq_fanfeed_target_guard();

ALTER TABLE public.team_fanfeed_posts
  DROP COLUMN men_team_id,
  DROP COLUMN womens_team_id,
  ADD CONSTRAINT team_fanfeed_posts_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;
ALTER TABLE public.team_fanfeed_posts
  DROP CONSTRAINT team_fanfeed_posts_directory_check;
ALTER TABLE public.team_fanfeed_posts
  DROP COLUMN directory;
-- FIX (Integrated Acceptance rehearsal, 2026-12-10): revert the
-- team_hq_can_manage hardening applied by the forward (SECURITY DEFINER
-- + EXECUTE grant), restoring the foundation package's exact state.
ALTER FUNCTION public.team_hq_can_manage(text,uuid) SECURITY INVOKER;
REVOKE EXECUTE ON FUNCTION public.team_hq_can_manage(text,uuid) FROM authenticated;
ROLLBACK;
