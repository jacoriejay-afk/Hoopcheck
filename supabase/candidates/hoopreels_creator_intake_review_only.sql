-- REVIEW ONLY. Stages bounded intake by eligible adult creators across roles.
-- No processing, review worker, publication, storage or deployment activation.
-- Fix 2026-12-23 (WS12 rehearsal finding F-1): the trigger function installed
-- below is the single converged intake body shared verbatim with
-- hoopreels_member_intake_review_only.sql (owner-pilot lane, then creator
-- lane, then the member self-service lane, each under its original
-- conditions). The guard accepts the fence body, the retired member-only
-- body, or that converged body, so this candidate and the member candidate
-- install in either order; the creator_intake existence check makes
-- re-application fail closed.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure('hoopcheck_reel_submission_private.execute(text,uuid,boolean)')
  AND pg_catalog.md5(p.prosrc)='66cc1942c3a0151dd7fb7182b62ff31f')
 OR NOT EXISTS (SELECT FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure('hoopcheck_reel_submission_private.enforce_owner_pilot_intake()')
  AND pg_catalog.md5(p.prosrc) IN ('69f0bb36d95909fd2c167599db14a6d5','966265e992d44f7dee632d046b757ffd','0a285c1be5fc4c5a3a1ac131a75a2f02'))
 OR pg_catalog.to_regclass('hoopcheck_reel_submission_private.creator_intake') IS NOT NULL
 OR NOT EXISTS (SELECT FROM pg_catalog.pg_trigger t WHERE t.tgrelid=pg_catalog.to_regclass('hoopcheck_reel_submission_private.requests')
  AND t.tgname='reel_owner_pilot_intake' AND t.tgfoid=pg_catalog.to_regprocedure('hoopcheck_reel_submission_private.enforce_owner_pilot_intake()') AND t.tgenabled='O' AND NOT t.tgisinternal)
 OR pg_catalog.to_regclass('public.creator_profiles') IS NULL
 THEN RAISE EXCEPTION 'Creator Reel intake baseline drift'; END IF;
END $guard$;
CREATE TABLE hoopcheck_reel_submission_private.creator_intake (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 intake_limit integer NOT NULL DEFAULT 0 CHECK(intake_limit BETWEEN 0 AND 10),
 accepted_count integer NOT NULL DEFAULT 0 CHECK(accepted_count BETWEEN 0 AND 10)
);
INSERT INTO hoopcheck_reel_submission_private.creator_intake DEFAULT VALUES;
ALTER TABLE hoopcheck_reel_submission_private.creator_intake ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_reel_submission_private.creator_intake FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_reel_submission_private.creator_intake_open(p_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_reel_submission_private.creator_intake i
 JOIN hoopcheck_reel_submission_private.config c USING(singleton)
 JOIN public.profiles p ON p.id=p_owner
 JOIN public.creator_profiles cp ON cp.profile_id=p.id
 WHERE i.singleton AND i.enabled AND i.accepted_count<i.intake_limit
   AND c.enabled AND NOT c.worker_enabled AND NOT c.publication_enabled AND c.lifetime_budget=0
   AND p.account_type IS NOT NULL AND p.is_adult IS TRUE AND p.moderation_status='normal' AND cp.is_published IS TRUE)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.creator_intake_open(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Durable server-side eligibility for the Studio. No arbitrary account argument or user data.
CREATE FUNCTION public.my_creator_reel_workspace_enabled()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated'
 AND coalesce(auth.jwt()->>'is_anonymous','false')='false' AND NOT(auth.jwt() ? 'client_id')
 AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=auth.uid() AND d.status IN ('pending','processing','failed','completed'))
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=auth.uid())
 AND EXISTS(SELECT FROM public.profiles p WHERE p.id=auth.uid() AND p.is_adult IS TRUE AND p.moderation_status='normal')
 AND ((public.can_use_unified_hoopfeed() IS TRUE AND hoopcheck_reel_submission_private.creator_intake_open(auth.uid()))
   OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests r WHERE r.owner_id=auth.uid())),false)
$f$;
REVOKE ALL ON FUNCTION public.my_creator_reel_workspace_enabled() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.my_creator_reel_workspace_enabled() TO authenticated;

CREATE OR REPLACE FUNCTION hoopcheck_reel_submission_private.execute(p_action text,p_post uuid,p_consent boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE caller uuid:=auth.uid(); src record; result jsonb; intake_enabled boolean;
BEGIN
 IF caller IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM public.profiles p WHERE p.id=caller AND p.is_adult IS TRUE AND p.moderation_status='normal'
   AND (p.account_type='player'
     OR hoopcheck_reel_submission_private.creator_intake_open(caller)
     OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests r WHERE r.owner_id=caller)))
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
 intake_enabled:=coalesce(intake_enabled,false) AND public.can_use_unified_hoopfeed() IS TRUE
 AND (EXISTS(SELECT FROM hoopcheck_reel_submission_private.owner_pilot_intake i JOIN public.profiles p ON p.id=i.owner_id
             WHERE i.singleton AND i.enabled AND i.owner_id=caller AND i.accepted_count<10 AND p.account_type='player')
      OR hoopcheck_reel_submission_private.creator_intake_open(caller));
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
END $f$;

-- Converged intake body (installed verbatim by the member candidate too):
-- the existing owner pilot is consumed first; broad creator intake has its
-- own non-refundable cap; the member self-service lane is the final
-- fallback. The creator lane is skipped while the creator candidate has not
-- installed its table, so this body is safe in every installation order.
-- The guarded UPDATEs serialize at the caps; throwing rolls the submission
-- back.
CREATE OR REPLACE FUNCTION hoopcheck_reel_submission_private.enforce_owner_pilot_intake()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 UPDATE hoopcheck_reel_submission_private.owner_pilot_intake i
 SET accepted_count=i.accepted_count+1
 WHERE i.singleton AND i.enabled AND i.owner_id=NEW.owner_id AND i.accepted_count<10
 AND EXISTS(SELECT FROM public.profiles p WHERE p.id=NEW.owner_id AND p.account_type='player');
 IF FOUND THEN RETURN NEW; END IF;
 IF pg_catalog.to_regclass('hoopcheck_reel_submission_private.creator_intake') IS NOT NULL THEN
  UPDATE hoopcheck_reel_submission_private.creator_intake i
  SET accepted_count=i.accepted_count+1
  WHERE i.singleton AND i.enabled AND i.accepted_count<i.intake_limit
  AND hoopcheck_reel_submission_private.creator_intake_open(NEW.owner_id);
  IF FOUND THEN RETURN NEW; END IF;
 END IF;
 UPDATE hoopcheck_reel_submission_private.owner_pilot_intake i
 SET accepted_count=i.accepted_count+1
 WHERE i.singleton AND i.enabled AND NEW.owner_id=auth.uid() AND auth.role()='authenticated' AND i.accepted_count<10;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reel pilot intake unavailable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $f$;
COMMIT;
