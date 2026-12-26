-- REVIEW ONLY. Exact isolated provider multi-run successor; ROLLBACK.
-- Requires separately reviewed ACL containment already installed. Never reset,
-- delete, truncate, revive or alias the prior singleton receipts or actors.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='25s';
SET LOCAL timezone='UTC';
LOCK TABLE hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_config IN SHARE MODE NOWAIT;
LOCK TABLE hoopcheck_dm_provider_fixture_private.bootstrap,hoopcheck_dm_provider_fixture_private.permit IN ACCESS EXCLUSIVE MODE NOWAIT;
DO $g$
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>clock_timestamp())
 OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE singleton AND enabled AND NOT media_enabled AND NOT media_video_enabled)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.machine_config WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND NOT public AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[])
 OR EXISTS(SELECT FROM storage.objects WHERE bucket_id IN('hoopcheck-dm-version-proof','hoop-dm-media'))
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '5400ed8683dc13c853d49462caccfe3f'
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '32e218a65fbcc682c25eb23fec918669'
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.bootstrap)<>1
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.permit)<>1
 OR NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.bootstrap b JOIN hoopcheck_dm_provider_fixture_private.permit p USING(permit_id)
 WHERE b.permit_id='aed307a3-5e97-4c89-baa4-13a103807e24' AND b.run_id='51979857441' AND b.revision='d84dd9fc34ab489c7674fdb198447a5af4d67443' AND b.phase='stopped' AND p.phase='retired'
 AND encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex')='eb2ff3b31731782c0cd4997383f8849f02cefa4a0bf0dda86edbb4b6dbfed504'
 AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')='662c114ad14adbc193a103854701a06a8a11f15bd91e373168866e8df0505f87'
 AND (SELECT count(*) FROM auth.users u WHERE u.raw_app_meta_data->>'dm_provider_fixture_permit'=b.permit_id::text)=2
 AND NOT EXISTS(SELECT FROM auth.sessions WHERE user_id IN(b.owner_id,b.peer_id)))
 OR EXISTS(SELECT FROM pg_constraint WHERE contype='f' AND confrelid IN('hoopcheck_dm_provider_fixture_private.permit'::regclass,'hoopcheck_dm_provider_fixture_private.bootstrap'::regclass))
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_dm_provider_fixture_private.allowed(text,text,text)'::regprocedure) IS DISTINCT FROM '0a1daa25e89544f3013a15fb770ba634'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_dm_provider_fixture_private.permit_monotonic()'::regprocedure) IS DISTINCT FROM '2779313873b21042f68c2fe2c93f0ffd'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_dm_provider_fixture_private.bootstrap_guard()'::regprocedure) IS DISTINCT FROM 'd2a32be09c3680aec7de5a804bd0433f'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_dm_provider_fixture_private.consume_write()'::regprocedure) IS DISTINCT FROM '2a79593de0955d85f862acabba7a6e27'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.dm_provider_fixture_advance(uuid,text,text,text)'::regprocedure) IS DISTINCT FROM 'bbc02214d4a476cc76e86b3f03e66bfe'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.dm_provider_fixture_bootstrap_step(uuid,text,text,text,text,text,uuid,uuid,uuid,bigint)'::regprocedure) IS DISTINCT FROM '1fc9c66522d3a9ba42160462f78a2d53'
 THEN RAISE EXCEPTION 'prior sealed fixture or ACL/exclusive baseline changed; HOLD'; END IF;
END $g$;
-- Preserve actual rows and composite table OIDs. Only change key cardinality.
ALTER TABLE hoopcheck_dm_provider_fixture_private.permit DROP CONSTRAINT permit_pkey,DROP CONSTRAINT permit_permit_id_key,ADD CONSTRAINT permit_pkey PRIMARY KEY(permit_id);
ALTER TABLE hoopcheck_dm_provider_fixture_private.bootstrap DROP CONSTRAINT bootstrap_pkey,DROP CONSTRAINT bootstrap_permit_id_key,ADD CONSTRAINT bootstrap_pkey PRIMARY KEY(permit_id);
CREATE UNIQUE INDEX dm_provider_one_active_permit ON hoopcheck_dm_provider_fixture_private.permit ((true)) WHERE phase NOT IN('finished','retired');
CREATE UNIQUE INDEX dm_provider_one_active_bootstrap ON hoopcheck_dm_provider_fixture_private.bootstrap ((true)) WHERE phase NOT IN('stopped','closed');
CREATE OR REPLACE FUNCTION hoopcheck_dm_provider_fixture_private.permit_monotonic()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'fixture permit cannot be reset'; END IF;
 IF TG_OP='UPDATE' AND OLD.permit_id='aed307a3-5e97-4c89-baa4-13a103807e24'::uuid THEN RAISE EXCEPTION 'sealed prior provider receipt'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.phase<>'prepared' OR NEW.a_id IS NOT NULL OR NEW.b_id IS NOT NULL OR NEW.issued_at>clock_timestamp() OR NEW.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'fixture permit must start prepared/current'; END IF;
  RETURN NEW;
 END IF;
 IF (OLD.singleton,OLD.permit_id,OLD.run_id,OLD.revision,OLD.owner_id,OLD.peer_id,OLD.owner_session_id,OLD.peer_session_id,OLD.issued_at,OLD.expires_at)
 IS DISTINCT FROM (NEW.singleton,NEW.permit_id,NEW.run_id,NEW.revision,NEW.owner_id,NEW.peer_id,NEW.owner_session_id,NEW.peer_session_id,NEW.issued_at,NEW.expires_at)
 OR OLD.a_id IS NOT NULL AND (OLD.a_id,OLD.a_version) IS DISTINCT FROM (NEW.a_id,NEW.a_version)
 OR OLD.b_id IS NOT NULL AND (OLD.b_id,OLD.b_version) IS DISTINCT FROM (NEW.b_id,NEW.b_version)
 OR NEW.phase<>'a_written' AND OLD.a_id IS NULL AND NEW.a_id IS NOT NULL
 OR NEW.phase<>'b_written' AND OLD.b_id IS NULL AND NEW.b_id IS NOT NULL
 OR NEW.phase='a_written' AND NEW.a_id IS NULL OR NEW.phase='b_written' AND (NEW.b_id IS NULL OR NEW.a_version=NEW.b_version)
 OR NOT ((OLD.phase,NEW.phase) IN (('prepared','upload_ready'),('upload_ready','a_written'),('a_written','a_observed'),('a_observed','replace_ready'),('replace_ready','b_written'),('b_written','b_observed'),('b_observed','delete_ready'),('delete_ready','deleted'),('deleted','absence_observed'),('absence_observed','finished'))
 OR OLD.phase NOT IN('finished','retired') AND NEW.phase='retired')
 THEN RAISE EXCEPTION 'fixture permit nonmonotonic'; END IF;
 RETURN NEW;
END $f$;
CREATE OR REPLACE FUNCTION hoopcheck_dm_provider_fixture_private.bootstrap_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'no fixture bootstrap reset'; END IF;
 IF TG_OP='UPDATE' AND OLD.permit_id='aed307a3-5e97-4c89-baa4-13a103807e24'::uuid THEN RAISE EXCEPTION 'sealed prior bootstrap receipt'; END IF;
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
CREATE OR REPLACE FUNCTION hoopcheck_dm_provider_fixture_private.consume_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_dm_provider_fixture_private.permit;
BEGIN
 IF TG_OP='UPDATE' AND OLD.bucket_id IS DISTINCT FROM NEW.bucket_id AND (OLD.bucket_id='hoopcheck-dm-version-proof' OR NEW.bucket_id='hoopcheck-dm-version-proof') THEN RAISE EXCEPTION 'fixture bucket change denied'; END IF;
 IF (CASE WHEN TG_OP='DELETE' THEN OLD.bucket_id ELSE NEW.bucket_id END) IS DISTINCT FROM 'hoopcheck-dm-version-proof' THEN RETURN NULL; END IF;
 SELECT * INTO p FROM hoopcheck_dm_provider_fixture_private.permit x WHERE x.singleton AND x.phase IN('upload_ready','replace_ready','delete_ready') AND hoopcheck_dm_provider_fixture_private.exact_path(x)=(CASE WHEN TG_OP='DELETE' THEN OLD.name ELSE NEW.name END) FOR UPDATE;
 IF NOT FOUND OR NOT hoopcheck_dm_provider_fixture_private.valid_actor(p) THEN RAISE EXCEPTION 'fixture write not authorized'; END IF;
 PERFORM FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND NOT public AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[] FOR SHARE;
 IF NOT FOUND OR NOT hoopcheck_dm_provider_fixture_private.bucket_ok(p) THEN RAISE EXCEPTION 'fixture bucket changed'; END IF;
 IF TG_OP='DELETE' THEN
  IF storage.allow_any_operation(ARRAY['storage.object.delete']) IS NOT TRUE OR p.phase<>'delete_ready' OR OLD.name IS DISTINCT FROM hoopcheck_dm_provider_fixture_private.exact_path(p) OR OLD.owner_id IS DISTINCT FROM p.owner_id::text OR OLD.id IS DISTINCT FROM p.b_id OR OLD.version IS DISTINCT FROM p.b_version THEN RAISE EXCEPTION 'fixture delete not exact'; END IF;
  UPDATE hoopcheck_dm_provider_fixture_private.permit SET phase='deleted' WHERE singleton AND permit_id=p.permit_id;
 ELSE
  IF storage.allow_any_operation(ARRAY['storage.object.upload']) IS NOT TRUE OR NEW.name IS DISTINCT FROM hoopcheck_dm_provider_fixture_private.exact_path(p) OR NEW.owner_id IS DISTINCT FROM p.owner_id::text OR NEW.version IS NULL OR NEW.version !~ '^[A-Za-z0-9._:-]+$' OR length(NEW.version)>256 OR NEW.archived_at IS NOT NULL OR NEW.is_delete_marker IS DISTINCT FROM false OR NEW.is_versioned IS DISTINCT FROM false OR NEW.metadata->>'size' IS DISTINCT FROM '69' OR NEW.metadata->>'mimetype' IS DISTINCT FROM 'image/png' OR NOT coalesce(length(NEW.metadata->>'eTag') BETWEEN 1 AND 256,false) THEN RAISE EXCEPTION 'fixture metadata not exact'; END IF;
  IF TG_OP='INSERT' AND p.phase='upload_ready' THEN UPDATE hoopcheck_dm_provider_fixture_private.permit SET phase='a_written',a_id=NEW.id,a_version=NEW.version WHERE singleton AND permit_id=p.permit_id;
  ELSIF TG_OP='UPDATE' AND p.phase='replace_ready' AND (OLD.id,OLD.version,OLD.name,OLD.owner_id)=(p.a_id,p.a_version,NEW.name,NEW.owner_id) AND NEW.version<>OLD.version THEN UPDATE hoopcheck_dm_provider_fixture_private.permit SET phase='b_written',b_id=NEW.id,b_version=NEW.version WHERE singleton AND permit_id=p.permit_id;
  ELSE RAISE EXCEPTION 'fixture write replay/shape denied'; END IF;
 END IF;
 RETURN NULL;
END $f$;
CREATE OR REPLACE FUNCTION public.dm_provider_fixture_advance(p_permit uuid,p_run text,p_revision text,p_phase text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p hoopcheck_dm_provider_fixture_private.permit; o storage.objects; n integer; other integer; info jsonb; is_dark boolean;
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 SELECT * INTO p FROM hoopcheck_dm_provider_fixture_private.permit WHERE singleton AND permit_id=p_permit AND run_id=p_run AND revision=p_revision FOR UPDATE;
 IF NOT FOUND OR NOT hoopcheck_dm_provider_fixture_private.valid_actor(p) THEN RETURN NULL; END IF;
 IF p_phase='retired' AND p.phase NOT IN('finished','retired') THEN UPDATE hoopcheck_dm_provider_fixture_private.permit SET phase='retired' WHERE singleton AND permit_id=p_permit; RETURN jsonb_build_object('phase','retired'); END IF;
 IF NOT EXISTS(SELECT FROM storage.buckets WHERE id='hoopcheck-dm-version-proof' AND NOT public AND versioning_status='DISABLED' AND file_size_limit=69 AND allowed_mime_types=ARRAY['image/png']::text[]) THEN RETURN NULL; END IF;
 SELECT count(*) FILTER(WHERE name=hoopcheck_dm_provider_fixture_private.exact_path(p)),count(*) FILTER(WHERE name IS DISTINCT FROM hoopcheck_dm_provider_fixture_private.exact_path(p)) INTO n,other FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof';
 IF other<>0 OR n>1 THEN RETURN NULL; END IF;
 IF n=1 THEN
 SELECT * INTO o FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof' AND name=hoopcheck_dm_provider_fixture_private.exact_path(p);
 IF o.owner_id IS DISTINCT FROM p.owner_id::text OR o.version IS NULL OR o.version !~ '^[A-Za-z0-9._:-]+$' OR length(o.version)>256 OR o.archived_at IS NOT NULL OR o.is_delete_marker IS DISTINCT FROM false OR o.is_versioned IS DISTINCT FROM false OR o.metadata->>'size' IS DISTINCT FROM '69' OR o.metadata->>'mimetype' IS DISTINCT FROM 'image/png' OR NOT coalesce(length(o.metadata->>'eTag') BETWEEN 1 AND 256,false) THEN RETURN NULL; END IF;
 info:=jsonb_build_object('id',o.id,'version',o.version,'owner_id',o.owner_id,'path',o.name,'size',69,'mime','image/png','etag',o.metadata->>'eTag','archived_at',o.archived_at,'is_delete_marker',o.is_delete_marker,'is_versioned',o.is_versioned);
 END IF;
 IF NOT ((p.phase='prepared' AND p_phase='upload_ready' AND n=0)
 OR (p.phase='a_written' AND p_phase='a_observed' AND n=1 AND (o.id,o.version)=(p.a_id,p.a_version))
 OR (p.phase='a_observed' AND p_phase='replace_ready' AND n=1 AND (o.id,o.version)=(p.a_id,p.a_version))
 OR (p.phase='b_written' AND p_phase='b_observed' AND n=1 AND (o.id,o.version)=(p.b_id,p.b_version) AND p.a_version<>p.b_version)
 OR (p.phase='b_observed' AND p_phase='delete_ready' AND n=1 AND (o.id,o.version)=(p.b_id,p.b_version))
 OR (p.phase='deleted' AND p_phase='absence_observed' AND n=0)
 OR (p.phase='absence_observed' AND p_phase='finished' AND n=0)) THEN RETURN NULL; END IF;
 UPDATE hoopcheck_dm_provider_fixture_private.permit SET phase=p_phase WHERE singleton AND permit_id=p_permit;
 RETURN jsonb_build_object('permit_id',p.permit_id,'run_id',p.run_id,'revision',p.revision,'phase',p_phase,'project_ref','oibsppyngtbfaitlxlvl','bucket','hoopcheck-dm-version-proof','owner_id',p.owner_id,'peer_id',p.peer_id,'owner_session_id',p.owner_session_id,'peer_session_id',p.peer_session_id,'path',hoopcheck_dm_provider_fixture_private.exact_path(p),'issued_at',floor(extract(epoch FROM p.issued_at)*1000)::bigint,'expires_at',floor(extract(epoch FROM p.expires_at)*1000)::bigint,'private',true,'versioning_status','DISABLED','other_count',other,'object',info,'writers_fenced',p_phase IN('delete_ready','absence_observed','finished'),'all_versions_absent',n=0);
END $f$;
CREATE OR REPLACE FUNCTION public.dm_provider_fixture_bootstrap_step(p_permit uuid,p_run text,p_revision text,p_proof text,p_action text,p_slot text,p_user uuid,p_session uuid,p_peer_session uuid,p_exp bigint)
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
  OR EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit WHERE phase NOT IN('finished','retired'))
  OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof') THEN RETURN NULL; END IF;
  UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='claimed' WHERE singleton AND permit_id=p_permit;
 ELSIF p_action='reserve' AND ((b.phase='claimed' AND p_slot='uploader') OR (b.phase='uploader_bound' AND p_slot='peer')) THEN
  IF EXISTS(SELECT FROM auth.users WHERE email='dm-provider-'||p_permit::text||'-'||p_slot||'@example.invalid') THEN RETURN NULL; END IF;
  UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase=p_slot||'_reserved' WHERE singleton AND permit_id=p_permit;
 ELSIF p_action='bind' AND ((b.phase='uploader_reserved' AND p_slot='uploader') OR (b.phase='peer_reserved' AND p_slot='peer')) AND p_user IS NOT NULL THEN
  IF NOT hoopcheck_dm_provider_fixture_private.bootstrap_user(p_user,p_permit,p_slot,b.issued_at,b.expires_at) OR EXISTS(SELECT FROM auth.sessions WHERE user_id=p_user) THEN RETURN NULL; END IF;
  IF p_slot='uploader' THEN UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='uploader_bound',owner_id=p_user WHERE singleton AND permit_id=p_permit;
  ELSE UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='peer_bound',peer_id=p_user WHERE singleton AND permit_id=p_permit; END IF;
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
  UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='active' WHERE singleton AND permit_id=p_permit;
 ELSIF p_action='stop' AND b.phase<>'closed' THEN
  UPDATE hoopcheck_dm_provider_fixture_private.permit SET phase='retired' WHERE permit_id=p_permit AND phase NOT IN('finished','retired');
  IF b.phase<>'stopped' THEN UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='stopped' WHERE singleton AND permit_id=p_permit; END IF;
 ELSIF p_action='close' AND b.phase='stopped' AND b.owner_id IS NOT NULL AND b.peer_id IS NOT NULL THEN
  IF NOT EXISTS(SELECT FROM hoopcheck_dm_provider_fixture_private.permit WHERE permit_id=p_permit AND phase='finished') OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopcheck-dm-version-proof')
  OR EXISTS(SELECT FROM auth.sessions WHERE user_id IN(b.owner_id,b.peer_id)) THEN RETURN NULL; END IF;
  -- No Auth account delete: D5/V9/non-FK references require separate exact review.
  UPDATE hoopcheck_dm_provider_fixture_private.bootstrap SET phase='closed' WHERE singleton AND permit_id=p_permit;
 ELSE RETURN NULL;
 END IF;
 SELECT * INTO b FROM hoopcheck_dm_provider_fixture_private.bootstrap WHERE singleton AND permit_id=p_permit;
 RETURN jsonb_build_object('permit_id',b.permit_id,'run_id',b.run_id,'revision',b.revision,'phase',b.phase,'owner_id',b.owner_id,'peer_id',b.peer_id,'deadline',floor(extract(epoch FROM b.expires_at)*1000)::bigint);
END $f$;

DO $v$
BEGIN
 IF (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.bootstrap)<>1 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.permit)<>1
 OR (SELECT encode(sha256(convert_to(to_jsonb(b)::text,'UTF8')),'hex') FROM hoopcheck_dm_provider_fixture_private.bootstrap b WHERE permit_id='aed307a3-5e97-4c89-baa4-13a103807e24') IS DISTINCT FROM 'eb2ff3b31731782c0cd4997383f8849f02cefa4a0bf0dda86edbb4b6dbfed504'
 OR (SELECT encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex') FROM hoopcheck_dm_provider_fixture_private.permit p WHERE permit_id='aed307a3-5e97-4c89-baa4-13a103807e24') IS DISTINCT FROM '662c114ad14adbc193a103854701a06a8a11f15bd91e373168866e8df0505f87'
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.bootstrap WHERE phase NOT IN('stopped','closed'))<>0
 OR (SELECT count(*) FROM hoopcheck_dm_provider_fixture_private.permit WHERE phase NOT IN('finished','retired'))<>0
 OR (SELECT count(*) FROM pg_index WHERE indexrelid IN('hoopcheck_dm_provider_fixture_private.dm_provider_one_active_permit'::regclass,'hoopcheck_dm_provider_fixture_private.dm_provider_one_active_bootstrap'::regclass) AND indisunique AND indisvalid AND indpred IS NOT NULL)<>2
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname NOT LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '5400ed8683dc13c853d49462caccfe3f'
 OR (SELECT md5(string_agg(concat_ws('|',policyname,permissive,cmd,roles::text,qual,with_check),E'\n' ORDER BY policyname)) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname LIKE 'dm_provider_fixture_%') IS DISTINCT FROM '32e218a65fbcc682c25eb23fec918669'
 OR has_table_privilege('authenticated','hoopcheck_dm_provider_fixture_private.permit','SELECT,INSERT,UPDATE,DELETE')
 OR has_table_privilege('service_role','hoopcheck_dm_provider_fixture_private.bootstrap','SELECT,INSERT,UPDATE,DELETE')
 OR has_function_privilege('authenticated','public.dm_provider_fixture_bootstrap_step(uuid,text,text,text,text,text,uuid,uuid,uuid,bigint)','EXECUTE')
 THEN RAISE EXCEPTION 'prior receipt or authorization changed; HOLD'; END IF;
END $v$;
ROLLBACK;
