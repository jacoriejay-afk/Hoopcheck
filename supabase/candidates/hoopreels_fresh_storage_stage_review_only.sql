-- Test-only source candidate; separate owner-reviewed installation.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $pre$ BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND NOT enabled AND NOT worker_enabled AND NOT direct_worker_enabled AND NOT review_enabled AND NOT publication_enabled AND NOT cleanup_enabled AND lifetime_used=1 AND lifetime_budget=0) OR NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.owner_pilot_intake WHERE singleton AND NOT enabled AND NOT direct_draft_enabled AND accepted_count=1) OR to_regclass('hoopcheck_reel_submission_private.requests') IS NULL THEN RAISE EXCEPTION 'exact isolated parked prerequisites differ'; END IF;
 IF NOT EXISTS(SELECT FROM pg_available_extensions WHERE name='pg_cron') THEN RAISE EXCEPTION 'pg_cron unavailable'; END IF;
END $pre$;
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
GRANT USAGE ON SCHEMA cron TO postgres;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA cron TO postgres;
DO $cron$ BEGIN IF EXISTS(SELECT FROM cron.job WHERE jobname='reel-fresh-storage-stage-expiry') THEN RAISE EXCEPTION 'unexpected prior cron job'; END IF; END $cron$;
DO $$ BEGIN
 IF current_database() <> 'postgres' THEN RAISE EXCEPTION 'Unexpected database'; END IF;
 IF EXISTS(SELECT FROM pg_roles WHERE rolname='hoopcheck_reel_fresh_stage_broker') THEN RAISE EXCEPTION 'Review existing role first'; END IF;
 CREATE ROLE hoopcheck_reel_fresh_stage_broker NOLOGIN NOINHERIT NOBYPASSRLS;
END $$;
CREATE TABLE hoopcheck_reel_submission_private.broker_fresh_storage_stage_pin(
 fixture_id uuid PRIMARY KEY CHECK(fixture_id='b4832c4d-b67b-4f69-b242-d21052adb74e'),
 owner_id uuid NOT NULL, outsider_id uuid NOT NULL, owner_alias uuid NOT NULL, outsider_alias uuid NOT NULL, draft_id uuid NOT NULL,
 run_id text UNIQUE NOT NULL CHECK(run_id~'^[1-9][0-9]{0,19}$' AND run_id NOT IN ('50767546674','50769235169','50770362496')),
 revision text NOT NULL CHECK(revision~'^[a-f0-9]{40}$'),
 review_id text UNIQUE NOT NULL CHECK(review_id~'^[1-9][0-9]{0,19}$'),
 environment_id bigint NOT NULL CHECK(environment_id=31751991781),
 expires_at timestamptz NOT NULL, stop_receipt uuid UNIQUE NOT NULL,
 legacy_fp text NOT NULL CHECK(legacy_fp~'^[a-f0-9]{64}$'), auth_fp text NOT NULL CHECK(auth_fp~'^[a-f0-9]{64}$'), pub_fp text NOT NULL CHECK(pub_fp~'^[a-f0-9]{64}$'),
 CHECK(owner_id<>outsider_id AND draft_id NOT IN(owner_id,outsider_id,owner_alias,outsider_alias) AND owner_alias NOT IN(owner_id,outsider_id,outsider_alias) AND outsider_alias NOT IN(owner_id,outsider_id)),
 CHECK(owner_id NOT IN ('efd4133f-bf5f-4d86-9ab5-f3e8b503831e','baf7eb20-660e-4cdb-8c3c-552af3e9ec62')),
 CHECK(outsider_id NOT IN ('efd4133f-bf5f-4d86-9ab5-f3e8b503831e','baf7eb20-660e-4cdb-8c3c-552af3e9ec62')),
 CHECK(draft_id<>'54acd730-37b6-4cc8-8843-3a6c78204ef6')
);
CREATE TABLE hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim(
 fixture_id uuid PRIMARY KEY REFERENCES hoopcheck_reel_submission_private.broker_fresh_storage_stage_pin ON DELETE RESTRICT,
 claim_id uuid UNIQUE NOT NULL, claimed_at timestamptz NOT NULL, opened_at timestamptz, closed_at timestamptz,
 old_owner uuid, old_count integer NOT NULL, owner_session uuid, outsider_session uuid,
 CHECK(owner_session IS DISTINCT FROM outsider_session OR owner_session IS NULL)
);
CREATE TABLE hoopcheck_reel_submission_private.broker_fresh_storage_stage_witness(
 fixture_id uuid PRIMARY KEY REFERENCES hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim ON DELETE RESTRICT,
 exact_tuple jsonb NOT NULL, owner_session uuid NOT NULL, outsider_session uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE hoopcheck_reel_submission_private.broker_fresh_storage_stage_pin ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_reel_submission_private.broker_fresh_storage_stage_witness ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_reel_submission_private.broker_fresh_storage_stage_pin,hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim,hoopcheck_reel_submission_private.broker_fresh_storage_stage_witness FROM PUBLIC,anon,authenticated,service_role,hoopcheck_reel_fresh_stage_broker;
CREATE FUNCTION hoopcheck_reel_submission_private.fresh_stage_safe_config(want_open boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND enabled=want_open AND NOT worker_enabled AND NOT direct_worker_enabled AND NOT review_enabled AND NOT publication_enabled AND NOT cleanup_enabled AND lifetime_used=1 AND lifetime_budget=0);
$$;
CREATE FUNCTION hoopcheck_reel_submission_private.fresh_stage_session(p_uid uuid,p_alias uuid,p_session uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM auth.users u JOIN auth.sessions s ON s.user_id=u.id AND s.id=p_session WHERE u.id=p_uid AND u.email='hc32-'||p_alias::text||'@example.invalid' AND u.email_confirmed_at IS NOT NULL AND u.raw_app_meta_data->>'hc32_fixture'='b4832c4d-b67b-4f69-b242-d21052adb74e' AND NOT u.is_anonymous);
$$;
CREATE FUNCTION hoopcheck_reel_submission_private.fresh_stage_exact_scope(p_owner uuid,p_draft uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim WHERE closed_at IS NULL) THEN RETURN true; END IF;
 -- Serialize exact scoped write with independent stop and prevent configuration drift during the statement.
 PERFORM 1 FROM hoopcheck_reel_submission_private.config WHERE singleton FOR SHARE;
 RETURN EXISTS(
 SELECT FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim c JOIN hoopcheck_reel_submission_private.broker_fresh_storage_stage_pin p USING(fixture_id)
 JOIN hoopcheck_reel_submission_private.owner_pilot_intake i ON i.singleton AND i.enabled AND i.direct_draft_enabled AND i.owner_id=p.owner_id
 WHERE c.closed_at IS NULL AND c.opened_at IS NOT NULL AND p.expires_at>clock_timestamp() AND p.owner_id=p_owner AND p.draft_id=p_draft AND hoopcheck_reel_submission_private.fresh_stage_safe_config(true));
END$$;
CREATE FUNCTION hoopcheck_reel_submission_private.fresh_stage_storage_scope(p_name text,p_owner text) RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim WHERE closed_at IS NULL) THEN true ELSE EXISTS(
 SELECT FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_pin p WHERE p_name=p.owner_id::text||'/'||p.draft_id::text||'.mp4' AND p_owner=p.owner_id::text AND hoopcheck_reel_submission_private.fresh_stage_exact_scope(p.owner_id,p.draft_id)) END;
$$;
CREATE POLICY fresh_stage_storage_expiry_fence ON storage.objects AS RESTRICTIVE FOR INSERT TO anon,authenticated WITH CHECK(bucket_id<>'hoopreels-private-drafts' OR hoopcheck_reel_submission_private.fresh_stage_storage_scope(name,owner_id));
CREATE FUNCTION hoopcheck_reel_submission_private.fresh_stage_guard_draft() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  -- This trigger guards only confirmation; existing rights withdrawal and exact cleanup must remain possible.
  IF (OLD.storage_id,OLD.storage_version,OLD.storage_updated_at,OLD.staged_at) IS NOT DISTINCT FROM (NEW.storage_id,NEW.storage_version,NEW.storage_updated_at,NEW.staged_at) THEN RETURN NEW; END IF;
 END IF;
 IF EXISTS(SELECT FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim WHERE closed_at IS NULL)
 AND (NOT hoopcheck_reel_submission_private.fresh_stage_exact_scope(NEW.owner_id,NEW.draft_id) OR NEW.raw_bytes<>2504 OR NEW.declared_ms<>1000) THEN RAISE EXCEPTION 'Fresh intake scope held' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END$$;
CREATE TRIGGER fresh_stage_draft_expiry BEFORE INSERT OR UPDATE ON hoopcheck_reel_submission_private.direct_drafts FOR EACH ROW EXECUTE FUNCTION hoopcheck_reel_submission_private.fresh_stage_guard_draft();
CREATE FUNCTION hoopcheck_reel_submission_private.fresh_stage_guard_receipt() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT hoopcheck_reel_submission_private.fresh_stage_exact_scope(NEW.owner_id,NEW.draft_id) THEN RAISE EXCEPTION 'Fresh intake scope held' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END$$;
CREATE TRIGGER fresh_stage_receipt_expiry BEFORE INSERT OR UPDATE ON hoopcheck_reel_submission_private.direct_subject_receipts FOR EACH ROW EXECUTE FUNCTION hoopcheck_reel_submission_private.fresh_stage_guard_receipt();
CREATE FUNCTION hoopcheck_reel_submission_private.fresh_stage_legacy_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim WHERE closed_at IS NULL) THEN RAISE EXCEPTION 'Legacy intake held' USING ERRCODE='42501'; END IF; RETURN NEW;
END$$;
CREATE TRIGGER fresh_stage_legacy_expiry BEFORE INSERT ON hoopcheck_reel_submission_private.requests FOR EACH ROW EXECUTE FUNCTION hoopcheck_reel_submission_private.fresh_stage_legacy_guard();
CREATE FUNCTION hoopcheck_reel_submission_private.stop_fresh_stage(p_fixture uuid,p_claim uuid,p_stop uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p record;c record;i record;
BEGIN
 PERFORM 1 FROM hoopcheck_reel_submission_private.config WHERE singleton FOR UPDATE;
 SELECT * INTO i FROM hoopcheck_reel_submission_private.owner_pilot_intake WHERE singleton FOR UPDATE;
 SELECT * INTO p FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_pin WHERE fixture_id=p_fixture AND stop_receipt=p_stop FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO c FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim WHERE fixture_id=p_fixture AND claim_id=p_claim AND closed_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF c.opened_at IS NULL THEN
  IF NOT hoopcheck_reel_submission_private.fresh_stage_safe_config(false) OR i.enabled OR i.direct_draft_enabled OR i.owner_id IS DISTINCT FROM c.old_owner OR i.accepted_count<>c.old_count THEN RETURN false; END IF;
 ELSE
  IF NOT hoopcheck_reel_submission_private.fresh_stage_safe_config(true) OR NOT i.enabled OR NOT i.direct_draft_enabled OR i.owner_id IS DISTINCT FROM p.owner_id OR i.accepted_count NOT BETWEEN c.old_count AND c.old_count+1 THEN RETURN false; END IF;
  UPDATE hoopcheck_reel_submission_private.owner_pilot_intake SET enabled=false,direct_draft_enabled=false,owner_id=c.old_owner WHERE singleton;
  UPDATE hoopcheck_reel_submission_private.config SET enabled=false WHERE singleton;
 END IF;
 UPDATE hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim SET closed_at=clock_timestamp() WHERE fixture_id=p_fixture;
 RETURN true;
END$$;
CREATE FUNCTION hoopcheck_reel_submission_private.expire_fresh_stage() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v record;
BEGIN
 SELECT p.fixture_id,c.claim_id,p.stop_receipt INTO v FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_pin p JOIN hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim c USING(fixture_id) WHERE c.closed_at IS NULL AND p.expires_at<=clock_timestamp();
 IF NOT FOUND THEN RETURN true; END IF;
 RETURN hoopcheck_reel_submission_private.stop_fresh_stage(v.fixture_id,v.claim_id,v.stop_receipt);
END$$;
CREATE FUNCTION hoopcheck_reel_submission_private.fresh_stage_attested(p_fixture uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('owner',p.owner_id,'draft',p.draft_id,'sha256',r.source_sha256,'bytes',d.raw_bytes,'durationMs',r.duration_ms,'objectId',o.id,'version',o.version,'reel',r.reel_id,'storageUpdatedAt',o.updated_at)
 FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_pin p
 JOIN hoopcheck_reel_submission_private.direct_drafts d ON (d.owner_id,d.draft_id)=(p.owner_id,p.draft_id)
 JOIN hoopcheck_reel_submission_private.direct_subject_receipts r ON (r.owner_id,r.draft_id)=(d.owner_id,d.draft_id)
 JOIN storage.objects o ON o.bucket_id='hoopreels-private-drafts' AND o.name=d.object_name AND o.owner_id=p.owner_id::text
 JOIN storage.buckets b ON b.id=o.bucket_id AND NOT b.public
 WHERE p.fixture_id=p_fixture AND d.object_name=p.owner_id::text||'/'||p.draft_id::text||'.mp4' AND d.raw_bytes=2504 AND d.declared_ms=1000 AND d.staged_at IS NOT NULL AND d.expires_at>statement_timestamp()
 AND d.withdrawn_at IS NULL AND d.cleaned_at IS NULL AND d.cleanup_fence IS NULL
 AND (d.storage_id,d.storage_version,d.storage_updated_at)=(o.id,o.version,o.updated_at) AND (r.storage_id,r.storage_version,r.storage_updated_at)=(o.id,o.version,o.updated_at)
 AND d.consent_version='reel-direct-v1' AND r.consent_version='reel-direct-processing-v1' AND r.consent_at IS NOT NULL AND r.inspected_at IS NOT NULL AND r.source_sha256='5996de502e514f3359cdf3c43f9c4e1a44b48bd2a62d9294ab6c59118e18889e'
 AND r.duration_ms=1000 AND r.width=320 AND r.height=240 AND NOT r.has_audio AND r.reel_id<>'54acd730-37b6-4cc8-8843-3a6c78204ef6' AND o.version<>'78b451d1-7414-4b8a-959f-65db19f1bb52'
 AND o.archived_at IS NULL AND o.is_delete_marker IS NOT TRUE AND o.metadata->>'size'='2504' AND o.metadata->>'mimetype'='video/mp4';
$$;
-- Owner-only evidence publisher, called only after independent GitHub review verification,
-- environment ID / rule readback, exact Test credential provenance, and fresh disposable identities.
CREATE FUNCTION hoopcheck_reel_submission_private.publish_fresh_stage_pin(
 p_owner uuid,p_outsider uuid,p_owner_alias uuid,p_outsider_alias uuid,p_draft uuid,
 p_run text,p_head text,p_review text,p_expires timestamptz,p_stop uuid,
 p_legacy_fp text,p_auth_fp text,p_pub_fp text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i record;t timestamptz:=clock_timestamp();
BEGIN
 PERFORM 1 FROM hoopcheck_reel_submission_private.config WHERE singleton FOR UPDATE;
 SELECT * INTO i FROM hoopcheck_reel_submission_private.owner_pilot_intake WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT hoopcheck_reel_submission_private.fresh_stage_safe_config(false) OR i.enabled OR i.direct_draft_enabled OR i.accepted_count>=10 OR p_expires<=t+interval '30 seconds' OR p_expires>t+interval '5 minutes' THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT FROM cron.job j WHERE j.jobname='reel-fresh-storage-stage-expiry' AND j.active AND j.schedule='* * * * *' AND j.command='SELECT hoopcheck_reel_submission_private.expire_fresh_stage();') THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT FROM auth.users WHERE id=p_owner AND email='hc32-'||p_owner_alias::text||'@example.invalid' AND email_confirmed_at IS NOT NULL AND raw_app_meta_data->>'hc32_fixture'='b4832c4d-b67b-4f69-b242-d21052adb74e' AND NOT is_anonymous) OR NOT EXISTS(SELECT FROM auth.users WHERE id=p_outsider AND email='hc32-'||p_outsider_alias::text||'@example.invalid' AND email_confirmed_at IS NOT NULL AND raw_app_meta_data->>'hc32_fixture'='b4832c4d-b67b-4f69-b242-d21052adb74e' AND NOT is_anonymous) THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_drafts d WHERE d.owner_id IN(p_owner,p_outsider) OR d.draft_id=p_draft)
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopreels-private-drafts' AND (owner_id IN(p_owner::text,p_outsider::text) OR name=p_owner::text||'/'||p_draft::text||'.mp4')) THEN RETURN false; END IF;
 INSERT INTO hoopcheck_reel_submission_private.broker_fresh_storage_stage_pin VALUES('b4832c4d-b67b-4f69-b242-d21052adb74e',p_owner,p_outsider,p_owner_alias,p_outsider_alias,p_draft,p_run,p_head,p_review,31751991781,p_expires,p_stop,p_legacy_fp,p_auth_fp,p_pub_fp) ON CONFLICT DO NOTHING; RETURN FOUND;
END$$;
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.publish_fresh_stage_pin(uuid,uuid,uuid,uuid,uuid,text,text,text,timestamptz,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_reel_fresh_stage_broker;
-- No public API. Only fixed DB role executes the following one function.
CREATE FUNCTION hoopcheck_reel_submission_private.fresh_stage_broker(p_op text,p_fixture uuid,p_run text,p_head text,p_claim uuid,p_owner_session uuid,p_outsider_session uuid,p_stop uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p record;c record;i record;base jsonb;v jsonb;t timestamptz:=clock_timestamp();has_claim boolean;
BEGIN
 PERFORM 1 FROM hoopcheck_reel_submission_private.config WHERE singleton FOR UPDATE;
 SELECT * INTO i FROM hoopcheck_reel_submission_private.owner_pilot_intake WHERE singleton FOR UPDATE;
 SELECT * INTO p FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_pin WHERE fixture_id=p_fixture AND run_id=p_run AND revision=p_head AND environment_id=31751991781 FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO c FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim WHERE fixture_id=p_fixture FOR UPDATE;has_claim:=FOUND;
 base:=jsonb_build_object('fixture',p_fixture,'run',p_run,'head',p_head,'project','oibsppyngtbfaitlxlvl','mode','storage-only-stage','providerAuthority',false);
 IF p_op='stop-stage-intake' THEN
  IF NOT has_claim OR p_claim IS DISTINCT FROM c.claim_id OR p_stop IS DISTINCT FROM p.stop_receipt THEN RETURN NULL; END IF;
  IF c.closed_at IS NOT NULL THEN RETURN NULL; END IF;
  IF hoopcheck_reel_submission_private.stop_fresh_stage(p_fixture,p_claim,p_stop) THEN RETURN base||jsonb_build_object('state','stage_intake_closed','claim',p_claim); END IF;
  RETURN NULL;
 END IF;
 IF p.expires_at<=t OR p.expires_at>t+interval '5 minutes' THEN RETURN NULL; END IF;
 IF p_op IN ('read-held-stage-pin','claim-stage') THEN
  IF has_claim OR p.expires_at<=t+interval '30 seconds' OR NOT hoopcheck_reel_submission_private.fresh_stage_safe_config(false) OR i.enabled OR i.direct_draft_enabled OR i.accepted_count>=10 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.direct_drafts d WHERE d.owner_id=p.owner_id OR d.draft_id=p.draft_id) THEN RETURN NULL; END IF;
  IF NOT EXISTS(SELECT FROM cron.job j WHERE j.jobname='reel-fresh-storage-stage-expiry' AND j.active AND j.schedule='* * * * *' AND j.command='SELECT hoopcheck_reel_submission_private.expire_fresh_stage();') THEN RETURN NULL; END IF;
  IF p_op='read-held-stage-pin' THEN RETURN base||jsonb_build_object('state','held_stage_pin','sha256','5996de502e514f3359cdf3c43f9c4e1a44b48bd2a62d9294ab6c59118e18889e','bytes',2504,'durationMs',1000,'expiresAt',floor(extract(epoch FROM p.expires_at))::bigint,'owner',p.owner_id,'outsider',p.outsider_id,'ownerAlias',p.owner_alias,'outsiderAlias',p.outsider_alias,'draft',p.draft_id,'stopReceipt',p.stop_receipt,'testCredentialScopeVerified',true,'processingOff',true,'independentStopReady',true,'legacyServiceKeySha256',p.legacy_fp,'authSecretSha256',p.auth_fp,'publishableKeySha256',p.pub_fp); END IF;
  IF p_claim IS NULL THEN RETURN NULL; END IF;
  INSERT INTO hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim(fixture_id,claim_id,claimed_at,old_owner,old_count) VALUES(p_fixture,p_claim,t,i.owner_id,i.accepted_count) ON CONFLICT DO NOTHING;
  IF FOUND THEN RETURN base||jsonb_build_object('state','claimed_storage_only','claim',p_claim); END IF;RETURN NULL;
 END IF;
 IF NOT has_claim OR c.closed_at IS NOT NULL OR p_claim IS DISTINCT FROM c.claim_id THEN RETURN NULL; END IF;
 IF p_op='read-stage-current' THEN
  IF c.opened_at IS NULL AND hoopcheck_reel_submission_private.fresh_stage_safe_config(false) AND NOT i.enabled AND NOT i.direct_draft_enabled AND i.owner_id IS NOT DISTINCT FROM c.old_owner AND i.accepted_count=c.old_count THEN RETURN base||jsonb_build_object('state','claimed_storage_only','claim',p_claim); END IF;
  IF c.opened_at IS NOT NULL AND hoopcheck_reel_submission_private.fresh_stage_exact_scope(p.owner_id,p.draft_id) THEN RETURN base||jsonb_build_object('state','intake_only_open','claim',p_claim); END IF;
  RETURN NULL;
 END IF;
 IF p_op='open-stage-intake' THEN
  IF c.opened_at IS NOT NULL OR p.expires_at<=t+interval '20 seconds' OR NOT hoopcheck_reel_submission_private.fresh_stage_safe_config(false) OR i.enabled OR i.direct_draft_enabled OR i.owner_id IS DISTINCT FROM c.old_owner OR i.accepted_count<>c.old_count OR p_owner_session IS NULL OR p_outsider_session IS NULL OR p_owner_session=p_outsider_session OR NOT hoopcheck_reel_submission_private.fresh_stage_session(p.owner_id,p.owner_alias,p_owner_session) OR NOT hoopcheck_reel_submission_private.fresh_stage_session(p.outsider_id,p.outsider_alias,p_outsider_session) THEN RETURN NULL; END IF;
  UPDATE hoopcheck_reel_submission_private.owner_pilot_intake SET enabled=true,direct_draft_enabled=true,owner_id=p.owner_id WHERE singleton;
  UPDATE hoopcheck_reel_submission_private.config SET enabled=true WHERE singleton;
  UPDATE hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim SET opened_at=t,owner_session=p_owner_session,outsider_session=p_outsider_session WHERE fixture_id=p_fixture;
  RETURN base||jsonb_build_object('state','intake_only_open','claim',p_claim);
 END IF;
 IF c.opened_at IS NULL OR NOT hoopcheck_reel_submission_private.fresh_stage_exact_scope(p.owner_id,p.draft_id) THEN RETURN NULL; END IF;
 v:=hoopcheck_reel_submission_private.fresh_stage_attested(p_fixture);IF v IS NULL THEN RETURN NULL; END IF;
 IF p_op='read-exact-attested-stage' THEN RETURN base||v||jsonb_build_object('state','fresh_signed_subject_held','claim',p_claim); END IF;
 IF p_op='record-stage-witness' THEN
  IF (p_owner_session,p_outsider_session) IS DISTINCT FROM (c.owner_session,c.outsider_session) OR NOT hoopcheck_reel_submission_private.fresh_stage_session(p.owner_id,p.owner_alias,p_owner_session) OR NOT hoopcheck_reel_submission_private.fresh_stage_session(p.outsider_id,p.outsider_alias,p_outsider_session) THEN RETURN NULL; END IF;
  INSERT INTO hoopcheck_reel_submission_private.broker_fresh_storage_stage_witness(fixture_id,exact_tuple,owner_session,outsider_session) VALUES(p_fixture,v,p_owner_session,p_outsider_session) ON CONFLICT DO NOTHING;
  IF FOUND THEN RETURN base||jsonb_build_object('state','fresh_stage_witness_held','claim',p_claim); END IF;
 END IF;
 RETURN NULL;
END$$;
-- Explicitly revoke default EXECUTE on all new functions.
REVOKE ALL ON FUNCTION hoopcheck_reel_submission_private.fresh_stage_safe_config(boolean),hoopcheck_reel_submission_private.fresh_stage_session(uuid,uuid,uuid),hoopcheck_reel_submission_private.fresh_stage_exact_scope(uuid,uuid),hoopcheck_reel_submission_private.fresh_stage_storage_scope(text,text),hoopcheck_reel_submission_private.fresh_stage_guard_draft(),hoopcheck_reel_submission_private.fresh_stage_guard_receipt(),hoopcheck_reel_submission_private.fresh_stage_legacy_guard(),hoopcheck_reel_submission_private.stop_fresh_stage(uuid,uuid,uuid),hoopcheck_reel_submission_private.expire_fresh_stage(),hoopcheck_reel_submission_private.fresh_stage_attested(uuid),hoopcheck_reel_submission_private.fresh_stage_broker(text,uuid,text,text,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role,hoopcheck_reel_fresh_stage_broker;
GRANT USAGE ON SCHEMA hoopcheck_reel_submission_private TO hoopcheck_reel_fresh_stage_broker;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.fresh_stage_broker(text,uuid,text,text,uuid,uuid,uuid,uuid) TO hoopcheck_reel_fresh_stage_broker;
GRANT EXECUTE ON FUNCTION hoopcheck_reel_submission_private.fresh_stage_storage_scope(text,text) TO anon,authenticated;
-- Owner-only scheduler, not broker; independent of the GitHub process.
-- Dormant install only: do not schedule until exact fixture pin is ready.
DO $verify$ BEGIN IF NOT hoopcheck_reel_submission_private.fresh_stage_safe_config(false) OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_pin) OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_claim) OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.broker_fresh_storage_stage_witness) OR EXISTS(SELECT FROM cron.job WHERE jobname='reel-fresh-storage-stage-expiry') OR has_function_privilege('service_role','hoopcheck_reel_submission_private.fresh_stage_broker(text,uuid,text,text,uuid,uuid,uuid,uuid)','EXECUTE') OR NOT has_function_privilege('hoopcheck_reel_fresh_stage_broker','hoopcheck_reel_submission_private.fresh_stage_broker(text,uuid,text,text,uuid,uuid,uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'parked broker guard failed'; END IF; END $verify$;
SELECT 'isolated_native_reel_stage_dormant_guard_passed' AS result;
COMMIT;