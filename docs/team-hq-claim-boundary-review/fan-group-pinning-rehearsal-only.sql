-- Isolated pin rehearsal; no application grants or legacy writes.
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regclass('private.fan_group_scoped_removals') IS NULL
 THEN RAISE EXCEPTION 'Only isolated pin rehearsal permitted'; END IF;
END $guard$;
CREATE TABLE private.fan_group_scoped_pins(
 group_id uuid PRIMARY KEY REFERENCES private.fan_group_scoped_identity(id) ON DELETE CASCADE,
 target_id uuid NOT NULL,
 source_kind text NOT NULL CHECK(source_kind IN ('legacy','scoped')),
 legacy_id uuid GENERATED ALWAYS AS (CASE WHEN source_kind='legacy' THEN target_id END) STORED,
 scoped_id uuid GENERATED ALWAYS AS (CASE WHEN source_kind='scoped' THEN target_id END) STORED,
 scoped_kind text GENERATED ALWAYS AS (CASE WHEN source_kind='scoped' THEN 'post'::text END) STORED,
 pinned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 pinned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(legacy_id,group_id) REFERENCES private.fan_group_scoped_post_map(legacy_id,group_id) ON DELETE CASCADE,
 FOREIGN KEY(scoped_id,group_id,scoped_kind) REFERENCES private.fan_group_scoped_submissions(id,group_id,kind) ON DELETE CASCADE,
 FOREIGN KEY(scoped_id) REFERENCES private.fan_group_scoped_publications(submission_id) ON DELETE CASCADE
);
ALTER TABLE private.fan_group_scoped_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_pins FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.fan_group_scoped_pins FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.fan_group_scoped_clear_removed_pin() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF NEW.kind='post' THEN
  DELETE FROM private.fan_group_scoped_pins WHERE group_id=NEW.group_id AND target_id=NEW.target_id AND source_kind=NEW.source_kind;
 END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_clear_removed_pin() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER fan_group_clear_removed_pin AFTER INSERT ON private.fan_group_scoped_removals
FOR EACH ROW EXECUTE FUNCTION private.fan_group_scoped_clear_removed_pin();
CREATE FUNCTION private.fan_group_scoped_set_pin(p_directory text,p_club uuid,p_group uuid,p_post uuid,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid; src text; author_id uuid;
BEGIN
 IF p_post IS NULL OR p_action IS NULL OR p_action NOT IN ('pin','unpin') THEN RAISE EXCEPTION 'Invalid pin' USING ERRCODE='22023'; END IF;
 a:=private.fan_group_scoped_report_reviewer(p_directory,p_club,p_group);
 IF p_action='pin' THEN
  SELECT v.parent_source,v.author_id INTO src,author_id FROM private.fan_group_scoped_read_posts v WHERE v.group_id=p_group AND v.id=p_post;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM private.fan_group_scoped_comment_parent(p_group,p_post,author_id,false) x WHERE x.source_kind=src;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO private.fan_group_scoped_pins(group_id,target_id,source_kind,pinned_by)
  VALUES(p_group,p_post,src,a)
  ON CONFLICT(group_id) DO UPDATE SET target_id=EXCLUDED.target_id,source_kind=EXCLUDED.source_kind,pinned_by=EXCLUDED.pinned_by,pinned_at=clock_timestamp()
  WHERE private.fan_group_scoped_pins.target_id IS DISTINCT FROM EXCLUDED.target_id OR private.fan_group_scoped_pins.source_kind IS DISTINCT FROM EXCLUDED.source_kind;
 ELSE
  DELETE FROM private.fan_group_scoped_pins WHERE group_id=p_group AND target_id=p_post;
 END IF;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',p_group,'userId',a,'postId',p_post,'status',CASE WHEN p_action='pin' THEN 'pinned' ELSE 'unpinned' END);
END $fn$;
CREATE FUNCTION private.fan_group_scoped_get_pin(p_directory text,p_club uuid,p_group uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE g uuid; result jsonb;
BEGIN
 g:=private.fan_group_scoped_history_group(p_directory,p_club,p_group);
 SELECT jsonb_build_object('id',v.id,'authorId',v.author_id,'body',v.body,'createdAt',v.created_at) INTO result
 FROM private.fan_group_scoped_pins p
 JOIN private.fan_group_scoped_read_posts v ON v.group_id=p.group_id AND v.id=p.target_id AND v.parent_source=p.source_kind
 JOIN public.profiles a ON a.id=v.author_id AND a.account_type='fan' AND a.moderation_status='normal'
 WHERE p.group_id=g AND NOT EXISTS(SELECT FROM public.account_deletion_requests x WHERE x.user_id=a.id AND x.status IN ('pending','processing','failed','completed'))
 AND (a.id=auth.uid() OR private.hoopfeed_share_sender_unblocked(a.id) IS TRUE);
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',g,'userId',auth.uid(),'post',result);
END $fn$;
CREATE FUNCTION public.fan_group_scoped_set_pin(p_directory text,p_club uuid,p_group uuid,p_post uuid,p_action text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT private.fan_group_scoped_set_pin($1,$2,$3,$4,$5) $fn$;
CREATE FUNCTION public.fan_group_scoped_get_pin(p_directory text,p_club uuid,p_group uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$ SELECT private.fan_group_scoped_get_pin($1,$2,$3) $fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_set_pin(text,uuid,uuid,uuid,text),private.fan_group_scoped_get_pin(text,uuid,uuid),public.fan_group_scoped_set_pin(text,uuid,uuid,uuid,text),public.fan_group_scoped_get_pin(text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Owner/admin pin management preview. No application grants.
CREATE FUNCTION public.fan_group_scoped_pin_queue(p_directory text,p_club uuid,p_after_at timestamptz DEFAULT NULL,p_after_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE g uuid; a uuid; rows jsonb; current_id uuid; version timestamptz;
BEGIN
 IF (p_after_at IS NULL)<>(p_after_id IS NULL) OR (p_after_at IS NOT NULL AND NOT isfinite(p_after_at)) THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 SELECT id INTO g FROM private.fan_group_scoped_identity WHERE migration_state IN ('mapped','new') AND ((p_directory='men' AND men_team_id=p_club) OR (p_directory='women' AND women_team_id=p_club));
 IF g IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 a:=private.fan_group_scoped_report_reviewer(p_directory,p_club,g);
 SELECT z.pinned_at INTO version FROM private.fan_group_scoped_pins z WHERE z.group_id=g;
 SELECT v.id INTO current_id FROM private.fan_group_scoped_pins z JOIN private.fan_group_scoped_read_posts v ON v.group_id=z.group_id AND v.id=z.target_id AND v.parent_source=z.source_kind
 JOIN public.profiles u ON u.id=v.author_id AND u.account_type='fan' AND u.moderation_status='normal'
 WHERE z.group_id=g AND NOT EXISTS(SELECT FROM public.account_deletion_requests x WHERE x.user_id=u.id AND x.status IN ('pending','processing','failed','completed'))
 AND (u.id=a OR private.hoopfeed_share_sender_unblocked(u.id) IS TRUE);
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r."createdAt" DESC,r.id DESC),'[]'::jsonb) INTO rows FROM (
 SELECT v.id,v.author_id AS "authorId",v.body,v.created_at AS "createdAt" FROM private.fan_group_scoped_read_posts v
 JOIN public.profiles u ON u.id=v.author_id AND u.account_type='fan' AND u.moderation_status='normal'
 WHERE v.group_id=g AND NOT EXISTS(SELECT FROM public.account_deletion_requests x WHERE x.user_id=u.id AND x.status IN ('pending','processing','failed','completed'))
 AND (u.id=a OR private.hoopfeed_share_sender_unblocked(u.id) IS TRUE)
 AND (p_after_at IS NULL OR (v.created_at,v.id)<(p_after_at,p_after_id))
 ORDER BY v.created_at DESC,v.id DESC LIMIT 20
 ) r;
 RETURN jsonb_build_object('directory',p_directory,'clubId',p_club,'groupId',g,'userId',a,'posts',rows,'pinnedPostId',current_id,'pinVersion',version);
END $fn$;
CREATE FUNCTION public.fan_group_scoped_change_pin(p_directory text,p_club uuid,p_group uuid,p_post uuid,p_action text,p_expected_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid; current_pin private.fan_group_scoped_pins%ROWTYPE;
BEGIN
 a:=private.fan_group_scoped_report_reviewer(p_directory,p_club,p_group);
 SELECT * INTO current_pin FROM private.fan_group_scoped_pins WHERE group_id=p_group FOR UPDATE;
 IF current_pin.pinned_at IS DISTINCT FROM p_expected_at THEN RAISE EXCEPTION 'Pin changed; reload' USING ERRCODE='40001'; END IF;
 IF p_action='unpin' AND current_pin.target_id IS DISTINCT FROM p_post THEN RAISE EXCEPTION 'Pin changed; reload' USING ERRCODE='40001'; END IF;
 IF p_action='pin' THEN
  PERFORM 1 FROM private.fan_group_scoped_read_posts v JOIN public.profiles u ON u.id=v.author_id AND u.account_type='fan' AND u.moderation_status='normal'
  WHERE v.group_id=p_group AND v.id=p_post AND NOT EXISTS(SELECT FROM public.account_deletion_requests x WHERE x.user_id=u.id AND x.status IN ('pending','processing','failed','completed'))
  AND (u.id=a OR private.hoopfeed_share_sender_unblocked(u.id) IS TRUE);
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN private.fan_group_scoped_set_pin(p_directory,p_club,p_group,p_post,p_action);
END $fn$;
REVOKE ALL ON FUNCTION public.fan_group_scoped_pin_queue(text,uuid,timestamptz,uuid),public.fan_group_scoped_change_pin(text,uuid,uuid,uuid,text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
