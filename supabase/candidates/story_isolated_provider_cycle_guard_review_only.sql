-- Review-only isolated Test counterpart to the production provider-cycle guard.
-- The existing postgres-only budget stays disabled. Never install as a migration.
-- This is a rollback rehearsal candidate, NEVER an ordinary migration.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
SET LOCAL search_path='';
-- Refuse every target except the exact isolated Test cluster before taking locks.
DO $target$
BEGIN
 IF current_user<>'postgres' OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR EXISTS(SELECT FROM pg_constraint WHERE conrelid='hoopcheck_story_inspection.technical_budget_config'::regclass
 AND conname='story_production_credential_only_hold')
 THEN RAISE EXCEPTION 'Non-Test or production target refused'; END IF;
END $target$;
LOCK TABLE hoopcheck_story_inspection.technical_budget_config,
 hoopcheck_story_inspection.technical_budget_months IN ACCESS EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF (SELECT count(*) FROM (VALUES
 ('hoopcheck_story_inspection.claim_with_technical_budget(text)','e69208ad5b8bba42caf18ee47715d8bc','f7f842a913771578d3aa89193405e2d6',false,'v','{postgres=X/postgres}'),
 ('public.claim_story_video_inspection()','02f9e40d200ff7bd8a8a083c68ec0e04','372b8f10aef7109c203ecccd99b4d0ef',true,'v','{postgres=X/postgres}'),
 ('public.claim_story_video_inspection_budgeted()','80ee98d8bb0fdc889dd1e65a99e525f7','40f3fabdc21f40378dd605137e9dd392',true,'v','{postgres=X/postgres,service_role=X/postgres}'),
 ('public.claim_story_video_transcode()','76837afe97dfc7ebb52817d51cd17d6c','62be697b51df20af5e6cc1a4d034e632',true,'v','{postgres=X/postgres}'),
 ('public.claim_story_video_transcode_budgeted()','d7123c5d396ed2aa7df87956d99de29a','de1e0fcdc1dc2e3ddd341b164daedac1',true,'v','{postgres=X/postgres,service_role=X/postgres}')
 ) v(sig,body,definition,definer,vol,acl) JOIN pg_proc p ON p.oid=to_regprocedure(v.sig)
 WHERE md5(p.prosrc)=v.body AND md5(pg_get_functiondef(p.oid))=v.definition
 AND p.prosecdef=v.definer AND p.provolatile::text=v.vol AND p.proacl::text=v.acl
 AND pg_get_userbyid(p.proowner)='postgres' AND p.proconfig=ARRAY['search_path=""'])<>5
 THEN RAISE EXCEPTION 'Story installed claim definitions/ACL drift'; END IF;
 IF EXISTS(SELECT FROM pg_constraint WHERE conrelid='hoopcheck_story_inspection.technical_budget_config'::regclass
 AND conname='story_production_credential_only_hold')
 OR EXISTS(SELECT FROM pg_attribute WHERE attrelid='hoopcheck_story_inspection.technical_budget_config'::regclass
 AND attnum>0 AND NOT attisdropped AND attname IN ('provider_cycle_start_at','provider_cycle_end_at'))
 OR to_regprocedure('hoopcheck_story_inspection.technical_budget_window_ok(date,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz)') IS NOT NULL
 OR to_regprocedure('hoopcheck_story_inspection.technical_budget_capacity_ok(numeric,numeric,numeric,numeric,numeric,numeric)') IS NOT NULL
 THEN RAISE EXCEPTION 'Story provider-cycle candidate already present or drifted'; END IF;
END $guard$;
DO $tables$
BEGIN
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='hoopcheck_story_inspection' AND c.relname IN ('technical_budget_config','technical_budget_months')
 AND c.relkind='r' AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres' AND c.relacl::text='{postgres=arwdDxtm/postgres}')<>2
 OR (SELECT md5(string_agg(x.conname||':'||pg_get_constraintdef(x.oid),E'\n' ORDER BY x.conname)) FROM pg_constraint x WHERE x.conrelid='hoopcheck_story_inspection.technical_budget_config'::regclass) IS DISTINCT FROM '99bbfd6ec52263768a2ac8d90e1ef6a5'
 OR (SELECT md5(string_agg(x.conname||':'||pg_get_constraintdef(x.oid),E'\n' ORDER BY x.conname)) FROM pg_constraint x WHERE x.conrelid='hoopcheck_story_inspection.technical_budget_months'::regclass) IS DISTINCT FROM 'e32cbeeedb17ce38dd841fa7c6fd1045'
 OR NOT EXISTS (SELECT 1 FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton AND NOT enabled AND approved_month IS NULL AND verified_at IS NULL AND verified_until IS NULL AND allowance_evidence_sha256 IS NULL AND max_monthly_egress_bytes=0 AND max_lifetime_output_bytes=0 AND reserved_lifetime_output_bytes=0)
 OR EXISTS (SELECT 1 FROM hoopcheck_story_inspection.technical_budget_months)
 THEN RAISE EXCEPTION 'Story credential-only budget state drifted; reconcile exact installed hold'; END IF;
END $tables$;

ALTER TABLE hoopcheck_story_inspection.technical_budget_config
 ADD COLUMN provider_cycle_start_at timestamptz,
 ADD COLUMN provider_cycle_end_at timestamptz,
 ADD CONSTRAINT story_provider_cycle_evidence_shape CHECK (
  (provider_cycle_start_at IS NULL AND provider_cycle_end_at IS NULL)
  OR (provider_cycle_start_at IS NOT NULL AND provider_cycle_end_at IS NOT NULL
   AND provider_cycle_end_at>provider_cycle_start_at AND provider_cycle_end_at<=provider_cycle_start_at+interval '840 hours')),
 ADD CONSTRAINT story_provider_cycle_required_if_enabled CHECK (NOT enabled OR (
  provider_cycle_start_at IS NOT NULL AND provider_cycle_end_at IS NOT NULL
  AND verified_at IS NOT NULL AND verified_until IS NOT NULL
  AND provider_cycle_start_at<=verified_at AND verified_until<=provider_cycle_end_at));
CREATE FUNCTION hoopcheck_story_inspection.technical_budget_window_ok(
 p_anchor_month date,p_cycle_start timestamptz,p_cycle_end timestamptz,
 p_verified_at timestamptz,p_verified_until timestamptz,p_now timestamptz)
 RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $window$
 SELECT coalesce(
 p_anchor_month=(date_trunc('month',p_now AT TIME ZONE 'UTC'))::date
 AND (date_trunc('month',(p_now+interval '15 minutes') AT TIME ZONE 'UTC'))::date=p_anchor_month
 AND p_cycle_start<=p_verified_at AND p_verified_at<=p_now
 AND p_cycle_end>p_cycle_start AND p_cycle_end<=p_cycle_start+interval '840 hours'
 AND p_verified_until>p_verified_at AND p_verified_until<=p_verified_at+interval '24 hours'
 AND p_verified_until<=p_cycle_end AND p_now+interval '15 minutes'<p_verified_until
 AND p_now+interval '15 minutes'<p_cycle_end,false)
$window$;
CREATE FUNCTION hoopcheck_story_inspection.technical_budget_capacity_ok(
 p_used numeric,p_egress numeric,p_output_used numeric,p_output numeric,p_egress_cap numeric,p_output_cap numeric)
 RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $capacity$
 SELECT coalesce(p_used>=0 AND p_egress>0 AND p_output_used>=0 AND p_output>=0
 AND p_egress_cap>0 AND p_output_cap>0
 AND p_used+p_egress<=p_egress_cap AND p_output_used+p_output<=p_output_cap,false)
$capacity$;
REVOKE ALL ON FUNCTION hoopcheck_story_inspection.technical_budget_window_ok(date,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz),
 hoopcheck_story_inspection.technical_budget_capacity_ok(numeric,numeric,numeric,numeric,numeric,numeric)
 FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION hoopcheck_story_inspection.claim_with_technical_budget(p_stage text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE cfg hoopcheck_story_inspection.technical_budget_config%ROWTYPE;
 mo date; t timestamptz; used numeric; egress bigint; output bigint; result jsonb;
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
 -- Approval is one non-renewing window inside a verified provider cycle.
 -- UTC month is only the existing ledger partition; no fresh quota at rollover.
 IF NOT cfg.enabled OR cfg.allowance_evidence_sha256 IS NULL OR NOT
 hoopcheck_story_inspection.technical_budget_window_ok(cfg.approved_month,cfg.provider_cycle_start_at,
 cfg.provider_cycle_end_at,cfg.verified_at,cfg.verified_until,t)
 THEN RETURN jsonb_build_object('state','disabled'); END IF;
 -- The config row is already locked for every claim. Count every historical
 -- reservation, including ambiguous attempts and earlier provider cycles.
 -- The legacy cap name is retained for compatibility: it is a cumulative cap.
 SELECT coalesce(sum(reserved_egress_bytes),0) INTO used FROM hoopcheck_story_inspection.technical_budget_months;
 IF NOT hoopcheck_story_inspection.technical_budget_capacity_ok(used,egress,cfg.reserved_lifetime_output_bytes,output,
 cfg.max_monthly_egress_bytes,cfg.max_lifetime_output_bytes)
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
  INSERT INTO hoopcheck_story_inspection.technical_budget_months AS ledger(month,reserved_egress_bytes) VALUES(mo,egress)
  ON CONFLICT(month) DO UPDATE SET reserved_egress_bytes=ledger.reserved_egress_bytes+EXCLUDED.reserved_egress_bytes;
  UPDATE hoopcheck_story_inspection.technical_budget_config SET reserved_lifetime_output_bytes=reserved_lifetime_output_bytes+output WHERE singleton;
 END IF;
 RETURN result;
END $f$;

DO $still_dark$
BEGIN
 IF EXISTS(SELECT FROM pg_constraint WHERE conrelid='hoopcheck_story_inspection.technical_budget_config'::regclass
 AND conname='story_production_credential_only_hold')
 OR (SELECT count(*) FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton AND NOT enabled
 AND provider_cycle_start_at IS NULL AND provider_cycle_end_at IS NULL AND approved_month IS NULL
 AND verified_at IS NULL AND verified_until IS NULL AND allowance_evidence_sha256 IS NULL
 AND max_monthly_egress_bytes=0 AND max_lifetime_output_bytes=0 AND reserved_lifetime_output_bytes=0)<>1
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.technical_budget_months)
 OR EXISTS(SELECT FROM pg_proc p WHERE p.oid IN (
 'hoopcheck_story_inspection.claim_with_technical_budget(text)'::regprocedure,
 'hoopcheck_story_inspection.technical_budget_window_ok(date,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz)'::regprocedure,
 'hoopcheck_story_inspection.technical_budget_capacity_ok(numeric,numeric,numeric,numeric,numeric,numeric)'::regprocedure)
 AND (p.proacl::text IS DISTINCT FROM '{postgres=X/postgres}' OR pg_get_userbyid(p.proowner)<>'postgres' OR p.prosecdef))
 THEN RAISE EXCEPTION 'Story candidate did not preserve forced-dark state'; END IF;
END $still_dark$;
ROLLBACK;
