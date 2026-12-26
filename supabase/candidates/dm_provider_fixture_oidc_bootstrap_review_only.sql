-- REVIEW ONLY, rollback-only. Install only after separately approved exact
-- provider fixture coordinator. No existing owner/market authority, role or keys.
BEGIN;
SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='20s';
DO $g$
BEGIN
 IF to_regclass('hoopcheck_dm_provider_fixture_private.permit') IS NULL
 OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit)
 OR to_regclass('public.admin_roles') IS NULL OR to_regclass('hoopcheck_security.owner_accounts') IS NULL
 OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND NOT public AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[])
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof')
 THEN RAISE EXCEPTION 'provider bootstrap baseline held'; END IF;
END $g$;
CREATE TABLE hoopcheck_dm_provider_fixture_private.bootstrap(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),permit_id uuid NOT NULL UNIQUE,
 run_id text NOT NULL CHECK(run_id ~ '^[1-9][0-9]{0,19}$'),revision text NOT NULL CHECK(revision ~ '^[a-f0-9]{40}$'),
 proof_sha256 text NOT NULL CHECK(proof_sha256 ~ '^[a-f0-9]{64}$'),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),expires_at timestamptz NOT NULL CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '12 minutes'),
 phase text NOT NULL DEFAULT 'armed' CHECK(phase IN('armed','claimed','uploader_reserved','uploader_bound','peer_reserved','peer_bound','active','stopped','closed')),
 owner_id uuid,peer_id uuid,CHECK(peer_id IS NULL OR peer_id<>owner_id)
);
ALTER TABLE hoopcheck_dm_provider_fixture_private.bootstrap ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_dm_provider_fixture_private.bootstrap FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_dm_provider_fixture_private.bootstrap_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'no fixture bootstrap reset'; END IF;
 IF TG_OP='INSERT' THEN IF NEW.phase<>'armed' OR NEW.owner_id IS NOT NULL OR NEW.peer_id IS NOT NULL OR NEW.issued_at>clock_timestamp() OR NEW.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'bootstrap must start armed'; END IF; RETURN NEW; END IF;
 IF (OLD.singleton,OLD.permit_id,OLD.run_id,OLD.revision,OLD.proof_sha256,OLD.issued_at,OLD.expires_at) IS DISTINCT FROM (NEW.singleton,NEW.permit_id,NEW.run_id,NEW.revision,NEW.proof_sha256,NEW.issued_at,NEW.expires_at)
 OR OLD.owner_id IS NOT NULL AND OLD.owner_id IS DISTINCT FROM NEW.owner_id
 OR OLD.peer_id IS NOT NULL AND OLD.peer_id IS DISTINCT FROM NEW.peer_id
 OR NEW.phase<>'uploader_bound' AND OLD.owner_id IS NULL AND NEW.owner_id IS NOT NULL
 OR NEW.phase<>'peer_bound' AND OLD.peer_id IS NULL AND NEW.peer_id IS NOT NULL
 OR NEW.phase='uploader_bound' AND NEW.owner_id IS NULL OR NEW.phase='peer_bound' AND NEW.peer_id IS NULL
 OR NOT ((OLD.phase,NEW.phase) IN(('armed','claimed'),('claimed','uploader_reserved'),('uploader_reserved','uploader_bound'),('uploader_bound','peer_reserved'),('peer_reserved','peer_bound'),('peer_bound','active'),('stopped','closed'))
 OR OLD.phase NOT IN('stopped','closed') AND NEW.phase='stopped') THEN RAISE EXCEPTION 'bootstrap transition denied'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER dm_provider_bootstrap_guard BEFORE INSERT OR UPDATE OR DELETE ON hoopcheck_dm_provider_fixture_private.bootstrap FOR EACH ROW EXECUTE FUNCTION hoopcheck_dm_provider_fixture_private.bootstrap_guard();
CREATE TRIGGER dm_provider_bootstrap_no_truncate BEFORE TRUNCATE ON hoopcheck_dm_provider_fixture_private.bootstrap FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_dm_provider_fixture_private.bootstrap_guard();
CREATE FUNCTION hoopcheck_dm_provider_fixture_private.bootstrap_user(p_id uuid,p_permit uuid,p_slot text,p_start timestamptz,p_end timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM auth.users u WHERE u.id=p_id AND u.email='dm-provider-'||p_permit::text||'-'||p_slot||'@example.invalid' AND u.raw_app_meta_data->>'dm_provider_fixture_permit'=p_permit::text AND u.raw_app_meta_data->>'dm_provider_fixture_slot'=p_slot
 AND u.role='authenticated' AND u.aud='authenticated' AND u.is_anonymous IS FALSE AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL AND u.created_at BETWEEN p_start AND p_end
 AND NOT EXISTS(SELECT FROM public.admin_roles x WHERE x.user_id=u.id)
 AND NOT EXISTS(SELECT FROM hoopcheck_security.owner_accounts x WHERE x.user_id=u.id)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts x WHERE x.owner_id=u.id))
$f$;
CREATE FUNCTION public.dm_provider_fixture_bootstrap_step(p_permit uuid,p_run text,p_revision text,p_proof text,p_action text,p_slot text,p_user uuid,p_session uuid,p_peer_session uuid,p_exp bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE b hoopcheck_dm_provider_fixture_private.bootstrap; t timestamptz:=clock_timestamp(); until_at timestamptz; next text;
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' OR p_proof !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
 SELECT * INTO b FROM hoopcheck_dm_provider_fixture_private.bootstrap WHERE singleton AND permit_id=p_permit AND run_id=p_run AND revision=p_revision AND proof_sha256=encode(sha256(convert_to(p_proof,'UTF8')),'hex') FOR UPDATE;
 IF NOT FOUND OR b.issued_at>t OR b.expires_at<=t THEN RETURN NULL; END IF;
 IF p_action NOT IN('reserve','bind') AND p_slot IS NOT NULL OR p_action<>'bind' AND p_user IS NOT NULL
 OR p_action<>'activate' AND (p_session IS NOT NULL OR p_peer_session IS NOT NULL OR p_exp IS NOT NULL) THEN RETURN NULL; END IF;
 IF p_action='claim' AND b.phase='armed' THEN
  IF EXISTS(SELECT FROM auth.users WHERE email IN('dm-provider-'||p_permit::text||'-uploader@example.invalid','dm-provider-'||p_permit::text||'-peer@example.invalid') OR raw_app_meta_data->>'dm_provider_fixture_permit'=p_permit::text)
  OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit)
  OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof') THEN RETURN NULL; END IF;
  UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='claimed' WHERE singleton;
 ELSIF p_action='reserve' AND ((b.phase='claimed' AND p_slot='uploader') OR (b.phase='uploader_bound' AND p_slot='peer')) THEN
  IF EXISTS(SELECT FROM auth.users WHERE email='dm-provider-'||p_permit::text||'-'||p_slot||'@example.invalid') THEN RETURN NULL; END IF;
  UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase=p_slot||'_reserved' WHERE singleton;
 ELSIF p_action='bind' AND ((b.phase='uploader_reserved' AND p_slot='uploader') OR (b.phase='peer_reserved' AND p_slot='peer')) AND p_user IS NOT NULL THEN
  IF NOT hoopcheck_dm_provider_fixture_private.bootstrap_user(p_user,p_permit,p_slot,b.issued_at,b.expires_at) OR EXISTS(SELECT FROM auth.sessions WHERE user_id=p_user) THEN RETURN NULL; END IF;
  IF p_slot='uploader' THEN UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='uploader_bound',owner_id=p_user WHERE singleton;
  ELSE UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='peer_bound',peer_id=p_user WHERE singleton; END IF;
 ELSIF p_action='inspect' AND b.phase='peer_bound' THEN NULL;
 ELSIF p_action='activate' AND b.phase='peer_bound' AND p_session IS NOT NULL AND p_peer_session IS NOT NULL AND p_exp IS NOT NULL AND p_exp BETWEEN extract(epoch FROM t)::bigint AND extract(epoch FROM t+interval '2 hours')::bigint THEN
  until_at:=least(t+interval '5 minutes',b.expires_at-interval '2 minutes',to_timestamp(p_exp));
  IF until_at<t+interval '2 minutes'
  OR NOT hoopcheck_dm_provider_fixture_private.bootstrap_user(b.owner_id,p_permit,'uploader',b.issued_at,b.expires_at)
  OR NOT hoopcheck_dm_provider_fixture_private.bootstrap_user(b.peer_id,p_permit,'peer',b.issued_at,b.expires_at)
  OR NOT hoopcheck_dm_provider_fixture_private.participant_eligible(b.owner_id,p_session)
  OR NOT hoopcheck_dm_provider_fixture_private.participant_eligible(b.peer_id,p_peer_session)
  OR EXISTS(SELECT FROM auth.sessions WHERE (user_id=b.owner_id AND id<>p_session OR user_id=b.peer_id AND id<>p_peer_session) AND (not_after IS NULL OR not_after>t))
  OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND NOT public AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[])
  OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof') THEN RETURN NULL; END IF;
  INSERT INTO hoopcheck_dm_provider_fixture_private.permit(permit_id,run_id,revision,owner_id,peer_id,owner_session_id,peer_session_id,issued_at,expires_at)
  VALUES(p_permit,p_run,p_revision,b.owner_id,b.peer_id,p_session,p_peer_session,t,until_at);
  UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='active' WHERE singleton;
 ELSIF p_action='stop' AND b.phase<>'closed' THEN
  UPDATE hoopcheck_dm_provider_fixture_private.permit SET phase='retired' WHERE permit_id=p_permit AND phase NOT IN('finished','retired');
  IF b.phase<>'stopped' THEN UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='stopped' WHERE singleton; END IF;
 ELSIF p_action='close' AND b.phase='stopped' AND b.owner_id IS NOT NULL AND b.peer_id IS NOT NULL THEN
  IF NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit WHERE permit_id=p_permit AND phase='finished') OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof')
  OR EXISTS(SELECT FROM auth.sessions WHERE user_id IN(b.owner_id,b.peer_id)) THEN RETURN NULL; END IF;
  -- No Auth account delete: D5/V9/non-FK references require separate exact review.
  UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='closed' WHERE singleton;
 ELSE RETURN NULL;
 END IF;
 SELECT * INTO b FROM hoopcheck_dm_provider_fixture_private.bootstrap WHERE singleton;
 RETURN jsonb_build_object('permit_id',b.permit_id,'run_id',b.run_id,'revision',b.revision,'phase',b.phase,'owner_id',b.owner_id,'peer_id',b.peer_id,'deadline',floor(extract(epoch FROM b.expires_at)*1000)::bigint);
END $f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_dm_provider_fixture_private FROM PUBLIC,anon,authenticated,service_role;
-- Keep exact previously reviewed fixture RLS helper callable, not broad schema.
GRANT EXECUTE ON FUNCTION hoopcheck_dm_provider_fixture_private.allowed(text,text,text) TO anon,authenticated;
REVOKE ALL ON FUNCTION public.dm_provider_fixture_bootstrap_step(uuid,text,text,text,text,text,uuid,uuid,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.dm_provider_fixture_bootstrap_step(uuid,text,text,text,text,text,uuid,uuid,uuid,bigint) TO service_role;
ROLLBACK;
