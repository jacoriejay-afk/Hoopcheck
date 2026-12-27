CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.write_minimized_completion_receipt(p_completed_at timestamp with time zone, p_policy_version text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_receipt uuid;
BEGIN
  IF p_completed_at IS NULL OR NOT pg_catalog.isfinite(p_completed_at) THEN
    RAISE EXCEPTION 'Invalid completion receipt timestamp' USING ERRCODE = '22023';
  END IF;
  IF p_policy_version IS NULL OR p_policy_version !~ '^[a-zA-Z][a-zA-Z0-9_-]{0,47}$' THEN
    RAISE EXCEPTION 'Invalid completion receipt policy version' USING ERRCODE = '22023';
  END IF;
  INSERT INTO hoopcheck_deletion_private.minimized_completion_receipts (completed_at, policy_version)
  VALUES (p_completed_at, p_policy_version)
  RETURNING receipt_id INTO v_receipt;
  RETURN v_receipt;
END;
$function$
;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.completion_delivery_action(p_request uuid, p_owner uuid, p_fence uuid, p_action text, p_envelope text, p_provider uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE pos integer; d hoopcheck_deletion_private.completion_delivery; required_step integer;
BEGIN
 required_step:=CASE WHEN p_action IN ('capture','capture_read') THEN 2 WHEN p_action IN ('begin','read','accepted','delivered') THEN 11 WHEN p_action='scrub' THEN 12 END;
 IF required_step IS NULL THEN RAISE EXCEPTION 'Unknown completion action'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.next_step INTO pos FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE w.request_id=p_request AND r.user_id=p_owner AND w.fence=p_fence FOR UPDATE OF r,w;
 IF NOT FOUND OR pos<>required_step OR NOT public.assert_account_deletion_worker(p_request,p_owner,p_fence)
 OR (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts WHERE request_id=p_request AND step_number<required_step)<>required_step-1
 THEN RAISE EXCEPTION 'Completion action not approved' USING ERRCODE='42501'; END IF;
 IF required_step>=11 AND EXISTS(SELECT 1 FROM auth.users WHERE id=p_owner) THEN RAISE EXCEPTION 'Auth identity remains'; END IF;
 SELECT * INTO d FROM hoopcheck_deletion_private.completion_delivery WHERE request_id=p_request FOR UPDATE;
 IF p_action='capture_read' THEN RETURN jsonb_build_object('envelope',d.envelope); END IF;
 IF p_action='capture' THEN
  IF p_envelope IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_owner AND email IS NOT NULL AND email_confirmed_at IS NOT NULL)
  THEN RAISE EXCEPTION 'Verified completion contact required'; END IF;
  INSERT INTO hoopcheck_deletion_private.completion_delivery(request_id,envelope) VALUES(p_request,p_envelope)
  ON CONFLICT(request_id) DO NOTHING;
  SELECT * INTO d FROM hoopcheck_deletion_private.completion_delivery WHERE request_id=p_request;
  IF d.envelope IS DISTINCT FROM p_envelope THEN RAISE EXCEPTION 'Existing completion contact differs'; END IF;
  RETURN jsonb_build_object('ok',true);
 END IF;
 IF d.request_id IS NULL THEN RAISE EXCEPTION 'Missing completion contact'; END IF;
 IF p_action='scrub' THEN
  IF d.delivered_at IS NULL THEN RAISE EXCEPTION 'Delivery not confirmed'; END IF;
  UPDATE hoopcheck_deletion_private.completion_delivery SET envelope=NULL,provider_id=NULL,first_attempt_at=NULL,scrubbed_at=coalesce(scrubbed_at,now()) WHERE request_id=p_request;
  RETURN jsonb_build_object('ok',true);
 END IF;
 IF d.envelope IS NULL THEN RAISE EXCEPTION 'Missing encrypted contact'; END IF;
 IF p_action='begin' THEN
  UPDATE hoopcheck_deletion_private.completion_delivery SET first_attempt_at=coalesce(first_attempt_at,now()) WHERE request_id=p_request RETURNING * INTO d;
 ELSIF p_action='accepted' THEN
  IF p_provider IS NULL OR d.first_attempt_at IS NULL OR (d.provider_id IS NOT NULL AND d.provider_id<>p_provider) THEN RAISE EXCEPTION 'Delivery acknowledgement mismatch'; END IF;
  UPDATE hoopcheck_deletion_private.completion_delivery SET provider_id=p_provider WHERE request_id=p_request RETURNING * INTO d;
 ELSIF p_action='delivered' THEN
  IF p_provider IS NULL OR d.provider_id IS DISTINCT FROM p_provider THEN RAISE EXCEPTION 'Delivery acknowledgement mismatch'; END IF;
  UPDATE hoopcheck_deletion_private.completion_delivery SET delivered_at=coalesce(delivered_at,now()) WHERE request_id=p_request RETURNING * INTO d;
 END IF;
 RETURN jsonb_build_object('envelope',d.envelope,'first_attempt_at',d.first_attempt_at,'provider_id',d.provider_id,'delivered',d.delivered_at IS NOT NULL);
END $function$
;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.complete_account_deletion_worker(p_request uuid, p_owner uuid, p_fence uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  pos integer;
  v_policy text;        -- WRITER: policy version the deletion ran under
  v_completed_at timestamptz;  -- WRITER: one captured completion instant
BEGIN
  -- Match the owner → request/state → delivery lock order of the delivery RPC.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text, 17001));
  SELECT w.next_step, w.policy_version INTO pos, v_policy  -- WRITER: also read policy_version
  FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id = w.request_id
    WHERE w.request_id = p_request AND r.user_id = p_owner AND r.status = 'processing' AND w.fence = p_fence AND w.lease_until > pg_catalog.clock_timestamp()
    FOR UPDATE OF r, w;
  IF NOT FOUND OR pos <> 13 OR NOT public.assert_account_deletion_worker(p_request, p_owner, p_fence) THEN RETURN false; END IF;
  IF (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts WHERE request_id = p_request) <> 12 THEN RETURN false; END IF;
  -- Checkpoint labels are not proof of these side effects. Deny completion
  -- if either the Auth catalogue or the independently written scrub record
  -- disagrees, even when all twelve service checkpoints exist.
  IF EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_owner)
    OR EXISTS (SELECT 1 FROM auth.sessions s WHERE s.user_id = p_owner)
    OR EXISTS (SELECT 1 FROM auth.refresh_tokens t WHERE t.user_id = p_owner::text)
  THEN RETURN false; END IF;
  PERFORM 1 FROM hoopcheck_deletion_private.completion_delivery d
    WHERE d.request_id = p_request AND d.envelope IS NULL AND d.provider_id IS NULL
      AND d.first_attempt_at IS NULL AND d.delivered_at IS NOT NULL AND d.scrubbed_at >= d.delivered_at
    FOR UPDATE;
  IF NOT FOUND OR NOT public.assert_account_deletion_worker(p_request, p_owner, p_fence) THEN RETURN false; END IF;
  -- WRITER: every completion proof above has passed. Record the minimized
  -- completion receipt in this same transaction, then flip the request.
  v_completed_at := pg_catalog.clock_timestamp();
  PERFORM hoopcheck_deletion_private.write_minimized_completion_receipt(v_completed_at, v_policy);
  UPDATE public.account_deletion_requests r SET status = 'completed', completed_at = v_completed_at, updated_at = v_completed_at WHERE r.id = p_request;
  UPDATE hoopcheck_deletion_private.worker_state w SET fence = NULL, lease_until = NULL WHERE w.request_id = p_request;
  RETURN true;
END $function$
;
CREATE OR REPLACE FUNCTION public.complete_account_deletion_worker(p_request uuid, p_owner uuid, p_fence uuid)
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO ''
AS $function$
select hoopcheck_deletion_private.complete_account_deletion_worker(p_request,p_owner,p_fence)
$function$
;
CREATE OR REPLACE FUNCTION public.account_deletion_completion_action(p_request uuid, p_owner uuid, p_fence uuid, p_action text, p_envelope text DEFAULT NULL::text, p_provider uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 SELECT hoopcheck_deletion_private.completion_delivery_action(p_request,p_owner,p_fence,p_action,p_envelope,p_provider)
$function$
;
