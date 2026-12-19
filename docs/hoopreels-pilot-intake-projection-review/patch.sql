-- REVIEW ONLY: align list and get new-candidate projection with existing owner-pilot admission.
-- No activation, receipt/withdrawal changes, or changes to the insert trigger.
BEGIN;
DO $guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.oid=pg_catalog.to_regprocedure('hoopcheck_reel_submission_private.execute(text,uuid,boolean)')
      AND pg_catalog.md5(p.prosrc)='66cc1942c3a0151dd7fb7182b62ff31f'
  ) THEN RAISE EXCEPTION 'Reel intake projection baseline drift'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger t
    WHERE t.tgrelid=pg_catalog.to_regclass('hoopcheck_reel_submission_private.requests')
      AND t.tgname='reel_owner_pilot_intake' AND t.tgenabled='O' AND NOT t.tgisinternal
  ) THEN RAISE EXCEPTION 'Reel owner-pilot intake fence missing'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION hoopcheck_reel_submission_private.execute(p_action text, p_post uuid, p_consent boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE caller uuid:=auth.uid(); src record; result jsonb; intake_enabled boolean;
BEGIN
 IF caller IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=caller AND account_type='player' AND is_adult IS TRUE AND moderation_status='normal')
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=caller AND status IN ('pending','processing','failed','completed'))
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=caller)
 THEN RAISE EXCEPTION 'Reel submission unavailable' USING ERRCODE='42501';END IF;
 IF p_action IS NULL OR p_action NOT IN ('list','get','submit','withdraw') OR ((p_action='list') IS DISTINCT FROM (p_post IS NULL))
 OR ((p_action='submit') IS DISTINCT FROM (p_consent IS TRUE))
 THEN RAISE EXCEPTION 'Invalid Reel request' USING ERRCODE='22023';END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller::text,17001));
 -- Withdrawal never requires a paid subscription or an enabled intake flag.
 IF p_action='withdraw' THEN
  UPDATE hoopcheck_reel_submission_private.requests SET state='withdrawn',withdrawn_at=clock_timestamp()
  WHERE post_id=p_post AND owner_id=caller AND state='pending_review';
  IF NOT FOUND THEN RAISE EXCEPTION 'Withdrawal unavailable' USING ERRCODE='42501';END IF;
  RETURN jsonb_build_object('post_id',p_post,'state','withdrawn');
 END IF;
 SELECT enabled INTO intake_enabled FROM hoopcheck_reel_submission_private.config WHERE singleton FOR SHARE;
 intake_enabled:=coalesce(intake_enabled,false) AND public.can_use_unified_hoopfeed() IS TRUE;
 -- Keep existing receipts visible, but do not offer new intake in a held or full pilot.
 IF p_action IN ('list','get') THEN
  intake_enabled:=intake_enabled AND EXISTS(
   SELECT 1 FROM hoopcheck_reel_submission_private.owner_pilot_intake i
   WHERE i.singleton AND i.enabled AND i.owner_id=caller AND i.accepted_count<10
  );
 END IF;
 IF p_action IN ('list','get') THEN
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (
   SELECT p.id AS post_id,left(coalesce(p.body,''),160) AS caption,p.created_at,
    coalesce(r.state,'eligible') AS state
   FROM public.feed_posts p LEFT JOIN hoopcheck_reel_submission_private.requests r ON r.post_id=p.id AND r.owner_id=caller
   WHERE p.author_id=caller AND (p_action='list' OR p.id=p_post) AND (r.post_id IS NOT NULL OR (intake_enabled AND EXISTS(SELECT FROM hoopcheck_reel_submission_private.source(caller,p.id))))
   ORDER BY p.created_at DESC,p.id LIMIT 51
  ) q;
  IF jsonb_array_length(result)>50 THEN RAISE EXCEPTION 'Reel list exceeds bound';END IF;
  RETURN result;
 END IF;
 IF NOT intake_enabled THEN RAISE EXCEPTION 'Reel intake held' USING ERRCODE='42501';END IF;
 IF EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE post_id=p_post)
 OR (SELECT count(*) FROM hoopcheck_reel_submission_private.requests WHERE owner_id=caller AND state='pending_review')>=3
 OR (SELECT count(*) FROM hoopcheck_reel_submission_private.requests WHERE owner_id=caller AND created_at>clock_timestamp()-interval '24 hours')>=3
 THEN RAISE EXCEPTION 'Reel submission unavailable' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM public.feed_posts WHERE id=p_post AND author_id=caller FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reel submission unavailable' USING ERRCODE='42501';END IF;
 SELECT * INTO src FROM hoopcheck_reel_submission_private.source(caller,p_post);
 IF NOT FOUND THEN RAISE EXCEPTION 'Reel source unavailable' USING ERRCODE='42501';END IF;
 INSERT INTO hoopcheck_reel_submission_private.requests(post_id,owner_id,source_id,source_reference,source_version,source_updated_at,source_bytes,consent_version)
 VALUES(p_post,caller,src.source_id,src.source_reference,src.source_version,src.source_updated_at,src.source_bytes,'reel-processing-v1');
 RETURN jsonb_build_object('post_id',p_post,'state','pending_review');
END $function$
;
COMMIT;

