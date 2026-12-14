-- HoopCheck directory fix candidate: deactivate memberships that reference inactive teams.
-- REVIEW ONLY. NOT APPLIED. Requires separate owner authorization before anyone applies it.
--
-- Source: read-only production audit 2026-12-04 (docs/build20-directory-audit-20261204.md).
-- The branch audit tool (scripts/audit-directory-quality.mjs --strict) reported
-- unavailableMemberships = 38. Every one of the 38 points at a team row that EXISTS but
-- is inactive (active = false); zero point at a team_id that does not exist, and zero
-- point at a league that is unavailable. An active membership for an inactive team is a
-- dangling reference: the team no longer appears in the active canonical directory, so
-- the membership must not stay active.
--
-- Reference counts (production, 2026-12-04, active scope):
--   team_league_memberships total: 313 (247 active, 66 inactive)
--   memberships whose team is inactive: 38 (this candidate deactivates exactly those 38)
--   memberships whose team_id does not exist: 0
--   memberships whose league is unavailable: 0
--   leagues: 150 (144 active); teams: 2561 (2404 active); womens_leagues: 44 (43 active)
--
-- What this does: sets active = false on exactly the 38 membership rows listed below.
-- It deletes nothing, creates nothing, and changes no team or league row. The membership
-- rows keep their team_id, league_id and season, so the change is fully reversible.
--
-- Pre-condition guard: the DO block refuses to run unless exactly 38 active memberships
-- still reference inactive teams at apply time. If production has changed since the audit,
-- the guard raises and nothing is modified; re-audit and re-issue the candidate.
-- Post-condition: the DO block raises unless exactly 38 rows were updated.
--
-- ROLLBACK (exact inverse; run only with the same separate owner authorization):
--   UPDATE public.team_league_memberships SET active = true WHERE id IN (
--     <the same 38 membership ids listed below>
--   );
--   Then re-run the directory audit; unavailableMemberships must return to 38.
--
-- NOT staged in this candidate (each needs owner-supplied licensed data or manual review):
--   * 748 unlinked teams (no league_id) - linking requires licensed rosters, not inference.
--   * 321 duplicate team-name groups / 622 rows - merging requires identity resolution.
--   * 2 duplicate league rows ("cibacopa", Mexico) - which row is canonical is a manual call.
--   * 15 leagues with no season - seasons must come from a licensed source, not assumption.
--   * 144 leagues / 2388 teams with no logo_url - logo URLs must come from the source.
--   * 19 reviewed competitions entirely absent (15 womens, 4 mens) - needs licensed rosters.
--   * 7 roster discrepancies - needs reconciliation against the cited federation sources.
--   * Womens catalog split (41/43 womens_leagues unmatched; 10/12 canonical womens leagues
--     unmatched; 0 womens teams hold an active membership) - needs a catalog-merge decision.
--
-- Forward-only. No DELETE, no DROP, no TRUNCATE, no service-role substitution.
DO $$
DECLARE updated_count int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'team_league_memberships') THEN
    RAISE EXCEPTION 'directory fix candidate: public.team_league_memberships does not exist';
  END IF;
  IF (SELECT count(*) FROM public.team_league_memberships m JOIN public.teams t ON t.id = m.team_id WHERE m.active AND NOT t.active) <> 38 THEN
    RAISE EXCEPTION 'directory fix candidate: reference count mismatch - expected 38 active memberships referencing inactive teams';
  END IF;
  UPDATE public.team_league_memberships SET active = false WHERE id IN (
    '9693ad60-3fa3-4229-aed5-9bd1e31b057e',
    '0084b330-e74e-453b-86e8-b7e8d73e7630',
    '036b8ab3-1efb-4846-84a3-f3ccb1dbf38a',
    'c3164943-87f6-41be-9a9a-ad1a7f0827ca',
    '4354129d-dc44-48cd-835b-65035e2d2a7c',
    'c8eab0ac-5a21-4837-a5bc-968b7919a26a',
    'ac38ed27-9abe-4e28-9173-1ff21a9c6f1d',
    'c048c44b-a65c-4c28-aeed-34b6d66be33e',
    '6a6760b4-26db-4b17-8fe7-26b6a7fc465e',
    '60ede605-8106-49c0-ad6b-c258bee61bf2',
    '92750705-8920-436d-a929-3e9a07484314',
    'f85f0991-c840-45b7-b95a-7cb5a7ac941e',
    '19566588-f10f-4e32-90c9-5b309c814e2b',
    '8ff69b6b-54cd-4934-8cb5-03241f6a3b88',
    'd4851e42-0a3d-4af6-8033-e57ea6fcadea',
    '5d06bda0-6fda-4126-a668-58d441a2f5d4',
    'e953fbb3-5480-4703-b7c4-1e40259a4b66',
    'af705a8b-d991-45c2-9f7f-6a8898907e35',
    'ebe5df58-f5ef-4592-bf5b-ca56cae23506',
    '15b43ade-79a3-4004-a14e-677e1a2037e1',
    '294aa319-6224-4781-ab68-674935afba2f',
    '2b3b12eb-e68e-4615-ad0a-90f51196f0d0',
    'f8148161-7b27-4aa5-a474-efd4fc707a70',
    '05b229f5-a366-44d1-a580-b9763ff6f85d',
    '71e37b8d-8100-4f37-8e32-8066f24bf86b',
    '73d08aaf-0d73-4f58-87f1-3104a1c6b8e5',
    '4c093ee6-f268-4143-8837-28a839b72c0b',
    'bfcbfc56-195f-4692-a199-e7f8c7d46255',
    'cb082f78-a28f-43f1-8c55-7cb6cbd1b908',
    '78ccc680-2d4e-469b-9f8f-698cc868323b',
    'f653edd5-5c23-4997-a554-774660a23fca',
    '7d494f12-c7af-4b1e-a6b5-255fb81aa581',
    'ae7ae3d4-a97f-4791-86c2-d112c97374c9',
    '2b3e8ba8-a655-43fe-ab44-70b360ef583a',
    '3424ac7b-33e8-48d2-b494-f921a656e4ca',
    '2e40c232-1837-43e1-8ba2-de310a30bd3e',
    'f5aa2d9e-8eb7-4f49-a097-4e04b9e9f4d7',
    '1b0f2758-33dd-4145-9924-dc6d2295b97d'
  );
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  IF updated_count <> 38 THEN
    RAISE EXCEPTION 'directory fix candidate: updated % rows, expected 38', updated_count;
  END IF;
END $$;
