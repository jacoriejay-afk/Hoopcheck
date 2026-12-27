-- REVIEW ONLY. Default-dark production-intended receipt mode. No hosted install, key, mail or provider webhook.
BEGIN;SET LOCAL search_path='';SET LOCAL lock_timeout='4s';
LOCK TABLE hoopcheck_deletion_private.completion_delivery IN SHARE ROW EXCLUSIVE MODE NOWAIT;
DO $guard$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_deletion_private.completion_delivery_action(uuid,uuid,uuid,text,text,uuid)') AND md5(p.prosrc)='db1a37f840a15b7ec2c72e1bccf3bbbc' AND p.prosecdef AND pg_get_userbyid(p.proowner)='postgres' AND p.proconfig=ARRAY['search_path=""'] AND p.proacl=ARRAY['postgres=X/postgres'::aclitem,'service_role=X/postgres'::aclitem])
 OR to_regprocedure('extensions.hmac(bytea,bytea,text)') IS NULL THEN RAISE EXCEPTION 'Exact completion delivery preimage or HMAC unavailable'; END IF;
END $guard$;
CREATE TABLE hoopcheck_deletion_private.completion_signed_delivery_config(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),enabled boolean NOT NULL DEFAULT false,
 project_ref text CHECK(project_ref~'^[a-z0-9]{20}$'),attestation_key bytea CHECK(octet_length(attestation_key)=32),
 CHECK(NOT enabled OR (project_ref IS NOT NULL AND attestation_key IS NOT NULL))
);
ALTER TABLE hoopcheck_deletion_private.completion_signed_delivery_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.completion_signed_delivery_config FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO hoopcheck_deletion_private.completion_signed_delivery_config(singleton) VALUES(true);
ALTER TABLE hoopcheck_deletion_private.completion_delivery
 ADD COLUMN delivery_tag uuid UNIQUE,ADD COLUMN delivery_recipient_sha256 text CHECK(delivery_recipient_sha256~'^[a-f0-9]{64}$'),
 ADD COLUMN delivery_event_sha256 text UNIQUE CHECK(delivery_event_sha256~'^[a-f0-9]{64}$'),ADD COLUMN delivery_event_at timestamptz,
 ADD COLUMN delivery_provider_created_at timestamptz,
 ADD CONSTRAINT signed_delivery_tag_pair CHECK(delivery_tag IS NULL OR delivery_recipient_sha256 IS NOT NULL),
 ADD CONSTRAINT signed_delivery_event_pair CHECK((delivery_event_sha256 IS NULL)=(delivery_event_at IS NULL) AND (delivery_event_at IS NULL)=(delivery_provider_created_at IS NULL)),
 ADD CONSTRAINT signed_delivery_event_bound CHECK(delivery_event_sha256 IS NULL OR (delivery_tag IS NOT NULL AND provider_id IS NOT NULL AND first_attempt_at IS NOT NULL AND delivery_event_at>=delivery_provider_created_at)),
 ADD CONSTRAINT signed_delivery_scrub_bound CHECK(scrubbed_at IS NULL OR (delivery_tag IS NULL AND delivery_recipient_sha256 IS NULL AND delivery_event_sha256 IS NULL AND delivery_event_at IS NULL AND delivery_provider_created_at IS NULL));
CREATE UNIQUE INDEX completion_signed_delivery_provider_unique ON hoopcheck_deletion_private.completion_delivery(provider_id) WHERE delivery_tag IS NOT NULL AND provider_id IS NOT NULL;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.completion_delivery_action(p_request uuid, p_owner uuid, p_fence uuid, p_action text, p_envelope text, p_provider uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE pos integer; d hoopcheck_deletion_private.completion_delivery; required_step integer; signed_enabled boolean; signed_project_ref text; verified_recipient_sha256 text;
BEGIN
 required_step:=CASE WHEN p_action IN ('capture','capture_read') THEN 2 WHEN p_action IN ('begin','read','accepted','delivered','prepare_signed') THEN 11 WHEN p_action='scrub' THEN 12 END;
 IF required_step IS NULL THEN RAISE EXCEPTION 'Unknown completion action'; END IF;
 SELECT enabled,project_ref INTO signed_enabled,signed_project_ref FROM hoopcheck_deletion_private.completion_signed_delivery_config WHERE singleton FOR SHARE;
 signed_enabled:=coalesce(signed_enabled,false);
 IF signed_enabled AND (auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR auth.jwt()->>'ref' IS DISTINCT FROM signed_project_ref OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase') THEN RAISE EXCEPTION 'Signed completion project binding held'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.next_step INTO pos FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE w.request_id=p_request AND r.user_id=p_owner AND w.fence=p_fence FOR UPDATE OF r,w;
 IF NOT FOUND OR pos<>required_step OR NOT public.assert_account_deletion_worker(p_request,p_owner,p_fence)
 OR (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts WHERE request_id=p_request AND step_number<required_step)<>required_step-1
 THEN RAISE EXCEPTION 'Completion action not approved' USING ERRCODE='42501'; END IF;
 IF required_step>=11 AND EXISTS(SELECT 1 FROM auth.users WHERE id=p_owner) THEN RAISE EXCEPTION 'Auth identity remains'; END IF;
 SELECT * INTO d FROM hoopcheck_deletion_private.completion_delivery WHERE request_id=p_request FOR UPDATE;
 IF p_action='capture_read' THEN RETURN jsonb_build_object('envelope',d.envelope,'signed_mode',signed_enabled OR d.delivery_recipient_sha256 IS NOT NULL,'signed_active',signed_enabled,'capture_bound',d.delivery_recipient_sha256 IS NOT NULL); END IF;
 IF p_action='capture' THEN
  IF p_envelope IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_owner AND email IS NOT NULL AND email_confirmed_at IS NOT NULL)
  THEN RAISE EXCEPTION 'Verified completion contact required'; END IF;
  IF signed_enabled THEN
   SELECT encode(sha256(convert_to(u.email,'UTF8')),'hex') INTO STRICT verified_recipient_sha256 FROM auth.users u WHERE u.id=p_owner AND u.email IS NOT NULL AND u.email_confirmed_at IS NOT NULL;
  END IF;
  INSERT INTO hoopcheck_deletion_private.completion_delivery(request_id,envelope,delivery_recipient_sha256) VALUES(p_request,p_envelope,verified_recipient_sha256)
  ON CONFLICT(request_id) DO NOTHING;
  SELECT * INTO d FROM hoopcheck_deletion_private.completion_delivery WHERE request_id=p_request;
  IF d.envelope IS DISTINCT FROM p_envelope OR (signed_enabled AND d.delivery_recipient_sha256 IS DISTINCT FROM verified_recipient_sha256) THEN RAISE EXCEPTION 'Existing completion contact differs'; END IF;
  RETURN jsonb_build_object('ok',true);
 END IF;
 IF d.request_id IS NULL THEN RAISE EXCEPTION 'Missing completion contact'; END IF;
 IF p_action='scrub' THEN
  IF d.delivery_recipient_sha256 IS NOT NULL AND (NOT signed_enabled OR d.delivery_event_sha256 IS NULL) THEN RAISE EXCEPTION 'Signed completion scrub held'; END IF;
  IF d.delivered_at IS NULL THEN RAISE EXCEPTION 'Delivery not confirmed'; END IF;
  UPDATE hoopcheck_deletion_private.completion_delivery SET envelope=NULL,provider_id=NULL,first_attempt_at=NULL,delivery_tag=NULL,delivery_recipient_sha256=NULL,delivery_event_sha256=NULL,delivery_event_at=NULL,delivery_provider_created_at=NULL,scrubbed_at=coalesce(scrubbed_at,now()) WHERE request_id=p_request;
  RETURN jsonb_build_object('ok',true);
 END IF;
 IF d.envelope IS NULL THEN RAISE EXCEPTION 'Missing encrypted contact'; END IF;
 IF p_action='prepare_signed' THEN
  IF NOT signed_enabled OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner) OR (SELECT array_agg(v.receipt ORDER BY v.step_number) FROM hoopcheck_deletion_private.worker_receipts v WHERE v.request_id=p_request) IS DISTINCT FROM ARRAY['approved_full_deletion_scope','completion_contact_captured','full_account_write_freeze_verified','auth_sessions_absent_and_login_blocked','lawful_billing_retention_proof_verified','apple_revocations_verified','approved_storage_and_provider_media_absent','arena_and_approved_relational_erasure_verified','auth_absence_verified','arena_and_approved_account_absence_verified']::text[] OR p_provider IS NOT NULL OR p_envelope IS NULL OR p_envelope !~ '^[a-f0-9]{64}$' OR d.delivered_at IS NOT NULL OR d.scrubbed_at IS NOT NULL OR (d.delivery_tag IS NULL AND (d.first_attempt_at IS NOT NULL OR d.provider_id IS NOT NULL)) OR d.delivery_recipient_sha256 IS DISTINCT FROM p_envelope THEN RAISE EXCEPTION 'Signed completion preparation held'; END IF;
  UPDATE hoopcheck_deletion_private.completion_delivery SET delivery_tag=coalesce(delivery_tag,gen_random_uuid()) WHERE request_id=p_request RETURNING * INTO d;
 ELSIF p_action='begin' THEN
  IF (signed_enabled OR d.delivery_recipient_sha256 IS NOT NULL) AND (NOT signed_enabled OR d.delivery_tag IS NULL OR d.first_attempt_at IS NOT NULL OR d.provider_id IS NOT NULL) THEN RAISE EXCEPTION 'Signed completion send held'; END IF;
  UPDATE hoopcheck_deletion_private.completion_delivery SET first_attempt_at=coalesce(first_attempt_at,now()) WHERE request_id=p_request RETURNING * INTO d;
 ELSIF p_action='accepted' THEN
  IF (signed_enabled OR d.delivery_recipient_sha256 IS NOT NULL) AND d.delivery_tag IS NULL THEN RAISE EXCEPTION 'Signed completion acceptance held'; END IF;
  IF p_provider IS NULL OR d.first_attempt_at IS NULL OR (d.provider_id IS NOT NULL AND d.provider_id<>p_provider) THEN RAISE EXCEPTION 'Delivery acknowledgement mismatch'; END IF;
  UPDATE hoopcheck_deletion_private.completion_delivery SET provider_id=p_provider WHERE request_id=p_request RETURNING * INTO d;
 ELSIF p_action='delivered' THEN
  IF (signed_enabled OR d.delivery_recipient_sha256 IS NOT NULL) AND (NOT signed_enabled OR d.delivery_tag IS NULL OR d.delivery_event_sha256 IS NULL OR d.delivery_event_at IS NULL) THEN RAISE EXCEPTION 'Signed provider delivery not witnessed'; END IF;
  IF p_provider IS NULL OR d.provider_id IS DISTINCT FROM p_provider THEN RAISE EXCEPTION 'Delivery acknowledgement mismatch'; END IF;
  UPDATE hoopcheck_deletion_private.completion_delivery SET delivered_at=coalesce(delivered_at,now()) WHERE request_id=p_request RETURNING * INTO d;
 END IF;
 RETURN jsonb_build_object('envelope',d.envelope,'first_attempt_at',d.first_attempt_at,'provider_id',d.provider_id,'delivered',d.delivered_at IS NOT NULL,'signed_mode',signed_enabled OR d.delivery_recipient_sha256 IS NOT NULL,'signed_active',signed_enabled,'delivery_tag',d.delivery_tag,'signed_ready',d.delivery_event_sha256 IS NOT NULL);
END $function$
;
-- The public route sends minimized attestation only. Even service_role cannot fabricate a receipt without the distinct route key.
CREATE FUNCTION hoopcheck_deletion_private.record_signed_account_deletion_delivery(p_project_ref text,p_tag uuid,p_provider uuid,p_recipient_sha256 text,p_sender text,p_subject_sha256 text,p_event_sha256 text,p_event_at text,p_provider_created_at text,p_observed bigint,p_mac text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $f$
DECLARE c hoopcheck_deletion_private.completion_signed_delivery_config%ROWTYPE;d hoopcheck_deletion_private.completion_delivery%ROWTYPE;owner uuid;req uuid;ev timestamptz;pc timestamptz;expected bytea;presented bytea;diff integer:=0;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RETURN 'reject'; END IF;
 SELECT * INTO c FROM hoopcheck_deletion_private.completion_signed_delivery_config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND OR c.project_ref IS DISTINCT FROM p_project_ref OR auth.jwt()->>'ref' IS DISTINCT FROM p_project_ref OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase' OR p_tag IS NULL OR p_provider IS NULL OR p_recipient_sha256 IS NULL OR p_recipient_sha256 !~ '^[a-f0-9]{64}$' OR p_sender IS DISTINCT FROM 'privacy@hoopcheck.online' OR p_subject_sha256 IS DISTINCT FROM '6902f1731f0afb20333d4dc12dbf6f6bddf61c7e6cb2a7bf4e720e30a8cc20ab' OR p_event_sha256 IS NULL OR p_event_sha256 !~ '^[a-f0-9]{64}$' OR p_mac IS NULL OR p_mac !~ '^[a-f0-9]{64}$' OR p_event_at IS NULL OR p_event_at !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$' OR p_provider_created_at IS NULL OR p_provider_created_at !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$' OR p_observed IS NULL OR abs(extract(epoch FROM clock_timestamp())-p_observed::numeric)>60 THEN RETURN 'reject'; END IF;
 expected:=extensions.hmac(convert_to(concat_ws(chr(10),'hoopcheck-d5-resend-delivered-v1',p_project_ref,p_tag::text,p_provider::text,p_recipient_sha256,p_sender,p_subject_sha256,p_event_sha256,p_event_at,p_provider_created_at,p_observed::text),'UTF8'),c.attestation_key,'sha256');
 presented:=decode(p_mac,'hex');FOR i IN 0..31 LOOP diff:=diff | (get_byte(expected,i) # get_byte(presented,i));END LOOP;IF diff<>0 THEN RETURN 'reject';END IF;
 ev:=p_event_at::timestamptz;pc:=p_provider_created_at::timestamptz;IF ev<pc OR ev>clock_timestamp()+interval '5 minutes' THEN RETURN 'reject';END IF;
 SELECT x.request_id,r.user_id INTO req,owner FROM hoopcheck_deletion_private.completion_delivery x JOIN public.account_deletion_requests r ON r.id=x.request_id WHERE x.delivery_tag=p_tag;
 IF NOT FOUND THEN RETURN 'ignore';END IF;
 -- Same lock order as canonical delivery and completion. Never claim, checkpoint, or finalize here.
 PERFORM pg_advisory_xact_lock(hashtextextended(owner::text,17001));
 PERFORM 1 FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id WHERE r.id=req AND r.user_id=owner AND (r.status='processing' OR (r.status='failed' AND w.fence IS NULL AND w.lease_until IS NULL AND w.failure_code='step_not_confirmed')) AND w.next_step=11 AND w.policy_version='hoopcheck-deletion-v1-owner-approved' FOR UPDATE OF r,w;
 IF NOT FOUND THEN RETURN 'ignore';END IF;
 SELECT * INTO d FROM hoopcheck_deletion_private.completion_delivery WHERE request_id=req AND delivery_tag=p_tag FOR UPDATE;
 IF NOT FOUND THEN RETURN 'ignore';END IF;
 IF d.delivery_recipient_sha256 IS DISTINCT FROM p_recipient_sha256 OR d.first_attempt_at IS NULL OR d.envelope IS NULL OR d.scrubbed_at IS NOT NULL OR pc<d.first_attempt_at-interval '60 seconds' OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=req AND f.owner_id=owner) OR EXISTS(SELECT FROM auth.users WHERE id=owner) OR EXISTS(SELECT FROM auth.identities WHERE user_id=owner) OR EXISTS(SELECT FROM auth.sessions WHERE user_id=owner) OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id=owner::text) OR (SELECT array_agg(v.receipt ORDER BY v.step_number) FROM hoopcheck_deletion_private.worker_receipts v WHERE v.request_id=req) IS DISTINCT FROM ARRAY['approved_full_deletion_scope','completion_contact_captured','full_account_write_freeze_verified','auth_sessions_absent_and_login_blocked','lawful_billing_retention_proof_verified','apple_revocations_verified','approved_storage_and_provider_media_absent','arena_and_approved_relational_erasure_verified','auth_absence_verified','arena_and_approved_account_absence_verified']::text[] THEN RETURN 'reject'; END IF;
 IF d.provider_id IS NULL THEN RETURN 'pending';END IF;
 IF d.provider_id IS DISTINCT FROM p_provider THEN RETURN 'reject';END IF;
 IF d.delivery_event_sha256 IS NOT NULL THEN RETURN CASE WHEN d.delivery_event_sha256=p_event_sha256 AND d.delivery_event_at=ev AND d.delivery_provider_created_at=pc THEN 'already' ELSE 'reject' END;END IF;
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.completion_delivery x WHERE x.delivery_event_sha256=p_event_sha256) OR d.delivered_at IS NOT NULL THEN RETURN 'reject';END IF;
 UPDATE hoopcheck_deletion_private.completion_delivery SET delivery_event_sha256=p_event_sha256,delivery_event_at=ev,delivery_provider_created_at=pc WHERE request_id=req AND delivery_event_sha256 IS NULL;
 IF NOT FOUND THEN RETURN 'reject';END IF;RETURN 'recorded';
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.record_signed_account_deletion_delivery(text,uuid,uuid,text,text,text,text,text,text,bigint,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.record_signed_account_deletion_delivery(text,uuid,uuid,text,text,text,text,text,text,bigint,text) TO service_role;
CREATE FUNCTION public.record_signed_account_deletion_delivery(p_project_ref text,p_tag uuid,p_provider uuid,p_recipient_sha256 text,p_sender text,p_subject_sha256 text,p_event_sha256 text,p_event_at text,p_provider_created_at text,p_observed bigint,p_mac text)
RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$ SELECT hoopcheck_deletion_private.record_signed_account_deletion_delivery(p_project_ref,p_tag,p_provider,p_recipient_sha256,p_sender,p_subject_sha256,p_event_sha256,p_event_at,p_provider_created_at,p_observed,p_mac) $f$;
REVOKE ALL ON FUNCTION public.record_signed_account_deletion_delivery(text,uuid,uuid,text,text,text,text,text,text,bigint,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.record_signed_account_deletion_delivery(text,uuid,uuid,text,text,text,text,text,text,bigint,text) TO service_role;
ROLLBACK;
