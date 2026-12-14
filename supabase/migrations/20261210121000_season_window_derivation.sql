-- BD-4: season-window derivation from public.team_league_memberships.
-- DERIVE-ONLY: this migration creates one view and three STABLE functions.
-- It creates NO tables, writes NO data, and changes NO existing object.
--
-- Source contract (verified against the restored production schema export,
-- hoopcheck-schema-full.sql SHA-256 b6c55d64...):
--   team_league_memberships(id uuid PK, team_id uuid FK->teams, league_id uuid
--   FK->leagues, season text, start_date date, end_date date,
--   active boolean NOT NULL DEFAULT true, created_at timestamptz)
--   UNIQUE (team_id, league_id, season); public SELECT policy for anon and
--   authenticated already exists, so the view uses security_invoker to keep
--   the caller's RLS view of the source rows.
--
-- Derivation rules (mirrored exactly by lib/season-derivation.ts and
-- apps/mobile/src/native/seasonWindows.ts; keep all three in sync):
--   * Effective window: start_date NULL means "no known start" (treated as
--     the distant past), end_date NULL means "open-ended" (distant future).
--   * Phase for a date D: 'in-season' when D is inside the effective window,
--     'upcoming' when the window starts after D, 'last' when it ended before D.
--   * Resolution picks exactly one membership per league (or per team):
--     in-season beats upcoming beats last; ties break deterministically by
--     active DESC, then (upcoming: earliest start; otherwise: latest end),
--     then latest start, then season label DESC, then membership id.
--   * Season label: the stored season text when present; otherwise derived
--     from start_date (a season starting Jul-Dec is labelled YYYY-(YYYY+1),
--     Jan-Jun is labelled (YYYY-1)-YYYY). NULL when neither is available.
--   * Inactive memberships (active = false) are never preferred over an
--     active one in the same phase, but remain eligible when nothing else
--     exists, so historical seasons still resolve during the off-season.

CREATE OR REPLACE VIEW public.derived_membership_windows
  WITH (security_invoker = true) AS
SELECT
  m.id AS membership_id,
  m.team_id,
  m.league_id,
  m.season,
  m.start_date,
  m.end_date,
  m.active,
  COALESCE(m.start_date, DATE '0001-01-01') AS effective_start,
  COALESCE(m.end_date, DATE '9999-12-31') AS effective_end,
  (m.start_date IS NULL OR m.end_date IS NULL) AS open_ended,
  COALESCE(
    m.season,
    CASE
      WHEN m.start_date IS NULL THEN NULL
      WHEN EXTRACT(MONTH FROM m.start_date) >= 7
        THEN EXTRACT(YEAR FROM m.start_date)::int::text || '-' || (EXTRACT(YEAR FROM m.start_date)::int + 1)::text
      ELSE (EXTRACT(YEAR FROM m.start_date)::int - 1)::text || '-' || EXTRACT(YEAR FROM m.start_date)::int::text
    END
  ) AS season_label
FROM public.team_league_memberships m;

COMMENT ON VIEW public.derived_membership_windows IS
  'BD-4 derive-only: team_league_memberships with effective (null-coalesced) season windows and a derived season label. No stored state.';

CREATE OR REPLACE FUNCTION public.derived_league_season_window(
  p_league_id uuid,
  p_on date DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  membership_id uuid,
  team_id uuid,
  league_id uuid,
  season text,
  season_label text,
  start_date date,
  end_date date,
  active boolean,
  open_ended boolean,
  phase text
)
LANGUAGE sql
STABLE
AS $$
  SELECT w.membership_id, w.team_id, w.league_id, w.season, w.season_label,
         w.start_date, w.end_date, w.active, w.open_ended,
         CASE
           WHEN p_on BETWEEN w.effective_start AND w.effective_end THEN 'in-season'
           WHEN w.effective_start > p_on THEN 'upcoming'
           ELSE 'last'
         END AS phase
  FROM public.derived_membership_windows w
  WHERE w.league_id = p_league_id AND p_league_id IS NOT NULL AND p_on IS NOT NULL
  ORDER BY
    CASE
      WHEN p_on BETWEEN w.effective_start AND w.effective_end THEN 0
      WHEN w.effective_start > p_on THEN 1
      ELSE 2
    END,
    w.active DESC,
    CASE WHEN w.effective_start > p_on THEN w.effective_start END ASC NULLS LAST,
    CASE WHEN w.effective_start <= p_on THEN w.effective_end END DESC NULLS LAST,
    w.effective_start DESC,
    w.season_label DESC NULLS LAST,
    w.membership_id
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.derived_team_season_window(
  p_team_id uuid,
  p_on date DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  membership_id uuid,
  team_id uuid,
  league_id uuid,
  season text,
  season_label text,
  start_date date,
  end_date date,
  active boolean,
  open_ended boolean,
  phase text
)
LANGUAGE sql
STABLE
AS $$
  SELECT w.membership_id, w.team_id, w.league_id, w.season, w.season_label,
         w.start_date, w.end_date, w.active, w.open_ended,
         CASE
           WHEN p_on BETWEEN w.effective_start AND w.effective_end THEN 'in-season'
           WHEN w.effective_start > p_on THEN 'upcoming'
           ELSE 'last'
         END AS phase
  FROM public.derived_membership_windows w
  WHERE w.team_id = p_team_id AND p_team_id IS NOT NULL AND p_on IS NOT NULL
  ORDER BY
    CASE
      WHEN p_on BETWEEN w.effective_start AND w.effective_end THEN 0
      WHEN w.effective_start > p_on THEN 1
      ELSE 2
    END,
    w.active DESC,
    CASE WHEN w.effective_start > p_on THEN w.effective_start END ASC NULLS LAST,
    CASE WHEN w.effective_start <= p_on THEN w.effective_end END DESC NULLS LAST,
    w.effective_start DESC,
    w.season_label DESC NULLS LAST,
    w.membership_id
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.derived_current_season_label(
  p_league_id uuid,
  p_on date DEFAULT CURRENT_DATE
)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT season_label FROM public.derived_league_season_window(p_league_id, p_on);
$$;

-- Least-privilege grants: read-only, mirroring the existing public-read
-- policy on team_league_memberships. No write grants are added anywhere.
GRANT SELECT ON public.derived_membership_windows TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.derived_league_season_window(uuid, date) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.derived_team_season_window(uuid, date) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.derived_current_season_label(uuid, date) TO anon, authenticated, service_role;
