-- Keep the existing owner-only member directory, but filter bilateral blocks
-- before search and pagination, including the legacy initial owner snapshot.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='12s';

DO $guard$
BEGIN
 IF (SELECT md5(prosrc) FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_group_access.member_page(uuid,uuid,text)')) IS DISTINCT FROM '7b166fe88321a0916b4d7708269f216f'
 OR (SELECT md5(prosrc) FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_group_access.snapshot(uuid)')) IS DISTINCT FROM 'b5f05ba1e8c8c1dceea2530b4ba3878f'
 OR (SELECT md5(prosrc) FROM pg_catalog.pg_proc WHERE oid=to_regprocedure('hoopcheck_group_access.bilateral_block(uuid,uuid)')) IS DISTINCT FROM '1b7117df69e6d95503e651b4081c39f4'
 THEN RAISE EXCEPTION 'Unexpected HoopGroups member directory baseline'; END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION hoopcheck_group_access.member_page(p_space uuid,p_after uuid,p_query text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE uid uuid:=auth.uid(); q text:=lower(btrim(coalesce(p_query,''))); result jsonb;
BEGIN
 IF NOT hoopcheck_group_access.active() OR NOT hoopcheck_group_access.enabled() OR NOT EXISTS(SELECT FROM public.hoop_group_spaces s WHERE s.id=p_space AND s.owner_id=uid)
 THEN RAISE EXCEPTION 'Group roster unavailable' USING ERRCODE='42501'; END IF;
 IF char_length(q)>80 THEN RAISE EXCEPTION 'Invalid roster search' USING ERRCODE='22023'; END IF;
 WITH roster AS (
 SELECT m.user_id,CASE WHEN p.profile_visibility='public' THEN coalesce(nullif(p.display_name,''),'HoopCheck member') ELSE 'HoopCheck member' END AS name,
 CASE WHEN m.user_id=uid THEN 'owner' WHEN mo.user_id IS NOT NULL THEN 'moderator' ELSE 'member' END AS role,
 coalesce((SELECT jsonb_agg(g.channel_id ORDER BY g.channel_id) FROM hoopcheck_group_access.channel_grants g WHERE g.space_id=p_space AND g.user_id=m.user_id),'[]'::jsonb) AS channels
 FROM public.hoop_group_members m LEFT JOIN public.profiles p ON p.id=m.user_id LEFT JOIN hoopcheck_group_access.moderators mo ON mo.space_id=m.space_id AND mo.user_id=m.user_id
 WHERE m.space_id=p_space AND NOT hoopcheck_group_access.bilateral_block(uid,m.user_id) AND (p_after IS NULL OR m.user_id>p_after)
 AND (q='' OR strpos(lower(CASE WHEN p.profile_visibility='public' THEN coalesce(nullif(p.display_name,''),'HoopCheck member') ELSE 'HoopCheck member' END),q)>0)
 ORDER BY m.user_id LIMIT 51
 ), numbered AS (SELECT *,row_number() OVER(ORDER BY user_id) AS pos FROM roster)
 SELECT jsonb_build_object('space_id',p_space,'rows',coalesce(jsonb_agg(to_jsonb(numbered)-'pos' ORDER BY pos) FILTER(WHERE pos<=50),'[]'::jsonb),'has_more',count(*)>50) INTO result FROM numbered;
 RETURN result;
END $f$;

CREATE OR REPLACE FUNCTION hoopcheck_group_access.snapshot(p_space uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE uid uuid:=auth.uid(); own boolean:=false; moderates boolean:=false; invitations jsonb; contacts jsonb:='[]'; members jsonb:='[]'; private_channels jsonb:='[]'; banned jsonb:='[]'; pending jsonb:='[]'; queue jsonb:='[]';
BEGIN
 IF NOT hoopcheck_group_access.active() OR NOT hoopcheck_group_access.enabled() THEN RAISE EXCEPTION 'Group access unavailable' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO invitations FROM (
 SELECT i.id,s.name AS group_name,i.expires_at FROM hoopcheck_group_access.invitations i JOIN public.hoop_group_spaces s ON s.id=i.space_id
 WHERE i.invitee_id=uid AND i.state='pending' AND i.expires_at>now() AND s.owner_id=i.inviter_id
 AND NOT hoopcheck_group_access.bilateral_block(uid,i.inviter_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_group_access.bans b WHERE b.space_id=s.id AND b.user_id=uid)
 ORDER BY i.created_at DESC,i.id LIMIT 100) x;
 IF p_space IS NOT NULL AND hoopcheck_group_access.see_space(p_space) THEN
  SELECT coalesce(owner_id=uid,false) INTO own FROM public.hoop_group_spaces WHERE id=p_space;
  moderates:=own OR EXISTS(SELECT FROM hoopcheck_group_access.moderators WHERE space_id=p_space AND user_id=uid);
  IF own THEN
   SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO members FROM (
    SELECT m.user_id,CASE WHEN p.profile_visibility='public' THEN coalesce(nullif(p.display_name,''),'HoopCheck member') ELSE 'HoopCheck member' END AS name,
    CASE WHEN m.user_id=uid THEN 'owner' WHEN mo.user_id IS NOT NULL THEN 'moderator' ELSE 'member' END AS role,
    coalesce((SELECT jsonb_agg(g.channel_id ORDER BY g.channel_id) FROM hoopcheck_group_access.channel_grants g WHERE g.space_id=p_space AND g.user_id=m.user_id),'[]') AS channels
    FROM public.hoop_group_members m LEFT JOIN public.profiles p ON p.id=m.user_id LEFT JOIN hoopcheck_group_access.moderators mo ON mo.space_id=m.space_id AND mo.user_id=m.user_id
    WHERE m.space_id=p_space AND NOT hoopcheck_group_access.bilateral_block(uid,m.user_id) ORDER BY (m.user_id=uid) DESC,m.joined_at,m.user_id LIMIT 100) x;
   SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO private_channels FROM (SELECT c.id,c.name FROM public.hoop_group_channels c WHERE c.space_id=p_space AND c.visibility='private' ORDER BY c.sort_index,c.id LIMIT 12) x;
   SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO contacts FROM (
    SELECT DISTINCT p.id,CASE WHEN p.profile_visibility='public' THEN coalesce(nullif(p.display_name,''),'HoopCheck contact') ELSE 'HoopCheck contact' END AS name
    FROM public.player_contact_requests r JOIN public.profiles p ON p.id=CASE WHEN r.requester_id=uid THEN r.player_id ELSE r.requester_id END
    WHERE r.status='accepted' AND uid IN(r.requester_id,r.player_id) AND hoopcheck_group_access.contact(p.id)
    AND NOT EXISTS(SELECT FROM public.hoop_group_members m WHERE m.space_id=p_space AND m.user_id=p.id)
    ORDER BY p.id LIMIT 100) x;
   SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO banned FROM (SELECT b.user_id,CASE WHEN p.profile_visibility='public' THEN coalesce(nullif(p.display_name,''),'HoopCheck member') ELSE 'HoopCheck member' END AS name FROM hoopcheck_group_access.bans b LEFT JOIN public.profiles p ON p.id=b.user_id WHERE b.space_id=p_space ORDER BY b.user_id LIMIT 100) x;
   SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO pending FROM (SELECT i.id,i.invitee_id,i.expires_at FROM hoopcheck_group_access.invitations i WHERE i.space_id=p_space AND i.state='pending' AND i.expires_at>now() ORDER BY i.created_at DESC LIMIT 100) x;
  END IF;
  IF moderates THEN
   SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO queue FROM (
    SELECT p.id,p.channel_id,p.body,p.created_at FROM public.hoop_group_posts p JOIN public.hoop_group_channels c ON c.id=p.channel_id
    WHERE c.space_id=p_space AND p.moderation_status='pending' AND hoopcheck_group_access.moderate_channel(c.id)
    AND NOT hoopcheck_group_access.bilateral_block(uid,p.author_id) ORDER BY p.created_at,p.id LIMIT 100) x;
  END IF;
 END IF;
 IF NOT hoopcheck_group_access.active() THEN RAISE EXCEPTION 'Group access unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('space_id',p_space,'is_owner',own,'can_moderate',moderates,'invitations',invitations,'members',members,'contacts',contacts,'private_channels',private_channels,'banned',banned,'pending_invites',pending,'queue',queue);
END $f$;

COMMIT;
