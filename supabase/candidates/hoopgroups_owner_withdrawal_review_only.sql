-- Reviewed candidate only. Requires the deployed private channel authorization foundation.
BEGIN;
CREATE FUNCTION public.withdraw_own_hoop_group_post(p_space uuid,p_channel uuid,p_post uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); withdrawn uuid;
BEGIN
 IF actor IS NULL OR public.confirm_active_account_session() IS DISTINCT FROM true
    OR hoopcheck_group_access.post_visible(p_channel,actor) IS DISTINCT FROM true THEN
   RETURN NULL;
 END IF;
 -- One exact owned row can move to the existing terminal state. Do not cascade
 -- replies, reports or staff audit records, or impersonate a moderator decision.
 UPDATE public.hoop_group_posts AS p
 SET moderation_status='removed'
 FROM public.hoop_group_channels AS c
 WHERE p.id=p_post AND p.channel_id=p_channel AND c.id=p.channel_id AND c.space_id=p_space
 AND p.author_id=actor AND p.moderation_status IN ('pending','approved')
 RETURNING p.id INTO withdrawn;
 RETURN withdrawn;
END;
$$;
REVOKE ALL ON FUNCTION public.withdraw_own_hoop_group_post(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.withdraw_own_hoop_group_post(uuid,uuid,uuid) TO authenticated;
COMMIT;
