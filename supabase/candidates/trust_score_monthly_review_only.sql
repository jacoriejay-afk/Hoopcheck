-- REVIEW ONLY: supplemental Trust Score v2 scope; do not deploy.
-- Must be staged by an independently approved isolated PG17 runner.
CREATE TABLE public.trust_score_monthly_snapshots (
  target_type text NOT NULL CHECK (target_type IN ('team','coach','womens-team')),
  target_id uuid NOT NULL,
  snapshot_day date NOT NULL,
  score integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  model_version text NOT NULL DEFAULT 'v2-utc-month' CHECK (model_version = 'v2-utc-month'),
  PRIMARY KEY (target_type,target_id,snapshot_day)
);
ALTER TABLE public.trust_score_monthly_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trust_score_monthly_snapshots FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trust_score_monthly_snapshots FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON TABLE public.trust_score_monthly_snapshots TO service_role;
CREATE POLICY monthly_score_service_read ON public.trust_score_monthly_snapshots
  FOR SELECT TO service_role USING (true);
CREATE POLICY monthly_score_service_insert ON public.trust_score_monthly_snapshots
  FOR INSERT TO service_role WITH CHECK (model_version = 'v2-utc-month');
-- No legacy backfill, activation flags, author identifiers or review timestamps.
