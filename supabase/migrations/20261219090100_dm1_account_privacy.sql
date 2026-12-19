-- DM-1: account privacy companion — own-message erasure archive (install order 2 of 3).
-- Promoted 2026-12-19 from supabase/candidates/dm1_account_privacy_review_only.sql
-- after reconciliation against the 2026-12-14 production schema export. The
-- install guard below was verified against production: both public.profile_reports
-- foreign keys to public.profiles (profile_id, reporter_id) are ON DELETE CASCADE,
-- and hoopcheck_deletion_private.frozen_accounts exists. The projection serves a
-- future owned-records-v7 export scope only; installed v1–v6 exports are unchanged.
-- Requires 20261219090000_dm1_basic_direct_messages.sql. The server switch must
-- still be OFF when this installs (the retention companion's guard enforces it).
BEGIN;
DO $guard$
BEGIN
  IF to_regclass('hoop_dm_private.messages') IS NULL
    OR to_regclass('hoop_dm_private.conversations') IS NULL
    OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
    OR to_regclass('public.profile_reports') IS NULL
  THEN RAISE EXCEPTION 'DM account privacy baseline unavailable'; END IF;
  IF (SELECT count(*) FROM pg_catalog.pg_constraint c
      JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND c.conkey=ARRAY[a.attnum]
      WHERE c.contype='f' AND c.confdeltype='c'
      AND c.conrelid='public.profile_reports'::regclass AND c.confrelid='public.profiles'::regclass
      AND a.attname IN ('profile_id','reporter_id')) <> 2
  THEN RAISE EXCEPTION 'Profile report retention baseline drift'; END IF;
END $guard$;

-- Archived rows are not shared threads and have no former counterparty,
-- receipts, report reference, or write route. The surviving owner's deletion
-- cascades through both tables. No browser/mobile role can read them directly.
CREATE TABLE hoop_dm_private.erasure_threads (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE
);
CREATE INDEX ON hoop_dm_private.erasure_threads(owner_id);
CREATE TABLE hoop_dm_private.erasure_messages (
  id uuid PRIMARY KEY,
  thread_id uuid NOT NULL REFERENCES hoop_dm_private.erasure_threads(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL
);
CREATE INDEX ON hoop_dm_private.erasure_messages(thread_id,created_at DESC,id DESC);
ALTER TABLE hoop_dm_private.erasure_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoop_dm_private.erasure_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoop_dm_private.erasure_threads,hoop_dm_private.erasure_messages FROM PUBLIC,anon,authenticated,service_role;

-- Refuse a finalizer that writes the archive but never deletes the original.
CREATE FUNCTION hoop_dm_private.archive_requires_original_removal()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
  IF EXISTS (SELECT 1 FROM hoop_dm_private.conversations c WHERE c.id=NEW.id) THEN
    RAISE EXCEPTION 'Archived DM must be removed in this transaction' USING ERRCODE='55000';
  END IF;
  RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.archive_requires_original_removal() FROM PUBLIC,anon,authenticated,service_role;
CREATE CONSTRAINT TRIGGER erasure_archive_atomic AFTER INSERT ON hoop_dm_private.erasure_threads
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.archive_requires_original_removal();

-- Future export adapter: worker owner comes only from its verified claimed job.
-- This projection is not wired to, or reachable from, installed v1–v6 export.
CREATE FUNCTION hoop_dm_private.export_owned(p_scope text,p_owner uuid)
RETURNS TABLE(section text,payload jsonb)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $f$
BEGIN
  IF p_scope IS DISTINCT FROM 'owned-records-v7-basic-dm' THEN RETURN; END IF;
  IF p_owner IS NULL OR EXISTS (SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner)
  THEN RAISE EXCEPTION 'Export owner unavailable' USING ERRCODE='42501'; END IF;
  RETURN QUERY
  SELECT 'basic_dm_sent_messages'::text, jsonb_build_object('id',m.id,'body',m.body,'created_at',m.created_at)
  FROM hoop_dm_private.messages m
  JOIN hoop_dm_private.conversations c ON c.id=m.conversation_id
  WHERE m.sender_id=p_owner AND p_owner IN (c.participant_a_id,c.participant_b_id)
  UNION ALL
  SELECT 'basic_dm_sent_messages'::text, jsonb_build_object('id',m.id,'body',m.body,'created_at',m.created_at)
  FROM hoop_dm_private.erasure_messages m JOIN hoop_dm_private.erasure_threads t ON t.id=m.thread_id
  WHERE t.owner_id=p_owner AND NOT EXISTS (SELECT 1 FROM hoop_dm_private.conversations c WHERE c.id=t.id);
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.export_owned(text,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- A count-only snapshot for a separately reviewed finalization step. Counts
-- all linked report rows, not just spoofable "[DM ...]" prefixes. This
-- function does not authorize deletion; a future finalizer must recheck
-- under the same transaction as any destructive action and retention hold.
CREATE FUNCTION hoop_dm_private.erasure_preflight(p_owner uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $f$
DECLARE reports bigint; shared_threads bigint;
BEGIN
  IF p_owner IS NULL OR NOT EXISTS (SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner)
  THEN RAISE EXCEPTION 'Frozen owner required' USING ERRCODE='42501'; END IF;
  SELECT count(*) INTO reports FROM public.profile_reports r WHERE r.profile_id=p_owner OR r.reporter_id=p_owner;
  SELECT count(*) INTO shared_threads FROM hoop_dm_private.conversations c WHERE p_owner IN (c.participant_a_id,c.participant_b_id);
  RETURN jsonb_build_object('profile_report_count',reports,'shared_thread_count',shared_threads,
    'requires_retention_review',reports>0 OR shared_threads>0);
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.erasure_preflight(uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Only a future reviewed erasure finalizer could call this, in the same
-- transaction as its existing verified-owner deletion step. NOWAIT avoids
-- silently passing a report writer or a new conversation. A bare profile
-- delete still cascades and is not authorized by this review-only package.
CREATE FUNCTION hoop_dm_private.assert_unencumbered_erasure(p_owner uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
BEGIN
  LOCK TABLE public.profile_reports, hoop_dm_private.conversations IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  IF hoop_dm_private.erasure_preflight(p_owner)->>'requires_retention_review' IS DISTINCT FROM 'false'
  THEN RAISE EXCEPTION 'DM or moderation retention review required' USING ERRCODE='55000'; END IF;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.assert_unencumbered_erasure(uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Unwired survivor-history reader. Actor derives from existing MFA/session
-- checks; no arbitrary member id parameter and no peer metadata returned.
CREATE FUNCTION hoop_dm_private.read_erasure_history(p_thread uuid,p_limit integer DEFAULT 50,p_before_at timestamptz DEFAULT NULL,p_before_id uuid DEFAULT NULL)
RETURNS TABLE(id uuid,conversation_id uuid,sender_id uuid,body text,created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $f$
DECLARE a uuid:=hoop_dm_private.actor();
BEGIN
  IF (p_before_at IS NULL) <> (p_before_id IS NULL) THEN RAISE EXCEPTION 'Invalid cursor' USING ERRCODE='22023'; END IF;
  RETURN QUERY SELECT m.id,t.id,t.owner_id,m.body,m.created_at
  FROM hoop_dm_private.erasure_threads t JOIN hoop_dm_private.erasure_messages m ON m.thread_id=t.id
  WHERE t.id=p_thread AND t.owner_id=a
    AND NOT EXISTS (SELECT 1 FROM hoop_dm_private.conversations c WHERE c.id=t.id)
    AND (p_before_at IS NULL OR (m.created_at,m.id)<(p_before_at,p_before_id))
  ORDER BY m.created_at DESC,m.id DESC LIMIT greatest(1,least(coalesce(p_limit,50),100));
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.read_erasure_history(uuid,integer,timestamptz,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Future finalizer invokes this after its usual verified-owner checks, in
-- the same transaction as profile deletion. No report retention policy is
-- presumed: any reporter/subject association still hard-blocks the handoff.
CREATE FUNCTION hoop_dm_private.prepare_survivor_history(p_owner uuid)
RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE archived bigint;
BEGIN
  LOCK TABLE public.profile_reports,hoop_dm_private.messages,hoop_dm_private.conversations,
    hoopcheck_deletion_private.frozen_accounts IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  IF hoop_dm_private.erasure_preflight(p_owner)->>'profile_report_count' IS DISTINCT FROM '0'
  THEN RAISE EXCEPTION 'Moderation retention review required' USING ERRCODE='55000'; END IF;

  INSERT INTO hoop_dm_private.erasure_threads(id,owner_id)
  SELECT c.id,CASE WHEN c.participant_a_id=p_owner THEN c.participant_b_id ELSE c.participant_a_id END
  FROM hoop_dm_private.conversations c
  WHERE p_owner IN(c.participant_a_id,c.participant_b_id)
    AND EXISTS (SELECT 1 FROM hoop_dm_private.messages m WHERE m.conversation_id=c.id AND m.sender_id=CASE WHEN c.participant_a_id=p_owner THEN c.participant_b_id ELSE c.participant_a_id END);

  INSERT INTO hoop_dm_private.erasure_messages(id,thread_id,body,created_at)
  SELECT m.id,c.id,m.body,m.created_at FROM hoop_dm_private.conversations c
  JOIN hoop_dm_private.erasure_threads t ON t.id=c.id
  JOIN hoop_dm_private.messages m ON m.conversation_id=c.id AND m.sender_id=t.owner_id
  WHERE p_owner IN(c.participant_a_id,c.participant_b_id);
  GET DIAGNOSTICS archived=ROW_COUNT;
  RETURN archived;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.prepare_survivor_history(uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
