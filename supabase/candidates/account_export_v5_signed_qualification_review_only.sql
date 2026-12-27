-- REVIEW ONLY. Exact owner-approved isolated Test project only. No automatic migration, provider or activation.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
LOCK TABLE hoopcheck_export_private.policy IN ACCESS EXCLUSIVE MODE NOWAIT;
LOCK TABLE hoopcheck_export_private.jobs IN SHARE ROW EXCLUSIVE MODE NOWAIT;
DO $pre$ BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND NOT enabled AND scope_version IS NULL AND download_ttl IS NULL AND max_attempts IS NULL AND retry_delay IS NULL AND request_interval IS NULL AND max_rows IS NULL)
 OR (SELECT count(*) FROM hoopcheck_export_private.policy)<>1 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs) OR EXISTS(SELECT FROM hoopcheck_export_private.records) OR EXISTS(SELECT FROM hoopcheck_export_private.events)
 OR md5((SELECT prosrc FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one()'))) IS DISTINCT FROM 'c7c010e3e9d60b7d047be8c808906221'
 OR md5((SELECT prosrc FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.owner_action(text,uuid,bigint)'))) IS DISTINCT FROM '81485c8022914260ed76c429b8cd5af1'
 OR md5((SELECT prosrc FROM pg_proc WHERE oid=to_regprocedure('public.run_account_export_worker()'))) IS DISTINCT FROM '331d590b8d2f1a09b730acc77af018e5'
 OR EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'))
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND worker_enabled IS FALSE)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 THEN RAISE EXCEPTION 'Exact isolated V5 qualification baseline required'; END IF;
END $pre$;
CREATE TABLE hoopcheck_export_private.v5_qualification_permit(
 permit_id uuid PRIMARY KEY, job_id uuid UNIQUE NOT NULL, github_run bigint NOT NULL CHECK(github_run>0),
 revision text NOT NULL CHECK(revision~'^[0-9a-f]{40}$'),
 expires_at timestamptz NOT NULL, state text NOT NULL DEFAULT 'prepared' CHECK(state IN('prepared','reserved','bound','worked','qualified','failed')),
 owner_id uuid UNIQUE, session_id uuid, ready_ttl_checked boolean NOT NULL DEFAULT false,
 CHECK(state NOT IN('bound','worked','qualified') OR owner_id IS NOT NULL),
 CHECK(state NOT IN('bound','worked') OR session_id IS NOT NULL),
 CHECK(state<>'qualified' OR (ready_ttl_checked AND session_id IS NULL))
);
ALTER TABLE hoopcheck_export_private.v5_qualification_permit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_export_private.v5_qualification_permit FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_export_private.v5_qualification_job_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' OR auth.uid() IS DISTINCT FROM NEW.owner_id
 OR NEW.scope_version IS DISTINCT FROM 'owned-records-v5-comment-checks'
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.v5_qualification_permit p WHERE p.state='bound' AND p.expires_at>clock_timestamp() AND p.owner_id=NEW.owner_id AND p.job_id=NEW.id AND p.session_id::text=auth.jwt()->>'session_id')
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs)
 THEN RAISE EXCEPTION 'Exact V5 fixture owner and job required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.v5_qualification_job_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER v5_qualification_job_guard BEFORE INSERT ON hoopcheck_export_private.jobs FOR EACH ROW EXECUTE FUNCTION hoopcheck_export_private.v5_qualification_job_guard();
CREATE FUNCTION public.account_export_v5_qualification_once(p_permit uuid,p_run bigint,p_revision text,p_action text,p_owner uuid DEFAULT NULL,p_session uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_export_private.v5_qualification_permit%ROWTYPE; pol hoopcheck_export_private.policy%ROWTYPE; j hoopcheck_export_private.jobs%ROWTYPE; status text; expected_email text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_action NOT IN('reserve','bind','work','finish','abort') OR p_permit IS NULL THEN RAISE EXCEPTION 'Qualification held' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT pol FROM hoopcheck_export_private.policy WHERE singleton FOR UPDATE NOWAIT;
 SELECT * INTO STRICT p FROM hoopcheck_export_private.v5_qualification_permit WHERE permit_id=p_permit AND github_run=p_run AND revision=p_revision FOR UPDATE NOWAIT;
 -- The manual qualifier shares the ordinary isolated Actions concurrency group.
 -- Recheck hosted scheduling and the parked deletion lane inside every admission
 -- phase. Managed cron.job is SELECT-only to postgres; take only its permitted
 -- ACCESS SHARE lock and never grant scheduler mutation privileges.
 IF p_action IN('reserve','bind','work') THEN
  LOCK TABLE hoopcheck_export_private.jobs IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  LOCK TABLE hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state,public.account_deletion_requests IN SHARE MODE NOWAIT;
  LOCK TABLE cron.job IN ACCESS SHARE MODE NOWAIT;
  IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND worker_enabled IS FALSE)
  OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
  OR (SELECT count(*) FROM public.account_deletion_requests d WHERE d.status IN ('pending','processing','failed'))<>2
  OR EXISTS(SELECT FROM public.account_deletion_requests r WHERE r.status IN ('pending','processing','failed')
    AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_preparation_permit a WHERE a.request_id=r.id AND a.owner_id=r.user_id)
    AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_step6_fresh_preparation_permit a WHERE a.request_id=r.id AND a.owner_id=r.user_id))
  OR NOT coalesce(hoopcheck_deletion_private.apple_step6_fresh_history_matches(),false)
  OR EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'))
  THEN RAISE EXCEPTION 'Competing Test export or deletion lane'; END IF;
 END IF;
 IF p_action<>'abort' AND p.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Qualification window expired'; END IF;
 IF p_action='reserve' THEN
  IF p.state<>'prepared' OR p_owner IS NOT NULL OR p_session IS NOT NULL OR pol.enabled OR pol.scope_version IS NOT NULL OR pol.download_ttl IS NOT NULL OR pol.max_attempts IS NOT NULL OR pol.retry_delay IS NOT NULL OR pol.request_interval IS NOT NULL OR pol.max_rows IS NOT NULL
  OR p.expires_at>clock_timestamp()+interval '15 minutes'
  OR EXISTS(SELECT FROM hoopcheck_export_private.jobs) OR EXISTS(SELECT FROM hoopcheck_export_private.events) OR EXISTS(SELECT FROM hoopcheck_export_private.records) OR EXISTS(SELECT FROM hoopcheck_export_private.v5_qualification_permit WHERE permit_id<>p_permit)
  OR EXISTS(SELECT FROM auth.users WHERE email='export-v5-'||p_permit::text||'@example.invalid')
  THEN RAISE EXCEPTION 'Qualification reservation held'; END IF;
  UPDATE hoopcheck_export_private.v5_qualification_permit SET state='reserved' WHERE permit_id=p_permit;
  RETURN jsonb_build_object('state','reserved','job_id',p.job_id);
 END IF;
 IF p_action='bind' THEN
  expected_email:='export-v5-'||p_permit::text||'@example.invalid';
  IF p.state<>'reserved' OR p_owner IS NULL OR p_session IS NULL OR pol.enabled OR pol.scope_version IS NOT NULL OR pol.download_ttl IS NOT NULL OR pol.max_attempts IS NOT NULL OR pol.retry_delay IS NOT NULL OR pol.request_interval IS NOT NULL OR pol.max_rows IS NOT NULL
  OR EXISTS(SELECT FROM hoopcheck_export_private.jobs) OR EXISTS(SELECT FROM hoopcheck_export_private.events) OR EXISTS(SELECT FROM hoopcheck_export_private.records)
  OR NOT EXISTS(SELECT FROM auth.users u JOIN auth.sessions s ON s.user_id=u.id WHERE u.id=p_owner AND lower(u.email)=expected_email AND u.email_confirmed_at IS NOT NULL AND u.role='authenticated' AND NOT coalesce(u.is_anonymous,false) AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp()) AND s.id=p_session AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) AND s.oauth_client_id IS NULL)
  OR EXISTS(SELECT FROM auth.mfa_factors WHERE user_id=p_owner)
  OR EXISTS(SELECT FROM public.profiles WHERE id=p_owner)
  OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=p_owner)
  THEN RAISE EXCEPTION 'Qualification owner held'; END IF;
  INSERT INTO public.profiles(id,display_name,account_type,profile_visibility,moderation_status) VALUES(p_owner,'V5-SYNTHETIC-OWNER','fan','private','normal');
  UPDATE hoopcheck_export_private.v5_qualification_permit SET owner_id=p_owner,session_id=p_session,state='bound' WHERE permit_id=p_permit;
  UPDATE hoopcheck_export_private.policy SET enabled=true,scope_version='owned-records-v5-comment-checks',download_ttl=interval '7 days',max_attempts=1,retry_delay=interval '1 second',request_interval=interval '1 second',max_rows=1000 WHERE singleton AND NOT enabled;
  IF NOT FOUND THEN RAISE EXCEPTION 'Qualification policy held'; END IF;
  RETURN jsonb_build_object('state','bound','job_id',p.job_id);
 END IF;
 IF p_action='work' THEN
  IF p.state<>'bound' OR p.owner_id IS DISTINCT FROM p_owner OR p.session_id IS DISTINCT FROM p_session OR NOT pol.enabled OR pol.scope_version IS DISTINCT FROM 'owned-records-v5-comment-checks' OR pol.max_attempts<>1 OR pol.download_ttl<>interval '7 days' OR pol.retry_delay<>interval '1 second' OR pol.request_interval<>interval '1 second' OR pol.max_rows<>1000 THEN RAISE EXCEPTION 'Qualification work held'; END IF;
  IF (SELECT count(*) FROM hoopcheck_export_private.jobs)<>1 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id AND owner_id=p.owner_id AND scope_version='owned-records-v5-comment-checks' AND state='queued' AND attempts=0)
  OR (SELECT count(*) FROM hoopcheck_export_private.events)<>1 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.events WHERE job_id=p.job_id AND event='queued')
  OR EXISTS(SELECT FROM hoopcheck_export_private.records)
  THEN RAISE EXCEPTION 'Exact one queued job required'; END IF;
  status:=public.run_account_export_worker();
  SELECT * INTO STRICT j FROM hoopcheck_export_private.jobs WHERE id=p.job_id AND owner_id=p.owner_id;
  IF status IS DISTINCT FROM 'ready' OR j.state IS DISTINCT FROM 'ready' OR j.attempts<>1 OR j.row_count<>2 OR j.expires_at-j.finished_at<interval '7 days' OR j.expires_at-j.finished_at>interval '7 days 1 second'
  OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=p.job_id AND section='profile' AND payload->>'id'=p.owner_id::text)<>1 OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=p.job_id AND section='chat_attachment_scope_receipt' AND payload->>'owned_dm_count'='0' AND payload->>'owned_group_count'='0' AND payload->>'attachment_metadata_complete'='true' AND payload->>'original_media_included'='false' AND payload->>'account_wide_complete'='false')<>1 OR (SELECT count(*) FROM hoopcheck_export_private.records)<>2
  THEN RAISE EXCEPTION 'Exact synthetic export artifact unavailable'; END IF;
  UPDATE hoopcheck_export_private.v5_qualification_permit SET state='worked',ready_ttl_checked=true WHERE permit_id=p_permit;
  RETURN jsonb_build_object('state','worked','job_id',p.job_id,'row_count',2);
 END IF;
 IF p_action='finish' THEN
  IF p.state<>'worked' OR p.owner_id IS DISTINCT FROM p_owner OR p.session_id IS DISTINCT FROM p_session OR NOT p.ready_ttl_checked
  OR NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id AND owner_id=p.owner_id AND state='cancelled' AND row_count=0 AND attempts=1)
  OR (SELECT count(*) FROM hoopcheck_export_private.jobs)<>1 OR EXISTS(SELECT FROM hoopcheck_export_private.records)
  OR (SELECT count(DISTINCT event) FROM hoopcheck_export_private.events WHERE job_id=p.job_id AND event IN('queued','ready','download','cancelled'))<>4
  OR (SELECT count(*) FROM hoopcheck_export_private.events)<>4
  OR EXISTS(SELECT FROM auth.sessions WHERE user_id=p_owner)
  OR NOT EXISTS(SELECT FROM auth.users WHERE id=p_owner AND banned_until>clock_timestamp())
  THEN RAISE EXCEPTION 'Qualification cleanup evidence held'; END IF;
  UPDATE hoopcheck_export_private.v5_qualification_permit SET state='qualified',session_id=NULL WHERE permit_id=p_permit;
  RETURN jsonb_build_object('state','qualified','job_id',p.job_id,'ready_ttl_checked',true);
 END IF;
 IF p_action='abort' THEN
  IF p.state='qualified' OR (p.owner_id IS NOT NULL AND p.owner_id IS DISTINCT FROM p_owner) OR (p.session_id IS NOT NULL AND p.session_id IS DISTINCT FROM p_session) THEN RAISE EXCEPTION 'Qualified evidence is immutable'; END IF;
  IF pol.enabled AND (p.owner_id IS NULL OR pol.scope_version IS DISTINCT FROM 'owned-records-v5-comment-checks' OR pol.max_attempts<>1 OR pol.download_ttl<>interval '7 days' OR pol.retry_delay<>interval '1 second' OR pol.request_interval<>interval '1 second' OR pol.max_rows<>1000)
  THEN RAISE EXCEPTION 'Operator reconciliation required'; END IF;
  UPDATE hoopcheck_export_private.policy SET enabled=false,scope_version=NULL,download_ttl=NULL,max_attempts=NULL,retry_delay=NULL,request_interval=NULL,max_rows=NULL WHERE singleton AND enabled;
  UPDATE hoopcheck_export_private.v5_qualification_permit SET state='failed',session_id=NULL WHERE permit_id=p_permit;
  RETURN jsonb_build_object('state','failed','job_id',p.job_id);
 END IF;
 RAISE EXCEPTION 'Qualification held';
END $f$;
REVOKE ALL ON FUNCTION public.account_export_v5_qualification_once(uuid,bigint,text,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.account_export_v5_qualification_once(uuid,bigint,text,text,uuid,uuid) TO service_role;
ROLLBACK;
