-- ============================================================================
-- Player Market least-privilege adapter -- FORWARD-ONLY, REVIEW ONLY.
-- NOT APPLIED. Requires separate owner authorization before anyone applies it
-- to production. Single finalized adapter package for Workstream 1
-- (Stage 2, Item B). Reconciles the review-only Player Market candidates with
-- the production baseline audited 2026-12-04 and supplies the pieces those
-- candidates deliberately withheld: the quota dispatcher, the transactional
-- quota tables and helper, the live RLS authorization predicates, the
-- least-privilege grants to the authenticated role, and two narrow read
-- policies on shared tables that the authorization predicates need in order
-- to be genuinely bilateral.
--
-- PRODUCTION BASELINE AUDITED 2026-12-04 (fresh schema dump, 21,562 lines):
--   * All eight Player Market tables already exist in production, RLS enabled
--     AND forced, zero policies, only the postgres owner holds privileges.
--   * The production dispatcher (hoopcheck_player_market.execute_operation)
--     is the REVIEW-ONLY version (plain CASE dispatch, no input whitelist,
--     no quota reservation). The production actor() is the production version
--     (session + MFA + frozen/deletion checks) and works correctly.
--   * The quota tables and consume_operation_quota DO NOT exist in production.
--   * The public wrapper public.player_market_execute(jsonb) exists and is
--     still held: only postgres holds EXECUTE (no grant to anon,
--     authenticated or service_role). This adapter is the first grant of it.
--   * No discover() defect: the function references the p_region PARAMETER,
--     not a p.region column (public.profiles has no region column). Verified
--     by a working discover() call returning the fixture player.
--   * public.profiles grants column-level SELECT to authenticated for 54 of
--     59 columns, including account_type, moderation_status,
--     profile_visibility, username, position, is_adult. The five withheld
--     columns (birthdate, avatar_moderation_note, moderation_updated_by,
--     research_preferences, stripe_identity_verification_session_id) are NOT
--     touched by this adapter.
--
-- WHAT THIS FILE DOES (in order):
--   1. Guards: fail fast unless the audited baseline objects exist.
--   2. Quota tables (operation_quota_limits, operation_quota_counters) and
--      consume_operation_quota(text) -- from
--      player_market_transactional_quota_review_only.sql with ONE deliberate
--      deviation, rehearsed and recorded 2026-12-04: the cap lookup drops
--      FOR SHARE. With RLS enabled and forced and only a SELECT policy on
--      operation_quota_limits, PostgreSQL checks the UPDATE policy for a
--      row-locking clause; with no UPDATE policy the locked row is invisible
--      (0 rows), so every quota reservation returned 'exhausted' (54000).
--      Adding an UPDATE policy would let authenticated change the caps, so
--      the lock is removed instead. The cap rows are owner-managed and
--      effectively static; the concurrency control is the atomic counters
--      upsert (ON CONFLICT with the conditional WHERE), which is unchanged.
--      RLS enabled and forced, REVOKE ALL.
--   3. Proposed quota limits (15 rows). PROPOSED VALUES -- the owner must
--      approve the limits before application; re-application never overwrites
--      an approved value (INSERT ... ON CONFLICT DO NOTHING).
--      Reads 200/day: discover, jobs, my_applications, recruiter_teams,
--      recruiter_jobs, recruiter_applicants, my_alert_preferences,
--      my_matching_alerts. Writes 50/day: set_availability, apply, save_job,
--      save_player, draft_job, recruiter_transition, set_alert_preferences.
--      Exempt (no quota consumed, no limit row): withdraw, close_job,
--      dismiss_alert.
--   4. Replaces hoopcheck_player_market.execute_operation(jsonb) with the
--      quota dispatcher -- verbatim from
--      player_market_dispatch_quota_forward_review_only.sql (input whitelist,
--      per-op role rules, quota reservation, failed-mutation rollback).
--   5. Live RLS authorization predicates on all ten Player Market tables
--      (the eight existing tables plus the two quota tables). No policy
--      reads a table whose policy reads back -- no cycles. The opportunities
--      public-read predicate is inlined (it does NOT call job_visible(),
--      which reads opportunities and would recurse), and the applications
--      recruiter branch reads opportunities one way only.
--   6. Two narrow read policies on SHARED tables (the only changes this file
--      makes outside hoopcheck_player_market):
--      (a) public.user_blocks: user_blocks_pm_bilateral_read -- SELECT for
--          authenticated where blocked_id = auth.uid(). The existing policy
--          only permits blocker_id = auth.uid(), so without this the
--          bilateral unblocked() check cannot see a block placed against the
--          viewer and discover() would leak a blocked player's profile.
--      (b) public.account_deletion_requests:
--          account_deletion_requests_pm_eligibility_read -- SELECT for
--          authenticated where status IN ('pending','processing','failed',
--          'completed'). eligible() must see whether a TARGET user (not
--          just the caller) has an active deletion request; the existing
--          policy only permits the caller's own rows. This reveals only the
--          existence of an active deletion request, not cancelled ones.
--   7. Least-privilege grants, to the authenticated role ONLY (the HTTP route
--      app/api/player-market/route.ts calls the wrapper with the caller's own
--      JWT, so there is no separate database execution role; the caller role
--      is authenticated). anon, service_role and PUBLIC stay revoked.
--      USAGE on schema hoopcheck_player_market; EXECUTE on the wrapper, the
--      dispatcher, consume_operation_quota, actor(), eligible(), unblocked(),
--      job_visible(), recruiter_for() and every operation function; table
--      privileges per the per-table list in section 7.
--   8. Verification DO block: asserts the post-apply state and raises on any
--      mismatch (quota tables and helper present, dispatcher is the quota
--      version, 15 limit rows, every named policy present, authenticated
--      holds EXECUTE on the wrapper and dispatcher, anon and service_role
--      hold none, both shared-table policies present).
--
-- TEST IMPACT (recorded, not silently changed):
--   supabase/tests/player_market_session_mfa_isolated.sql asserts that
--   anon/authenticated/service_role hold NO EXECUTE on actor() or on
--   public.player_market_execute(jsonb) ("Execution grant leaked"). That
--   assertion describes the PRE-authorization (still-held) state. After this
--   adapter is applied, the authenticated EXECUTE grant is intentional, so
--   that test must be updated to assert the post-authorization grant set
--   (authenticated EXECUTE, anon/service_role still none). Do not apply this
--   adapter without updating that assertion.
--
-- ROLLBACK (exact; run as the same privileged role that applied this file):
--   * Revoke the grants: REVOKE EXECUTE ON FUNCTION
--     public.player_market_execute(jsonb) FROM authenticated; REVOKE EXECUTE
--     ON ALL FUNCTIONS IN SCHEMA hoopcheck_player_market FROM authenticated;
--     REVOKE USAGE ON SCHEMA hoopcheck_player_market FROM authenticated;
--     REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_player_market FROM
--     authenticated;
--   * Drop the policies this file created (DROP POLICY IF EXISTS <name> ON
--     <table> for each policy in sections 5 and 6).
--   * Restore the dispatcher: re-apply
--     supabase/candidates/player_market_dispatch_review_only.sql (the plain
--     CASE dispatcher) with CREATE OR REPLACE.
--   * Drop the quota objects: DROP FUNCTION IF EXISTS
--     hoopcheck_player_market.consume_operation_quota(text); DROP TABLE IF
--     EXISTS hoopcheck_player_market.operation_quota_counters; DROP TABLE IF
--     EXISTS hoopcheck_player_market.operation_quota_limits; (Dropping the
--     counters deletes the usage history; export the counters before dropping
--     if an audit trail is needed.)
--   * This file creates no rows in the eight existing Player Market tables
--     and deletes none, so no data restore is needed for them. The 15 limit
--     rows are removed by dropping operation_quota_limits.
--   * The HTTP route stays hard-held independently: MARKET_DATABASE_ACCEPTED
--     is false in app/api/player-market/route.ts, so revoking the grants
--     alone does not re-open the route, and the route hold alone does not
--     substitute for revoking the grants.
--
-- Reference counts: 8 existing PM tables reconciled; 2 quota tables added;
-- 15 proposed limit rows; 1 dispatcher replaced; 10 PM tables given RLS
-- predicates; 2 shared-table read policies added; 0 rows deleted; 0 rows
-- inserted into the eight existing PM tables.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Section 1. Guards: fail fast unless the audited baseline objects exist.
-- ---------------------------------------------------------------------------
DO $guard$
BEGIN
  IF to_regclass('hoopcheck_player_market.availability') IS NULL
     OR to_regclass('hoopcheck_player_market.recruiter_authorizations') IS NULL
     OR to_regclass('hoopcheck_player_market.opportunities') IS NULL
     OR to_regclass('hoopcheck_player_market.applications') IS NULL
     OR to_regclass('hoopcheck_player_market.saved_opportunities') IS NULL
     OR to_regclass('hoopcheck_player_market.saved_players') IS NULL
     OR to_regclass('hoopcheck_player_market.alert_preferences') IS NULL
     OR to_regclass('hoopcheck_player_market.dismissed_alerts') IS NULL THEN
    RAISE EXCEPTION 'Player Market adapter guard: one or more of the eight production PM tables is missing';
  END IF;
  IF to_regprocedure('hoopcheck_player_market.execute_operation(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Player Market adapter guard: hoopcheck_player_market.execute_operation(jsonb) is missing';
  END IF;
  IF to_regprocedure('public.player_market_execute(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Player Market adapter guard: public.player_market_execute(jsonb) is missing';
  END IF;
  IF to_regprocedure('hoopcheck_player_market.actor()') IS NULL THEN
    RAISE EXCEPTION 'Player Market adapter guard: hoopcheck_player_market.actor() is missing';
  END IF;
  IF to_regprocedure('hoopcheck_player_market.consume_operation_quota(text)') IS NOT NULL THEN
    RAISE NOTICE 'Player Market adapter guard: consume_operation_quota already exists; this run is a re-application and the quota objects will be reconciled, not recreated';
  END IF;
END $guard$;

-- ---------------------------------------------------------------------------
-- Section 2. Quota tables and consume_operation_quota, verbatim from
-- player_market_transactional_quota_review_only.sql (CREATE IF NOT EXISTS
-- reconciliation: the tables are created only when absent, so a re-run is safe).
-- The embedded consume_operation_quota drops the candidate's FOR SHARE on the
-- cap lookup; see the header for why (RLS row-locking incompatibility).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS hoopcheck_player_market.operation_quota_limits (
 action text PRIMARY KEY CHECK(action IN ('discover','jobs','my_applications','set_availability','apply','withdraw','save_job','save_player','recruiter_teams','recruiter_jobs','recruiter_applicants','draft_job','close_job','recruiter_transition','my_alert_preferences','set_alert_preferences','my_matching_alerts','dismiss_alert')),
 max_per_day integer NOT NULL CHECK(max_per_day BETWEEN 1 AND 10000)
);
CREATE TABLE IF NOT EXISTS hoopcheck_player_market.operation_quota_counters (
 actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 action text NOT NULL REFERENCES hoopcheck_player_market.operation_quota_limits(action) ON DELETE CASCADE,
 utc_day date NOT NULL,
 used integer NOT NULL CHECK(used BETWEEN 1 AND 10000),
 PRIMARY KEY(actor_id,action)
);
ALTER TABLE hoopcheck_player_market.operation_quota_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_player_market.operation_quota_limits FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_player_market.operation_quota_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_player_market.operation_quota_counters FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_player_market.operation_quota_limits,hoopcheck_player_market.operation_quota_counters FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION hoopcheck_player_market.consume_operation_quota(p_action text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE a uuid:=hoopcheck_player_market.actor(); cap integer; d date:=(clock_timestamp() AT TIME ZONE 'UTC')::date; n integer;
BEGIN
 IF a IS NULL OR p_action IS NULL THEN RETURN false; END IF;
 SELECT max_per_day INTO cap FROM hoopcheck_player_market.operation_quota_limits WHERE action=p_action;
 IF cap IS NULL THEN RETURN false; END IF;
 INSERT INTO hoopcheck_player_market.operation_quota_counters AS q(actor_id,action,utc_day,used)
 VALUES(a,p_action,d,1)
 ON CONFLICT(actor_id,action) DO UPDATE SET utc_day=excluded.utc_day,
 used=CASE WHEN q.utc_day<excluded.utc_day THEN 1 ELSE q.used+1 END
 WHERE q.utc_day<excluded.utc_day OR (q.utc_day=excluded.utc_day AND q.used<cap)
 RETURNING used INTO n;
 RETURN n IS NOT NULL;
END $fn$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.consume_operation_quota(text) FROM PUBLIC,anon,authenticated,service_role;

-- ---------------------------------------------------------------------------
-- Section 4. Quota dispatcher, verbatim from
-- player_market_dispatch_quota_forward_review_only.sql. CREATE OR REPLACE,
-- so a re-run is safe. It requires consume_operation_quota (section 2).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION hoopcheck_player_market.execute_operation(p_operation jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE a uuid:=hoopcheck_player_market.actor(); op text:=p_operation->>'action'; out_data jsonb; caller_role text; expected_keys text[]; field text;
BEGIN
 IF a IS NULL OR jsonb_typeof(p_operation) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT account_type INTO caller_role FROM public.profiles WHERE id=a;
 IF caller_role IS NULL OR caller_role NOT IN ('player','coach','agent','scout','manager') THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF (op IN ('my_applications','set_availability','apply','withdraw','my_alert_preferences','set_alert_preferences','my_matching_alerts','dismiss_alert') AND caller_role<>'player')
 OR (op IN ('save_player','recruiter_teams','recruiter_jobs','recruiter_applicants','draft_job','close_job','recruiter_transition') AND caller_role='player')
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 expected_keys:=CASE op
 WHEN 'discover' THEN ARRAY['action','position','region','offset']
 WHEN 'jobs' THEN ARRAY['action','position','offset']
 WHEN 'my_applications' THEN ARRAY['action']
 WHEN 'set_availability' THEN ARRAY['action','days','regions','from']
 WHEN 'apply' THEN ARRAY['action','jobId','shareConsent']
 WHEN 'withdraw' THEN ARRAY['action','applicationId']
 WHEN 'save_job' THEN ARRAY['action','jobId','save']
 WHEN 'save_player' THEN ARRAY['action','playerId','save']
 WHEN 'recruiter_teams' THEN ARRAY['action']
 WHEN 'recruiter_jobs' THEN ARRAY['action','offset']
 WHEN 'recruiter_applicants' THEN ARRAY['action','jobId','offset']
 WHEN 'draft_job' THEN ARRAY['action','teamId','title','position','description','deadline']
 WHEN 'close_job' THEN ARRAY['action','jobId','filled']
 WHEN 'recruiter_transition' THEN ARRAY['action','applicationId','status']
 WHEN 'my_alert_preferences' THEN ARRAY['action']
 WHEN 'set_alert_preferences' THEN ARRAY['action','enabled','position','country']
 WHEN 'my_matching_alerts' THEN ARRAY['action','offset']
 WHEN 'dismiss_alert' THEN ARRAY['action','jobId'] ELSE NULL END;
 IF expected_keys IS NULL OR NOT (p_operation ?& expected_keys)
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_operation) AS k(key) WHERE NOT (k.key=ANY(expected_keys)))
 THEN RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023'; END IF;
 FOREACH field IN ARRAY expected_keys LOOP
  IF field IN ('offset','days') THEN
   IF jsonb_typeof(p_operation->field) IS DISTINCT FROM 'number' OR (p_operation->>field)!~'^[0-9]{1,5}$'
   THEN RAISE EXCEPTION 'Invalid number' USING ERRCODE='22023'; END IF;
   IF (p_operation->>field)::integer>(CASE WHEN field='days' THEN 90 ELSE 10000 END)
   THEN RAISE EXCEPTION 'Invalid number' USING ERRCODE='22023'; END IF;
  ELSIF field IN ('shareConsent','save','filled','enabled') THEN
   IF jsonb_typeof(p_operation->field) IS DISTINCT FROM 'boolean' OR (field='shareConsent' AND p_operation->field IS DISTINCT FROM 'true'::jsonb)
   THEN RAISE EXCEPTION 'Invalid consent or boolean' USING ERRCODE='22023'; END IF;
  ELSIF field='regions' THEN
   IF jsonb_typeof(p_operation->field) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid regions' USING ERRCODE='22023'; END IF;
   IF jsonb_array_length(p_operation->field)>12 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_operation->field) AS item(v) WHERE jsonb_typeof(item.v)<>'string' OR char_length(btrim(item.v#>>'{}')) NOT BETWEEN 1 AND 80)
   THEN RAISE EXCEPTION 'Invalid regions' USING ERRCODE='22023'; END IF;
  ELSIF field='from' AND p_operation->field='null'::jsonb THEN
   CONTINUE;
  ELSE
   IF jsonb_typeof(p_operation->field) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'Invalid string' USING ERRCODE='22023'; END IF;
   IF field IN ('jobId','applicationId','playerId','teamId') AND (p_operation->>field)!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   THEN RAISE EXCEPTION 'Invalid identifier' USING ERRCODE='22023'; END IF;
   IF field IN ('position','region','country','title','description') AND char_length(p_operation->>field)>(CASE field WHEN 'position' THEN 40 WHEN 'title' THEN 120 WHEN 'description' THEN 4000 ELSE 80 END)
   THEN RAISE EXCEPTION 'Invalid string length' USING ERRCODE='22023'; END IF;
   IF field='status' AND (p_operation->>field) NOT IN ('viewed','shortlisted','closed')
   THEN RAISE EXCEPTION 'Invalid transition' USING ERRCODE='22023'; END IF;
   IF field='from' AND (p_operation->>field)!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
   THEN RAISE EXCEPTION 'Invalid date' USING ERRCODE='22023'; END IF;
   IF field='deadline' AND (p_operation->>field)!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$'
   THEN RAISE EXCEPTION 'Invalid deadline' USING ERRCODE='22023'; END IF;
  END IF;
 END LOOP;
 IF op='set_availability' AND ((p_operation->>'days')::integer=0 AND (p_operation->'from'<>'null'::jsonb OR jsonb_array_length(p_operation->'regions')<>0)
 OR (p_operation->>'days')::integer>0 AND p_operation->'from'='null'::jsonb)
 THEN RAISE EXCEPTION 'Invalid availability' USING ERRCODE='22023'; END IF;
 -- Reserve in the same transaction, after identity, role and input checks.
 -- Opt-outs and other privacy-reducing actions must remain available even
 -- without a quota configuration or after the actor exhausts a quota.
 -- The gateway must independently limit abusive attempts (rolled-back
 -- transactions do not consume this committed-operation quota).
 IF NOT (
  op IN ('withdraw','close_job','dismiss_alert')
  OR (op='set_availability' AND (p_operation->>'days')::integer=0)
  OR (op IN ('save_job','save_player') AND (p_operation->>'save')::boolean IS FALSE)
  OR (op='set_alert_preferences' AND (p_operation->>'enabled')::boolean IS FALSE)
  OR (op='recruiter_transition' AND p_operation->>'status'='closed')
 ) THEN
  IF NOT hoopcheck_player_market.consume_operation_quota(op)
  THEN RAISE EXCEPTION 'Operation quota unavailable or exhausted' USING ERRCODE='54000'; END IF;
 END IF;

 CASE op
 WHEN 'discover' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.discover(p_operation->>'position',p_operation->>'region',24,(p_operation->>'offset')::integer) x;
 WHEN 'jobs' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.jobs(p_operation->>'position',24,(p_operation->>'offset')::integer) x;
 WHEN 'my_applications' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.my_applications() x;
 WHEN 'set_availability' THEN
  PERFORM hoopcheck_player_market.set_availability((p_operation->>'days')::integer,ARRAY(SELECT jsonb_array_elements_text(p_operation->'regions')),(p_operation->>'from')::date);
  out_data:='null'::jsonb;
 WHEN 'apply' THEN out_data:=to_jsonb(hoopcheck_player_market.apply((p_operation->>'jobId')::uuid,(p_operation->>'shareConsent')::boolean));
 WHEN 'withdraw' THEN out_data:=to_jsonb(hoopcheck_player_market.withdraw((p_operation->>'applicationId')::uuid));
 WHEN 'save_job' THEN PERFORM hoopcheck_player_market.save_job((p_operation->>'jobId')::uuid,(p_operation->>'save')::boolean); out_data:='null'::jsonb;
 WHEN 'save_player' THEN PERFORM hoopcheck_player_market.save_player((p_operation->>'playerId')::uuid,(p_operation->>'save')::boolean); out_data:='null'::jsonb;
 WHEN 'recruiter_teams' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.recruiter_teams() x;
 WHEN 'recruiter_jobs' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.recruiter_jobs(24,(p_operation->>'offset')::integer) x;
 WHEN 'recruiter_applicants' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.recruiter_applicants((p_operation->>'jobId')::uuid,24,(p_operation->>'offset')::integer) x;
 WHEN 'draft_job' THEN out_data:=to_jsonb(hoopcheck_player_market.draft_job((p_operation->>'teamId')::uuid,p_operation->>'title',p_operation->>'position',p_operation->>'description',(p_operation->>'deadline')::timestamptz));
 WHEN 'close_job' THEN out_data:=to_jsonb(hoopcheck_player_market.close_job((p_operation->>'jobId')::uuid,(p_operation->>'filled')::boolean));
 WHEN 'recruiter_transition' THEN out_data:=to_jsonb(hoopcheck_player_market.recruiter_transition((p_operation->>'applicationId')::uuid,p_operation->>'status'));
 WHEN 'my_alert_preferences' THEN SELECT to_jsonb(x) INTO out_data FROM hoopcheck_player_market.my_alert_preferences() x;
 WHEN 'set_alert_preferences' THEN PERFORM hoopcheck_player_market.set_alert_preferences((p_operation->>'enabled')::boolean,p_operation->>'position',p_operation->>'country'); out_data:='null'::jsonb;
 WHEN 'my_matching_alerts' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.my_matching_alerts(24,(p_operation->>'offset')::integer) x;
 WHEN 'dismiss_alert' THEN out_data:=to_jsonb(hoopcheck_player_market.dismiss_alert((p_operation->>'jobId')::uuid));
 ELSE RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023';
 END CASE;
 RETURN out_data;
END $fn$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.execute_operation(jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- ---------------------------------------------------------------------------
-- Section 3. Proposed quota limits (15 rows). PROPOSED VALUES -- the owner
-- must approve the limits before application. ON CONFLICT DO NOTHING means a
-- re-application never overwrites an owner-approved value. Exempt operations
-- (withdraw, close_job, dismiss_alert) consume no quota and get no row.
-- (Placed after section 4 in file order; it depends only on section 2.)
-- ---------------------------------------------------------------------------
INSERT INTO hoopcheck_player_market.operation_quota_limits(action, max_per_day) VALUES
  ('discover', 200), ('jobs', 200), ('my_applications', 200),
  ('recruiter_teams', 200), ('recruiter_jobs', 200), ('recruiter_applicants', 200),
  ('my_alert_preferences', 200), ('my_matching_alerts', 200),
  ('set_availability', 50), ('apply', 50), ('save_job', 50), ('save_player', 50),
  ('draft_job', 50), ('recruiter_transition', 50), ('set_alert_preferences', 50)
ON CONFLICT (action) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Section 5. Live RLS authorization predicates on all ten Player Market
-- tables. DROP IF EXISTS + CREATE makes a re-run safe. No policy reads a
-- table whose policy reads back -- no cycles. The opportunities public-read
-- predicate is inlined (it does NOT call job_visible(), which reads
-- opportunities and would recurse); the applications recruiter branch reads
-- opportunities one way only.
-- ---------------------------------------------------------------------------
-- availability: own rows, or a public, eligible, unblocked, unexpired row.
DROP POLICY IF EXISTS pm_availability_select ON hoopcheck_player_market.availability;
CREATE POLICY pm_availability_select ON hoopcheck_player_market.availability
  FOR SELECT TO authenticated
  USING (
    player_id = auth.uid()
    OR (
      expires_at > now()
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = availability.player_id
          AND p.profile_visibility = 'public'
          AND hoopcheck_player_market.eligible(p.id, ARRAY['player'])
          AND hoopcheck_player_market.unblocked(auth.uid(), p.id)
      )
    )
  );
DROP POLICY IF EXISTS pm_availability_insert ON hoopcheck_player_market.availability;
CREATE POLICY pm_availability_insert ON hoopcheck_player_market.availability
  FOR INSERT TO authenticated WITH CHECK (player_id = auth.uid());
DROP POLICY IF EXISTS pm_availability_update ON hoopcheck_player_market.availability;
CREATE POLICY pm_availability_update ON hoopcheck_player_market.availability
  FOR UPDATE TO authenticated USING (player_id = auth.uid()) WITH CHECK (player_id = auth.uid());
DROP POLICY IF EXISTS pm_availability_delete ON hoopcheck_player_market.availability;
CREATE POLICY pm_availability_delete ON hoopcheck_player_market.availability
  FOR DELETE TO authenticated USING (player_id = auth.uid());

-- recruiter_authorizations: own rows, or any live (unexpired) authorization
-- (job_visible and the opportunities policy must read another recruiter's
-- live authorization). No writes: admin-managed.
DROP POLICY IF EXISTS pm_recruiter_authorizations_select ON hoopcheck_player_market.recruiter_authorizations;
CREATE POLICY pm_recruiter_authorizations_select ON hoopcheck_player_market.recruiter_authorizations
  FOR SELECT TO authenticated
  USING (recruiter_id = auth.uid() OR expires_at > now());

-- opportunities: own jobs, or a public job (active, unexpired, verified and
-- approved, no upfront fee, live authorization, active team, eligible
-- recruiter, unblocked). No DELETE.
DROP POLICY IF EXISTS pm_opportunities_select ON hoopcheck_player_market.opportunities;
CREATE POLICY pm_opportunities_select ON hoopcheck_player_market.opportunities
  FOR SELECT TO authenticated
  USING (
    recruiter_id = auth.uid()
    OR (
      status = 'active'
      AND deadline > now()
      AND vacancy_verified_at IS NOT NULL
      AND moderation_approved_at IS NOT NULL
      AND NOT upfront_fee_required
      AND EXISTS (
        SELECT 1 FROM hoopcheck_player_market.recruiter_authorizations a
        WHERE a.recruiter_id = opportunities.recruiter_id
          AND a.team_id = opportunities.team_id
          AND a.expires_at > now()
      )
      AND EXISTS (
        SELECT 1 FROM public.teams t
        WHERE t.id = opportunities.team_id AND t.active IS TRUE
      )
      AND hoopcheck_player_market.eligible(opportunities.recruiter_id, ARRAY['coach','agent','scout','manager'])
      AND hoopcheck_player_market.unblocked(auth.uid(), opportunities.recruiter_id)
    )
  );
DROP POLICY IF EXISTS pm_opportunities_insert ON hoopcheck_player_market.opportunities;
CREATE POLICY pm_opportunities_insert ON hoopcheck_player_market.opportunities
  FOR INSERT TO authenticated WITH CHECK (recruiter_id = auth.uid());
DROP POLICY IF EXISTS pm_opportunities_update ON hoopcheck_player_market.opportunities;
CREATE POLICY pm_opportunities_update ON hoopcheck_player_market.opportunities
  FOR UPDATE TO authenticated USING (recruiter_id = auth.uid()) WITH CHECK (recruiter_id = auth.uid());

-- applications: own applications, or applications to a job the caller
-- recruits for. No DELETE.
DROP POLICY IF EXISTS pm_applications_select ON hoopcheck_player_market.applications;
CREATE POLICY pm_applications_select ON hoopcheck_player_market.applications
  FOR SELECT TO authenticated
  USING (
    player_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM hoopcheck_player_market.opportunities o
      WHERE o.id = applications.opportunity_id AND o.recruiter_id = auth.uid()
    )
  );
DROP POLICY IF EXISTS pm_applications_insert ON hoopcheck_player_market.applications;
CREATE POLICY pm_applications_insert ON hoopcheck_player_market.applications
  FOR INSERT TO authenticated WITH CHECK (player_id = auth.uid());
DROP POLICY IF EXISTS pm_applications_update ON hoopcheck_player_market.applications;
CREATE POLICY pm_applications_update ON hoopcheck_player_market.applications
  FOR UPDATE TO authenticated
  USING (
    player_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM hoopcheck_player_market.opportunities o
      WHERE o.id = applications.opportunity_id AND o.recruiter_id = auth.uid()
    )
  )
  WITH CHECK (
    player_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM hoopcheck_player_market.opportunities o
      WHERE o.id = applications.opportunity_id AND o.recruiter_id = auth.uid()
    )
  );

-- saved_opportunities, saved_players, alert_preferences, dismissed_alerts:
-- own rows only.
DROP POLICY IF EXISTS pm_saved_opportunities_select ON hoopcheck_player_market.saved_opportunities;
CREATE POLICY pm_saved_opportunities_select ON hoopcheck_player_market.saved_opportunities FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS pm_saved_opportunities_insert ON hoopcheck_player_market.saved_opportunities;
CREATE POLICY pm_saved_opportunities_insert ON hoopcheck_player_market.saved_opportunities FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS pm_saved_opportunities_update ON hoopcheck_player_market.saved_opportunities;
CREATE POLICY pm_saved_opportunities_update ON hoopcheck_player_market.saved_opportunities FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS pm_saved_opportunities_delete ON hoopcheck_player_market.saved_opportunities;
CREATE POLICY pm_saved_opportunities_delete ON hoopcheck_player_market.saved_opportunities FOR DELETE TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS pm_saved_players_select ON hoopcheck_player_market.saved_players;
CREATE POLICY pm_saved_players_select ON hoopcheck_player_market.saved_players FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS pm_saved_players_insert ON hoopcheck_player_market.saved_players;
CREATE POLICY pm_saved_players_insert ON hoopcheck_player_market.saved_players FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS pm_saved_players_update ON hoopcheck_player_market.saved_players;
CREATE POLICY pm_saved_players_update ON hoopcheck_player_market.saved_players FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS pm_saved_players_delete ON hoopcheck_player_market.saved_players;
CREATE POLICY pm_saved_players_delete ON hoopcheck_player_market.saved_players FOR DELETE TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS pm_alert_preferences_select ON hoopcheck_player_market.alert_preferences;
CREATE POLICY pm_alert_preferences_select ON hoopcheck_player_market.alert_preferences FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS pm_alert_preferences_insert ON hoopcheck_player_market.alert_preferences;
CREATE POLICY pm_alert_preferences_insert ON hoopcheck_player_market.alert_preferences FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS pm_alert_preferences_update ON hoopcheck_player_market.alert_preferences;
CREATE POLICY pm_alert_preferences_update ON hoopcheck_player_market.alert_preferences FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS pm_alert_preferences_delete ON hoopcheck_player_market.alert_preferences;
CREATE POLICY pm_alert_preferences_delete ON hoopcheck_player_market.alert_preferences FOR DELETE TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS pm_dismissed_alerts_select ON hoopcheck_player_market.dismissed_alerts;
CREATE POLICY pm_dismissed_alerts_select ON hoopcheck_player_market.dismissed_alerts FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS pm_dismissed_alerts_insert ON hoopcheck_player_market.dismissed_alerts;
CREATE POLICY pm_dismissed_alerts_insert ON hoopcheck_player_market.dismissed_alerts FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS pm_dismissed_alerts_update ON hoopcheck_player_market.dismissed_alerts;
CREATE POLICY pm_dismissed_alerts_update ON hoopcheck_player_market.dismissed_alerts FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS pm_dismissed_alerts_delete ON hoopcheck_player_market.dismissed_alerts;
CREATE POLICY pm_dismissed_alerts_delete ON hoopcheck_player_market.dismissed_alerts FOR DELETE TO authenticated USING (user_id = auth.uid());

-- operation_quota_limits: any authenticated caller may read the caps (the
-- dispatcher and consume_operation_quota read them). No writes.
DROP POLICY IF EXISTS pm_quota_limits_select ON hoopcheck_player_market.operation_quota_limits;
CREATE POLICY pm_quota_limits_select ON hoopcheck_player_market.operation_quota_limits FOR SELECT TO authenticated USING (true);

-- operation_quota_counters: own counters only. No DELETE (history is kept;
-- see the header rollback note about exporting before dropping).
DROP POLICY IF EXISTS pm_quota_counters_select ON hoopcheck_player_market.operation_quota_counters;
CREATE POLICY pm_quota_counters_select ON hoopcheck_player_market.operation_quota_counters FOR SELECT TO authenticated USING (actor_id = auth.uid());
DROP POLICY IF EXISTS pm_quota_counters_insert ON hoopcheck_player_market.operation_quota_counters;
CREATE POLICY pm_quota_counters_insert ON hoopcheck_player_market.operation_quota_counters FOR INSERT TO authenticated WITH CHECK (actor_id = auth.uid());
DROP POLICY IF EXISTS pm_quota_counters_update ON hoopcheck_player_market.operation_quota_counters;
CREATE POLICY pm_quota_counters_update ON hoopcheck_player_market.operation_quota_counters FOR UPDATE TO authenticated USING (actor_id = auth.uid()) WITH CHECK (actor_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Section 6. Two narrow read policies on SHARED tables (the only changes
-- this file makes outside hoopcheck_player_market). See the header for why.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS user_blocks_pm_bilateral_read ON public.user_blocks;
CREATE POLICY user_blocks_pm_bilateral_read ON public.user_blocks
  FOR SELECT TO authenticated USING (blocked_id = auth.uid());

DROP POLICY IF EXISTS account_deletion_requests_pm_eligibility_read ON public.account_deletion_requests;
CREATE POLICY account_deletion_requests_pm_eligibility_read ON public.account_deletion_requests
  FOR SELECT TO authenticated USING (status IN ('pending','processing','failed','completed'));

-- ---------------------------------------------------------------------------
-- Section 7. Least-privilege grants, to the authenticated role ONLY.
-- (The HTTP route calls the wrapper with the caller's own JWT; there is no
-- separate database execution role.) anon, service_role and PUBLIC stay
-- revoked; the REVOKEs below make that explicit and self-healing on re-run.
-- ---------------------------------------------------------------------------
REVOKE ALL ON SCHEMA hoopcheck_player_market FROM PUBLIC, anon, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_player_market FROM PUBLIC, anon, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_player_market FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.player_market_execute(jsonb) FROM PUBLIC, anon, service_role;

GRANT USAGE ON SCHEMA hoopcheck_player_market TO authenticated;

GRANT EXECUTE ON FUNCTION public.player_market_execute(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.execute_operation(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.consume_operation_quota(text) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.actor() TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.eligible(uuid, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.unblocked(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.job_visible(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.recruiter_for(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.set_availability(integer, text[], date) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.discover(text, text, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.jobs(text, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.my_applications() TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.apply(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.withdraw(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.save_job(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.save_player(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.recruiter_teams() TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.recruiter_jobs(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.recruiter_applicants(uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.draft_job(uuid, text, text, text, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.close_job(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.recruiter_transition(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.my_alert_preferences() TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.set_alert_preferences(boolean, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.my_matching_alerts(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.dismiss_alert(uuid) TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE hoopcheck_player_market.availability TO authenticated;
GRANT SELECT ON TABLE hoopcheck_player_market.recruiter_authorizations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE hoopcheck_player_market.opportunities TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE hoopcheck_player_market.applications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE hoopcheck_player_market.saved_opportunities TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE hoopcheck_player_market.saved_players TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE hoopcheck_player_market.alert_preferences TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE hoopcheck_player_market.dismissed_alerts TO authenticated;
GRANT SELECT ON TABLE hoopcheck_player_market.operation_quota_limits TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE hoopcheck_player_market.operation_quota_counters TO authenticated;

-- ---------------------------------------------------------------------------
-- Section 8. Verification: assert the post-apply state; raise on any
-- mismatch. A successful run ends with the NOTICE 'ADAPTER VERIFICATION PASS'.
-- ---------------------------------------------------------------------------
DO $verify$
DECLARE
  n integer;
BEGIN
  IF to_regclass('hoopcheck_player_market.operation_quota_limits') IS NULL
     OR to_regclass('hoopcheck_player_market.operation_quota_counters') IS NULL THEN
    RAISE EXCEPTION 'Adapter verification: quota tables missing';
  END IF;
  IF to_regprocedure('hoopcheck_player_market.consume_operation_quota(text)') IS NULL THEN
    RAISE EXCEPTION 'Adapter verification: consume_operation_quota missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.pronamespace = 'hoopcheck_player_market'::regnamespace
      AND p.proname = 'execute_operation'
      AND pg_get_functiondef(p.oid) LIKE '%consume_operation_quota%'
  ) THEN
    RAISE EXCEPTION 'Adapter verification: execute_operation is not the quota dispatcher';
  END IF;
  SELECT count(*) INTO n FROM hoopcheck_player_market.operation_quota_limits;
  IF n <> 15 THEN
    RAISE EXCEPTION 'Adapter verification: expected 15 quota limit rows, found %', n;
  END IF;
  SELECT count(*) INTO n FROM pg_policies
    WHERE schemaname = 'hoopcheck_player_market' AND policyname LIKE 'pm\_%';
  IF n <> 31 THEN
    RAISE EXCEPTION 'Adapter verification: expected 31 pm_* policies, found %', n;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='user_blocks' AND policyname='user_blocks_pm_bilateral_read') THEN
    RAISE EXCEPTION 'Adapter verification: user_blocks_pm_bilateral_read missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='account_deletion_requests' AND policyname='account_deletion_requests_pm_eligibility_read') THEN
    RAISE EXCEPTION 'Adapter verification: account_deletion_requests_pm_eligibility_read missing';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.player_market_execute(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Adapter verification: authenticated lacks EXECUTE on public.player_market_execute';
  END IF;
  IF NOT has_function_privilege('authenticated', 'hoopcheck_player_market.execute_operation(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Adapter verification: authenticated lacks EXECUTE on execute_operation';
  END IF;
  IF has_function_privilege('anon', 'public.player_market_execute(jsonb)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.player_market_execute(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Adapter verification: anon or service_role holds EXECUTE on the wrapper';
  END IF;
  IF has_function_privilege('anon', 'hoopcheck_player_market.execute_operation(jsonb)', 'EXECUTE')
     OR has_function_privilege('service_role', 'hoopcheck_player_market.execute_operation(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Adapter verification: anon or service_role holds EXECUTE on the dispatcher';
  END IF;
  RAISE NOTICE 'ADAPTER VERIFICATION PASS: quota tables, quota dispatcher, 15 limits, 31 pm_* policies, 2 shared-table policies, authenticated EXECUTE on wrapper and dispatcher, anon/service_role revoked';
END $verify$;
