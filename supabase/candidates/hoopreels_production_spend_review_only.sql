-- REVIEW ONLY: production HoopReels application-level Mux spend ledger.
-- Apply only after hoopreels_reviewed_media_worker_review_only.sql, with
-- intake and processing disabled. Mux dashboard alerts are not a hard cap;
-- this ledger is the durable counter the production worker reads before
-- claiming new work and writes after every completed chargeable step.
-- Nothing here enables processing, sets a cap, or records real spend.
BEGIN;
DO $guard$
BEGIN
 IF to_regclass('hoopcheck_reel_submission_private.config') IS NULL
 OR to_regclass('hoopcheck_reel_submission_private.production_mux_spend') IS NOT NULL
 OR to_regclass('hoopcheck_reel_submission_private.production_mux_spend_entries') IS NOT NULL
 THEN RAISE EXCEPTION 'Reel production spend baseline drift'; END IF;
END $guard$;
-- One row per UTC month. estimated_spend_usd is the worker's conservative
-- estimated ledger; provider_reported_usd is filled only by a separate
-- operator reconciliation against Mux usage readback and, when present, the
-- worker treats the larger figure as the effective spend.
CREATE TABLE hoopcheck_reel_submission_private.production_mux_spend (
 month text PRIMARY KEY CHECK(month ~ '^\d{4}-\d{2}$'),
 estimated_spend_usd numeric(10,2) NOT NULL DEFAULT 0 CHECK(estimated_spend_usd >= 0),
 provider_reported_usd numeric(10,2) CHECK(provider_reported_usd IS NULL OR provider_reported_usd >= 0),
 submissions integer NOT NULL DEFAULT 0 CHECK(submissions >= 0),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- Idempotency of record: one chargeable entry per post and kind. A retry
-- with the same amount is a no-op; a retry with a different amount is a
-- conflict the worker must surface as a reconciliation hold, never overwrite.
CREATE TABLE hoopcheck_reel_submission_private.production_mux_spend_entries (
 post_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('submission','moderation')),
 month text NOT NULL CHECK(month ~ '^\d{4}-\d{2}$'),
 amount_usd numeric(10,2) NOT NULL CHECK(amount_usd >= 0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (post_id, kind)
);
ALTER TABLE hoopcheck_reel_submission_private.production_mux_spend ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.production_mux_spend FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.production_mux_spend_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.production_mux_spend_entries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_reel_submission_private.production_mux_spend,hoopcheck_reel_submission_private.production_mux_spend_entries FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_reel_submission_private.read_production_mux_spend(p_month text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE r hoopcheck_reel_submission_private.production_mux_spend%ROWTYPE;
BEGIN
 IF p_month IS NULL OR p_month !~ '^\d{4}-\d{2}$' THEN RETURN NULL; END IF;
 SELECT * INTO r FROM hoopcheck_reel_submission_private.production_mux_spend WHERE month=p_month;
 IF NOT FOUND THEN
  RETURN jsonb_build_object('month',p_month,'estimated_spend_usd',0,'provider_reported_usd',NULL,'submissions',0);
 END IF;
 RETURN jsonb_build_object('month',r.month,'estimated_spend_usd',r.estimated_spend_usd,
  'provider_reported_usd',r.provider_reported_usd,'submissions',r.submissions);
END $f$;
CREATE FUNCTION hoopcheck_reel_submission_private.record_production_mux_spend(p_month text,p_post uuid,p_kind text,p_amount_usd numeric)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE existing numeric(10,2);
BEGIN
 IF p_month IS NULL OR p_month !~ '^\d{4}-\d{2}$' OR p_post IS NULL
 OR p_kind NOT IN ('submission','moderation')
 OR p_amount_usd IS NULL OR p_amount_usd < 0 OR p_amount_usd > 100 THEN RETURN false; END IF;
 SELECT amount_usd INTO existing FROM hoopcheck_reel_submission_private.production_mux_spend_entries
 WHERE post_id=p_post AND kind=p_kind;
 IF FOUND THEN RETURN existing = p_amount_usd; END IF;
 INSERT INTO hoopcheck_reel_submission_private.production_mux_spend(month) VALUES (p_month)
 ON CONFLICT (month) DO NOTHING;
 INSERT INTO hoopcheck_reel_submission_private.production_mux_spend_entries(post_id,kind,month,amount_usd)
 VALUES (p_post,p_kind,p_month,p_amount_usd);
 UPDATE hoopcheck_reel_submission_private.production_mux_spend
 SET estimated_spend_usd=estimated_spend_usd+p_amount_usd,
     submissions=submissions+(CASE WHEN p_kind='submission' THEN 1 ELSE 0 END),
     updated_at=clock_timestamp()
 WHERE month=p_month;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.read_production_mux_spend(text),hoopcheck_reel_submission_private.record_production_mux_spend(text,uuid,text,numeric) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.read_production_mux_spend(text),hoopcheck_reel_submission_private.record_production_mux_spend(text,uuid,text,numeric) TO service_role;
CREATE FUNCTION public.read_production_mux_spend(p_month text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.read_production_mux_spend(p_month)
$f$;
CREATE FUNCTION public.record_production_mux_spend(p_month text,p_post uuid,p_kind text,p_amount_usd numeric) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.record_production_mux_spend(p_month,p_post,p_kind,p_amount_usd)
$f$;
REVOKE ALL ON FUNCTION public.read_production_mux_spend(text),public.record_production_mux_spend(text,uuid,text,numeric) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_production_mux_spend(text),public.record_production_mux_spend(text,uuid,text,numeric) TO service_role;
COMMIT;
