-- REVIEW ONLY: Player Market held-state identity repair, 2026-12-05.
-- Source baseline: a9ca1c70120e8a2595549d44f040f9761595176f. Apply ONLY in a disposable actual-schema
-- transaction for signed Auth/PostgREST acceptance; no production authorization.
-- Read-only hosted inspection found jobs(text,integer,integer) already restored
-- and job_visible equivalent to repository source. Do not drop or recreate either.
-- Run with ON_ERROR_STOP in an explicit transaction; caller owns rollback.
-- This intentionally does not grant execution, change policies, or enable any gate.
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure('hoopcheck_player_market.actor()') AND pg_catalog.regexp_replace(p.prosrc,'[[:space:]]+','','g')=pg_catalog.regexp_replace($src0$
 SELECT p.id FROM public.profiles p
 JOIN auth.sessions s ON s.user_id=p.id AND s.id::text=auth.jwt()->>'session_id'
 WHERE p.id=auth.uid() AND p.is_adult IS TRUE AND p.moderation_status='normal'
 AND p.account_type IN ('player','coach','agent','scout','manager')
 AND (s.not_after IS NULL OR s.not_after>now())
 AND auth.jwt()->>'role'='authenticated'
 AND coalesce(auth.jwt()->>'is_anonymous','false')='false'
 AND NOT (auth.jwt() ? 'client_id')
 AND public.confirm_active_account_session() IS TRUE
 AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p.id AND d.status IN ('pending','processing','failed','completed'))
$src0$,'[[:space:]]+','','g')) THEN RAISE EXCEPTION 'Unexpected or missing definition: hoopcheck_player_market.actor()'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure('hoopcheck_player_market.jobs(text,integer,integer)') AND pg_catalog.regexp_replace(p.prosrc,'[[:space:]]+','','g')=pg_catalog.regexp_replace($src1$
 SELECT j.id,t.name,t.country,j.title,j.position,j.description,j.deadline FROM hoopcheck_player_market.opportunities j
 JOIN public.teams t ON t.id=j.team_id
 WHERE hoopcheck_player_market.job_visible(j.id,hoopcheck_player_market.actor())
 AND char_length(coalesce(p_position,''))<=40 AND (nullif(btrim(p_position),'') IS NULL OR lower(btrim(j.position))=lower(btrim(p_position)))
 ORDER BY j.deadline,j.id LIMIT greatest(1,least(coalesce(p_limit,24),50)) OFFSET greatest(0,least(coalesce(p_offset,0),10000))
$src1$,'[[:space:]]+','','g')) THEN RAISE EXCEPTION 'Unexpected or missing definition: hoopcheck_player_market.jobs(text,integer,integer)'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure('hoopcheck_player_market.job_visible(uuid,uuid)') AND pg_catalog.regexp_replace(p.prosrc,'[[:space:]]+','','g')=pg_catalog.regexp_replace($src2$
 SELECT p_viewer IS NOT NULL AND p_viewer=hoopcheck_player_market.actor() AND EXISTS(
 SELECT 1 FROM hoopcheck_player_market.opportunities j
 JOIN hoopcheck_player_market.recruiter_authorizations a USING(recruiter_id,team_id)
 JOIN public.teams t ON t.id=j.team_id
 WHERE j.id=p_job AND j.status='active' AND j.deadline>now()
 AND j.vacancy_verified_at IS NOT NULL AND j.moderation_approved_at IS NOT NULL AND NOT j.upfront_fee_required
 AND a.expires_at>now() AND t.active IS TRUE AND hoopcheck_player_market.eligible(j.recruiter_id,ARRAY['coach','agent','scout','manager'])
 AND hoopcheck_player_market.unblocked(p_viewer,j.recruiter_id))
$src2$,'[[:space:]]+','','g')) THEN RAISE EXCEPTION 'Unexpected or missing definition: hoopcheck_player_market.job_visible(uuid,uuid)'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure('hoopcheck_deletion_private.active_caller_session()') AND pg_catalog.regexp_replace(p.prosrc,'[[:space:]]+','','g')=pg_catalog.regexp_replace($src3$
 SELECT coalesce(
  auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated'
  AND coalesce(auth.jwt()->>'is_anonymous','false')='false'
  AND NOT (auth.jwt() ? 'client_id')
  AND hoopcheck_deletion_private.caller_not_frozen()
  AND EXISTS(SELECT 1 FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id
    WHERE s.id::text=auth.jwt()->>'session_id' AND s.user_id=auth.uid()
      AND (s.not_after IS NULL OR s.not_after>now())
      AND u.role='authenticated' AND (u.banned_until IS NULL OR u.banned_until<=now())),
  false)
$src3$,'[[:space:]]+','','g')) THEN RAISE EXCEPTION 'Unexpected or missing definition: hoopcheck_deletion_private.active_caller_session()'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure('public.confirm_active_account_session()') AND pg_catalog.regexp_replace(p.prosrc,'[[:space:]]+','','g')=pg_catalog.regexp_replace($src4$
 SELECT hoopcheck_deletion_private.active_caller_session()
$src4$,'[[:space:]]+','','g')) THEN RAISE EXCEPTION 'Unexpected or missing definition: public.confirm_active_account_session()'; END IF;
 IF pg_catalog.has_table_privilege('authenticated','auth.sessions','SELECT')
 OR pg_catalog.has_function_privilege('authenticated','public.player_market_execute(jsonb)','EXECUTE')
 OR pg_catalog.has_function_privilege('authenticated','hoopcheck_player_market.actor()','EXECUTE')
 OR NOT pg_catalog.has_function_privilege('authenticated','public.confirm_active_account_session()','EXECUTE')
 OR NOT pg_catalog.has_function_privilege('authenticated','hoopcheck_security.mfa_satisfied()','EXECUTE')
 THEN RAISE EXCEPTION 'Held-state permission baseline changed'; END IF;
END
$guard$;

-- Use the existing narrow session proof; no new SECURITY DEFINER or table grants.
CREATE OR REPLACE FUNCTION hoopcheck_player_market.actor()
RETURNS uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT p.id FROM public.profiles p
 WHERE p.id=auth.uid() AND p.is_adult IS TRUE AND p.moderation_status='normal'
 AND p.account_type IN ('player','coach','agent','scout','manager')
 AND auth.jwt()->>'role'='authenticated'
 AND coalesce(auth.jwt()->>'is_anonymous','false')='false'
 AND NOT (auth.jwt() ? 'client_id')
 AND public.confirm_active_account_session() IS TRUE
 AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p.id AND d.status IN ('pending','processing','failed','completed'))
$$;

DO $verify$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid='hoopcheck_player_market.actor()'::regprocedure AND (p.prosecdef OR p.prosrc LIKE '%auth.sessions%'))
 OR pg_catalog.has_table_privilege('authenticated','auth.sessions','SELECT')
 OR pg_catalog.has_function_privilege('authenticated','public.player_market_execute(jsonb)','EXECUTE')
 OR pg_catalog.has_function_privilege('authenticated','hoopcheck_player_market.actor()','EXECUTE')
 THEN RAISE EXCEPTION 'Security or hold regression'; END IF;
END
$verify$;

-- Required before any future combined activation package:
-- 1. Capture exact pre/post catalog including ACL, owner, functions and policies;
--    verify jobs and job_visible unchanged and rollback fingerprints identical.
-- 2. Stage actual Auth/PostgREST with production-equivalent roles and schema.
--    Authenticate real disposable player and recruiter accounts; never stub
--    session/MFA checks or grant auth.sessions access to authenticated.
-- 3. Under a separately reviewed disposable execution boundary, verify positive
--    player/recruiter calls, anonymous/fan/foreign/expired/revoked/frozen/banned/
--    deletion-pending/MFA-incomplete denials and cross-account isolation.
-- 4. Confirm visibility opt-in, bilateral block, quota atomicity and no direct
--    counter tampering; do not broaden profile/deletion-request table reads.
-- 5. Repeat all failed live acceptance cases and complete rollback evidence.
--    Only then seek explicit production authorization for a new combined package.
-- No migration ledger, environment variables, production roles or API flags change.
