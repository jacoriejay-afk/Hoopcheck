-- Review only; depends on detached HoopGroups Group Credits. No grants.
BEGIN;
CREATE FUNCTION hoopcheck_group_credits.first_party_actor()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT hoopcheck_group_access.active()
  AND coalesce(auth.jwt()->>'role'='authenticated',false)
  AND coalesce(auth.jwt()->>'sub'=auth.uid()::text,false)
  AND NOT coalesce(auth.jwt() ? 'client_id',true)
  AND coalesce(auth.jwt()->'is_anonymous','false'::jsonb)='false'::jsonb
$f$;
REVOKE ALL ON FUNCTION hoopcheck_group_credits.first_party_actor() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.invite_hoop_group_credit(p_space uuid,p_channel uuid,p_post uuid,p_target uuid,p_kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE stored_kind text;
BEGIN
 IF NOT hoopcheck_group_credits.first_party_actor() OR p_kind IS NULL OR p_kind NOT IN ('tag','collaboration') THEN RETURN NULL; END IF;
 stored_kind:=CASE WHEN p_kind='tag' THEN 'tag' ELSE 'credit' END;
 IF NOT hoopcheck_group_credits.apply(p_space,p_channel,p_post,p_target,'invite',stored_kind) THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_group_credits.credits c WHERE c.post_id=p_post AND c.author_id=auth.uid() AND c.partner_id=p_target
   AND c.kind=stored_kind AND c.state='pending' AND c.expires_at>clock_timestamp()) THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('ok',true,'state','pending');
END $f$;

-- Same group/channel and invite token, not a caller-provided recipient ID.
-- Serialize decisions using existing apply() post-first lock order. A declined
-- result can never downgrade an already-accepted credit via an invitation.
CREATE FUNCTION public.decide_hoop_group_credit(p_space uuid,p_channel uuid,p_invite uuid,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE invitation hoopcheck_group_credits.credits%ROWTYPE;
BEGIN
 IF NOT hoopcheck_group_credits.first_party_actor() OR p_action IS NULL OR p_action NOT IN ('accept','decline') THEN RETURN NULL; END IF;
 PERFORM FROM hoopcheck_group_credits.control WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM FROM public.hoop_group_posts p JOIN hoopcheck_group_credits.credits c ON c.post_id=p.id
 WHERE c.id=p_invite AND c.partner_id=auth.uid() AND p.channel_id=p_channel FOR UPDATE OF p;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO invitation FROM hoopcheck_group_credits.credits c WHERE c.id=p_invite AND c.partner_id=auth.uid()
 AND c.state='pending' AND c.expires_at>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF NOT hoopcheck_group_credits.respond(p_space,p_channel,p_invite,p_action) THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_group_credits.credits c WHERE c.id=p_invite AND c.partner_id=auth.uid()
  AND c.state=CASE WHEN p_action='accept' THEN 'accepted' ELSE 'closed' END) THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('ok',true,'state',CASE WHEN p_action='accept' THEN 'accepted' ELSE 'declined' END);
END $f$;
CREATE FUNCTION public.pending_hoop_group_credits(p_space uuid,p_channel uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(jsonb_agg(jsonb_build_object('inviteToken',c.id,'authorLabel',left(btrim(pr.display_name),80),
  'kind',CASE WHEN c.kind='tag' THEN 'tag' ELSE 'collaboration' END,'expiresAt',c.expires_at) ORDER BY c.expires_at,c.id),'[]'::jsonb)
 FROM jsonb_array_elements(hoopcheck_group_credits.pending(p_space,p_channel)) AS eligible(row)
 JOIN hoopcheck_group_credits.credits c ON c.id=(eligible.row->>'invite_token')::uuid
 JOIN public.profiles pr ON pr.id=c.author_id
 WHERE hoopcheck_group_credits.first_party_actor() AND c.partner_id=auth.uid()
  AND pr.profile_visibility='public' AND nullif(btrim(pr.display_name),'') IS NOT NULL
$f$;
REVOKE ALL ON FUNCTION public.pending_hoop_group_credits(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.invite_hoop_group_credit(uuid,uuid,uuid,uuid,text),public.decide_hoop_group_credit(uuid,uuid,uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
