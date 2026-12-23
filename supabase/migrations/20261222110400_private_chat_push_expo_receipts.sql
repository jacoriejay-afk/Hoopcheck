-- Private chat push Expo receipts extension, 2026-12-22.
-- Promotion of supabase/candidates/private_chat_push_expo_receipts_review_only.sql
-- into a migration, authorized by the owner Dec 22, 2026 (push backend
-- completion). Body is the reviewed candidate VERBATIM; only this header
-- replaces the candidate's review-only banner. The candidate file remains
-- in place as the review record and must NOT be applied separately.
--
-- Requires migration 20261222110300 (foundation) applied first with the
-- config still DISABLED (the candidate's guard enforces both). Adds
-- hoopcheck_push_private.provider_tickets and the service-role RPCs
-- public.finish_private_chat_push_ticket / claim_private_chat_push_receipt /
-- finish_private_chat_push_receipt / private_chat_push_provider_ready.
-- Accepting a provider ticket is NOT device delivery; receipts are polled
-- separately and a notification is never resent from the receipt path.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$ BEGIN
 IF to_regclass('hoopcheck_push_private.deliveries') IS NULL
 OR to_regclass('hoopcheck_push_private.devices') IS NULL
 OR to_regprocedure('public.finish_private_chat_push(uuid,uuid,uuid,text)') IS NULL
 OR to_regclass('hoopcheck_push_private.provider_tickets') IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_push_private.config WHERE singleton AND NOT enabled)
 THEN RAISE EXCEPTION 'Expected disabled reviewed push foundation'; END IF;
END $guard$;
CREATE TABLE hoopcheck_push_private.provider_tickets(
 ticket_id uuid PRIMARY KEY,
 notice_id uuid NOT NULL,
 device_id uuid NOT NULL,
 device_revision uuid NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','leased','provider_received','provider_error','unknown')),
 fence uuid,
 lease_until timestamptz,
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 next_check timestamptz NOT NULL DEFAULT clock_timestamp()+interval '15 minutes',
 UNIQUE(notice_id,device_id),
 FOREIGN KEY(notice_id,device_id) REFERENCES hoopcheck_push_private.deliveries(notice_id,device_id) ON DELETE CASCADE,
 CHECK((state='leased')=(fence IS NOT NULL AND lease_until IS NOT NULL))
);
ALTER TABLE hoopcheck_push_private.provider_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_push_private.provider_tickets FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX push_receipts_due ON hoopcheck_push_private.provider_tickets(next_check) WHERE state IN ('pending','leased');
-- Accepting a ticket is NOT device delivery. Record ticket and original queue
-- transition atomically. Unknown sends without a durable ticket are not replayed.
CREATE FUNCTION public.finish_private_chat_push_ticket(p_notice uuid,p_device uuid,p_fence uuid,p_ticket uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE q hoopcheck_push_private.deliveries%ROWTYPE;
BEGIN
 IF current_setting('request.jwt.claims',true)::jsonb->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service role required' USING ERRCODE='42501';END IF;
 IF p_ticket IS NULL THEN RETURN false;END IF;
 SELECT * INTO q FROM hoopcheck_push_private.deliveries WHERE notice_id=p_notice AND device_id=p_device AND state='leased' AND fence=p_fence AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 IF NOT public.finish_private_chat_push(p_notice,p_device,p_fence,'sent') THEN RETURN false;END IF;
 INSERT INTO hoopcheck_push_private.provider_tickets(ticket_id,notice_id,device_id,device_revision)
 VALUES(p_ticket,p_notice,p_device,q.device_revision);
 RETURN true;
END $f$;
CREATE FUNCTION public.claim_private_chat_push_receipt()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_push_private.provider_tickets%ROWTYPE; f uuid:=gen_random_uuid();
BEGIN
 IF current_setting('request.jwt.claims',true)::jsonb->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service role required' USING ERRCODE='42501';END IF;
 -- Receipt-only queries may safely be retried after an expired receipt lease.
 UPDATE hoopcheck_push_private.provider_tickets SET state='unknown',fence=NULL,lease_until=NULL
 WHERE state IN ('pending','leased') AND issued_at<=clock_timestamp()-interval '24 hours';
 SELECT * INTO r FROM hoopcheck_push_private.provider_tickets
 WHERE (state='pending' AND next_check<=clock_timestamp()) OR (state='leased' AND lease_until<=clock_timestamp())
 ORDER BY next_check,ticket_id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','idle');END IF;
 UPDATE hoopcheck_push_private.provider_tickets SET state='leased',fence=f,lease_until=clock_timestamp()+interval '1 minute' WHERE ticket_id=r.ticket_id;
 RETURN jsonb_build_object('state','leased','ticket_id',r.ticket_id,'fence',f);
END $f$;
CREATE FUNCTION public.finish_private_chat_push_receipt(p_ticket uuid,p_fence uuid,p_outcome text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE r hoopcheck_push_private.provider_tickets%ROWTYPE;
BEGIN
 IF current_setting('request.jwt.claims',true)::jsonb->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Service role required' USING ERRCODE='42501';END IF;
 IF p_outcome IS NULL OR p_outcome NOT IN ('pending','provider_received','provider_error','invalid_token') THEN RAISE EXCEPTION 'Invalid receipt outcome';END IF;
 SELECT * INTO r FROM hoopcheck_push_private.provider_tickets WHERE ticket_id=p_ticket AND state='leased' AND fence=p_fence AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false;END IF;
 IF p_outcome='invalid_token' THEN
  DELETE FROM hoopcheck_push_private.devices WHERE id=r.device_id AND revision=r.device_revision;
  IF FOUND THEN RETURN true;END IF;
 END IF;
 UPDATE hoopcheck_push_private.provider_tickets SET state=CASE WHEN p_outcome='invalid_token' THEN 'provider_error' ELSE p_outcome END,
 fence=NULL,lease_until=NULL,next_check=clock_timestamp()+interval '15 minutes' WHERE ticket_id=r.ticket_id;
 RETURN true;
END $f$;
-- Readiness is separate from activation. No queue claim or send is possible
-- through the new runner unless both this extension and the existing gate exist.
CREATE FUNCTION public.private_chat_push_provider_ready() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role'='service_role',false)
 AND EXISTS(SELECT 1 FROM hoopcheck_push_private.config WHERE singleton AND enabled)
$f$;
REVOKE ALL ON FUNCTION public.finish_private_chat_push_ticket(uuid,uuid,uuid,uuid),public.claim_private_chat_push_receipt(),public.finish_private_chat_push_receipt(uuid,uuid,text),public.private_chat_push_provider_ready() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.finish_private_chat_push_ticket(uuid,uuid,uuid,uuid),public.claim_private_chat_push_receipt(),public.finish_private_chat_push_receipt(uuid,uuid,text),public.private_chat_push_provider_ready() TO service_role;
COMMIT;
