-- REVIEW ONLY, rollback. Separate DM2 OS-push connection, not an activation.
-- REQUIRES reviewed #1786 in-app notice + exact source retirement and D5/V9
-- privacy scope. Do not promote/execute until those dependencies are proven.
-- Reuses the existing generic provider payload and delivery/receipt leases.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 IF to_regclass('hoopcheck_push_private.dm2_config') IS NOT NULL
 OR to_regprocedure('hoopcheck_push_private.queue_dm2_notice()') IS NOT NULL
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_push_private.eligible(uuid,uuid,uuid)')) IS DISTINCT FROM 'fb50c86156ed2e12e7c6cec9adbe0801'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_push_private.queue_notice()')) IS DISTINCT FROM '1b7e7de2cf17b5b0ec2d17384def5d58'
 OR (SELECT md5(pg_get_functiondef(oid)) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_push_private.queue_group_notice()')) IS DISTINCT FROM 'e45164731a5255deed82bed4e6e9b8b8'
 -- Exact reviewed #1786 source/retirement dependencies, not merely names.
 OR EXISTS (SELECT FROM (VALUES
  ('hoop_dm_private.notice_eligible(uuid,uuid,uuid,text)','08861e3f5c820888ef572ab83c87d33a',false),
  ('public.hoop_dm_notice_visible(uuid,uuid,uuid,text)','f3c8ec842f1b6ace90cd20d8292af352',true),
  ('hoop_dm_private.guard_dm2_notice_update()','a911ca2b5b513a5cac3c0ccd3bc62274',false),
  ('hoop_dm_private.enqueue_dm2_notice()','f17aec9c7c15598c69324acd0739553c',false),
  ('hoop_dm_private.retire_dm2_source_notice(uuid,uuid,uuid)','98b73259f856e336436b89f0198480b3',false),
  ('hoop_dm_private.retire_dm2_conversation_notices()','86b1b4734946b366b1955bd49f2b7f4e',false),
  ('hoop_dm_private.retire_dm2_deleted_message_notice()','8b0668408369aa70d9b568b254c85500',false)
 ) x(fn,definition_hash,authenticated_execute) WHERE NOT EXISTS(
  SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(x.fn)
  AND md5(pg_get_functiondef(p.oid))=x.definition_hash
  AND p.proowner=(SELECT proowner FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_push_private.eligible(uuid,uuid,uuid)'))
  AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
  AND NOT has_function_privilege('service_role',p.oid,'EXECUTE')
  AND has_function_privilege('authenticated',p.oid,'EXECUTE')=x.authenticated_execute))
 OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.notifications'::regclass
  AND conname='hoop_dm_notice_pair' AND contype='c' AND convalidated
  AND md5(pg_get_constraintdef(oid))='8c099078fe34f9ac9488872e8b604f5a')
 OR NOT EXISTS(SELECT FROM pg_policy p WHERE p.polrelid='public.notifications'::regclass
  AND p.polname='hoop_dm_notice_recipient' AND NOT p.polpermissive AND p.polcmd='*'
  AND p.polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='authenticated')]
  AND pg_get_expr(p.polqual,p.polrelid)='((target_type <> ''dm2_conversation''::text) OR hoop_dm_notice_visible(user_id, target_id, id, notification_type))'
  AND pg_get_expr(p.polwithcheck,p.polrelid)=pg_get_expr(p.polqual,p.polrelid))
 OR EXISTS(SELECT FROM (VALUES
  ('hoop_dm_private.messages','enqueue_dm2_notice','hoop_dm_private.enqueue_dm2_notice()',5,true),
  ('public.notifications','guard_dm2_notice_update','hoop_dm_private.guard_dm2_notice_update()',19,false),
  ('hoop_dm_private.conversations','retire_dm2_conversation_notices','hoop_dm_private.retire_dm2_conversation_notices()',11,false),
  ('hoop_dm_private.messages','retire_dm2_deleted_message_notice','hoop_dm_private.retire_dm2_deleted_message_notice()',11,false)
 ) x(rel,trigger_name,fn,trigger_type,deferred) WHERE NOT EXISTS(
  SELECT FROM pg_trigger t WHERE t.tgrelid=to_regclass(x.rel)
  AND t.tgname=x.trigger_name AND t.tgfoid=to_regprocedure(x.fn)
  AND t.tgtype=x.trigger_type AND t.tgenabled='O' AND NOT t.tgisinternal
  AND t.tgdeferrable=x.deferred AND t.tginitdeferred=x.deferred
  AND t.tgnargs=0 AND t.tgqual IS NULL))
 -- A cascade on some other column of the same table cannot prove erasure.
 OR NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='hoopcheck_push_private.deliveries'::regclass
  AND c.confrelid='public.notifications'::regclass AND c.contype='f' AND c.confdeltype='c' AND c.convalidated
  AND c.conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid=c.conrelid AND attname='notice_id' AND NOT attisdropped)]
  AND c.confkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid=c.confrelid AND attname='id' AND NOT attisdropped)])
 OR NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='hoopcheck_push_private.provider_tickets'::regclass
  AND c.confrelid='hoopcheck_push_private.deliveries'::regclass AND c.contype='f' AND c.confdeltype='c' AND c.convalidated
  AND c.conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid=c.conrelid AND attname='notice_id' AND NOT attisdropped),
                     (SELECT attnum FROM pg_attribute WHERE attrelid=c.conrelid AND attname='device_id' AND NOT attisdropped)]
  AND c.confkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid=c.confrelid AND attname='notice_id' AND NOT attisdropped),
                      (SELECT attnum FROM pg_attribute WHERE attrelid=c.confrelid AND attname='device_id' AND NOT attisdropped)])
 THEN RAISE EXCEPTION 'Exact DM2 notice, push and retirement parity required'; END IF;
END $guard$;
CREATE TABLE hoopcheck_push_private.dm2_config(singleton boolean PRIMARY KEY CHECK(singleton),enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoopcheck_push_private.dm2_config VALUES(true,false);
ALTER TABLE hoopcheck_push_private.dm2_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_push_private.dm2_config FROM PUBLIC,anon,authenticated,service_role;
-- Preserve the exact installed legacy and private-group branches; append a third
-- branch gated by DM2 consent and the exact committed recipient/source predicate.
CREATE OR REPLACE FUNCTION hoopcheck_push_private.eligible(p_notice uuid, p_device uuid, p_revision uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT (EXISTS(SELECT FROM hoopcheck_push_private.config WHERE singleton AND enabled) AND EXISTS(
 SELECT FROM hoopcheck_push_private.devices d JOIN hoopcheck_push_private.preferences pref ON pref.owner_id=d.owner_id AND pref.chat_enabled
 JOIN public.notifications n ON n.user_id=d.owner_id
 JOIN public.player_contact_messages m ON m.id=n.id AND m.request_id=n.target_id
 JOIN public.player_contact_requests r ON r.id=m.request_id AND r.status='accepted'
 WHERE d.id=p_device AND d.revision=p_revision AND n.id=p_notice AND n.target_type='conversation' AND n.notification_type='chat_message' AND n.read_at IS NULL
 AND n.created_at>now()-interval '10 minutes' AND n.user_id IN (r.requester_id,r.player_id) AND m.sender_id IN (r.requester_id,r.player_id) AND m.sender_id<>n.user_id
 AND hoopcheck_push_private.session_valid(d.owner_id,d.session_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id IN (d.owner_id,m.sender_id))
 AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE (b.blocker_id=m.sender_id AND b.blocked_id=n.user_id) OR (b.blocker_id=n.user_id AND b.blocked_id=m.sender_id) )
 -- Exact #1740 legacy-chat mute predicate, while preserving installed private group branch.
 AND NOT EXISTS(SELECT FROM hoop_dm_private.participant_state ps JOIN hoop_dm_private.conversations c ON c.id=ps.conversation_id AND c.participant_a_id=least(r.requester_id,r.player_id) AND c.participant_b_id=greatest(r.requester_id,r.player_id) WHERE ps.member_id=n.user_id AND ps.muted))) OR (
 EXISTS(SELECT FROM hoopcheck_push_private.config WHERE singleton AND enabled)
 AND EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled)
 AND EXISTS(
   SELECT FROM hoopcheck_push_private.devices d
   JOIN hoopcheck_push_private.preferences p ON p.owner_id=d.owner_id AND p.chat_enabled
   JOIN public.notifications n ON n.user_id=d.owner_id
   WHERE d.id=p_device AND d.revision=p_revision AND n.id=p_notice AND n.target_id=n.id
    AND n.target_type='private_group_event' AND n.notification_type='private_group_message'
    AND n.read_at IS NULL AND n.created_at>now()-interval '10 minutes'
    AND hoopcheck_push_private.session_valid(d.owner_id,d.session_id)
    AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=d.owner_id)
    AND hoopcheck_private_group.notification_visible(d.owner_id,n.id,true)
 )) OR (
 EXISTS(SELECT FROM hoopcheck_push_private.config WHERE singleton AND enabled)
 AND EXISTS(SELECT FROM hoopcheck_push_private.dm2_config WHERE singleton AND enabled)
 AND EXISTS(
   SELECT FROM hoopcheck_push_private.devices d
   JOIN hoopcheck_push_private.preferences p ON p.owner_id=d.owner_id AND p.chat_enabled
   JOIN public.notifications n ON n.user_id=d.owner_id
   JOIN hoop_dm_private.messages m ON m.id=n.id AND m.conversation_id=n.target_id
   WHERE d.id=p_device AND d.revision=p_revision AND n.id=p_notice
    AND n.target_type='dm2_conversation' AND n.notification_type IN ('dm2_message','dm2_request')
    AND n.read_at IS NULL AND m.read_at IS NULL AND n.created_at>now()-interval '10 minutes'
    AND n.title=CASE n.notification_type WHEN 'dm2_message' THEN 'New HoopChat message' ELSE 'New message request' END
    AND n.body='Open HoopChat to view your activity.'
    AND hoopcheck_push_private.session_valid(d.owner_id,d.session_id)
    AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id IN (d.owner_id,m.sender_id))
    AND hoop_dm_private.notice_eligible(n.id,n.target_id,n.user_id,n.notification_type)
 ));
$function$;

CREATE FUNCTION hoopcheck_push_private.queue_dm2_notice()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF TG_RELID<>'public.notifications'::regclass OR TG_OP<>'INSERT'
 OR NEW.target_type<>'dm2_conversation' OR NEW.notification_type NOT IN ('dm2_message','dm2_request')
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.dm2_config WHERE singleton AND enabled)
 THEN RETURN NEW; END IF;
 INSERT INTO hoopcheck_push_private.deliveries(notice_id,device_id,device_revision)
 SELECT NEW.id,d.id,d.revision FROM hoopcheck_push_private.devices d
 WHERE d.owner_id=NEW.user_id AND hoopcheck_push_private.eligible(NEW.id,d.id,d.revision)
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_push_private.queue_dm2_notice() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER enqueue_dm2_push_notice AFTER INSERT ON public.notifications FOR EACH ROW
 WHEN (NEW.target_type='dm2_conversation' AND NEW.notification_type IN ('dm2_message','dm2_request'))
 EXECUTE FUNCTION hoopcheck_push_private.queue_dm2_notice();
-- No migration or enabling statement. Only a disposable fixture may turn on
-- this switch AND the DM2 source gate after prerequisites are installed.
ROLLBACK;
