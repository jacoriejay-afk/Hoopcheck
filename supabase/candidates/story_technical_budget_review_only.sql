-- Review-only, default dark. Not an org-wide billing guarantee. Requires
-- authoritative current Supabase account allowance, storage/other-service
-- usage, and a reviewed protected worker before installing or enabling.
-- Never apply as a second installation or bypass the existing claim fences.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.claim_story_video_inspection()')
   AND md5(p.prosrc)='02f9e40d200ff7bd8a8a083c68ec0e04' AND pg_get_userbyid(p.proowner)='postgres'
   AND p.prosecdef AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS (SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.claim_story_video_transcode()')
   AND md5(p.prosrc)='76837afe97dfc7ebb52817d51cd17d6c' AND pg_get_userbyid(p.proowner)='postgres'
   AND p.prosecdef AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 THEN RAISE EXCEPTION 'Story claim functions drifted; reconcile exact live definitions'; END IF;
END $guard$;
CREATE TABLE hoopcheck_story_inspection.technical_budget_config (
 singleton boolean PRIMARY KEY CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 approved_month date,
 verified_at timestamptz,
 verified_until timestamptz,
 allowance_evidence_sha256 text CHECK(allowance_evidence_sha256 ~ '^[a-f0-9]{64}$'),
 -- App-specific conservative ceilings, NOT Supabase's actual plan quotas.
 -- Operator must set lower values within observed org-wide remaining headroom.
 max_monthly_egress_bytes bigint NOT NULL DEFAULT 0 CHECK(max_monthly_egress_bytes BETWEEN 0 AND 1000000000),
 max_lifetime_output_bytes bigint NOT NULL DEFAULT 0 CHECK(max_lifetime_output_bytes BETWEEN 0 AND 250000000),
 reserved_lifetime_output_bytes bigint NOT NULL DEFAULT 0 CHECK(reserved_lifetime_output_bytes BETWEEN 0 AND 250000000),
 CHECK (NOT enabled OR (approved_month IS NOT NULL AND verified_at IS NOT NULL AND verified_until IS NOT NULL
  AND verified_until>verified_at AND verified_until<=verified_at+interval '24 hours'
  AND allowance_evidence_sha256 IS NOT NULL AND max_monthly_egress_bytes>0 AND max_lifetime_output_bytes>0))
);
INSERT INTO hoopcheck_story_inspection.technical_budget_config(singleton) VALUES(true);
CREATE TABLE hoopcheck_story_inspection.technical_budget_months(
 month date PRIMARY KEY CHECK(EXTRACT(day FROM month)=1),
 reserved_egress_bytes bigint NOT NULL DEFAULT 0 CHECK(reserved_egress_bytes BETWEEN 0 AND 1000000000)
);
ALTER TABLE hoopcheck_story_inspection.technical_budget_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_story_inspection.technical_budget_months ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.technical_budget_config,hoopcheck_story_inspection.technical_budget_months FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_story_inspection.claim_with_technical_budget(p_stage text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE cfg hoopcheck_story_inspection.technical_budget_config%ROWTYPE;
 mo date; t timestamptz; used bigint; egress bigint; output bigint; result jsonb;
BEGIN
 IF current_setting('request.jwt.claims',true)::jsonb->>'role' IS DISTINCT FROM 'service_role' THEN
  RAISE EXCEPTION 'Service role required' USING ERRCODE='42501';
 END IF;
 -- A full inspection reads up to 50 MiB. Transcode reads up to 50 MiB
 -- input + exact readback up to 50 MiB MP4 and 1 MiB JPEG. At most 51
 -- MiB of new output storage per attempt. Reserve before returning claim.
 -- Never refund outstanding or ambiguous operations or reset lifetime
 -- output accounting on month rollover; retries consume another reservation.
 IF p_stage='inspection' THEN egress:=52428800;output:=0;
 ELSIF p_stage='transcode' THEN egress:=105906176;output:=53477376;
 ELSE RAISE EXCEPTION 'Unknown Story technical stage'; END IF;
 SELECT * INTO cfg FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','disabled'); END IF;
 t:=clock_timestamp(); mo:=(date_trunc('month',t AT TIME ZONE 'UTC'))::date;
 -- Leave room for the 10-minute hosted tick across both time/plan boundaries.
 IF (date_trunc('month',(t+interval '15 minutes') AT TIME ZONE 'UTC'))::date<>mo
 OR NOT cfg.enabled OR cfg.approved_month IS DISTINCT FROM mo
 OR cfg.verified_at IS NULL OR cfg.verified_at>t OR cfg.verified_until IS NULL OR cfg.verified_until<t+interval '10 minutes'
 OR cfg.verified_until>cfg.verified_at+interval '24 hours'
 OR cfg.allowance_evidence_sha256 IS NULL THEN RETURN jsonb_build_object('state','disabled'); END IF;
 INSERT INTO hoopcheck_story_inspection.technical_budget_months(month) VALUES(mo) ON CONFLICT DO NOTHING;
 SELECT reserved_egress_bytes INTO STRICT used FROM hoopcheck_story_inspection.technical_budget_months WHERE month=mo FOR UPDATE;
 IF used+egress>cfg.max_monthly_egress_bytes OR cfg.reserved_lifetime_output_bytes+output>cfg.max_lifetime_output_bytes
 THEN RETURN jsonb_build_object('state','disabled'); END IF;
 IF p_stage='inspection' THEN result:=public.claim_story_video_inspection();
 ELSE result:=public.claim_story_video_transcode(); END IF;
 IF result IS NULL OR coalesce(result->>'state','') NOT IN ('disabled','idle','leased') THEN
  RAISE EXCEPTION 'Unconfirmed Story claim; no lease or reservation committed';
 END IF;
 IF result->>'state'='leased' THEN
  IF result->>'id' IS NULL OR result->>'fence' IS NULL OR result->>'size_bytes' IS NULL
   OR (result->>'size_bytes')::bigint NOT BETWEEN 1 AND 52428800
  THEN RAISE EXCEPTION 'Malformed Story technical claim'; END IF;
  UPDATE hoopcheck_story_inspection.technical_budget_months SET reserved_egress_bytes=reserved_egress_bytes+egress WHERE month=mo;
  UPDATE hoopcheck_story_inspection.technical_budget_config SET reserved_lifetime_output_bytes=reserved_lifetime_output_bytes+output WHERE singleton;
 END IF;
 RETURN result;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.claim_with_technical_budget(text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.claim_story_video_inspection_budgeted() RETURNS jsonb
 LANGUAGE sql SECURITY DEFINER SET search_path='' AS $f$
 SELECT hoopcheck_story_inspection.claim_with_technical_budget('inspection')
$f$;
CREATE FUNCTION public.claim_story_video_transcode_budgeted() RETURNS jsonb
 LANGUAGE sql SECURITY DEFINER SET search_path='' AS $f$
 SELECT hoopcheck_story_inspection.claim_with_technical_budget('transcode')
$f$;
REVOKE ALL ON FUNCTION public.claim_story_video_inspection_budgeted(),public.claim_story_video_transcode_budgeted() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_story_video_inspection_budgeted(),public.claim_story_video_transcode_budgeted() TO service_role;
-- Route ordinary service-role technical claims through the budget. The
-- postgres-owned wrappers can still invoke the exact underlying functions.
-- No change to their bodies, completion/lookup functions, gates or jobs.
REVOKE EXECUTE ON FUNCTION public.claim_story_video_inspection(),public.claim_story_video_transcode() FROM service_role;
COMMIT;
