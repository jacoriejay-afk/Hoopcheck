-- Two-part fallback review: install this base register before the separately
-- reviewed backend epoch/read ledger. No provider role, JWT, or live changes.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$ BEGIN
 IF to_regclass('hoop_dm_private.machine_https_backend_config') IS NOT NULL
 OR to_regclass('hoop_dm_private.machine_https_backend_capabilities') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND NOT media_enabled AND NOT media_video_enabled)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.machine_config WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT FROM hoop_dm_private.machine_scans)
 OR EXISTS(SELECT FROM hoop_dm_private.message_attachments)
 OR EXISTS(SELECT FROM pg_roles WHERE rolname='hoopcheck_dm_immutable_scan_login')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.claim_dm_media_scan_v2(uuid)') AND md5(prosrc)='59e227039df2107745cdd6cbc4a1d9f6' AND pg_get_userbyid(proowner)='postgres' AND prosecdef AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,hoopcheck_dm_immutable_moderator=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.finish_dm_media_scan_v2(uuid,uuid,text,text,text)') AND md5(prosrc)='b818e372324199959aad38ed37d6a405' AND pg_get_userbyid(proowner)='postgres' AND prosecdef AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,hoopcheck_dm_immutable_moderator=X/postgres}')
 THEN RAISE EXCEPTION 'Exact dormant isolated backend broker baseline required'; END IF;
END $guard$;

CREATE FUNCTION hoop_dm_private.backend_claim_dm_media_scan_internal(p_attachment_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE att hoop_dm_private.message_attachments;s hoop_dm_private.machine_scans;src record;rend record;rid uuid;rv text;now_at timestamptz;
BEGIN
 PERFORM FROM hoop_dm_private.machine_config WHERE singleton AND enabled FOR SHARE NOWAIT;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','disabled'); END IF;
 SELECT * INTO att FROM hoop_dm_private.message_attachments WHERE id=p_attachment_id AND moderation_state='pending' FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND media_enabled AND (att.kind<>'video' OR media_video_enabled))
 OR att.size_bytes IS NULL OR NOT hoop_dm_private.member_ok(att.sender_id)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.conversations c WHERE c.id=att.conversation_id AND att.sender_id IN(c.participant_a_id,c.participant_b_id)
 AND hoop_dm_private.member_ok(c.participant_a_id) AND hoop_dm_private.member_ok(c.participant_b_id) AND NOT hoop_dm_private.blocked(c.participant_a_id,c.participant_b_id))
 THEN RETURN jsonb_build_object('state','held'); END IF;
 SELECT * INTO src FROM hoop_dm_private.capture_media_object(att.storage_path,att.sender_id,att.kind,att.size_bytes);
 IF NOT FOUND THEN RETURN jsonb_build_object('state','held'); END IF;
 IF att.rendition_path IS NOT NULL THEN
  SELECT * INTO rend FROM hoop_dm_private.capture_media_object(att.rendition_path,att.sender_id,att.kind,NULL);
  IF NOT FOUND THEN RETURN jsonb_build_object('state','held'); END IF;
  rid:=rend.object_id;rv:=rend.object_version;
 END IF;
 now_at:=clock_timestamp();
 INSERT INTO hoop_dm_private.machine_scans(attachment_id,storage_path,source_id,source_version,rendition_id,rendition_version,claimed_at,expires_at)
 VALUES(att.id,att.storage_path,src.object_id,src.object_version,rid,rv,now_at,now_at+interval '5 minutes')
 ON CONFLICT (attachment_id) DO NOTHING RETURNING * INTO s;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','held'); END IF;
 RETURN jsonb_build_object('state','claimed','evidence_contract','immutable-dm-v2','attachment_id',att.id,'scan_id',s.scan_id,'kind',att.kind,'owner_id',att.sender_id,
 'storage_path',att.storage_path,'source_id',s.source_id,'source_version',s.source_version,
 'rendition_path',att.rendition_path,'rendition_id',s.rendition_id,'rendition_version',s.rendition_version,
 'size_bytes',att.size_bytes,'duration_seconds',att.duration_seconds,'expires_at',s.expires_at);
END $f$;
CREATE FUNCTION hoop_dm_private.backend_finish_dm_media_scan_internal(p_attachment_id uuid,p_scan_id uuid,p_evidence_sha256 text,p_decision text,p_contract text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE s hoop_dm_private.machine_scans;att hoop_dm_private.message_attachments;
BEGIN
 IF p_contract IS DISTINCT FROM 'immutable-dm-v2'
 OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[a-f0-9]{64}$'
 OR p_decision IS NULL OR p_decision NOT IN('clean','held','rejected') THEN RETURN false; END IF;
 PERFORM FROM hoop_dm_private.machine_config WHERE singleton AND enabled FOR SHARE NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO att FROM hoop_dm_private.message_attachments WHERE id=p_attachment_id AND moderation_state='pending' FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO s FROM hoop_dm_private.machine_scans WHERE attachment_id=p_attachment_id AND scan_id=p_scan_id AND decision='claimed' FOR UPDATE NOWAIT;
 IF NOT FOUND OR s.expires_at<=clock_timestamp() OR NOT hoop_dm_private.scan_objects_match(p_attachment_id)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND media_enabled AND (att.kind<>'video' OR media_video_enabled))
 OR NOT EXISTS(SELECT FROM hoop_dm_private.conversations c WHERE c.id=att.conversation_id
 AND hoop_dm_private.member_ok(c.participant_a_id) AND hoop_dm_private.member_ok(c.participant_b_id) AND NOT hoop_dm_private.blocked(c.participant_a_id,c.participant_b_id))
 THEN RETURN false; END IF;
 UPDATE hoop_dm_private.machine_scans SET decision=p_decision,evidence_sha256=p_evidence_sha256,finished_at=clock_timestamp()
 WHERE attachment_id=p_attachment_id AND scan_id=p_scan_id AND decision='claimed';
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE hoop_dm_private.message_attachments SET moderation_state=p_decision WHERE id=p_attachment_id;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.backend_claim_dm_media_scan_internal(uuid),hoop_dm_private.backend_finish_dm_media_scan_internal(uuid,uuid,text,text,text)
 FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator,hoopcheck_dm_machine_moderator;

CREATE FUNCTION hoop_dm_private.machine_https_backend_service_caller() RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT current_setting('role',true)='service_role'
  AND COALESCE(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role','')='service_role'
$f$;
REVOKE ALL ON FUNCTION hoop_dm_private.machine_https_backend_service_caller()
 FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator;
CREATE FUNCTION hoop_dm_private.machine_https_other_lanes_dark() RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path='' AS $f$
BEGIN
 IF to_regclass('hoop_dm_private.machine_https_config') IS NOT NULL THEN
  IF NOT EXISTS(SELECT FROM hoop_dm_private.machine_https_config WHERE singleton AND NOT enabled) THEN RETURN false; END IF;
 END IF;
 IF to_regclass('hoop_dm_private.machine_https_capabilities') IS NOT NULL THEN
  IF EXISTS(SELECT FROM hoop_dm_private.machine_https_capabilities WHERE state IN('issued','claimed','confirmed','finalizing')) THEN RETURN false; END IF;
 END IF;
 IF to_regclass('hoop_dm_private.immutable_storage_reader_config') IS NOT NULL THEN
  IF NOT EXISTS(SELECT FROM hoop_dm_private.immutable_storage_reader_config WHERE singleton AND NOT enabled) THEN RETURN false; END IF;
 END IF;
 IF to_regclass('hoopcheck_dm_reader_hook_private.issuer_config') IS NOT NULL THEN
  IF NOT EXISTS(SELECT FROM hoopcheck_dm_reader_hook_private.issuer_config WHERE singleton AND NOT enabled) THEN RETURN false; END IF;
 END IF;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.machine_https_other_lanes_dark()
 FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator;
DO $dark$ BEGIN
 IF hoop_dm_private.machine_https_other_lanes_dark() IS NOT TRUE THEN RAISE EXCEPTION 'Another DM machine lane is active'; END IF;
END $dark$;
CREATE TABLE hoop_dm_private.machine_https_backend_config(
 singleton boolean PRIMARY KEY CHECK(singleton),enabled boolean NOT NULL DEFAULT false,
 provider_proof_sha256 text CHECK(provider_proof_sha256 ~ '^[a-f0-9]{64}$'),
 synthetic_attachment_id uuid,
 policy_sha256 text CHECK(policy_sha256 ~ '^[a-f0-9]{64}$'),
 model_sha256 text CHECK(model_sha256 ~ '^[a-f0-9]{64}$'),
 key_sha256 text CHECK(key_sha256 ~ '^[a-f0-9]{64}$'),
 CHECK(NOT enabled OR (provider_proof_sha256 IS NOT NULL AND synthetic_attachment_id IS NOT NULL
 AND policy_sha256 IS NOT NULL AND model_sha256 IS NOT NULL AND key_sha256 IS NOT NULL))
);
INSERT INTO hoop_dm_private.machine_https_backend_config(singleton) VALUES(true);
CREATE FUNCTION hoop_dm_private.guard_machine_https_backend_pin() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Backend scope pin cannot be removed'; END IF;
 IF OLD.synthetic_attachment_id IS NULL AND NEW.synthetic_attachment_id IS NOT NULL AND NEW.enabled THEN RAISE EXCEPTION 'Pin backend scope dark'; END IF;
 IF OLD.synthetic_attachment_id IS NOT NULL AND (NEW.synthetic_attachment_id,NEW.provider_proof_sha256,NEW.policy_sha256,NEW.model_sha256,NEW.key_sha256) IS DISTINCT FROM (OLD.synthetic_attachment_id,OLD.provider_proof_sha256,OLD.policy_sha256,OLD.model_sha256,OLD.key_sha256) THEN RAISE EXCEPTION 'Backend synthetic scope pin immutable'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.guard_machine_https_backend_pin() FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator;
CREATE TRIGGER machine_https_backend_pin BEFORE UPDATE OR DELETE ON hoop_dm_private.machine_https_backend_config FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.guard_machine_https_backend_pin();
CREATE TABLE hoop_dm_private.machine_https_backend_capabilities(
 permit_id uuid PRIMARY KEY,
 attachment_id uuid NOT NULL UNIQUE REFERENCES hoop_dm_private.message_attachments(id) ON DELETE CASCADE,
 provider_proof_sha256 text NOT NULL CHECK(provider_proof_sha256 ~ '^[a-f0-9]{64}$'),
 claim_sha256 text NOT NULL CHECK(claim_sha256 ~ '^[a-f0-9]{64}$'),
 confirm_sha256 text NOT NULL CHECK(confirm_sha256 ~ '^[a-f0-9]{64}$'),
 finish_sha256 text NOT NULL CHECK(finish_sha256 ~ '^[a-f0-9]{64}$'),
 challenge text NOT NULL CHECK(challenge ~ '^[a-f0-9]{64}$'),
 policy_sha256 text NOT NULL CHECK(policy_sha256 ~ '^[a-f0-9]{64}$'),
 model_sha256 text NOT NULL CHECK(model_sha256 ~ '^[a-f0-9]{64}$'),
 key_sha256 text NOT NULL CHECK(key_sha256 ~ '^[a-f0-9]{64}$'),
 issued_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,
 scan_id uuid UNIQUE REFERENCES hoop_dm_private.machine_scans(scan_id) ON DELETE CASCADE,
 fence uuid UNIQUE,state text NOT NULL DEFAULT 'issued' CHECK(state IN('issued','claimed','confirmed','finalizing','clean','held','rejected')),
 CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '5 minutes'),
 CHECK(claim_sha256<>confirm_sha256 AND claim_sha256<>finish_sha256 AND confirm_sha256<>finish_sha256),
 CHECK(state NOT IN('claimed','confirmed','finalizing','clean','rejected') OR scan_id IS NOT NULL),
 CHECK(state<>'finalizing' OR fence IS NOT NULL)
);
CREATE UNIQUE INDEX machine_https_backend_one_active ON hoop_dm_private.machine_https_backend_capabilities((true))
 WHERE state IN('issued','claimed','confirmed','finalizing');
CREATE FUNCTION hoop_dm_private.guard_machine_https_backend_capability() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF (NEW.permit_id,NEW.attachment_id,NEW.provider_proof_sha256,NEW.claim_sha256,NEW.confirm_sha256,NEW.finish_sha256,NEW.challenge,NEW.policy_sha256,NEW.model_sha256,NEW.key_sha256,NEW.issued_at,NEW.expires_at)
 IS DISTINCT FROM (OLD.permit_id,OLD.attachment_id,OLD.provider_proof_sha256,OLD.claim_sha256,OLD.confirm_sha256,OLD.finish_sha256,OLD.challenge,OLD.policy_sha256,OLD.model_sha256,OLD.key_sha256,OLD.issued_at,OLD.expires_at)
 OR (OLD.scan_id IS NOT NULL AND NEW.scan_id IS DISTINCT FROM OLD.scan_id)
 OR (OLD.fence IS NOT NULL AND NEW.fence IS DISTINCT FROM OLD.fence)
 OR NOT ((OLD.state='issued' AND NEW.state IN('claimed','held')) OR (OLD.state='claimed' AND NEW.state IN('confirmed','held'))
 OR (OLD.state='confirmed' AND NEW.state IN('finalizing','held')) OR (OLD.state='finalizing' AND NEW.state IN('clean','held','rejected')))
 THEN RAISE EXCEPTION 'Backend capability identity or terminal state immutable'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.guard_machine_https_backend_capability()
 FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator;
CREATE TRIGGER machine_https_backend_capability_pin BEFORE UPDATE ON hoop_dm_private.machine_https_backend_capabilities
 FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.guard_machine_https_backend_capability();
ALTER TABLE hoop_dm_private.machine_https_backend_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoop_dm_private.machine_https_backend_capabilities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoop_dm_private.machine_https_backend_config,hoop_dm_private.machine_https_backend_capabilities
 FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator,hoopcheck_dm_machine_moderator;

-- Runtime PL/pgSQL dependency on separately staged read config; absent schema
-- cannot authorize. No read config, provider proof, or role grant installed here.
CREATE FUNCTION hoop_dm_private.machine_https_backend_current(p_capability uuid,p_attachment uuid,p_scan uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $f$
BEGIN
 IF to_regclass('hoop_dm_private.machine_backend_read_config') IS NULL THEN RETURN false; END IF;
 RETURN EXISTS(
 SELECT FROM hoop_dm_private.machine_https_backend_capabilities p
 JOIN hoop_dm_private.machine_https_backend_config c ON c.singleton AND c.enabled AND c.synthetic_attachment_id=p.attachment_id
 JOIN hoop_dm_private.machine_backend_read_config r ON r.singleton AND r.enabled AND r.synthetic_attachment_id=p.attachment_id
 JOIN hoop_dm_private.message_attachments a ON a.id=p.attachment_id
 JOIN hoop_dm_private.conversations conv ON conv.id=a.conversation_id
 WHERE p.permit_id=p_capability AND a.id=p_attachment AND p.scan_id IS NOT DISTINCT FROM p_scan
 AND p.state IN('issued','claimed','confirmed','finalizing')
 AND p.expires_at>clock_timestamp() AND p.issued_at<=clock_timestamp()
 AND c.provider_proof_sha256=p.provider_proof_sha256 AND r.provider_version_proof_sha256=p.provider_proof_sha256
 AND c.policy_sha256=p.policy_sha256 AND c.model_sha256=p.model_sha256 AND c.key_sha256=p.key_sha256
 AND a.kind='photo' AND a.rendition_path IS NULL AND a.size_bytes=r.synthetic_size_bytes AND a.size_bytes=69
 AND r.synthetic_sha256='2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20' AND a.moderation_state='pending'
 AND EXISTS(SELECT FROM storage.objects o WHERE o.bucket_id='hoop-dm-media' AND o.name=a.storage_path AND o.owner_id=a.sender_id::text
   AND o.id=r.synthetic_object_id AND o.version=r.synthetic_object_version AND o.archived_at IS NULL AND NOT o.is_delete_marker AND NOT o.is_versioned
   AND o.metadata->>'size'=a.size_bytes::text AND o.metadata->>'mimetype'='image/png')
 AND a.sender_id=r.synthetic_owner_id AND a.storage_path=r.synthetic_path AND a.conversation_id=r.synthetic_conversation_id
 AND conv.status='accepted' AND ((conv.participant_a_id=r.synthetic_owner_id AND conv.participant_b_id=r.synthetic_peer_id)
 OR (conv.participant_b_id=r.synthetic_owner_id AND conv.participant_a_id=r.synthetic_peer_id))
 AND hoop_dm_private.member_ok(conv.participant_a_id) AND hoop_dm_private.member_ok(conv.participant_b_id)
 AND NOT hoop_dm_private.blocked(conv.participant_a_id,conv.participant_b_id)
 AND EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND media_enabled AND NOT media_video_enabled)
 AND EXISTS(SELECT FROM hoop_dm_private.machine_config WHERE singleton AND enabled)
 AND hoop_dm_private.machine_https_other_lanes_dark()
 AND (p_scan IS NULL OR EXISTS(SELECT FROM hoop_dm_private.machine_scans s WHERE s.scan_id=p_scan AND s.attachment_id=a.id
   AND s.decision='claimed' AND s.expires_at>clock_timestamp() AND s.rendition_id IS NULL AND s.rendition_version IS NULL)));
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.machine_https_backend_current(uuid,uuid,uuid)
 FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator,hoopcheck_dm_machine_moderator;
-- Phase wrappers are a separate review pack, installed after exact read ledger.
ROLLBACK;
