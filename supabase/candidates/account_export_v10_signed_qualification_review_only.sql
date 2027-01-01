-- REVIEW ONLY: exact disabled V10 Test qualification broker. No permit or
-- synthetic data created at install. Existing production V5/V9 untouched.
-- This candidate is terminal ROLLBACK. Separate protected install/run approval.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $project$ BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres'
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 OR to_regnamespace('hoopcheck_v10_qualification_private') IS NOT NULL
 THEN RAISE EXCEPTION 'Exact Test qualifier project held'; END IF;
END $project$;
CREATE SCHEMA hoopcheck_v10_qualification_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA hoopcheck_v10_qualification_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_v10_qualification_private.permit(
 id uuid PRIMARY KEY, job_id uuid UNIQUE NOT NULL, conversation_id uuid UNIQUE NOT NULL,
 own_message_id uuid UNIQUE NOT NULL, peer_message_id uuid UNIQUE NOT NULL CHECK(own_message_id<>peer_message_id),
 run_id bigint UNIQUE NOT NULL CHECK(run_id>0), revision text NOT NULL CHECK(revision~'^[0-9a-f]{40}$'),
 issued_at timestamptz NOT NULL, expires_at timestamptz NOT NULL CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '15 minutes'),
 state text NOT NULL DEFAULT 'prepared' CHECK(state IN('prepared','reserved','bound','worked','disarmed','qualified','held')),
 owner_id uuid UNIQUE, observer_id uuid UNIQUE, owner_session uuid UNIQUE, observer_session uuid UNIQUE,
 ready_count bigint, finished_at timestamptz,
 CHECK(owner_id IS NULL OR observer_id IS NULL OR owner_id<>observer_id),
 CHECK(owner_session IS NULL OR observer_session IS NULL OR owner_session<>observer_session)
);
ALTER TABLE hoopcheck_v10_qualification_private.permit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_v10_qualification_private.permit FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_v10_qualification_private.dark_catalog(expect_v10 boolean)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
 SELECT (SELECT system_identifier::text FROM pg_control_system())='7720368535670470033'
 AND EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND NOT enabled AND scope_version='owned-records-v5-comment-checks')
 AND EXISTS(SELECT FROM hoopcheck_export_private.private_chat_v10_policy WHERE singleton AND enabled=expect_v10)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND NOT enabled)
 AND EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='released')
 AND NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE state<>'sealed')
 AND NOT EXISTS(SELECT FROM hoopcheck_export_private.v5_qualification_permit WHERE state NOT IN('qualified','failed'))
 AND NOT EXISTS(SELECT FROM hoopcheck_v9_provision_private.provenance_recovery WHERE sealed_at IS NULL)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled)
 AND EXISTS(SELECT FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.sessions)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_private.apple_operations)
 AND NOT EXISTS(SELECT FROM hoopcheck_app_review_qualification.permit)
 AND EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND NOT enabled)
 AND NOT EXISTS(SELECT FROM cron.job WHERE active AND (jobname ILIKE '%export%' OR jobname ILIKE '%deletion%' OR command ILIKE '%run_account_export_worker%' OR command ILIKE '%account_deletion%'))
 AND NOT EXISTS(SELECT FROM (VALUES
 ('hoopcheck_export_private.work_one()','3d52973c14ea26f21610ffce2048fe57'),
 ('hoopcheck_export_private.account_records_v10_owned(text,uuid)','75fd1e5122fbb59b31979ac87072cc45'),
 ('hoopcheck_export_private.private_chat_v10_owned(text,uuid)','6d177368b7785ac24bd2df683035ce95'),
 ('hoopcheck_export_private.owner_action(text,uuid,bigint)','81485c8022914260ed76c429b8cd5af1'),
 ('public.account_export_job(text,uuid,bigint)','59e21dab6b802e7b2c3e4b581ac7fe40'),
 ('public.account_export_job_v10(text,uuid,bigint,text)','b65b34df85cefb6c6885b54dd1757bb1')
 ) v(sig,h) WHERE NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure(v.sig) AND md5(prosrc)=v.h AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""']))
$f$;
DO $pre$ BEGIN
 IF NOT coalesce(hoopcheck_v10_qualification_private.dark_catalog(false),false)
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state NOT IN('cancelled','expired','failed'))
 THEN RAISE EXCEPTION 'Exact disabled Test V10 baseline held'; END IF;
END $pre$;
CREATE FUNCTION hoopcheck_v10_qualification_private.job_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NEW.scope_version='owned-records-v10-private-chat' AND (
 auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' OR auth.uid() IS DISTINCT FROM NEW.owner_id
 OR auth.jwt()->>'aal' IS DISTINCT FROM 'aal2'
 OR NOT EXISTS(SELECT FROM hoopcheck_v10_qualification_private.permit p WHERE p.state='bound' AND p.expires_at>clock_timestamp() AND p.owner_id=NEW.owner_id AND p.job_id=NEW.id AND p.owner_session::text=auth.jwt()->>'session_id')
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs j WHERE j.state IN('queued','ready')))
 THEN RAISE EXCEPTION 'Exact V10 fixture owner and job required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER v10_qualification_job_guard BEFORE INSERT ON hoopcheck_export_private.jobs FOR EACH ROW EXECUTE FUNCTION hoopcheck_v10_qualification_private.job_guard();

CREATE FUNCTION public.account_export_v10_qualification_once(p_permit uuid,p_run bigint,p_revision text,p_action text,p_owner uuid DEFAULT NULL,p_owner_session uuid DEFAULT NULL,p_observer uuid DEFAULT NULL,p_observer_session uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_v10_qualification_private.permit%ROWTYPE; j hoopcheck_export_private.jobs%ROWTYPE; outcome text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_action NOT IN('reserve','bind','work','disarm','finish') THEN RAISE EXCEPTION 'Qualification held' USING ERRCODE='42501'; END IF;
 LOCK TABLE hoopcheck_export_private.private_chat_v10_policy IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 SELECT * INTO STRICT p FROM hoopcheck_v10_qualification_private.permit WHERE id=p_permit AND run_id=p_run AND revision=p_revision FOR UPDATE NOWAIT;
 -- Independent disarm transaction: no validation that can roll back a successful gate-off.
 IF p_action='disarm' THEN
  IF p.state NOT IN('reserved','bound','worked','disarmed','held')
  OR EXISTS(SELECT FROM hoopcheck_v10_qualification_private.permit x WHERE x.id<>p.id AND x.state IN('bound','worked'))
  OR (EXISTS(SELECT FROM hoopcheck_export_private.private_chat_v10_policy WHERE singleton AND enabled) AND p.state NOT IN('bound','worked'))
  THEN RAISE EXCEPTION 'Exact fixture disarm held'; END IF;
  UPDATE hoopcheck_export_private.private_chat_v10_policy SET enabled=false WHERE singleton;
  UPDATE hoopcheck_v10_qualification_private.permit SET state=CASE WHEN p.state IN('worked','disarmed') THEN 'disarmed' ELSE 'held' END WHERE id=p.id;
  RETURN jsonb_build_object('state','disarmed','job_id',p.job_id);
 END IF;
 IF p_action<>'finish' AND p.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Qualification expired'; END IF;
 LOCK TABLE hoopcheck_export_private.jobs IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 LOCK TABLE hoopcheck_export_private.policy,hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy,hoopcheck_deletion_private.worker_config,hoopcheck_deletion_private.worker_state,hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_v9_qualification_private.permits IN SHARE MODE NOWAIT;
 LOCK TABLE cron.job,hoopcheck_app_review_private.settings IN ACCESS SHARE MODE NOWAIT;
 IF NOT coalesce(hoopcheck_v10_qualification_private.dark_catalog(p_action='work'),false)
 OR EXISTS(SELECT FROM hoopcheck_v10_qualification_private.permit x WHERE x.id<>p.id AND x.state NOT IN('qualified','held'))
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs x WHERE x.id<>p.job_id AND x.state NOT IN('cancelled','expired','failed'))
 THEN RAISE EXCEPTION 'Competing Test writer held'; END IF;
 IF p_action='reserve' THEN
  IF p.state<>'prepared' OR p.issued_at>clock_timestamp() OR p.expires_at>clock_timestamp()+interval '15 minutes' OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id)
  OR EXISTS(SELECT FROM auth.users WHERE email IN('export-v10-'||p.id::text||'-owner@example.invalid','export-v10-'||p.id::text||'-observer@example.invalid'))
  THEN RAISE EXCEPTION 'Exact fresh permit held'; END IF;
  UPDATE hoopcheck_v10_qualification_private.permit SET state='reserved' WHERE id=p.id;
  RETURN jsonb_build_object('state','reserved','job_id',p.job_id);
 END IF;
 IF p_action='bind' THEN
  IF p.state<>'reserved' OR p_owner IS NULL OR p_observer IS NULL OR p_owner=p_observer OR p_owner_session IS NULL OR p_observer_session IS NULL OR p_owner_session=p_observer_session
  OR EXISTS(SELECT FROM public.profiles WHERE id IN(p_owner,p_observer))
  OR EXISTS(SELECT FROM public.admin_roles WHERE user_id IN(p_owner,p_observer))
  OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id IN(p_owner,p_observer))
  OR EXISTS(SELECT FROM (VALUES(p_owner,p_owner_session,'owner'),(p_observer,p_observer_session,'observer')) fixture_actor(o,sid,slot) WHERE NOT EXISTS(
   SELECT FROM auth.users u JOIN auth.sessions s ON s.user_id=u.id AND s.id=fixture_actor.sid WHERE u.id=fixture_actor.o
   AND u.email='export-v10-'||p.id::text||'-'||fixture_actor.slot||'@example.invalid' AND u.email_confirmed_at IS NOT NULL
   AND u.raw_app_meta_data->>'hc_v10_fixture_permit'=p.id::text AND u.raw_app_meta_data->>'hc_v10_fixture_slot'=fixture_actor.slot
   AND u.role='authenticated' AND NOT coalesce(u.is_anonymous,false) AND s.aal::text='aal2' AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) AND s.oauth_client_id IS NULL))
  THEN RAISE EXCEPTION 'Exact signed synthetic actors held'; END IF;
  INSERT INTO public.profiles(id,display_name,account_type,profile_visibility,moderation_status) VALUES(p_owner,'V10-SYNTHETIC-OWNER','fan','private','normal'),(p_observer,'V10-SYNTHETIC-OBSERVER','fan','private','normal');
  INSERT INTO hoop_dm_private.conversations(id,participant_a_id,participant_b_id,started_by,status) VALUES(p.conversation_id,least(p_owner,p_observer),greatest(p_owner,p_observer),p_owner,'accepted');
  INSERT INTO hoop_dm_private.messages(id,conversation_id,sender_id,body) VALUES(p.own_message_id,p.conversation_id,p_owner,'V10-OWN-'||p.id::text),(p.peer_message_id,p.conversation_id,p_observer,'V10-PEER-'||p.id::text);
  UPDATE hoopcheck_v10_qualification_private.permit SET state='bound',owner_id=p_owner,observer_id=p_observer,owner_session=p_owner_session,observer_session=p_observer_session WHERE id=p.id;
  UPDATE hoopcheck_export_private.private_chat_v10_policy SET enabled=true WHERE singleton AND NOT enabled;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fixture gate held'; END IF;
  RETURN jsonb_build_object('state','bound','job_id',p.job_id);
 END IF;
 IF p.owner_id IS DISTINCT FROM p_owner OR p.observer_id IS DISTINCT FROM p_observer OR p.owner_session IS DISTINCT FROM p_owner_session OR p.observer_session IS DISTINCT FROM p_observer_session THEN RAISE EXCEPTION 'Exact binding held'; END IF;
 IF p_action='work' THEN
  IF p.state<>'bound' OR NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id AND owner_id=p.owner_id AND scope_version='owned-records-v10-private-chat' AND state='queued' AND attempts=0)
  THEN RAISE EXCEPTION 'Exact queued fixture held'; END IF;
  outcome:=hoopcheck_export_private.work_one();
  SELECT * INTO STRICT j FROM hoopcheck_export_private.jobs WHERE id=p.job_id;
  IF outcome IS DISTINCT FROM 'ready' OR j.state IS DISTINCT FROM 'ready' OR j.attempts<>1 OR j.row_count<1 OR j.row_count>1000 OR j.expires_at-j.finished_at<interval '7 days' OR j.expires_at-j.finished_at>interval '7 days 1 second'
  OR (SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='basic_dm_sent_messages' AND payload->>'id'=p.own_message_id::text AND payload->>'body'='V10-OWN-'||p.id::text)<>1
  OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='basic_dm_sent_messages' AND (payload->>'id' IS DISTINCT FROM p.own_message_id::text OR payload->>'body' IS DISTINCT FROM 'V10-OWN-'||p.id::text))
  OR NOT EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='profile' AND payload->>'id'=p.owner_id::text)
  OR NOT EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='account_scope_v10_receipt' AND payload->>'account_wide_complete'='true' AND payload->>'original_media_included'='false')
  OR NOT EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='private_chat_scope_receipt' AND payload->>'dm_message_count'='1' AND payload->>'dm_attachment_count'='0')
  THEN RAISE EXCEPTION 'Checked owner snapshot held'; END IF;
  UPDATE hoopcheck_v10_qualification_private.permit SET state='worked',ready_count=j.row_count WHERE id=p.id;
  RETURN jsonb_build_object('state','worked','job_id',p.job_id,'row_count',j.row_count);
 END IF;
 IF p_action='finish' THEN
  IF p.state<>'disarmed' OR NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=p.job_id AND owner_id=p.owner_id AND state='cancelled' AND row_count=0)
  OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=p.job_id)
  OR EXISTS(SELECT FROM auth.sessions WHERE user_id IN(p.owner_id,p.observer_id))
  OR (SELECT count(*) FROM auth.users WHERE id IN(p.owner_id,p.observer_id) AND banned_until>clock_timestamp())<>2
  OR NOT EXISTS(SELECT FROM hoop_dm_private.conversations WHERE id=p.conversation_id AND participant_a_id=least(p.owner_id,p.observer_id) AND participant_b_id=greatest(p.owner_id,p.observer_id))
  OR (SELECT count(*) FROM hoop_dm_private.messages WHERE conversation_id=p.conversation_id)<>2
  OR NOT EXISTS(SELECT FROM hoop_dm_private.messages WHERE conversation_id=p.conversation_id AND id=p.own_message_id AND sender_id=p.owner_id AND body='V10-OWN-'||p.id::text)
  OR NOT EXISTS(SELECT FROM hoop_dm_private.messages WHERE conversation_id=p.conversation_id AND id=p.peer_message_id AND sender_id=p.observer_id AND body='V10-PEER-'||p.id::text)
  OR EXISTS(SELECT FROM hoop_dm_private.message_attachments WHERE conversation_id=p.conversation_id)
  THEN RAISE EXCEPTION 'Exact signed cancel and synthetic cleanup held'; END IF;
  DELETE FROM hoop_dm_private.conversations WHERE id=p.conversation_id AND participant_a_id=least(p.owner_id,p.observer_id) AND participant_b_id=greatest(p.owner_id,p.observer_id);
  IF NOT FOUND OR EXISTS(SELECT FROM hoop_dm_private.messages WHERE conversation_id=p.conversation_id) THEN RAISE EXCEPTION 'Exact fixture cleanup held'; END IF;
  UPDATE hoopcheck_v10_qualification_private.permit SET state='qualified',finished_at=clock_timestamp() WHERE id=p.id;
  RETURN jsonb_build_object('state','qualified','job_id',p.job_id,'row_count',p.ready_count);
 END IF;
 RAISE EXCEPTION 'Qualification held';
END $f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_v10_qualification_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.account_export_v10_qualification_once(uuid,bigint,text,text,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.account_export_v10_qualification_once(uuid,bigint,text,text,uuid,uuid,uuid,uuid) TO service_role;
ROLLBACK;
