-- Review-only, rollback. Exact base capability register and independently
-- reviewed epoch/read ledger must be present and dark. No worker credential.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$ BEGIN
 IF NOT EXISTS(SELECT FROM hoop_dm_private.machine_https_backend_config WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT FROM hoop_dm_private.machine_https_backend_capabilities)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.machine_backend_read_config WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT FROM hoop_dm_private.machine_backend_read_permits)
 OR to_regprocedure('hoop_dm_private.begin_machine_backend_read(uuid,uuid,uuid)') IS NULL
 OR to_regprocedure('hoop_dm_private.complete_machine_backend_read(uuid,uuid,text,text,integer)') IS NULL
 OR to_regprocedure('hoop_dm_private.read_machine_backend_proof(uuid,uuid,uuid)') IS NULL
 OR to_regprocedure('hoop_dm_private.retire_machine_backend_read(uuid,uuid,uuid)') IS NULL
 OR EXISTS(SELECT FROM (VALUES
 ('hoop_dm_private.begin_machine_backend_read(uuid,uuid,uuid)','74f4769149d16a29be6acafe81880884'),
 ('hoop_dm_private.complete_machine_backend_read(uuid,uuid,text,text,integer)','6312ad3f2cd89f82f25159ebc6b22d84'),
 ('hoop_dm_private.read_machine_backend_proof(uuid,uuid,uuid)','a7e19bbf0effde27d80012a27063575d'),
 ('hoop_dm_private.retire_machine_backend_read(uuid,uuid,uuid)','223e3f6b1b242a77e56a35b9d3cb5f9d'),
 ('hoop_dm_private.machine_backend_read_snapshot(uuid,uuid,uuid)','de0d76ffb5c9a99ff2ab81c5923e2ede')
 ) x(fn,h) WHERE NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure(x.fn)
  AND md5(prosrc)=x.h AND pg_get_userbyid(proowner)='postgres' AND NOT prosecdef
  AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres}'))
 THEN RAISE EXCEPTION 'Exact dormant backend read prerequisites required'; END IF;
END $guard$;

CREATE FUNCTION hoop_dm_private.machine_https_backend_lock(p hoop_dm_private.machine_https_backend_capabilities,p_provider text,p_issued bigint,p_expires bigint) RETURNS boolean
LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 PERFORM FROM hoop_dm_private.machine_https_backend_config WHERE singleton FOR SHARE NOWAIT;
 IF to_regclass('hoop_dm_private.machine_https_config') IS NOT NULL THEN PERFORM FROM hoop_dm_private.machine_https_config WHERE singleton FOR SHARE NOWAIT; END IF;
 PERFORM FROM hoop_dm_private.machine_backend_read_config WHERE singleton FOR SHARE NOWAIT;
 IF to_regclass('hoop_dm_private.immutable_storage_reader_config') IS NOT NULL THEN PERFORM FROM hoop_dm_private.immutable_storage_reader_config WHERE singleton FOR SHARE NOWAIT; END IF;
 IF to_regclass('hoopcheck_dm_reader_hook_private.issuer_config') IS NOT NULL THEN PERFORM FROM hoopcheck_dm_reader_hook_private.issuer_config WHERE singleton FOR SHARE NOWAIT; END IF;
 -- Same epoch singleton used by read ledger and its mutation triggers. Lock
 -- through terminal scan update so metadata cannot drift after proof.
 PERFORM FROM hoop_dm_private.machine_backend_read_epoch WHERE singleton FOR UPDATE NOWAIT;
 RETURN p.provider_proof_sha256=p_provider AND extract(epoch FROM p.issued_at)*1000=p_issued
 AND extract(epoch FROM p.expires_at)*1000=p_expires
 AND hoop_dm_private.machine_https_backend_current(p.permit_id,p.attachment_id,p.scan_id);
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.machine_https_backend_lock(hoop_dm_private.machine_https_backend_capabilities,text,bigint,bigint)
 FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator;

CREATE FUNCTION public.hoop_dm_backend_machine_claim(p_permit_id uuid,p_attachment_id uuid,p_token_sha256 text,p_provider_proof_sha256 text,p_issued_ms bigint,p_expires_ms bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='1000ms' AS $f$
DECLARE p hoop_dm_private.machine_https_backend_capabilities;c jsonb;
BEGIN
 IF hoop_dm_private.machine_https_backend_service_caller() IS NOT TRUE THEN RETURN NULL; END IF;
 PERFORM FROM hoop_dm_private.machine_backend_read_epoch WHERE singleton FOR UPDATE NOWAIT;
 SELECT * INTO p FROM hoop_dm_private.machine_https_backend_capabilities WHERE permit_id=p_permit_id AND attachment_id=p_attachment_id
  AND claim_sha256=p_token_sha256 AND state='issued' FOR UPDATE NOWAIT;
 IF NOT FOUND OR hoop_dm_private.machine_https_backend_lock(p,p_provider_proof_sha256,p_issued_ms,p_expires_ms) IS NOT TRUE THEN RETURN NULL; END IF;
 BEGIN
  c:=hoop_dm_private.backend_claim_dm_media_scan_internal(p.attachment_id);
  IF c->>'state' IS DISTINCT FROM 'claimed' OR c->>'attachment_id' IS DISTINCT FROM p.attachment_id::text THEN
   UPDATE hoop_dm_private.machine_https_backend_capabilities SET state='held' WHERE permit_id=p.permit_id; RETURN NULL; END IF;
  UPDATE hoop_dm_private.machine_https_backend_capabilities SET state='claimed',scan_id=(c->>'scan_id')::uuid WHERE permit_id=p.permit_id;
  RETURN c||jsonb_build_object('challenge',p.challenge);
 EXCEPTION WHEN OTHERS THEN UPDATE hoop_dm_private.machine_https_backend_capabilities SET state='held' WHERE permit_id=p.permit_id; RETURN NULL; END;
END $f$;

-- Trusted server-only operation wrappers. The worker never receives a service
-- key or these endpoint parameters; each operation rebinds exact claim.
CREATE FUNCTION public.hoop_dm_backend_read_begin(p_permit_id uuid,p_attachment_id uuid,p_scan_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='1000ms' AS $f$
DECLARE p hoop_dm_private.machine_https_backend_capabilities;
BEGIN
 IF hoop_dm_private.machine_https_backend_service_caller() IS NOT TRUE THEN RETURN NULL; END IF;
 PERFORM FROM hoop_dm_private.machine_backend_read_epoch WHERE singleton FOR UPDATE NOWAIT;
 SELECT * INTO p FROM hoop_dm_private.machine_https_backend_capabilities WHERE permit_id=p_permit_id AND attachment_id=p_attachment_id AND scan_id=p_scan_id AND state='claimed' FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN hoop_dm_private.begin_machine_backend_read(p.permit_id,p.attachment_id,p.scan_id);
END $f$;
CREATE FUNCTION public.hoop_dm_backend_read_complete(p_read_permit uuid,p_fence uuid,p_epoch text,p_sha256 text,p_size integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='1000ms' AS $f$
BEGIN
 IF hoop_dm_private.machine_https_backend_service_caller() IS NOT TRUE THEN RETURN NULL; END IF;
 RETURN hoop_dm_private.complete_machine_backend_read(p_read_permit,p_fence,p_epoch,p_sha256,p_size);
END $f$;
CREATE FUNCTION public.hoop_dm_backend_read_retire(p_permit_id uuid,p_attachment_id uuid,p_scan_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='1000ms' AS $f$
BEGIN
 IF hoop_dm_private.machine_https_backend_service_caller() IS NOT TRUE THEN RETURN; END IF;
 PERFORM hoop_dm_private.retire_machine_backend_read(p_permit_id,p_attachment_id,p_scan_id);
END $f$;

-- The exact nested proof from Orion's independent read ledger is normalized
-- to the one object used by signature verification. No worker-provided digest.
CREATE FUNCTION hoop_dm_private.machine_https_backend_normalized_proof(p hoop_dm_private.machine_https_backend_capabilities)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE proof jsonb;
BEGIN
 proof:=hoop_dm_private.read_machine_backend_proof(p.permit_id,p.attachment_id,p.scan_id);
 IF proof->>'permit_state' IS DISTINCT FROM 'confirmed' OR COALESCE(proof->>'sha256','') !~ '^[a-f0-9]{64}$' OR COALESCE(proof->>'epoch','') !~ '^(0|[1-9][0-9]{0,18})$' OR proof->>'mime' IS DISTINCT FROM 'image/png'
 OR proof->>'capability_id' IS DISTINCT FROM p.permit_id::text OR proof->>'attachment_id' IS DISTINCT FROM p.attachment_id::text
 OR proof->>'scan_id' IS DISTINCT FROM p.scan_id::text THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('permit_id',p.permit_id,'attachment_id',p.attachment_id,'scan_id',p.scan_id,
 'slot',proof->'slot','id',proof->'object_id','version',proof->'version','mime',proof->'mime','size',proof->'size',
 'sha256',proof->'sha256','read_epoch',proof->'epoch','read_receipt_id',proof->'permit_id');
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.machine_https_backend_normalized_proof(hoop_dm_private.machine_https_backend_capabilities)
 FROM PUBLIC,anon,authenticated,service_role,hoopcheck_dm_immutable_moderator;

CREATE FUNCTION public.hoop_dm_backend_machine_read_proof(p_permit_id uuid,p_attachment_id uuid,p_scan_id uuid,p_provider_proof_sha256 text,p_issued_ms bigint,p_expires_ms bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='1000ms' AS $f$
DECLARE p hoop_dm_private.machine_https_backend_capabilities;
BEGIN
 IF hoop_dm_private.machine_https_backend_service_caller() IS NOT TRUE THEN RETURN NULL; END IF;
 PERFORM FROM hoop_dm_private.machine_backend_read_epoch WHERE singleton FOR UPDATE NOWAIT;
 SELECT * INTO p FROM hoop_dm_private.machine_https_backend_capabilities WHERE permit_id=p_permit_id AND attachment_id=p_attachment_id AND scan_id=p_scan_id AND state='claimed' FOR UPDATE NOWAIT;
 IF NOT FOUND OR hoop_dm_private.machine_https_backend_lock(p,p_provider_proof_sha256,p_issued_ms,p_expires_ms) IS NOT TRUE THEN RETURN NULL; END IF;
 RETURN hoop_dm_private.machine_https_backend_normalized_proof(p);
END $f$;

CREATE FUNCTION public.hoop_dm_backend_machine_confirm(p_permit_id uuid,p_attachment_id uuid,p_scan_id uuid,p_token_sha256 text,p_provider_proof_sha256 text,p_issued_ms bigint,p_expires_ms bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='1000ms' AS $f$
DECLARE p hoop_dm_private.machine_https_backend_capabilities;
BEGIN
 IF hoop_dm_private.machine_https_backend_service_caller() IS NOT TRUE THEN RETURN false; END IF;
 PERFORM FROM hoop_dm_private.machine_backend_read_epoch WHERE singleton FOR UPDATE NOWAIT;
 SELECT * INTO p FROM hoop_dm_private.machine_https_backend_capabilities WHERE permit_id=p_permit_id AND attachment_id=p_attachment_id AND scan_id=p_scan_id AND confirm_sha256=p_token_sha256 AND state='claimed' FOR UPDATE NOWAIT;
 IF NOT FOUND OR hoop_dm_private.machine_https_backend_lock(p,p_provider_proof_sha256,p_issued_ms,p_expires_ms) IS NOT TRUE THEN RETURN false; END IF;
 IF hoop_dm_private.machine_https_backend_normalized_proof(p) IS NULL THEN
  UPDATE hoop_dm_private.machine_https_backend_capabilities SET state='held' WHERE permit_id=p.permit_id; RETURN false;
 END IF;
 UPDATE hoop_dm_private.machine_https_backend_capabilities SET state='confirmed' WHERE permit_id=p.permit_id;
 RETURN true;
END $f$;

CREATE FUNCTION public.hoop_dm_backend_machine_begin_finish(p_permit_id uuid,p_attachment_id uuid,p_scan_id uuid,p_token_sha256 text,p_provider_proof_sha256 text,p_issued_ms bigint,p_expires_ms bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='1000ms' AS $f$
DECLARE p hoop_dm_private.machine_https_backend_capabilities;proof jsonb;f uuid;s hoop_dm_private.machine_scans;
BEGIN
 IF hoop_dm_private.machine_https_backend_service_caller() IS NOT TRUE THEN RETURN NULL; END IF;
 PERFORM FROM hoop_dm_private.machine_backend_read_epoch WHERE singleton FOR UPDATE NOWAIT;
 SELECT * INTO p FROM hoop_dm_private.machine_https_backend_capabilities WHERE permit_id=p_permit_id AND attachment_id=p_attachment_id AND scan_id=p_scan_id AND finish_sha256=p_token_sha256 AND state='confirmed' FOR UPDATE NOWAIT;
 IF NOT FOUND OR hoop_dm_private.machine_https_backend_lock(p,p_provider_proof_sha256,p_issued_ms,p_expires_ms) IS NOT TRUE THEN RETURN NULL; END IF;
 proof:=hoop_dm_private.machine_https_backend_normalized_proof(p);
 IF proof IS NULL THEN UPDATE hoop_dm_private.machine_https_backend_capabilities SET state='held' WHERE permit_id=p.permit_id; RETURN NULL; END IF;
 SELECT * INTO s FROM hoop_dm_private.machine_scans WHERE scan_id=p.scan_id AND attachment_id=p.attachment_id;
 IF NOT FOUND THEN RETURN NULL; END IF;
 f:=gen_random_uuid();
 UPDATE hoop_dm_private.machine_https_backend_capabilities SET state='finalizing',fence=f WHERE permit_id=p.permit_id;
 RETURN jsonb_build_object('permit_id',p.permit_id,'attachment_id',p.attachment_id,'scan_id',p.scan_id,'fence',f,'kind','photo',
 'policy_sha256',p.policy_sha256,'model_sha256',p.model_sha256,'key_sha256',p.key_sha256,'challenge',p.challenge,
 'expires',floor(extract(epoch FROM least(p.expires_at,s.expires_at))*1000)::bigint,
 'objects',jsonb_build_array(proof-'permit_id'-'attachment_id'-'scan_id'));
END $f$;

CREATE FUNCTION public.hoop_dm_backend_machine_complete_finish(p_permit_id uuid,p_attachment_id uuid,p_scan_id uuid,p_fence uuid,p_provider_proof_sha256 text,p_issued_ms bigint,p_expires_ms bigint,p_decision text,p_evidence_sha256 text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='1000ms' AS $f$
DECLARE p hoop_dm_private.machine_https_backend_capabilities;ok boolean;valid boolean;
BEGIN
 IF hoop_dm_private.machine_https_backend_service_caller() IS NOT TRUE THEN RETURN NULL; END IF;
 PERFORM FROM hoop_dm_private.machine_backend_read_epoch WHERE singleton FOR UPDATE NOWAIT;
 SELECT * INTO p FROM hoop_dm_private.machine_https_backend_capabilities WHERE permit_id=p_permit_id AND attachment_id=p_attachment_id AND scan_id=p_scan_id AND fence=p_fence AND state='finalizing' FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RETURN NULL; END IF;
 valid:=hoop_dm_private.machine_https_backend_lock(p,p_provider_proof_sha256,p_issued_ms,p_expires_ms) IS TRUE
 AND hoop_dm_private.machine_https_backend_normalized_proof(p) IS NOT NULL;
 IF NOT valid OR p_decision IS NULL OR p_decision NOT IN('clean','held','rejected') OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[a-f0-9]{64}$' THEN UPDATE hoop_dm_private.machine_https_backend_capabilities SET state='held' WHERE permit_id=p.permit_id; RETURN 'held'; END IF;
 BEGIN
  ok:=hoop_dm_private.backend_finish_dm_media_scan_internal(p.attachment_id,p.scan_id,p_evidence_sha256,p_decision,'immutable-dm-v2');
  IF ok IS DISTINCT FROM true THEN UPDATE hoop_dm_private.machine_https_backend_capabilities SET state='held' WHERE permit_id=p.permit_id; RETURN 'held'; END IF;
  UPDATE hoop_dm_private.machine_https_backend_capabilities SET state=p_decision WHERE permit_id=p.permit_id; RETURN p_decision;
 EXCEPTION WHEN OTHERS THEN UPDATE hoop_dm_private.machine_https_backend_capabilities SET state='held' WHERE permit_id=p.permit_id; RETURN 'held'; END;
END $f$;

REVOKE ALL ON FUNCTION public.hoop_dm_backend_machine_claim(uuid,uuid,text,text,bigint,bigint),public.hoop_dm_backend_read_begin(uuid,uuid,uuid),
 public.hoop_dm_backend_read_complete(uuid,uuid,text,text,integer),public.hoop_dm_backend_read_retire(uuid,uuid,uuid),
 public.hoop_dm_backend_machine_read_proof(uuid,uuid,uuid,text,bigint,bigint),public.hoop_dm_backend_machine_confirm(uuid,uuid,uuid,text,text,bigint,bigint),
 public.hoop_dm_backend_machine_begin_finish(uuid,uuid,uuid,text,text,bigint,bigint),public.hoop_dm_backend_machine_complete_finish(uuid,uuid,uuid,uuid,text,bigint,bigint,text,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoop_dm_backend_machine_claim(uuid,uuid,text,text,bigint,bigint),public.hoop_dm_backend_read_begin(uuid,uuid,uuid),
 public.hoop_dm_backend_read_complete(uuid,uuid,text,text,integer),public.hoop_dm_backend_read_retire(uuid,uuid,uuid),
 public.hoop_dm_backend_machine_read_proof(uuid,uuid,uuid,text,bigint,bigint),public.hoop_dm_backend_machine_confirm(uuid,uuid,uuid,text,text,bigint,bigint),
 public.hoop_dm_backend_machine_begin_finish(uuid,uuid,uuid,text,text,bigint,bigint),public.hoop_dm_backend_machine_complete_finish(uuid,uuid,uuid,uuid,text,bigint,bigint,text,text)
 TO service_role;
ROLLBACK;
