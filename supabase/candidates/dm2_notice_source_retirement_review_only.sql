-- REVIEW ONLY. Exact source-notice retirement add-on for #1786 dark DM2 in-app notice candidate.
-- Do not install or enable. Run only after source candidate in a disposable transaction,
-- and reconcile exact D5/V5/V9 reviewed scope/consent before any promotion.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 -- Privileged retirement triggers are safe only while source writes and the
 -- existing D5/Export authorities remain owner-controlled. Body hashes alone
 -- do not detect changed function ownership, EXECUTE grants, or table ACLs.
 IF EXISTS (
   SELECT FROM (VALUES ('hoop_dm_private.messages'),('hoop_dm_private.conversations')) AS expected(relation)
   LEFT JOIN pg_catalog.pg_class c ON c.oid=pg_catalog.to_regclass(expected.relation)
   WHERE c.oid IS NULL OR c.relkind<>'r' OR c.relowner IS DISTINCT FROM pg_catalog.to_regrole('postgres')::oid
     OR EXISTS (
       SELECT FROM pg_catalog.aclexplode(coalesce(c.relacl,pg_catalog.acldefault('r',c.relowner))) a
       WHERE a.grantee<>c.relowner OR a.grantor<>c.relowner
     )
     OR EXISTS (
       SELECT FROM (VALUES ('anon'),('authenticated'),('service_role')) AS r(role_name)
       WHERE pg_catalog.has_table_privilege(r.role_name,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE')
          OR pg_catalog.has_any_column_privilege(r.role_name,c.oid,'INSERT,UPDATE')
     )
 ) OR EXISTS (
   SELECT FROM (VALUES
     ('hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid)',false,false),
     ('hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean)',true,true),
     ('hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)',true,true),
     ('hoopcheck_export_private.work_one()',true,true),
     ('hoopcheck_export_private.work_one_comment_v9()',true,false),
     ('hoop_dm_private.prepare_reviewed_erasure(uuid)',false,false)
   ) AS expected(signature,definer,service_execute)
   LEFT JOIN pg_catalog.pg_proc p ON p.oid=pg_catalog.to_regprocedure(expected.signature)
   WHERE p.oid IS NULL OR p.proowner IS DISTINCT FROM pg_catalog.to_regrole('postgres')::oid
     OR p.prosecdef IS DISTINCT FROM expected.definer
     OR pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
     OR pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE')
     OR pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE') IS DISTINCT FROM expected.service_execute
     OR EXISTS (
       SELECT FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
       WHERE a.grantor<>p.proowner OR a.privilege_type<>'EXECUTE' OR a.is_grantable
          OR (a.grantee<>p.proowner AND NOT (expected.service_execute AND a.grantee=pg_catalog.to_regrole('service_role')::oid))
     )
     OR (expected.service_execute AND NOT EXISTS (
       SELECT FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
       WHERE a.grantee=pg_catalog.to_regrole('service_role')::oid AND a.privilege_type='EXECUTE'
     ))
 ) THEN RAISE EXCEPTION 'DM2 notice retirement ACL parity requires review'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid)')) IS DISTINCT FROM '02f235f4ed732a718aa04e328bd79a83'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean)')) IS DISTINCT FROM '4997f6f30d83a9471ab9b931dfadb4c8'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)')) IS DISTINCT FROM '61b4b208c031433e936df39b131c3ab8'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one()')) IS DISTINCT FROM '253468c3fe889dc23b06f3e03936e3c6'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one_comment_v9()')) IS DISTINCT FROM '8bdec4de45461dfae6fcab5ec6f3455a'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.prepare_reviewed_erasure(uuid)')) IS DISTINCT FROM '22213846e9eec9c1f50b17601ef54d83'
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='hoop_dm_private.messages'::regclass
  AND conname='messages_conversation_id_fkey' AND convalidated AND pg_get_constraintdef(oid)='FOREIGN KEY (conversation_id) REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE')
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='hoop_dm_private.conversations'::regclass
  AND conname='conversations_participant_a_id_fkey' AND convalidated AND pg_get_constraintdef(oid)='FOREIGN KEY (participant_a_id) REFERENCES profiles(id) ON DELETE CASCADE')
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='hoop_dm_private.conversations'::regclass
  AND conname='conversations_participant_b_id_fkey' AND convalidated AND pg_get_constraintdef(oid)='FOREIGN KEY (participant_b_id) REFERENCES profiles(id) ON DELETE CASCADE')
 OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname='hoop_dm_notice_pair')
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='hoop_dm_private.messages'::regclass AND tgname='enqueue_dm2_notice' AND tgdeferrable AND tginitdeferred AND NOT tgisinternal)
 THEN RAISE EXCEPTION 'DM2 notice scope parity requires review'; END IF;
END $guard$;
-- This helper is NOT a public RPC. It operates only for exact existing committed
-- message/conversation/recipient identity supplied by private bound triggers.
CREATE FUNCTION hoop_dm_private.retire_dm2_source_notice(p_message uuid,p_conversation uuid,p_recipient uuid)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF p_message IS NULL OR p_conversation IS NULL OR p_recipient IS NULL THEN
  RAISE EXCEPTION 'Exact DM2 notice identity required' USING ERRCODE='55000'; END IF;
 -- A wrong recipient under the exact source identity is ambiguous. Refuse
 -- completion rather than erase unrelated customer notice data.
 IF EXISTS(SELECT FROM public.notifications n WHERE n.id=p_message
  AND n.target_id=p_conversation AND n.target_type='dm2_conversation'
  AND n.notification_type IN ('dm2_message','dm2_request')
  AND n.user_id IS DISTINCT FROM p_recipient) THEN
  RAISE EXCEPTION 'DM2 notice recipient mismatch' USING ERRCODE='55000'; END IF;
 DELETE FROM public.notifications n WHERE n.id=p_message
  AND n.target_id=p_conversation AND n.target_type='dm2_conversation'
  AND n.notification_type IN ('dm2_message','dm2_request') AND n.user_id=p_recipient;
 IF EXISTS(SELECT FROM public.notifications n WHERE n.id=p_message
  AND n.target_id=p_conversation AND n.target_type='dm2_conversation'
  AND n.notification_type IN ('dm2_message','dm2_request')) THEN
  RAISE EXCEPTION 'Exact DM2 notice not retired' USING ERRCODE='55000'; END IF;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.retire_dm2_source_notice(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Parent identity is still available before FK cascade. The D5 profile hook
-- already archives the survivor's own text and stops on legal hold; this trigger
-- never touches retained_cases, erasure_messages, media, account records or reports.
CREATE FUNCTION hoop_dm_private.retire_dm2_conversation_notices()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE m record; peer uuid;
BEGIN
 IF TG_RELID<>'hoop_dm_private.conversations'::regclass OR TG_OP<>'DELETE' THEN
  RAISE EXCEPTION 'Wrong DM2 notice trigger' USING ERRCODE='55000'; END IF;
 FOR m IN SELECT id,sender_id FROM hoop_dm_private.messages WHERE conversation_id=OLD.id
 LOOP
  IF m.sender_id NOT IN (OLD.participant_a_id,OLD.participant_b_id) THEN
   RAISE EXCEPTION 'DM2 source participant mismatch' USING ERRCODE='55000'; END IF;
  peer:=CASE WHEN m.sender_id=OLD.participant_a_id THEN OLD.participant_b_id ELSE OLD.participant_a_id END;
  PERFORM hoop_dm_private.retire_dm2_source_notice(m.id,OLD.id,peer);
 END LOOP;
 RETURN OLD;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.retire_dm2_conversation_notices() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER retire_dm2_conversation_notices BEFORE DELETE ON hoop_dm_private.conversations FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.retire_dm2_conversation_notices();
-- Standalone source deletion has a live parent. On cascade the parent trigger
-- already verified absence. Missing parent with an exact source notice is ambiguous;
-- fail closed rather than guessing a recipient from a stale row.
CREATE FUNCTION hoop_dm_private.retire_dm2_deleted_message_notice()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE c hoop_dm_private.conversations; peer uuid;
BEGIN
 IF TG_RELID<>'hoop_dm_private.messages'::regclass OR TG_OP<>'DELETE' THEN
  RAISE EXCEPTION 'Wrong DM2 notice trigger' USING ERRCODE='55000'; END IF;
 SELECT * INTO c FROM hoop_dm_private.conversations WHERE id=OLD.conversation_id;
 IF FOUND THEN
  IF OLD.sender_id NOT IN(c.participant_a_id,c.participant_b_id) THEN
   RAISE EXCEPTION 'DM2 source participant mismatch' USING ERRCODE='55000'; END IF;
  peer:=CASE WHEN OLD.sender_id=c.participant_a_id THEN c.participant_b_id ELSE c.participant_a_id END;
  PERFORM hoop_dm_private.retire_dm2_source_notice(OLD.id,OLD.conversation_id,peer);
 ELSIF EXISTS(SELECT FROM public.notifications n WHERE n.id=OLD.id
  AND n.target_id=OLD.conversation_id AND n.target_type='dm2_conversation'
  AND n.notification_type IN ('dm2_message','dm2_request')) THEN
  RAISE EXCEPTION 'DM2 source notice has no reviewed recipient' USING ERRCODE='55000';
 END IF;
 RETURN OLD;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.retire_dm2_deleted_message_notice() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER retire_dm2_deleted_message_notice BEFORE DELETE ON hoop_dm_private.messages FOR EACH ROW EXECUTE FUNCTION hoop_dm_private.retire_dm2_deleted_message_notice();
-- No live activation or account deletion. Source notices retire even if feature later
-- disabled. Existing owner notification erase/absence and V5/dark V9 metadata
-- projection already cover the recipient; no new owner table or exported peer/body.
ROLLBACK;
