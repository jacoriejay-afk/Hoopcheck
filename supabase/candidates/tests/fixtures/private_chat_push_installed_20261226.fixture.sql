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
 ));
$function$;

CREATE OR REPLACE FUNCTION hoopcheck_push_private.queue_group_notice()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 INSERT INTO hoopcheck_push_private.deliveries(notice_id,device_id,device_revision)
 SELECT NEW.id,d.id,d.revision FROM hoopcheck_push_private.devices d
 WHERE d.owner_id=NEW.user_id AND hoopcheck_push_private.eligible(NEW.id,d.id,d.revision)
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION hoopcheck_push_private.queue_notice()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NEW.target_type='conversation' AND NEW.notification_type='chat_message' THEN
  INSERT INTO hoopcheck_push_private.deliveries(notice_id,device_id,device_revision)
  SELECT NEW.id,d.id,d.revision FROM hoopcheck_push_private.devices d WHERE d.owner_id=NEW.user_id
  AND hoopcheck_push_private.eligible(NEW.id,d.id,d.revision) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $function$;
