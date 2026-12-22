-- Retention implementation, Category A (moderation evidence), 2026-12-22.
-- Implements owner decisions D1/D3/D4 (retention-decision-package-2026-12-22.md):
--   D1  the confirmed moderation-evidence tables are in scope; bans
--       (hoopcheck_group_access.bans) and support tickets are EXCLUDED from
--       automatic expiry; copyright_reports (A10) is EXCLUDED by D7 (preserved
--       pending legal confirmation) and is not referenced by this migration.
--   D2  review rows (public.reviews / public.womens_team_reviews) stay under
--       the existing review-retention machinery; nothing here purges them or
--       their review-linked moderation events.
--   D3  mechanism A-1: the DM-1 disposition model (migration
--       20261219090200_dm1_report_retention.sql, which covers A2
--       public.profile_reports and is NOT duplicated here) generalized to the
--       remaining report streams, plus gated decision/event purges.
--   D4  case closure is recorded only through a final moderation disposition:
--       the disposition stamps closed_at and retain_until = closed_at + 90
--       days, computed server-side. Expiry before confirmed closure is
--       impossible: the purge only ever touches dispositioned (closed) cases,
--       decisioned rows, or event rows past their decision anchor.
-- Disposition semantics (DM-1 terminal semantics, package section 3): at
-- disposition the minimized pseudonymized case record is written; the original
-- report row is hard-deleted in the same transaction UNLESS an active
-- legal/safety hold requires keeping it (then the original evidence is copied
-- into the disposition under the hold and the source row is removed by the
-- purge once the hold lapses and retain_until is reached). The minimized case
-- record is the only survivor; it is itself deleted by the purge at
-- retain_until. Legal holds and unresolved/open cases are never expired.
-- Terminal (closed) statuses accepted per stream, verified against the
-- production CHECK constraints in the 2026-12-14 schema export:
--   review_reports:          resolved, dismissed
--   fan_live_chat_reports:   dismissed, actioned   ('reviewed' is NOT closure:
--                            the vocabulary has a distinct 'actioned' state
--                            beyond it, so a reviewed report may still be
--                            actioned and must not expire)
--   team_fan_group_reports:  reviewed, dismissed   (the vocabulary tops out at
--                            reviewed/dismissed; 'reviewed' is its closure)
-- A4 public.hoop_group_reports is deliberately NOT dispositionable here: the
-- table has no status column and no case lifecycle, so closure cannot be
-- confirmed and any disposition would be unverifiable. It joins this
-- mechanism only after a product decision gives it a lifecycle (D4 gap,
-- recorded in the retention decision package section 1.4).
-- A6 public.review_moderation_events: report-linked events follow their
-- parent report via ON DELETE CASCADE when the original is erased; the
-- review-linked events belong to the D2 review-retention regime and are not
-- purged here.
-- ALL automatic expiry in this migration ships DISABLED: the purge function
-- raises "held" while retention_config.moderation_purge_enabled is false, is
-- SECURITY INVOKER, and is granted to no role. Nothing is scheduled.
-- Policy: hoopcheck-deletion-v1-owner-approved
-- (docs/account-deletion-owner-approval-2026-12-16.md).
-- Rollback: DROP FUNCTION hoopcheck_moderation_private.purge_moderation_retention(integer);
-- DROP FUNCTION public.hoop_moderation_review_retention(text,uuid,text,text,boolean,text,timestamptz,text);
-- DROP FUNCTION public.hoop_moderation_place_retention_hold(text,text,text,timestamptz);
-- DROP FUNCTION public.hoop_moderation_release_retention_hold(text,text);
-- DROP TABLE hoopcheck_moderation_private.case_dispositions;
-- DROP TABLE hoopcheck_moderation_private.retention_holds;
-- DROP TABLE hoopcheck_moderation_private.retention_config;
-- DROP SCHEMA hoopcheck_moderation_private;
BEGIN;
DO $guard$
BEGIN
  IF to_regclass('public.review_reports') IS NULL
    OR to_regclass('public.fan_live_chat_reports') IS NULL
    OR to_regclass('public.team_fan_group_reports') IS NULL
    OR to_regclass('public.moderation_risk_flags') IS NULL
    OR to_regclass('public.reel_moderation_actions') IS NULL
    OR to_regclass('public.hoop_group_moderation_events') IS NULL
    OR to_regclass('hoopcheck_story_inspection.reviews') IS NULL
    OR to_regclass('hoopcheck_reel_submission_private.reviews') IS NULL
    OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
    OR to_regprocedure('public.is_current_user_admin_or_moderator()') IS NULL
    OR to_regprocedure('public.confirm_active_account_session()') IS NULL
    OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
  THEN RAISE EXCEPTION 'Moderation retention requires the verified production baseline'; END IF;
END $guard$;

CREATE SCHEMA hoopcheck_moderation_private;

-- One config singleton for the whole retention system. Both category gates
-- ship false; flipping either is a separate, named owner action (decision
-- package section 5). The security gate is consumed by migration
-- 20261222110100.
CREATE TABLE hoopcheck_moderation_private.retention_config (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  moderation_purge_enabled boolean NOT NULL DEFAULT false,
  security_purge_enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_moderation_private.retention_config DEFAULT VALUES;

-- The minimized case record (DM-1 report_dispositions shape, generalized).
-- One row per closed case; the row IS the retained case (these streams have
-- no account-erasure staging step, so there is no second survivor table).
CREATE TABLE hoopcheck_moderation_private.case_dispositions (
  stream text NOT NULL CHECK (stream IN ('review_report','fan_live_chat_report','team_fan_group_report')),
  source_id uuid NOT NULL,
  case_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  source_fingerprint text NOT NULL,
  category text NOT NULL CHECK (category IN ('harassment','spam','safety','fraud','other')),
  redacted_evidence text CHECK (redacted_evidence IS NULL OR char_length(redacted_evidence) BETWEEN 1 AND 2000),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  closed_at timestamptz NOT NULL,
  retain_until timestamptz NOT NULL CHECK (isfinite(retain_until) AND retain_until > closed_at),
  hold_reason text CHECK (hold_reason IN ('legal_hold','active_safety_case')),
  hold_until timestamptz CHECK (hold_until IS NULL OR isfinite(hold_until)),
  original_evidence text CHECK (original_evidence IS NULL OR char_length(original_evidence) BETWEEN 1 AND 16000),
  original_present boolean NOT NULL DEFAULT true,
  PRIMARY KEY (stream, source_id),
  CHECK ((hold_reason IS NULL AND hold_until IS NULL AND original_evidence IS NULL)
     OR (hold_reason IS NOT NULL AND hold_until IS NOT NULL AND hold_until <= retain_until AND original_evidence IS NOT NULL))
);
CREATE INDEX moderation_case_expiry ON hoopcheck_moderation_private.case_dispositions(retain_until);
CREATE INDEX moderation_case_hold_expiry ON hoopcheck_moderation_private.case_dispositions(hold_until) WHERE hold_until IS NOT NULL;

-- Holds for the decision/event/log tables, which carry no disposition of
-- their own. An active hold (hold_until in the future) supersedes every
-- purge in this retention system. source_id is text because the covered
-- tables do not all use uuid keys (ambassador_owner_audit uses bigint).
CREATE TABLE hoopcheck_moderation_private.retention_holds (
  stream text NOT NULL CHECK (stream IN ('risk_flag','reel_moderation_action','group_moderation_events','story_review','reel_submission_review','verification_access_event','ambassador_audit')),
  source_id text NOT NULL,
  hold_reason text NOT NULL CHECK (hold_reason IN ('legal_hold','active_safety_case')),
  hold_until timestamptz NOT NULL CHECK (isfinite(hold_until)),
  placed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  placed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (stream, source_id)
);
CREATE INDEX moderation_hold_expiry ON hoopcheck_moderation_private.retention_holds(hold_until);

ALTER TABLE hoopcheck_moderation_private.retention_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_moderation_private.case_dispositions ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_moderation_private.retention_holds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_moderation_private.retention_config, hoopcheck_moderation_private.case_dispositions, hoopcheck_moderation_private.retention_holds FROM PUBLIC, anon, authenticated, service_role;

-- Shared moderator gate, mirroring the DM-1 review checks exactly: signed-in
-- actor, active account session, MFA satisfied, admin-or-moderator, and the
-- actor's own account not frozen by an in-flight deletion.
CREATE FUNCTION hoopcheck_moderation_private.moderator_actor()
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $f$
DECLARE actor_id uuid := auth.uid();
BEGIN
  IF actor_id IS NULL
    OR public.confirm_active_account_session() IS DISTINCT FROM true
    OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
    OR public.is_current_user_admin_or_moderator() IS DISTINCT FROM true
    OR EXISTS (SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id = actor_id)
  THEN RAISE EXCEPTION 'Moderation review unavailable' USING ERRCODE = '42501'; END IF;
  RETURN actor_id;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_moderation_private.moderator_actor() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION hoopcheck_moderation_private.has_active_hold(p_stream text, p_source_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $f$
  SELECT EXISTS (SELECT FROM hoopcheck_moderation_private.retention_holds
    WHERE stream = p_stream AND source_id = p_source_id AND hold_until > clock_timestamp())
$f$;
REVOKE ALL ON FUNCTION hoopcheck_moderation_private.has_active_hold(text, text) FROM PUBLIC, anon, authenticated, service_role;

-- Final moderation disposition = case closure (D4). Mirrors
-- public.hoop_dm_review_retention: the caller must attest the evidence has
-- been redacted; metadata-only cases pass NULL, never an automatically copied
-- reason. Original evidence is accepted only with an explicit, unexpired
-- legal/safety hold bounded by retain_until. Unlike DM-1, retain_until is
-- never caller-supplied: it is closed_at + 90 days, computed here.
CREATE FUNCTION public.hoop_moderation_review_retention(p_stream text, p_source_id uuid, p_category text, p_redacted text,
  p_attested boolean, p_hold_reason text DEFAULT NULL, p_hold_until timestamptz DEFAULT NULL, p_original text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  actor_id uuid := hoopcheck_moderation_private.moderator_actor();
  v_closed timestamptz := clock_timestamp();
  v_retain timestamptz;
  v_fp text;
  v_case uuid;
  v_original_present boolean := p_hold_reason IS NOT NULL;
  r record;
BEGIN
  v_retain := v_closed + interval '90 days';
  IF p_attested IS DISTINCT FROM true
    OR p_stream IS NULL OR p_stream NOT IN ('review_report','fan_live_chat_report','team_fan_group_report')
    OR p_category IS NULL OR p_category NOT IN ('harassment','spam','safety','fraud','other')
    OR (p_redacted IS NOT NULL AND (char_length(p_redacted) NOT BETWEEN 1 AND 2000 OR btrim(p_redacted) = ''))
    OR NOT ((p_hold_reason IS NULL AND p_hold_until IS NULL AND p_original IS NULL)
      OR (p_hold_reason IS NOT NULL AND p_hold_reason IN ('legal_hold','active_safety_case') AND p_hold_until IS NOT NULL
        AND isfinite(p_hold_until) AND p_hold_until > v_closed AND p_hold_until <= v_retain
        AND p_original IS NOT NULL AND char_length(p_original) BETWEEN 1 AND 16000 AND btrim(p_original) <> ''))
  THEN RAISE EXCEPTION 'Invalid reviewed disposition' USING ERRCODE = '22023'; END IF;

  IF p_stream = 'review_report' THEN
    SELECT * INTO r FROM public.review_reports WHERE id = p_source_id FOR UPDATE;
    IF NOT FOUND OR actor_id = r.reporter_id THEN RAISE EXCEPTION 'Case unavailable' USING ERRCODE = '42501'; END IF;
    IF r.status NOT IN ('resolved','dismissed') THEN RAISE EXCEPTION 'Case is not closed' USING ERRCODE = '55000'; END IF;
    v_fp := md5(jsonb_build_array(r.id, r.review_id, r.reporter_id, r.status, r.reason)::text);
  ELSIF p_stream = 'fan_live_chat_report' THEN
    SELECT * INTO r FROM public.fan_live_chat_reports WHERE id = p_source_id FOR UPDATE;
    IF NOT FOUND OR actor_id IN (r.reporter_id, r.reported_user_id) THEN RAISE EXCEPTION 'Case unavailable' USING ERRCODE = '42501'; END IF;
    IF r.status NOT IN ('dismissed','actioned') THEN RAISE EXCEPTION 'Case is not closed' USING ERRCODE = '55000'; END IF;
    v_fp := md5(jsonb_build_array(r.id, r.game_id, r.message_id, r.reporter_id, r.reported_user_id, r.status, r.reason)::text);
  ELSE
    SELECT * INTO r FROM public.team_fan_group_reports WHERE id = p_source_id FOR UPDATE;
    IF NOT FOUND OR actor_id = r.reporter_id THEN RAISE EXCEPTION 'Case unavailable' USING ERRCODE = '42501'; END IF;
    IF r.status NOT IN ('reviewed','dismissed') THEN RAISE EXCEPTION 'Case is not closed' USING ERRCODE = '55000'; END IF;
    v_fp := md5(jsonb_build_array(r.id, r.team_id, r.post_id, r.reporter_id, r.status, r.reason)::text);
  END IF;

  INSERT INTO hoopcheck_moderation_private.case_dispositions AS d
    (stream, source_id, source_fingerprint, category, redacted_evidence, reviewed_by, closed_at, retain_until,
     hold_reason, hold_until, original_evidence, original_present)
  VALUES (p_stream, p_source_id, v_fp, p_category, p_redacted, actor_id, v_closed, v_retain,
     p_hold_reason, p_hold_until, p_original, v_original_present)
  ON CONFLICT (stream, source_id) DO UPDATE SET
    source_fingerprint = excluded.source_fingerprint, category = excluded.category,
    redacted_evidence = excluded.redacted_evidence, reviewed_by = excluded.reviewed_by,
    closed_at = excluded.closed_at, retain_until = excluded.retain_until,
    hold_reason = excluded.hold_reason, hold_until = excluded.hold_until,
    original_evidence = excluded.original_evidence, original_present = excluded.original_present
  RETURNING case_id INTO v_case;

  -- No hold: the original is erased in this same transaction; the minimized
  -- disposition above is the only survivor. With a hold, the source row (and
  -- the copied original evidence) stays until the purge completes it.
  IF p_hold_reason IS NULL THEN
    IF p_stream = 'review_report' THEN
      DELETE FROM public.review_reports WHERE id = p_source_id;
    ELSIF p_stream = 'fan_live_chat_report' THEN
      DELETE FROM public.fan_live_chat_reports WHERE id = p_source_id;
    ELSE
      DELETE FROM public.team_fan_group_reports WHERE id = p_source_id;
    END IF;
  END IF;
  RETURN v_case;
END $f$;
REVOKE ALL ON FUNCTION public.hoop_moderation_review_retention(text, uuid, text, text, boolean, text, timestamptz, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hoop_moderation_review_retention(text, uuid, text, text, boolean, text, timestamptz, text) TO authenticated;

-- Holds over decision/event/log rows (no disposition surface of their own).
CREATE FUNCTION public.hoop_moderation_place_retention_hold(p_stream text, p_source_id text, p_hold_reason text, p_hold_until timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE actor_id uuid := hoopcheck_moderation_private.moderator_actor();
BEGIN
  IF p_stream IS NULL OR p_stream NOT IN ('risk_flag','reel_moderation_action','group_moderation_events','story_review','reel_submission_review','verification_access_event','ambassador_audit')
    OR p_source_id IS NULL OR btrim(p_source_id) = ''
    OR p_hold_reason IS NULL OR p_hold_reason NOT IN ('legal_hold','active_safety_case')
    OR p_hold_until IS NULL OR NOT isfinite(p_hold_until) OR p_hold_until <= clock_timestamp()
  THEN RAISE EXCEPTION 'Invalid retention hold' USING ERRCODE = '22023'; END IF;
  INSERT INTO hoopcheck_moderation_private.retention_holds (stream, source_id, hold_reason, hold_until, placed_by)
  VALUES (p_stream, p_source_id, p_hold_reason, p_hold_until, actor_id)
  ON CONFLICT (stream, source_id) DO UPDATE SET
    hold_reason = excluded.hold_reason, hold_until = excluded.hold_until,
    placed_by = excluded.placed_by, placed_at = clock_timestamp();
END $f$;
REVOKE ALL ON FUNCTION public.hoop_moderation_place_retention_hold(text, text, text, timestamptz) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hoop_moderation_place_retention_hold(text, text, text, timestamptz) TO authenticated;

CREATE FUNCTION public.hoop_moderation_release_retention_hold(p_stream text, p_source_id text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE actor_id uuid := hoopcheck_moderation_private.moderator_actor();
BEGIN
  DELETE FROM hoopcheck_moderation_private.retention_holds WHERE stream = p_stream AND source_id = p_source_id;
END $f$;
REVOKE ALL ON FUNCTION public.hoop_moderation_release_retention_hold(text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hoop_moderation_release_retention_hold(text, text) TO authenticated;

-- Gated purge (pattern P1). Invoker-only and ungranted; raises while the
-- moderation gate is off. The limit bounds each step, as in DM-1. Returns the
-- number of rows erased or scrubbed; no row contents are ever returned.
-- A disposition whose source row no longer matches the closure fingerprint
-- (e.g. the case was reopened after disposition) is skipped and left for
-- manual disposition: expiry never forces its way past changed evidence.
CREATE FUNCTION hoopcheck_moderation_private.purge_moderation_retention(p_limit integer DEFAULT 100)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $f$
DECLARE
  n integer := 0;
  step_count integer;
  lim integer := greatest(1, least(coalesce(p_limit, 100), 500));
  allowed boolean;
  d record;
  cur_fp text;
  cur_status text;
BEGIN
  SELECT moderation_purge_enabled INTO allowed
    FROM hoopcheck_moderation_private.retention_config WHERE singleton FOR SHARE;
  IF allowed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Moderation retention purge held' USING ERRCODE = '42501';
  END IF;

  -- 1. Scrub lapsed hold evidence on dispositions (DM-1 purge step 2 shape).
  WITH due AS (SELECT stream, source_id FROM hoopcheck_moderation_private.case_dispositions
    WHERE hold_until <= clock_timestamp() ORDER BY hold_until LIMIT lim FOR UPDATE SKIP LOCKED)
  UPDATE hoopcheck_moderation_private.case_dispositions c
    SET original_evidence = NULL, hold_until = NULL, hold_reason = NULL
    FROM due WHERE c.stream = due.stream AND c.source_id = due.source_id;
  GET DIAGNOSTICS step_count = ROW_COUNT; n := n + step_count;

  -- 2. Due dispositions: remove any surviving original (re-verified against
  -- the closure fingerprint and terminal status), then the case record.
  FOR d IN
    SELECT * FROM hoopcheck_moderation_private.case_dispositions
    WHERE retain_until <= clock_timestamp() AND hold_reason IS NULL
    ORDER BY retain_until LIMIT lim FOR UPDATE SKIP LOCKED
  LOOP
    IF d.original_present THEN
      cur_fp := NULL; cur_status := NULL;
      IF d.stream = 'review_report' THEN
        SELECT md5(jsonb_build_array(id, review_id, reporter_id, status, reason)::text), status
          INTO cur_fp, cur_status FROM public.review_reports WHERE id = d.source_id;
        IF cur_fp IS NOT NULL AND cur_fp = d.source_fingerprint AND cur_status IN ('resolved','dismissed') THEN
          DELETE FROM public.review_reports WHERE id = d.source_id;
          GET DIAGNOSTICS step_count = ROW_COUNT; n := n + step_count;
        ELSIF cur_fp IS NOT NULL THEN
          CONTINUE; -- evidence changed after closure (e.g. reopened): manual disposition, never forced
        END IF;
      ELSIF d.stream = 'fan_live_chat_report' THEN
        SELECT md5(jsonb_build_array(id, game_id, message_id, reporter_id, reported_user_id, status, reason)::text), status
          INTO cur_fp, cur_status FROM public.fan_live_chat_reports WHERE id = d.source_id;
        IF cur_fp IS NOT NULL AND cur_fp = d.source_fingerprint AND cur_status IN ('dismissed','actioned') THEN
          DELETE FROM public.fan_live_chat_reports WHERE id = d.source_id;
          GET DIAGNOSTICS step_count = ROW_COUNT; n := n + step_count;
        ELSIF cur_fp IS NOT NULL THEN
          CONTINUE;
        END IF;
      ELSE
        SELECT md5(jsonb_build_array(id, team_id, post_id, reporter_id, status, reason)::text), status
          INTO cur_fp, cur_status FROM public.team_fan_group_reports WHERE id = d.source_id;
        IF cur_fp IS NOT NULL AND cur_fp = d.source_fingerprint AND cur_status IN ('reviewed','dismissed') THEN
          DELETE FROM public.team_fan_group_reports WHERE id = d.source_id;
          GET DIAGNOSTICS step_count = ROW_COUNT; n := n + step_count;
        ELSIF cur_fp IS NOT NULL THEN
          CONTINUE;
        END IF;
      END IF;
    END IF;
    DELETE FROM hoopcheck_moderation_private.case_dispositions WHERE stream = d.stream AND source_id = d.source_id;
    GET DIAGNOSTICS step_count = ROW_COUNT; n := n + step_count;
  END LOOP;

  -- 3. A8 risk flags: only flags a reviewer actually closed (reviewed_at set,
  -- terminal status), 90 days after that review.
  WITH due AS (SELECT id FROM public.moderation_risk_flags
    WHERE status IN ('cleared','actioned') AND reviewed_at IS NOT NULL
      AND reviewed_at <= clock_timestamp() - interval '90 days'
      AND NOT hoopcheck_moderation_private.has_active_hold('risk_flag', id::text)
    ORDER BY reviewed_at LIMIT lim FOR UPDATE SKIP LOCKED)
  DELETE FROM public.moderation_risk_flags f USING due WHERE f.id = due.id;
  GET DIAGNOSTICS step_count = ROW_COUNT; n := n + step_count;

  -- 4. A11 Story pre-publication decisions, 90 days after decision.
  WITH due AS (SELECT job_id FROM hoopcheck_story_inspection.reviews
    WHERE decided_at <= clock_timestamp() - interval '90 days'
      AND NOT hoopcheck_moderation_private.has_active_hold('story_review', job_id::text)
    ORDER BY decided_at LIMIT lim FOR UPDATE SKIP LOCKED)
  DELETE FROM hoopcheck_story_inspection.reviews r USING due WHERE r.job_id = due.job_id;
  GET DIAGNOSTICS step_count = ROW_COUNT; n := n + step_count;

  -- 5. A12 Reel pre-publication decisions, 90 days after decision.
  WITH due AS (SELECT post_id FROM hoopcheck_reel_submission_private.reviews
    WHERE decided_at <= clock_timestamp() - interval '90 days'
      AND NOT hoopcheck_moderation_private.has_active_hold('reel_submission_review', post_id::text)
    ORDER BY decided_at LIMIT lim FOR UPDATE SKIP LOCKED)
  DELETE FROM hoopcheck_reel_submission_private.reviews r USING due WHERE r.post_id = due.post_id;
  GET DIAGNOSTICS step_count = ROW_COUNT; n := n + step_count;

  -- 6. A9 Reel moderation actions: each row is a completed action, 90 days on.
  WITH due AS (SELECT id FROM public.reel_moderation_actions
    WHERE created_at <= clock_timestamp() - interval '90 days'
      AND NOT hoopcheck_moderation_private.has_active_hold('reel_moderation_action', id::text)
    ORDER BY created_at LIMIT lim FOR UPDATE SKIP LOCKED)
  DELETE FROM public.reel_moderation_actions a USING due WHERE a.id = due.id;
  GET DIAGNOSTICS step_count = ROW_COUNT; n := n + step_count;

  -- 7. A7 HoopGroup moderation events follow their parent post: a post's
  -- events expire together once the post's latest moderation event is 90
  -- days old (the post's moderation lifecycle has closed).
  WITH quiet_posts AS (SELECT post_id FROM public.hoop_group_moderation_events
      GROUP BY post_id HAVING max(created_at) <= clock_timestamp() - interval '90 days'
        AND NOT hoopcheck_moderation_private.has_active_hold('group_moderation_events', post_id::text)
      ORDER BY max(created_at) LIMIT lim)
  DELETE FROM public.hoop_group_moderation_events e USING quiet_posts q WHERE e.post_id = q.post_id;
  GET DIAGNOSTICS step_count = ROW_COUNT; n := n + step_count;

  -- 8. Housekeeping: lapsed holds carry no force; remove them (not counted).
  DELETE FROM hoopcheck_moderation_private.retention_holds WHERE hold_until <= clock_timestamp();

  RETURN n;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_moderation_private.purge_moderation_retention(integer) FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
