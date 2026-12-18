-- Review-only, disposable Fan Groups collaboration and scoped post tags.
-- Held RPC wrappers, no grants, triggers, moderation rights or client activation.
BEGIN;
DO $guard$ BEGIN
 IF current_user <> 'postgres' OR current_database() <> 'hoopcheck_fan_group_collab_fixture'
 OR inet_server_addr() IS NOT NULL
 OR to_regprocedure('private.fan_group_scoped_history_group(text,uuid,uuid)') IS NULL
 OR to_regclass('private.fan_group_scoped_removals') IS NULL
 THEN RAISE EXCEPTION 'Only isolated scoped Fan Groups collaboration rehearsal is permitted'; END IF;
END $guard$;

CREATE TABLE private.fan_group_collab_invites (
 group_id uuid NOT NULL REFERENCES private.fan_group_scoped_identity(id) ON DELETE CASCADE,
 post_id uuid NOT NULL REFERENCES private.fan_group_scoped_publications(submission_id) ON DELETE CASCADE,
 published_at timestamptz NOT NULL,
 author_id uuid NOT NULL,
 invitee_id uuid NOT NULL,
 invite_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
 expires_at timestamptz NOT NULL DEFAULT (clock_timestamp()+interval '7 days'),
 accepted_at timestamptz,
 ended_state text CHECK(ended_state IN ('declined','revoked')),
 PRIMARY KEY(group_id,post_id),
 FOREIGN KEY(group_id,author_id) REFERENCES private.fan_group_scoped_members(group_id,user_id) ON DELETE CASCADE,
 FOREIGN KEY(group_id,invitee_id) REFERENCES private.fan_group_scoped_members(group_id,user_id) ON DELETE CASCADE,
 CHECK(author_id<>invitee_id)
);
ALTER TABLE private.fan_group_collab_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_collab_invites FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.fan_group_collab_invites FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.fan_group_collab_member_visible(p_group uuid,p_viewer uuid,p_member uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT p_viewer IS NOT NULL AND EXISTS (
 SELECT FROM private.fan_group_scoped_members sm JOIN public.profiles p ON p.id=sm.user_id
 WHERE sm.group_id=p_group AND p.id=p_member AND p.account_type='fan'
 AND p.profile_visibility='public' AND p.moderation_status='normal'
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=p.id AND d.status IN ('pending','processing','failed','completed'))
 ) AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE
 (b.blocker_id=p_viewer AND b.blocked_id=p_member) OR (b.blocker_id=p_member AND b.blocked_id=p_viewer))
$f$;

-- Scope via the existing self-summary, which checks feature, valid session,
-- MFA, role, active directory team and exact group membership. Only genuinely
-- approved scoped publications qualify: legacy relists, removals and held
-- content cannot inherit collaboration metadata.
CREATE FUNCTION private.fan_group_collab_post(p_directory text,p_club uuid,p_group uuid,p_post uuid)
RETURNS TABLE(author_id uuid,body text,published_at timestamptz)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
BEGIN
 PERFORM private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 RETURN QUERY
 SELECT p.author_id,p.body,p.created_at FROM private.fan_group_scoped_read_posts p
 WHERE p.group_id=p_group AND p.id=p_post AND p.parent_source='scoped'
 AND NOT EXISTS(SELECT FROM private.fan_group_scoped_removals z
   WHERE z.group_id=p.group_id AND z.kind='post' AND z.target_id=p.id)
 AND private.fan_group_collab_member_visible(p_group,auth.uid(),p.author_id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
END $f$;

-- Authorized tags are display-only projections of bounded text handles on
-- this exact published post. Unmatched characters remain plain authored text.
-- No global search, notification, profile access link or member IDs returned.
CREATE FUNCTION private.fan_group_collab_annotations(p_directory text,p_club uuid,p_group uuid,p_post uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE p record; marks jsonb; partner text;
BEGIN
 SELECT * INTO STRICT p FROM private.fan_group_collab_post(p_directory,p_club,p_group,p_post);
 SELECT coalesce(jsonb_agg(q.username ORDER BY q.username),'[]'::jsonb) INTO marks FROM (
  SELECT DISTINCT a.username FROM regexp_matches(left(p.body,4000),'(^|[^[:alnum:]_.@])@([a-zA-Z0-9_]{3,30})(?![[:alnum:]_])','g') AS hit
  JOIN public.profiles a ON a.username=lower(hit[2])
  WHERE private.fan_group_collab_member_visible(p_group,auth.uid(),a.id)
   AND private.fan_group_collab_member_visible(p_group,p.author_id,a.id)
  ORDER BY a.username LIMIT 8
 ) q;
 SELECT a.username INTO partner FROM private.fan_group_collab_invites i JOIN public.profiles a ON a.id=i.invitee_id
 WHERE i.group_id=p_group AND i.post_id=p_post AND i.author_id=p.author_id AND i.published_at=p.published_at
 AND i.accepted_at IS NOT NULL AND i.ended_state IS NULL AND private.fan_group_collab_member_visible(p_group,auth.uid(),i.invitee_id)
 AND private.fan_group_collab_member_visible(p_group,i.author_id,i.invitee_id);
 RETURN jsonb_build_object('mentions',marks,'collaborator',partner);
END $f$;

CREATE FUNCTION private.fan_group_collab_consent(p_directory text,p_club uuid,p_group uuid,p_post uuid,p_action text,p_target uuid DEFAULT NULL,p_expected_invite uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE p record; a uuid:=auth.uid(); i private.fan_group_collab_invites%ROWTYPE;
BEGIN
 SELECT * INTO STRICT p FROM private.fan_group_collab_post(p_directory,p_club,p_group,p_post);
 IF p_action IS NULL OR p_action NOT IN ('invite','accept','decline','revoke','status') OR ((p_action='invite')<>(p_target IS NOT NULL))
 OR ((p_action IN ('accept','decline','revoke'))<>(p_expected_invite IS NOT NULL))
 THEN RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023'; END IF;
 IF p_action='invite' THEN
  IF a IS DISTINCT FROM p.author_id OR a=p_target OR NOT private.fan_group_collab_member_visible(p_group,a,p_target)
  THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO private.fan_group_collab_invites (group_id,post_id,published_at,author_id,invitee_id)
  VALUES (p_group,p_post,p.published_at,a,p_target)
  ON CONFLICT (group_id,post_id) DO UPDATE SET
   invite_id=gen_random_uuid(),invitee_id=EXCLUDED.invitee_id,expires_at=EXCLUDED.expires_at,accepted_at=NULL,ended_state=NULL
   WHERE (private.fan_group_collab_invites.ended_state IS NOT NULL OR (private.fan_group_collab_invites.accepted_at IS NULL AND private.fan_group_collab_invites.expires_at<=clock_timestamp()))
    AND private.fan_group_collab_invites.published_at=EXCLUDED.published_at
    AND private.fan_group_collab_invites.author_id=EXCLUDED.author_id;
 END IF;
 SELECT * INTO i FROM private.fan_group_collab_invites x WHERE x.group_id=p_group AND x.post_id=p_post
 AND x.author_id=p.author_id AND x.published_at=p.published_at AND a IN(x.author_id,x.invitee_id) FOR UPDATE;
 IF NOT FOUND OR (p_action IN ('accept','decline','revoke') AND i.invite_id IS DISTINCT FROM p_expected_invite)
 OR (p_action='invite' AND i.invitee_id IS DISTINCT FROM p_target)
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_action='decline' OR p_action='revoke' THEN
  IF (p_action='decline' AND (a IS DISTINCT FROM i.invitee_id OR i.accepted_at IS NOT NULL))
   OR (p_action='revoke' AND a IS DISTINCT FROM i.author_id AND (a IS DISTINCT FROM i.invitee_id OR i.accepted_at IS NULL))
   OR (i.ended_state IS NOT NULL AND i.ended_state IS DISTINCT FROM CASE WHEN p_action='decline' THEN 'declined' ELSE 'revoked' END)
  THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  UPDATE private.fan_group_collab_invites SET ended_state=CASE WHEN p_action='decline' THEN 'declined' ELSE 'revoked' END
  WHERE group_id=p_group AND post_id=p_post RETURNING ended_state INTO i.ended_state;
  RETURN jsonb_build_object('status',i.ended_state,'inviteId',i.invite_id);
 END IF;
 IF i.ended_state IS NOT NULL OR (i.accepted_at IS NULL AND i.expires_at<=clock_timestamp()) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF NOT private.fan_group_collab_member_visible(p_group,i.author_id,i.invitee_id)
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_action='accept' THEN
  IF a IS DISTINCT FROM i.invitee_id THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  UPDATE private.fan_group_collab_invites SET accepted_at=coalesce(accepted_at,clock_timestamp())
  WHERE group_id=p_group AND post_id=p_post RETURNING accepted_at INTO i.accepted_at;
 END IF;
 RETURN jsonb_build_object('status',CASE WHEN i.accepted_at IS NULL THEN 'pending' ELSE 'accepted' END,'inviteId',i.invite_id);
END $f$;
REVOKE ALL ON FUNCTION private.fan_group_collab_member_visible(uuid,uuid,uuid),
 private.fan_group_collab_post(text,uuid,uuid,uuid),
 private.fan_group_collab_annotations(text,uuid,uuid,uuid),
 private.fan_group_collab_consent(text,uuid,uuid,uuid,text,uuid,uuid)
 FROM PUBLIC,anon,authenticated,service_role;
-- Held RPC candidate. Exposes no invite nonce, IDs, or participant data.
-- The grant/least-privilege owner review is deliberately not installed here.
CREATE FUNCTION public.fan_group_scoped_credit_mutate(p_directory text,p_club uuid,p_group uuid,p_post uuid,p_action text,p_target uuid,p_expected_invite uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE receipt jsonb;
BEGIN
 IF p_action IS NULL OR p_action NOT IN ('invite','accept','decline','revoke')
 THEN RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023'; END IF;
 receipt:=private.fan_group_collab_consent(p_directory,p_club,p_group,p_post,p_action,p_target,p_expected_invite);
 RETURN jsonb_build_object('ok',true,'state',receipt->>'status');
END $f$;
REVOKE ALL ON FUNCTION public.fan_group_scoped_credit_mutate(text,uuid,uuid,uuid,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Recipient-only pending lookup for one already visible post.
CREATE FUNCTION public.fan_group_scoped_pending_credit(p_directory text,p_club uuid,p_group uuid,p_post uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE p record; pending jsonb; a uuid:=auth.uid();
BEGIN
 SELECT * INTO STRICT p FROM private.fan_group_collab_post(p_directory,p_club,p_group,p_post);
 SELECT jsonb_build_object('inviteToken',i.invite_id,'kind','collaboration','authorLabel',author.username,'expiresAt',i.expires_at)
 INTO pending FROM private.fan_group_collab_invites i JOIN public.profiles author ON author.id=i.author_id
 WHERE i.group_id=p_group AND i.post_id=p_post AND i.published_at=p.published_at
 AND i.author_id=p.author_id AND i.invitee_id=a AND i.accepted_at IS NULL AND i.ended_state IS NULL
 AND i.expires_at>clock_timestamp() AND author.username ~  '^[a-z0-9_]{3,30}$'
 AND private.fan_group_collab_member_visible(p_group,i.author_id,a);
 RETURN jsonb_build_object('ok',true,'invite',pending);
END $f$;
REVOKE ALL ON FUNCTION public.fan_group_scoped_pending_credit(text,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Held sender contract. It is not recipient discovery or a browser RPC.
-- No recipient or invitation information is exposed until the caller is the
-- existing approved post author and the exact current consent is revalidated.
CREATE FUNCTION private.fan_group_collab_sender_status(p_directory text,p_club uuid,p_group uuid,p_post uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE p record; a uuid:=auth.uid(); current_invitation jsonb;
BEGIN
 SELECT * INTO STRICT p FROM private.fan_group_collab_post(p_directory,p_club,p_group,p_post);
 IF a IS NULL OR a IS DISTINCT FROM p.author_id THEN
  RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501';
 END IF;
 SELECT jsonb_build_object(
  'state',CASE WHEN i.accepted_at IS NULL THEN 'pending' ELSE 'accepted' END,
  'inviteToken',i.invite_id)
 INTO current_invitation FROM private.fan_group_collab_invites i
 WHERE i.group_id=p_group AND i.post_id=p_post AND i.author_id=a
 AND i.published_at=p.published_at AND i.ended_state IS NULL
 AND (i.accepted_at IS NOT NULL OR i.expires_at>clock_timestamp())
 AND private.fan_group_collab_member_visible(p_group,a,i.invitee_id);
 RETURN jsonb_build_object('ok',true,'invitation',current_invitation);
END $f$;
REVOKE ALL ON FUNCTION private.fan_group_collab_sender_status(text,uuid,uuid,uuid)
 FROM PUBLIC,anon,authenticated,service_role;

COMMIT;
