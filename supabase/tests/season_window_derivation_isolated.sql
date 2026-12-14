-- BD-4 rehearsal for migration 20261210121000_season_window_derivation.sql.
-- Run ONLY against a scratch database restored from the production schema
-- export, after applying the migration. All fixture rows are inserted inside
-- one transaction and rolled back; nothing persists.
-- Synthetic ids are fixed so failures are reproducible.
BEGIN;

INSERT INTO public.leagues (id, name, country) VALUES
  ('11111111-1111-4111-8111-111111111111', 'Fixture League A', 'Fixtureland'),
  ('22222222-2222-4222-8222-222222222222', 'Fixture League B', 'Fixtureland');
INSERT INTO public.teams (id, name, country) VALUES
  ('33333333-3333-4333-8333-333333333333', 'Fixture Team A', 'Fixtureland'),
  ('44444444-4444-4444-8444-444444444444', 'Fixture Team B', 'Fixtureland');

-- League A: past season, current season, next season (overlapping current).
INSERT INTO public.team_league_memberships (id, team_id, league_id, season, start_date, end_date, active) VALUES
  ('a0000000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', '2024-2025', DATE '2024-09-01', DATE '2025-05-31', true),
  ('a0000000-0000-4000-8000-000000000002', '33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', '2025-2026', DATE '2025-09-01', DATE '2026-05-31', true),
  ('a0000000-0000-4000-8000-000000000003', '44444444-4444-4444-8444-444444444444', '11111111-1111-4111-8111-111111111111', '2026-2027', DATE '2026-09-01', DATE '2027-05-31', true);
-- League B: single open-ended membership, no season text, no end date.
INSERT INTO public.team_league_memberships (id, team_id, league_id, season, start_date, end_date, active) VALUES
  ('b0000000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333', '22222222-2222-4222-8222-222222222222', NULL, DATE '2025-10-01', NULL, true);

DO $$
DECLARE r record;
BEGIN
  -- 1. Current-season resolution: mid-window picks the containing membership.
  SELECT * INTO r FROM public.derived_league_season_window('11111111-1111-4111-8111-111111111111', DATE '2026-01-15');
  ASSERT r.membership_id = 'a0000000-0000-4000-8000-000000000002', 'current season membership';
  ASSERT r.phase = 'in-season' AND r.season_label = '2025-2026', 'current season phase/label';

  -- 2. Off-season: between windows, the most recently ended season wins
  --    over the upcoming one only when nothing contains the date and the
  --    upcoming window has not started -- phase order prefers upcoming.
  SELECT * INTO r FROM public.derived_league_season_window('11111111-1111-4111-8111-111111111111', DATE '2026-07-01');
  ASSERT r.phase = 'upcoming' AND r.season_label = '2026-2027', 'off-season prefers upcoming window';

  -- 3. Before any window: earliest upcoming season.
  SELECT * INTO r FROM public.derived_league_season_window('11111111-1111-4111-8111-111111111111', DATE '2024-01-01');
  ASSERT r.phase = 'upcoming' AND r.season_label = '2024-2025', 'pre-history resolves to first upcoming';

  -- 4. After all windows: last completed season.
  SELECT * INTO r FROM public.derived_league_season_window('11111111-1111-4111-8111-111111111111', DATE '2028-01-01');
  ASSERT r.phase = 'last' AND r.season_label = '2026-2027', 'post-history resolves to last season';

  -- 5. Open-ended membership: null end_date stays in-season indefinitely and
  --    the label is derived from start_date (Oct 2025 -> 2025-2026).
  SELECT * INTO r FROM public.derived_league_season_window('22222222-2222-4222-8222-222222222222', DATE '2031-03-01');
  ASSERT r.phase = 'in-season' AND r.open_ended AND r.season_label = '2025-2026', 'open-ended membership';

  -- 6. Team-level resolution and label helper agree.
  SELECT * INTO r FROM public.derived_team_season_window('44444444-4444-4444-8444-444444444444', DATE '2026-01-15');
  ASSERT r.phase = 'upcoming' AND r.league_id = '11111111-1111-4111-8111-111111111111', 'team window';
  ASSERT public.derived_current_season_label('11111111-1111-4111-8111-111111111111', DATE '2026-01-15') = '2025-2026', 'label helper';

  -- 7. Unknown league resolves to no row, never an error.
  ASSERT NOT EXISTS (SELECT 1 FROM public.derived_league_season_window('99999999-9999-4999-8999-999999999999', DATE '2026-01-15')), 'unknown league empty';
END $$;

ROLLBACK;
