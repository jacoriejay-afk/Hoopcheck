-- REVIEW ONLY: notification-owned D5/V9 scope bridge. Default-off composed
-- notification candidates must already be installed in the same disposable
-- review transaction. This file does not alter any existing worker, RPC,
-- export section, policy, gate, approval or retention rule. ROLLBACK only.
-- The existing D5 step-8 worker must explicitly call the private retirement
-- helper before receipting, record its returned count-only census, and assert
-- absence at step 10. The V5/V9 snapshot must explicitly project the private
-- owner-scoped export helper. Coordinate those hooks with the deletion owner.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 IF to_regprocedure('hoopcheck_deletion_private.notification_activity_census(uuid)') IS NOT NULL
 OR to_regprocedure('hoopcheck_deletion_private.retire_notification_activity(uuid,uuid,uuid,text)') IS NOT NULL
 OR to_regprocedure('hoopcheck_export_private.notification_activity_owned(uuid)') IS NOT NULL
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid)')) IS DISTINCT FROM '02f235f4ed732a718aa04e328bd79a83'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean)')) IS DISTINCT FROM '4997f6f30d83a9471ab9b931dfadb4c8'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)')) IS DISTINCT FROM '61b4b208c031433e936df39b131c3ab8'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one()')) IS DISTINCT FROM '253468c3fe889dc23b06f3e03936e3c6'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one_comment_v9()')) IS DISTINCT FROM '8bdec4de45461dfae6fcab5ec6f3455a'
 OR EXISTS(SELECT FROM (VALUES
 ('hoopfeed_check_alert_private.retire_exact()','34b8fa7fcd07d97f2974380139e97815'),
 ('hoopfeed_comment_alert_private.retire_exact()','b27d52d4054c6d566f1bbaff9ed970c8'),
 ('hoop_dm_private.retire_dm2_source_notice(uuid,uuid,uuid)','6e3b680779d95bee167fec386646e9a7')
 ) x(fn,digest) WHERE NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(x.fn)
  AND md5(p.prosrc)=x.digest AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
  AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE') AND NOT has_function_privilege('service_role',p.oid,'EXECUTE')))
 OR NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid=to_regclass('hoopfeed_check_alert_private.source')
  AND t.tgname='retire_check_notice' AND t.tgenabled='O' AND NOT t.tgisinternal
  AND t.tgfoid=to_regprocedure('hoopfeed_check_alert_private.retire_exact()') AND t.tgtype=9 AND NOT t.tgdeferrable)
 OR NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid=to_regclass('hoopfeed_comment_alert_private.source')
  AND t.tgname='retire_comment_alert_notice' AND t.tgenabled='O' AND NOT t.tgisinternal
  AND t.tgfoid=to_regprocedure('hoopfeed_comment_alert_private.retire_exact()') AND t.tgtype=9 AND NOT t.tgdeferrable)
 OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.dm2_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopfeed_comment_alert_private.config WHERE singleton AND comment_enabled IS FALSE AND reply_enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled IS FALSE)
 THEN RAISE EXCEPTION 'Exact notification activity D5/V9 prerequisites require review'; END IF;
END $guard$;

-- Count only the new notification-owned data. Existing recipient notification
-- rows, messaging content, billing history, legacy push registry and other D5
-- steps remain governed by their current contracts.
CREATE FUNCTION hoopcheck_deletion_private.notification_activity_census(p_owner uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT CASE WHEN p_owner IS NULL THEN NULL ELSE jsonb_build_object(
 'check_consent',(SELECT count(*) FROM hoopfeed_check_alert_private.consent WHERE owner_id=p_owner),
 'check_source',(SELECT count(*) FROM hoopfeed_check_alert_private.source WHERE actor_id=p_owner OR recipient_id=p_owner),
 'comment_consent',(SELECT count(*) FROM hoopfeed_comment_alert_private.consent WHERE owner_id=p_owner),
 'comment_source',(SELECT count(*) FROM hoopfeed_comment_alert_private.source WHERE actor_id=p_owner OR recipient_id=p_owner),
 'text_receipt',(SELECT count(*) FROM hoopfeed_text_receipt_private.claim WHERE owner_id=p_owner),
 'dm2_actor_notice',(SELECT count(*) FROM public.notifications n JOIN hoop_dm_private.messages m ON m.id=n.id WHERE m.sender_id=p_owner AND n.target_type='dm2_conversation')
 ) END
$f$;
CREATE FUNCTION hoopcheck_deletion_private.notification_activity_absent(p_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT coalesce(p_owner IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM jsonb_each_text(hoopcheck_deletion_private.notification_activity_census(p_owner)) x
 WHERE x.value::bigint<>0),false)
$f$;
CREATE FUNCTION hoopcheck_deletion_private.retire_notification_activity(p_request uuid,p_owner uuid,p_fence uuid,p_policy text)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $f$
DECLARE version text; before_counts jsonb; source record; recipient uuid;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS NULL OR length(p_policy) NOT BETWEEN 1 AND 100 THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT w.policy_version INTO version FROM hoopcheck_deletion_private.worker_state w
 JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=8 FOR UPDATE OF r,w;
 IF NOT FOUND OR version IS DISTINCT FROM p_policy OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.private_rows_receipts e WHERE e.request_id=p_request AND e.policy_version=version)
 THEN RETURN NULL; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.private_rows_approvals a WHERE a.request_id=p_request AND a.policy_version=version
 AND a.owner_rows_cleared AND a.dependency_review_cleared AND a.apple_receipt_retention_cleared AND a.legal_hold_cleared FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts r WHERE r.request_id=p_request AND r.step_number=6 AND r.receipt='apple_revocations_verified')
 OR EXISTS(SELECT FROM hoopcheck_apple_private.authorization_vault WHERE owner_id=p_owner)
 THEN RETURN NULL; END IF;
 before_counts:=hoopcheck_deletion_private.notification_activity_census(p_owner);
 -- Retire exactly the sender-derived DM2 notices, never a conversation or
 -- message. Existing D5 erasure and recipient-notice logic remain separate.
 FOR source IN SELECT m.id,m.conversation_id,m.sender_id,c.participant_a_id,c.participant_b_id,n.target_id
 FROM hoop_dm_private.messages m JOIN public.notifications n ON n.id=m.id AND n.target_type='dm2_conversation'
 LEFT JOIN hoop_dm_private.conversations c ON c.id=m.conversation_id
 WHERE m.sender_id=p_owner ORDER BY m.id
 LOOP
  IF source.target_id IS DISTINCT FROM source.conversation_id OR source.participant_a_id IS NULL OR source.participant_b_id IS NULL
  OR source.sender_id NOT IN(source.participant_a_id,source.participant_b_id)
  THEN RAISE EXCEPTION 'Ambiguous DM2 derivative in notification retirement' USING ERRCODE='55000'; END IF;
  recipient:=CASE WHEN source.sender_id=source.participant_a_id THEN source.participant_b_id ELSE source.participant_a_id END;
  PERFORM hoop_dm_private.retire_dm2_source_notice(source.id,source.conversation_id,recipient);
 END LOOP;
 -- Both source delete triggers check exact derivative identity and fail closed
 -- on an ambiguous notice. Do not erase another user's underlying Feed post
 -- or comment. A claim expiry or erasure never erases its published comment.
 DELETE FROM hoopfeed_check_alert_private.source WHERE actor_id=p_owner OR recipient_id=p_owner;
 DELETE FROM hoopfeed_comment_alert_private.source WHERE actor_id=p_owner OR recipient_id=p_owner;
 DELETE FROM hoopfeed_check_alert_private.consent WHERE owner_id=p_owner;
 DELETE FROM hoopfeed_comment_alert_private.consent WHERE owner_id=p_owner;
 DELETE FROM hoopfeed_text_receipt_private.claim WHERE owner_id=p_owner;
 IF NOT hoopcheck_deletion_private.notification_activity_absent(p_owner)
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Notification activity retirement not verified'; END IF;
 -- Existing D5 worker must persist these aggregate counts in its reviewed
 -- receipt contract before advancing. No new retention store is created here.
 RETURN before_counts;
END $f$;

-- Private export projection for the existing owner-scoped worker snapshot.
-- The current V5/V9 paths already include notification_metadata and actual
-- authored comments/checks. Consent and temporary receipt status are additive;
-- no raw text/peer IDs, claim ID, session, text/provider hashes or tokens.
CREATE FUNCTION hoopcheck_export_private.notification_activity_owned(p_owner uuid)
RETURNS TABLE(section text,payload jsonb) LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT 'notification_activity_consent'::text,jsonb_build_object('category','check','enabled',true,'granted_at',c.granted_at)
 FROM hoopfeed_check_alert_private.consent c WHERE c.owner_id=p_owner
 UNION ALL SELECT 'notification_activity_consent'::text,jsonb_build_object('category',c.kind,'enabled',true,'granted_at',c.granted_at)
 FROM hoopfeed_comment_alert_private.consent c WHERE c.owner_id=p_owner
 UNION ALL SELECT 'comment_moderation_receipt_status'::text,jsonb_build_object('created_at',c.created_at,'expires_at',c.expires_at,'clean_at',c.clean_at,'consumed_at',c.consumed_at)
 FROM hoopfeed_text_receipt_private.claim c WHERE c.owner_id=p_owner
$f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.notification_activity_census(uuid),
 hoopcheck_deletion_private.notification_activity_absent(uuid),
 hoopcheck_deletion_private.retire_notification_activity(uuid,uuid,uuid,text),
 hoopcheck_export_private.notification_activity_owned(uuid) FROM PUBLIC,anon,authenticated,service_role;
ROLLBACK;
