-- DM-1: report retention companion — reviewed dispositions and own-message
-- archives (install order 3 of 3). Promoted 2026-12-19 from
-- supabase/candidates/dm1_report_retention_review_only.sql after reconciliation
-- against the 2026-12-14 production schema export (public.profile_reports shape,
-- public.is_current_user_admin_or_moderator() and
-- hoopcheck_security.mfa_satisfied() verified present). Implements the owner's
-- 2026-12-18 disposition policy: minimized, pseudonymized case metadata and
-- reviewed/redacted evidence; originals removed unless an active justified hold
-- requires them. The install guard requires the DM server switch to still be
-- OFF, so this migration must be applied before any activation. The retention
-- purge entry point (public.run_dm_retention_worker) is service-role only and
-- stays unscheduled until the private worker is provisioned
-- (npm run worker:dm-retention, DM_RETENTION_WORKER_ENABLED off).
-- Requires 20261219090000 and 20261219090100.
BEGIN;
DO $guard$
BEGIN
 IF to_regclass('hoop_dm_private.erasure_threads') IS NULL
 OR to_regprocedure('hoop_dm_private.prepare_survivor_history(uuid)') IS NULL
 OR to_regprocedure('public.is_current_user_admin_or_moderator()') IS NULL
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND NOT enabled)
 THEN RAISE EXCEPTION 'DM privacy rollout requires held baseline'; END IF;
END $guard$;
CREATE TABLE hoop_dm_private.report_dispositions (
 report_id uuid PRIMARY KEY REFERENCES public.profile_reports(id) ON DELETE CASCADE,
 case_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 report_fingerprint text NOT NULL,
 category text NOT NULL CHECK(category IN ('harassment','spam','safety','fraud','other')),
 redacted_evidence text CHECK(redacted_evidence IS NULL OR char_length(redacted_evidence) BETWEEN 1 AND 2000),
 reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 retain_until timestamptz NOT NULL CHECK(isfinite(retain_until)),
 hold_reason text CHECK(hold_reason IN ('legal_hold','active_safety_case')),
 hold_until timestamptz CHECK(hold_until IS NULL OR isfinite(hold_until)),
 original_evidence text CHECK(original_evidence IS NULL OR char_length(original_evidence) BETWEEN 1 AND 16000),
 staged boolean NOT NULL DEFAULT false,
 CHECK ((hold_reason IS NULL AND hold_until IS NULL AND original_evidence IS NULL)
    OR (hold_reason IS NOT NULL AND hold_until IS NOT NULL AND hold_until<=retain_until AND original_evidence IS NOT NULL))
);
CREATE TABLE hoop_dm_private.retained_cases (
 case_id uuid PRIMARY KEY,
 category text NOT NULL CHECK(category IN ('harassment','spam','safety','fraud','other')),
 redacted_evidence text CHECK(redacted_evidence IS NULL OR char_length(redacted_evidence) BETWEEN 1 AND 2000),
 reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 reviewed_at timestamptz NOT NULL,
 retain_until timestamptz NOT NULL CHECK(isfinite(retain_until)),
 hold_reason text CHECK(hold_reason IN ('legal_hold','active_safety_case')),
 hold_until timestamptz CHECK(hold_until IS NULL OR isfinite(hold_until)),
 original_evidence text CHECK(original_evidence IS NULL OR char_length(original_evidence) BETWEEN 1 AND 16000),
 CHECK ((hold_reason IS NULL AND hold_until IS NULL AND original_evidence IS NULL)
    OR (hold_reason IS NOT NULL AND hold_until IS NOT NULL AND hold_until<=retain_until AND original_evidence IS NOT NULL))
);
CREATE INDEX dm_case_expiry ON hoop_dm_private.retained_cases(retain_until);
CREATE INDEX dm_case_hold_expiry ON hoop_dm_private.retained_cases(hold_until) WHERE hold_until IS NOT NULL;
ALTER TABLE hoop_dm_private.report_dispositions ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoop_dm_private.retained_cases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoop_dm_private.report_dispositions,hoop_dm_private.retained_cases FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoop_dm_private.report_fingerprint(p_report public.profile_reports)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $f$
 SELECT md5(jsonb_build_array(p_report.id,p_report.profile_id,p_report.reporter_id,p_report.status,p_report.reason)::text)
$f$;

-- Explicit, privileged review. The caller must confirm evidence has been redacted;
-- metadata-only cases pass NULL, never an automatically copied reason. A raw excerpt
-- is allowed only with an explicit, unexpired legal/safety hold and scoped expiry.
CREATE FUNCTION public.hoop_dm_review_retention(p_report uuid,p_category text,p_redacted text,
 p_attested boolean,p_retain_until timestamptz,p_hold_reason text DEFAULT NULL,
 p_hold_until timestamptz DEFAULT NULL,p_original text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r public.profile_reports%ROWTYPE; actor_id uuid:=auth.uid(); cid uuid;
BEGIN
 IF actor_id IS NULL OR public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 OR public.is_current_user_admin_or_moderator() IS DISTINCT FROM true
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=actor_id)
 THEN RAISE EXCEPTION 'Moderation review unavailable' USING ERRCODE='42501'; END IF;
 IF p_attested IS DISTINCT FROM true OR p_category IS NULL OR p_category NOT IN ('harassment','spam','safety','fraud','other')
 OR p_retain_until IS NULL OR NOT isfinite(p_retain_until) OR p_retain_until<=clock_timestamp()
 OR (p_redacted IS NOT NULL AND (char_length(p_redacted) NOT BETWEEN 1 AND 2000 OR btrim(p_redacted)=''))
 OR NOT ((p_hold_reason IS NULL AND p_hold_until IS NULL AND p_original IS NULL)
  OR (p_hold_reason IS NOT NULL AND p_hold_reason IN ('legal_hold','active_safety_case') AND p_hold_until IS NOT NULL
  AND isfinite(p_hold_until) AND p_hold_until>clock_timestamp() AND p_hold_until<=p_retain_until
  AND p_original IS NOT NULL AND char_length(p_original) BETWEEN 1 AND 16000 AND btrim(p_original)<>''))
 THEN RAISE EXCEPTION 'Invalid reviewed disposition' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM public.profile_reports WHERE id=p_report FOR UPDATE;
 IF NOT FOUND OR actor_id IN (r.profile_id,r.reporter_id)
 OR NOT EXISTS (SELECT FROM hoop_dm_private.conversations c WHERE
  r.profile_id IN(c.participant_a_id,c.participant_b_id) OR r.reporter_id IN(c.participant_a_id,c.participant_b_id))
 THEN RAISE EXCEPTION 'Case unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO hoop_dm_private.report_dispositions AS d(report_id,report_fingerprint,category,redacted_evidence,reviewed_by,retain_until,hold_reason,hold_until,original_evidence)
 VALUES(p_report,hoop_dm_private.report_fingerprint(r),p_category,p_redacted,actor_id,p_retain_until,p_hold_reason,p_hold_until,p_original)
 ON CONFLICT(report_id) DO UPDATE SET report_fingerprint=excluded.report_fingerprint,category=excluded.category,
 redacted_evidence=excluded.redacted_evidence,reviewed_by=excluded.reviewed_by,reviewed_at=clock_timestamp(),
 retain_until=excluded.retain_until,hold_reason=excluded.hold_reason,hold_until=excluded.hold_until,original_evidence=excluded.original_evidence
 WHERE NOT d.staged RETURNING case_id INTO cid;
 IF cid IS NULL THEN RAISE EXCEPTION 'Case already finalizing' USING ERRCODE='55000'; END IF;
 RETURN cid;
END $f$;
REVOKE ALL ON FUNCTION public.hoop_dm_review_retention(uuid,text,text,boolean,timestamptz,text,timestamptz,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoop_dm_review_retention(uuid,text,text,boolean,timestamptz,text,timestamptz,text) TO authenticated;

-- If this transaction commits, the original report must have been removed.
CREATE FUNCTION hoop_dm_private.report_archive_requires_removal()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 IF NEW.staged AND EXISTS(SELECT FROM public.profile_reports WHERE id=NEW.report_id)
 THEN RAISE EXCEPTION 'Original report must be removed in this transaction' USING ERRCODE='55000'; END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER dm_report_archive_atomic AFTER UPDATE OF staged ON hoop_dm_private.report_dispositions
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.report_archive_requires_removal();

CREATE FUNCTION hoop_dm_private.prepare_reviewed_erasure(p_owner uuid)
RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE archived bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text,17001));
 LOCK TABLE public.profile_reports,hoop_dm_private.messages,hoop_dm_private.conversations,
  hoopcheck_deletion_private.frozen_accounts,hoop_dm_private.report_dispositions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=p_owner)
 THEN RAISE EXCEPTION 'Frozen owner required' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT FROM public.profile_reports r LEFT JOIN hoop_dm_private.report_dispositions d ON d.report_id=r.id
  WHERE (r.profile_id=p_owner OR r.reporter_id=p_owner) AND
 (d.report_id IS NULL OR d.staged OR d.reviewed_by IS NULL OR d.retain_until<=clock_timestamp()
  OR d.report_fingerprint IS DISTINCT FROM hoop_dm_private.report_fingerprint(r)
  OR (d.hold_until IS NOT NULL AND d.hold_until<=clock_timestamp())))
 THEN RAISE EXCEPTION 'Reviewed report disposition required' USING ERRCODE='55000'; END IF;
 INSERT INTO hoop_dm_private.retained_cases(case_id,category,redacted_evidence,reviewed_by,reviewed_at,retain_until,
 hold_reason,hold_until,original_evidence)
 SELECT d.case_id,d.category,d.redacted_evidence,d.reviewed_by,d.reviewed_at,d.retain_until,d.hold_reason,d.hold_until,d.original_evidence
 FROM hoop_dm_private.report_dispositions d JOIN public.profile_reports r ON r.id=d.report_id
 WHERE r.profile_id=p_owner OR r.reporter_id=p_owner;
 UPDATE hoop_dm_private.report_dispositions d SET staged=true FROM public.profile_reports r
 WHERE r.id=d.report_id AND (r.profile_id=p_owner OR r.reporter_id=p_owner);
 INSERT INTO hoop_dm_private.erasure_threads(id,owner_id)
 SELECT c.id,CASE WHEN c.participant_a_id=p_owner THEN c.participant_b_id ELSE c.participant_a_id END
 FROM hoop_dm_private.conversations c
 WHERE p_owner IN(c.participant_a_id,c.participant_b_id)
 AND EXISTS (SELECT FROM hoop_dm_private.messages m WHERE m.conversation_id=c.id AND
  m.sender_id=CASE WHEN c.participant_a_id=p_owner THEN c.participant_b_id ELSE c.participant_a_id END);
 INSERT INTO hoop_dm_private.erasure_messages(id,thread_id,body,created_at)
 SELECT m.id,c.id,m.body,m.created_at FROM hoop_dm_private.conversations c
 JOIN hoop_dm_private.erasure_threads t ON t.id=c.id
 JOIN hoop_dm_private.messages m ON m.conversation_id=c.id AND m.sender_id=t.owner_id
 WHERE p_owner IN(c.participant_a_id,c.participant_b_id);
 GET DIAGNOSTICS archived=ROW_COUNT;
 RETURN archived;
END $f$;

-- The existing Auth deletion worker uses hard auth.admin.deleteUser. Its FK
-- cascade invokes this profile trigger in that same transaction, before the
-- profile's report/message cascades. No new external deletion endpoint.
-- Non-DM deletions retain their existing behavior.
CREATE FUNCTION hoop_dm_private.before_profile_dm_erasure()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 LOCK TABLE public.profile_reports,hoop_dm_private.messages,hoop_dm_private.conversations,
  hoopcheck_deletion_private.frozen_accounts,hoop_dm_private.report_dispositions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF EXISTS(SELECT FROM hoop_dm_private.conversations WHERE OLD.id IN(participant_a_id,participant_b_id)) THEN
  PERFORM hoop_dm_private.prepare_reviewed_erasure(OLD.id);
 END IF;
 RETURN OLD;
END $f$;
CREATE TRIGGER dm_privacy_before_profile_delete BEFORE DELETE ON public.profiles
 FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.before_profile_dm_erasure();

-- Only reviewed dispositions survive. On expiry, purge raw hold evidence even
-- when the redacted case remains; expire all case records at their approved date.
CREATE FUNCTION hoop_dm_private.purge_retention(p_limit integer DEFAULT 100)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE n integer:=0; step_count integer; lim integer:=greatest(1,least(coalesce(p_limit,100),500));
BEGIN
 WITH due AS (SELECT case_id FROM hoop_dm_private.retained_cases WHERE retain_until<=clock_timestamp()
 ORDER BY retain_until LIMIT lim FOR UPDATE SKIP LOCKED)
 DELETE FROM hoop_dm_private.retained_cases d USING due WHERE d.case_id=due.case_id;
 GET DIAGNOSTICS step_count=ROW_COUNT;n:=n+step_count;
 WITH due AS (SELECT case_id FROM hoop_dm_private.retained_cases WHERE hold_until<=clock_timestamp()
 ORDER BY hold_until LIMIT lim FOR UPDATE SKIP LOCKED)
 UPDATE hoop_dm_private.retained_cases d SET original_evidence=NULL,hold_until=NULL,hold_reason=NULL
 FROM due WHERE d.case_id=due.case_id;
 GET DIAGNOSTICS step_count=ROW_COUNT;n:=n+step_count;
 WITH due AS (SELECT report_id FROM hoop_dm_private.report_dispositions WHERE NOT staged AND
 (retain_until<=clock_timestamp() OR hold_until<=clock_timestamp()) ORDER BY retain_until LIMIT lim FOR UPDATE SKIP LOCKED)
 DELETE FROM hoop_dm_private.report_dispositions d USING due WHERE d.report_id=due.report_id;
 GET DIAGNOSTICS step_count=ROW_COUNT;RETURN n+step_count;
END $f$;
CREATE FUNCTION public.run_dm_retention_worker() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 RETURN hoop_dm_private.purge_retention(100);
END $f$;
REVOKE ALL ON FUNCTION public.run_dm_retention_worker() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.run_dm_retention_worker() TO service_role;

-- Read-only own archive. No counterpart identity or message to any other person.
CREATE FUNCTION public.hoop_dm_archive_inbox(p_before_at timestamptz DEFAULT NULL,p_before_id uuid DEFAULT NULL)
RETURNS TABLE(conversation_id uuid,last_message_at timestamptz,message_count bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor();
BEGIN
 IF (p_before_at IS NULL)<>(p_before_id IS NULL) THEN RAISE EXCEPTION 'Invalid cursor' USING ERRCODE='22023';END IF;
 RETURN QUERY SELECT t.id,max(m.created_at),count(*) FROM hoop_dm_private.erasure_threads t
 JOIN hoop_dm_private.erasure_messages m ON m.thread_id=t.id
 WHERE t.owner_id=a AND NOT EXISTS(SELECT FROM hoop_dm_private.conversations c WHERE c.id=t.id)
 GROUP BY t.id HAVING p_before_at IS NULL OR (max(m.created_at),t.id)<(p_before_at,p_before_id)
 ORDER BY max(m.created_at) DESC,t.id DESC LIMIT 30;
END $f$;
CREATE FUNCTION public.hoop_dm_archive_history(p_conversation_id uuid,p_before_at timestamptz DEFAULT NULL,p_before_id uuid DEFAULT NULL)
RETURNS TABLE(id uuid,conversation_id uuid,sender_id uuid,body text,created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 RETURN QUERY SELECT m.id,m.conversation_id,m.sender_id,m.body,m.created_at
 FROM hoop_dm_private.read_erasure_history(p_conversation_id,40,p_before_at,p_before_id) m;
END $f$;
REVOKE ALL ON FUNCTION public.hoop_dm_archive_inbox(timestamptz,uuid),public.hoop_dm_archive_history(uuid,timestamptz,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoop_dm_archive_inbox(timestamptz,uuid),public.hoop_dm_archive_history(uuid,timestamptz,uuid) TO authenticated;
REVOKE ALL ON FUNCTION hoop_dm_private.report_fingerprint(public.profile_reports),hoop_dm_private.report_archive_requires_removal(),
 hoop_dm_private.prepare_reviewed_erasure(uuid),hoop_dm_private.before_profile_dm_erasure(),hoop_dm_private.purge_retention(integer)
 FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
