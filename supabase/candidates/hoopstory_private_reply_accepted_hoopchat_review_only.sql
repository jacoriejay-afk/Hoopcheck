-- REVIEW ONLY: do not apply or grant in production. Actual-schema acceptance required.
-- A Story reply is ordinary private HoopChat text. No Story reference, quote, attachment, URL,
-- publication row, or public notification is created. The exact existing accepted pair is required.
BEGIN;
CREATE FUNCTION public.reply_to_story_via_accepted_hoopchat(
  p_story_id uuid, p_request_id uuid, p_message_id uuid, p_body text
)
RETURNS uuid
LANGUAGE sql VOLATILE SECURITY INVOKER
SET search_path TO ''
AS $reply$
  WITH eligible AS MATERIALIZED (
    SELECT r.id AS request_id, auth.uid() AS sender_id, btrim(p_body) AS body
    FROM public.feed_posts s
    JOIN public.player_contact_requests r ON r.id=p_request_id AND r.status='accepted'
    WHERE p_message_id IS NOT NULL AND p_body IS NOT NULL
      AND char_length(p_body) BETWEEN 1 AND 2000 AND p_body ~ '[^[:space:]]'
      AND auth.uid() IS NOT NULL
      AND public.confirm_active_account_session() IS TRUE
      AND hoopcheck_security.mfa_satisfied() IS TRUE
      AND public.can_use_unified_hoopfeed() IS TRUE
      AND s.id=p_story_id AND s.status='approved' AND s.post_kind='story'
      AND s.shared_post_id IS NULL AND s.expires_at > clock_timestamp()
      AND s.expires_at-s.created_at=interval '24 hours'
      AND s.author_id <> auth.uid()
      AND ((s.author_id=r.player_id AND auth.uid()=r.requester_id)
        OR (s.author_id=r.requester_id AND auth.uid()=r.player_id))
      AND private.post16_account_interaction_allowed(s.author_id) IS TRUE
      AND NOT EXISTS(SELECT FROM public.feed_post_archives a WHERE a.user_id=auth.uid() AND a.post_id=s.id)
  ),
  inserted AS (
    INSERT INTO public.player_contact_messages AS m (id,request_id,sender_id,body,moderation_status)
    SELECT p_message_id,e.request_id,e.sender_id,e.body,'approved' FROM eligible e
    ON CONFLICT(id) DO NOTHING RETURNING m.id
  )
  SELECT i.id FROM inserted i
  UNION ALL
  SELECT m.id FROM eligible e
    JOIN public.player_contact_messages m ON m.id=p_message_id AND m.request_id=e.request_id
      AND m.sender_id=e.sender_id AND m.body=e.body AND m.moderation_status='approved'
      AND m.attachment_path IS NULL
    WHERE NOT EXISTS(SELECT FROM inserted)
$reply$;
REVOKE ALL ON FUNCTION public.reply_to_story_via_accepted_hoopchat(uuid,uuid,uuid,text)
  FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
