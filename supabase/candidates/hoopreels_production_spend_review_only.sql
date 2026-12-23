-- REVIEW ONLY: production HoopReels application-level Mux spend ledger.
-- Apply only after hoopreels_reviewed_media_worker_review_only.sql, with
-- intake and processing disabled. Mux dashboard alerts are not a hard cap;
-- this ledger is the durable counter the production worker reads before
-- claiming new work and writes after every completed chargeable step.
-- Nothing here enables processing, sets a cap, or records real spend.
--
-- Reservation contract (atomic spend holds): before a billable operation
-- the worker calls reserve_production_mux_spend, which — inside one
-- transaction that locks the month row — refuses when the accrued total
-- (the larger of the estimated ledger and the provider-reported figure,
-- plus outstanding reservations) plus the new estimate would reach or
-- exceed the cap the worker passes in, and otherwise records a
-- 'reserved' entry. Two concurrent workers therefore cannot both pass
-- against the same headroom. record_production_mux_spend settles a
-- reservation (or records a completed charge directly), idempotently per
-- post + kind; release_production_mux_spend frees a reservation whose
-- operation provably never reached the provider. A reservation left
-- outstanding by an ambiguous outcome keeps counting against headroom
-- until an operator settles or releases it — it is never auto-expired.
-- record_production_mux_provider_reported is the usage-sync write path:
-- storage and delivery accrue at the provider between pre-call estimates,
-- so an operator reconciliation writes the provider-reported month-to-date
-- total here (raise-only) and the readback's effective figure takes the
-- larger of estimated and reported, plus outstanding reservations.
--
-- Fix 2026-12-23 (WS12 rehearsal findings F-2/F-3): the five private spend
-- functions below are SECURITY DEFINER, matching every other service
-- function in the Reel chain. As SECURITY INVOKER they could not touch the
-- spend tables through the production worker path, because this file
-- revokes all table privileges from service_role; the grants in this file
-- are unchanged (EXECUTE on the functions only, service_role only).
-- reserve_production_mux_spend also captures whether the (post, kind)
-- entry already exists BEFORE its aggregate SELECT: that SELECT always
-- returns one row, so it always set FOUND and sent every fresh reservation
-- down the UPDATE branch against zero rows while still reporting
-- 'reserved'.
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
-- state tracks the reservation lifecycle: 'reserved' (headroom held,
-- not yet accrued), 'recorded' (settled; amount included in the monthly
-- estimated total), 'released' (reservation freed without a charge;
-- neither accrued nor fence-consuming).
CREATE TABLE hoopcheck_reel_submission_private.production_mux_spend_entries (
 post_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('submission','moderation')),
 month text NOT NULL CHECK(month ~ '^\d{4}-\d{2}$'),
 amount_usd numeric(10,2) NOT NULL CHECK(amount_usd >= 0),
 state text NOT NULL DEFAULT 'recorded' CHECK(state IN ('reserved','recorded','released')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (post_id, kind)
);
ALTER TABLE hoopcheck_reel_submission_private.production_mux_spend ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.production_mux_spend FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.production_mux_spend_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.production_mux_spend_entries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_reel_submission_private.production_mux_spend,hoopcheck_reel_submission_private.production_mux_spend_entries FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_reel_submission_private.read_production_mux_spend(p_month text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_reel_submission_private.production_mux_spend%ROWTYPE; reserved numeric(10,2); lifetime integer;
BEGIN
 IF p_month IS NULL OR p_month !~ '^\d{4}-\d{2}$' THEN RETURN NULL; END IF;
 -- Outstanding reservations held against this month, and the lifetime
 -- submission count (reserved or recorded submission entries across all
 -- months; released reservations consumed neither spend nor fence).
 SELECT coalesce(sum(amount_usd),0) INTO reserved FROM hoopcheck_reel_submission_private.production_mux_spend_entries
 WHERE month=p_month AND state='reserved';
 SELECT count(*) INTO lifetime FROM hoopcheck_reel_submission_private.production_mux_spend_entries
 WHERE kind='submission' AND state IN ('reserved','recorded');
 SELECT * INTO r FROM hoopcheck_reel_submission_private.production_mux_spend WHERE month=p_month;
 IF NOT FOUND THEN
  RETURN jsonb_build_object('month',p_month,'estimated_spend_usd',0,'provider_reported_usd',NULL,
   'submissions',0,'reserved_usd',reserved,'lifetime_submissions',lifetime);
 END IF;
 RETURN jsonb_build_object('month',r.month,'estimated_spend_usd',r.estimated_spend_usd,
  'provider_reported_usd',r.provider_reported_usd,'submissions',r.submissions,
  'reserved_usd',reserved,'lifetime_submissions',lifetime);
END $f$;
-- Atomic check-and-hold. The month row is created if needed and locked
-- FOR UPDATE, serializing every reserve/record/release for the month, so
-- the cap decision and the hold land in the same transaction. Returns
-- {result:'reserved'|'already_recorded'|'refused'}; malformed input and
-- any conflicting state refuse.
CREATE FUNCTION hoopcheck_reel_submission_private.reserve_production_mux_spend(p_month text,p_post uuid,p_kind text,p_amount_usd numeric,p_cap_usd numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE e hoopcheck_reel_submission_private.production_mux_spend_entries%ROWTYPE;
 m hoopcheck_reel_submission_private.production_mux_spend%ROWTYPE; reserved numeric(10,2); accrued numeric(10,2); entry_exists boolean;
BEGIN
 IF p_month IS NULL OR p_month !~ '^\d{4}-\d{2}$' OR p_post IS NULL
 OR p_kind NOT IN ('submission','moderation')
 OR p_amount_usd IS NULL OR p_amount_usd < 0 OR p_amount_usd > 100
 OR p_cap_usd IS NULL OR p_cap_usd <= 0 OR p_cap_usd > 100 THEN RETURN jsonb_build_object('result','refused'); END IF;
 INSERT INTO hoopcheck_reel_submission_private.production_mux_spend(month) VALUES (p_month)
 ON CONFLICT (month) DO NOTHING;
 SELECT * INTO m FROM hoopcheck_reel_submission_private.production_mux_spend WHERE month=p_month FOR UPDATE;
 SELECT * INTO e FROM hoopcheck_reel_submission_private.production_mux_spend_entries
 WHERE post_id=p_post AND kind=p_kind;
 -- Capture existence NOW: the aggregate SELECT below always returns one
 -- row and would overwrite FOUND before the insert/update branch reads it.
 entry_exists:=FOUND;
 IF entry_exists THEN
  IF e.state='recorded' THEN RETURN jsonb_build_object('result','already_recorded'); END IF;
  -- An outstanding reservation is another invocation's hold (or an
  -- ambiguous outcome awaiting reconciliation): never double-hold.
  IF e.state='reserved' THEN RETURN jsonb_build_object('result','refused'); END IF;
 END IF;
 SELECT coalesce(sum(amount_usd),0) INTO reserved FROM hoopcheck_reel_submission_private.production_mux_spend_entries
 WHERE month=p_month AND state='reserved';
 accrued:=greatest(m.estimated_spend_usd,coalesce(m.provider_reported_usd,0))+reserved;
 -- Reaching or exceeding the cap refuses, matching the worker's pre-call
 -- decision (accrued + estimate must stay strictly below the cap).
 IF accrued+p_amount_usd >= p_cap_usd THEN RETURN jsonb_build_object('result','refused'); END IF;
 IF entry_exists THEN
  UPDATE hoopcheck_reel_submission_private.production_mux_spend_entries
  SET state='reserved',month=p_month,amount_usd=p_amount_usd WHERE post_id=p_post AND kind=p_kind;
 ELSE
  INSERT INTO hoopcheck_reel_submission_private.production_mux_spend_entries(post_id,kind,month,amount_usd,state)
  VALUES (p_post,p_kind,p_month,p_amount_usd,'reserved');
 END IF;
 RETURN jsonb_build_object('result','reserved');
END $f$;
CREATE FUNCTION hoopcheck_reel_submission_private.record_production_mux_spend(p_month text,p_post uuid,p_kind text,p_amount_usd numeric)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE e hoopcheck_reel_submission_private.production_mux_spend_entries%ROWTYPE;
BEGIN
 IF p_month IS NULL OR p_month !~ '^\d{4}-\d{2}$' OR p_post IS NULL
 OR p_kind NOT IN ('submission','moderation')
 OR p_amount_usd IS NULL OR p_amount_usd < 0 OR p_amount_usd > 100 THEN RETURN false; END IF;
 INSERT INTO hoopcheck_reel_submission_private.production_mux_spend(month) VALUES (p_month)
 ON CONFLICT (month) DO NOTHING;
 PERFORM 1 FROM hoopcheck_reel_submission_private.production_mux_spend WHERE month=p_month FOR UPDATE;
 SELECT * INTO e FROM hoopcheck_reel_submission_private.production_mux_spend_entries
 WHERE post_id=p_post AND kind=p_kind;
 IF FOUND THEN
  -- Already settled: idempotent only for the identical amount.
  IF e.state='recorded' THEN RETURN e.amount_usd = p_amount_usd; END IF;
  -- A reservation settles only for its exact held amount, and only into
  -- its own month; anything else is a conflict, never an overwrite.
  IF e.state='reserved' AND (e.amount_usd IS DISTINCT FROM p_amount_usd OR e.month IS DISTINCT FROM p_month) THEN RETURN false; END IF;
  IF e.state='reserved' THEN
   UPDATE hoopcheck_reel_submission_private.production_mux_spend_entries
   SET state='recorded' WHERE post_id=p_post AND kind=p_kind;
  ELSE
   -- Released earlier but the charge landed anyway (defensive path):
   -- record it in full rather than lose the accrual.
   UPDATE hoopcheck_reel_submission_private.production_mux_spend_entries
   SET state='recorded',month=p_month,amount_usd=p_amount_usd WHERE post_id=p_post AND kind=p_kind;
  END IF;
 ELSE
  INSERT INTO hoopcheck_reel_submission_private.production_mux_spend_entries(post_id,kind,month,amount_usd,state)
  VALUES (p_post,p_kind,p_month,p_amount_usd,'recorded');
 END IF;
 UPDATE hoopcheck_reel_submission_private.production_mux_spend
 SET estimated_spend_usd=estimated_spend_usd+p_amount_usd,
     submissions=submissions+(CASE WHEN p_kind='submission' THEN 1 ELSE 0 END),
     updated_at=clock_timestamp()
 WHERE month=p_month;
 RETURN true;
END $f$;
-- Frees an outstanding reservation without accruing. Recorded entries are
-- never released (the charge stands); missing or already-released entries
-- are an idempotent no-op success.
CREATE FUNCTION hoopcheck_reel_submission_private.release_production_mux_spend(p_post uuid,p_kind text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE e hoopcheck_reel_submission_private.production_mux_spend_entries%ROWTYPE;
BEGIN
 IF p_post IS NULL OR p_kind NOT IN ('submission','moderation') THEN RETURN false; END IF;
 SELECT * INTO e FROM hoopcheck_reel_submission_private.production_mux_spend_entries
 WHERE post_id=p_post AND kind=p_kind;
 IF NOT FOUND OR e.state<>'reserved' THEN RETURN true; END IF;
 INSERT INTO hoopcheck_reel_submission_private.production_mux_spend(month) VALUES (e.month)
 ON CONFLICT (month) DO NOTHING;
 PERFORM 1 FROM hoopcheck_reel_submission_private.production_mux_spend WHERE month=e.month FOR UPDATE;
 UPDATE hoopcheck_reel_submission_private.production_mux_spend_entries
 SET state='released' WHERE post_id=p_post AND kind=p_kind AND state='reserved';
 RETURN true;
END $f$;
-- Usage-sync write path (operator reconciliation): raises the
-- provider-reported month-to-date figure to the reconciled total priced
-- from the provider's own usage readback. Raise-only: a lower figure
-- never reopens headroom on the strength of a later, smaller report.
CREATE FUNCTION hoopcheck_reel_submission_private.record_production_mux_provider_reported(p_month text,p_amount_usd numeric)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE current numeric(10,2);
BEGIN
 IF p_month IS NULL OR p_month !~ '^\d{4}-\d{2}$'
 OR p_amount_usd IS NULL OR p_amount_usd < 0 OR p_amount_usd > 100000 THEN RETURN NULL; END IF;
 INSERT INTO hoopcheck_reel_submission_private.production_mux_spend(month) VALUES (p_month)
 ON CONFLICT (month) DO NOTHING;
 SELECT provider_reported_usd INTO current FROM hoopcheck_reel_submission_private.production_mux_spend
 WHERE month=p_month FOR UPDATE;
 IF current IS NULL OR p_amount_usd > current THEN
  UPDATE hoopcheck_reel_submission_private.production_mux_spend
  SET provider_reported_usd=p_amount_usd,updated_at=clock_timestamp() WHERE month=p_month;
  RETURN p_amount_usd;
 END IF;
 RETURN current;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.read_production_mux_spend(text),hoopcheck_reel_submission_private.record_production_mux_spend(text,uuid,text,numeric),hoopcheck_reel_submission_private.reserve_production_mux_spend(text,uuid,text,numeric,numeric),hoopcheck_reel_submission_private.release_production_mux_spend(uuid,text),hoopcheck_reel_submission_private.record_production_mux_provider_reported(text,numeric) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.read_production_mux_spend(text),hoopcheck_reel_submission_private.record_production_mux_spend(text,uuid,text,numeric),hoopcheck_reel_submission_private.reserve_production_mux_spend(text,uuid,text,numeric,numeric),hoopcheck_reel_submission_private.release_production_mux_spend(uuid,text),hoopcheck_reel_submission_private.record_production_mux_provider_reported(text,numeric) TO service_role;
CREATE FUNCTION public.read_production_mux_spend(p_month text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.read_production_mux_spend(p_month)
$f$;
CREATE FUNCTION public.record_production_mux_spend(p_month text,p_post uuid,p_kind text,p_amount_usd numeric) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.record_production_mux_spend(p_month,p_post,p_kind,p_amount_usd)
$f$;
CREATE FUNCTION public.reserve_production_mux_spend(p_month text,p_post uuid,p_kind text,p_amount_usd numeric,p_cap_usd numeric) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.reserve_production_mux_spend(p_month,p_post,p_kind,p_amount_usd,p_cap_usd)
$f$;
CREATE FUNCTION public.release_production_mux_spend(p_post uuid,p_kind text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.release_production_mux_spend(p_post,p_kind)
$f$;
CREATE FUNCTION public.record_production_mux_provider_reported(p_month text,p_amount_usd numeric) RETURNS numeric LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_reel_submission_private.record_production_mux_provider_reported(p_month,p_amount_usd)
$f$;
REVOKE ALL ON FUNCTION public.read_production_mux_spend(text),public.record_production_mux_spend(text,uuid,text,numeric),public.reserve_production_mux_spend(text,uuid,text,numeric,numeric),public.release_production_mux_spend(uuid,text),public.record_production_mux_provider_reported(text,numeric) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.read_production_mux_spend(text),public.record_production_mux_spend(text,uuid,text,numeric),public.reserve_production_mux_spend(text,uuid,text,numeric,numeric),public.release_production_mux_spend(uuid,text),public.record_production_mux_provider_reported(text,numeric) TO service_role;
COMMIT;
