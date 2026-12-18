-- Review only. Install after DM-1 in a disposable database. Does not replace
-- the account export worker, configure jobs, erase records, or enable DM-1.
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
  WHERE m.sender_id=p_owner AND p_owner IN (c.participant_a_id,c.participant_b_id);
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
COMMIT;
