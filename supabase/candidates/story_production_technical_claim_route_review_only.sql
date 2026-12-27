-- Review only: Production credential-only budget tables already exist, never recreate them.
-- Do not remove story_production_credential_only_hold or enable any config.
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

DO $tables$
BEGIN
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='hoopcheck_story_inspection' AND c.relname IN ('technical_budget_config','technical_budget_months')
 AND c.relkind='r' AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres' AND c.relacl::text='{postgres=arwdDxtm/postgres}')<>2
 OR (SELECT md5(string_agg(x.conname||':'||pg_get_constraintdef(x.oid),E'\n' ORDER BY x.conname)) FROM pg_constraint x WHERE x.conrelid='hoopcheck_story_inspection.technical_budget_config'::regclass) IS DISTINCT FROM '806fc788801740efdcf12b3b06caf2af'
 OR (SELECT md5(string_agg(x.conname||':'||pg_get_constraintdef(x.oid),E'\n' ORDER BY x.conname)) FROM pg_constraint x WHERE x.conrelid='hoopcheck_story_inspection.technical_budget_months'::regclass) IS DISTINCT FROM 'e32cbeeedb17ce38dd841fa7c6fd1045'
 OR NOT EXISTS (SELECT 1 FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton AND NOT enabled AND approved_month IS NULL AND verified_at IS NULL AND verified_until IS NULL AND allowance_evidence_sha256 IS NULL AND max_monthly_egress_bytes=0 AND max_lifetime_output_bytes=0 AND reserved_lifetime_output_bytes=0)
 OR EXISTS (SELECT 1 FROM hoopcheck_story_inspection.technical_budget_months)
 THEN RAISE EXCEPTION 'Story credential-only budget state drifted; reconcile exact installed hold'; END IF;
END $tables$;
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
