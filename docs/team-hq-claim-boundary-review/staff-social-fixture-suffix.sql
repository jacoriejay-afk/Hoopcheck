ALTER TABLE phase19_hq_scope_fixture.team_fanfeed_posts ALTER COLUMN id DROP DEFAULT;
ALTER TABLE phase19_hq_scope_fixture.team_fanfeed_posts ALTER COLUMN id TYPE uuid USING gen_random_uuid();
ALTER TABLE phase19_hq_scope_fixture.team_fanfeed_posts ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE phase19_hq_scope_fixture.team_fanfeed_posts ADD COLUMN body text, ADD COLUMN image_url text, ADD COLUMN status text, ADD COLUMN created_at timestamptz DEFAULT now();
CREATE TABLE phase19_hq_scope_fixture.team_fan_group_members(team_id uuid,user_id uuid);
CREATE FUNCTION phase19_hq_scope_fixture.is_current_user_admin_or_moderator() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE OR REPLACE FUNCTION phase19_hq_scope_fixture.is_team_fan_group_member(p_team_id uuid, p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when p_user_id is distinct from auth.uid() then false else (
    exists(
      select 1 from phase19_hq_scope_fixture.team_fan_group_members m
      join phase19_hq_scope_fixture.profiles p on p.id=m.user_id and p.account_type='fan'
      where m.team_id=p_team_id and m.user_id=auth.uid()
    ) or exists(select 1 from phase19_hq_scope_fixture.team_fan_group_moderators m where m.team_id=p_team_id and m.user_id=auth.uid())
    or (
      exists(select 1 from phase19_hq_scope_fixture.team_fan_group_moderators m where m.team_id=p_team_id and m.moderator_type='platform')
      and phase19_hq_scope_fixture.is_current_user_admin_or_moderator()
    )
  ) end;
$function$
;
CREATE OR REPLACE FUNCTION phase19_hq_scope_fixture.is_team_fan_group_moderator(p_team_id uuid, p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when p_user_id is distinct from auth.uid() then false else (
    exists(select 1 from phase19_hq_scope_fixture.team_fan_group_moderators m where m.team_id=p_team_id and m.user_id=auth.uid())
    or (exists(select 1 from phase19_hq_scope_fixture.team_fan_group_moderators m where m.team_id=p_team_id and m.moderator_type='platform')
        and phase19_hq_scope_fixture.is_current_user_admin_or_moderator())
  ) end;
$function$
;
GRANT SELECT,DELETE ON phase19_hq_scope_fixture.team_fanfeed_posts TO authenticated;
CREATE POLICY fixture_post_read ON phase19_hq_scope_fixture.team_fanfeed_posts FOR SELECT TO authenticated USING(author_id=auth.uid());
CREATE FUNCTION phase19_hq_scope_fixture.team_hq_delegated_clubs() RETURNS TABLE(club_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT DISTINCT t.id FROM phase19_hq_scope_fixture.teams t
 WHERE t.active IS TRUE AND (EXISTS(SELECT FROM phase19_hq_scope_fixture.profile_claim_requests c WHERE c.requester_id=auth.uid() AND c.entity_type='team' AND c.team_directory='men' AND c.entity_id=t.id AND c.status='approved') OR EXISTS(SELECT FROM phase19_hq_scope_fixture.team_hq_staff s WHERE s.club_id=t.id AND s.user_id=auth.uid() AND s.revoked_at IS NULL))
 AND phase19_hq_scope_fixture.team_hq_can_manage_men(t.id) ORDER BY t.id LIMIT 100
$fn$;
REVOKE ALL ON FUNCTION phase19_hq_scope_fixture.team_hq_delegated_clubs() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION phase19_hq_scope_fixture.team_hq_delegated_clubs() TO authenticated;
CREATE FUNCTION phase19_hq_scope_fixture.team_hq_publish_moderated_update(p_actor uuid,p_team uuid,p_body text,p_image text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE p phase19_hq_scope_fixture.team_fanfeed_posts%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR p_team IS NULL OR NOT EXISTS(SELECT FROM phase19_hq_scope_fixture.profiles u WHERE u.id=p_actor AND u.account_type IN ('coach','manager') AND u.is_adult IS TRUE AND u.moderation_status='normal') OR EXISTS(SELECT FROM phase19_hq_scope_fixture.account_deletion_requests d WHERE d.user_id=p_actor AND d.status IN ('pending','processing','failed','completed')) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('team-hq:'||p_team::text,0));
 IF NOT (phase19_hq_scope_fixture.team_hq_claim_owner(p_actor,p_team) OR EXISTS(SELECT FROM phase19_hq_scope_fixture.team_hq_staff s WHERE s.club_id=p_team AND s.user_id=p_actor AND s.revoked_at IS NULL AND phase19_hq_scope_fixture.team_hq_claim_owner(s.invited_by,p_team))) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_body IS NULL OR char_length(btrim(p_body)) NOT BETWEEN 1 AND 1000 OR (p_image IS NOT NULL AND p_image !~ ('^hoopfeed-private-images/team-posts/'||p_team::text||'/'||p_actor::text||'/[0-9a-f-]{36}[.](jpg|png|webp)$')) THEN RAISE EXCEPTION 'Invalid update' USING ERRCODE='22023'; END IF;
 INSERT INTO phase19_hq_scope_fixture.team_fanfeed_posts(team_id,author_id,body,image_url,status) VALUES(p_team,p_actor,btrim(p_body),p_image,'published') RETURNING * INTO p;
 RETURN jsonb_build_object('id',p.id,'team_id',p.team_id,'body',p.body,'image_url',p.image_url,'created_at',p.created_at,'status',p.status);
END $fn$;
REVOKE ALL ON FUNCTION phase19_hq_scope_fixture.team_hq_publish_moderated_update(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION phase19_hq_scope_fixture.team_hq_publish_moderated_update(uuid,uuid,text,text) TO service_role;
CREATE OR REPLACE FUNCTION phase19_hq_scope_fixture.is_team_fan_group_member(p_team_id uuid, p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when p_user_id is distinct from auth.uid() then false else (
    phase19_hq_scope_fixture.team_hq_can_manage_men(p_team_id) OR 
    exists(
      select 1 from phase19_hq_scope_fixture.team_fan_group_members m
      join phase19_hq_scope_fixture.profiles p on p.id=m.user_id and p.account_type='fan'
      where m.team_id=p_team_id and m.user_id=auth.uid()
    ) or exists(select 1 from phase19_hq_scope_fixture.team_fan_group_moderators m where m.team_id=p_team_id and m.user_id=auth.uid())
    or (
      exists(select 1 from phase19_hq_scope_fixture.team_fan_group_moderators m where m.team_id=p_team_id and m.moderator_type='platform')
      and phase19_hq_scope_fixture.is_current_user_admin_or_moderator()
    )
  ) end;
$function$
;
CREATE OR REPLACE FUNCTION phase19_hq_scope_fixture.is_team_fan_group_moderator(p_team_id uuid, p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when p_user_id is distinct from auth.uid() then false else (
    phase19_hq_scope_fixture.team_hq_can_manage_men(p_team_id) OR 
    exists(select 1 from phase19_hq_scope_fixture.team_fan_group_moderators m where m.team_id=p_team_id and m.user_id=auth.uid())
    or (exists(select 1 from phase19_hq_scope_fixture.team_fan_group_moderators m where m.team_id=p_team_id and m.moderator_type='platform')
        and phase19_hq_scope_fixture.is_current_user_admin_or_moderator())
  ) end;
$function$
;
ALTER POLICY "approved team claimants delete own official updates" ON phase19_hq_scope_fixture.team_fanfeed_posts USING(author_id=auth.uid() AND phase19_hq_scope_fixture.team_hq_can_manage_men(team_id));
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true),set_config('request.jwt.claims','{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
DO $test$ BEGIN
 IF NOT phase19_hq_scope_fixture.is_team_fan_group_moderator('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') OR NOT phase19_hq_scope_fixture.is_team_fan_group_member('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') OR phase19_hq_scope_fixture.is_team_fan_group_moderator('99999999-9999-4999-8999-999999999999','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') OR phase19_hq_scope_fixture.is_team_fan_group_member('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') THEN RAISE EXCEPTION 'Group delegation scope failed'; END IF;
 IF (SELECT count(*) FROM phase19_hq_scope_fixture.team_hq_delegated_clubs())<>1 THEN RAISE EXCEPTION 'Delegated list failed'; END IF;
 BEGIN PERFORM phase19_hq_scope_fixture.team_hq_publish_moderated_update('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111','unmoderated',NULL); RAISE EXCEPTION 'Client bypassed moderation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$; RESET ROLE;
SET LOCAL ROLE service_role;
SELECT phase19_hq_scope_fixture.team_hq_publish_moderated_update('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111','moderated fixture',NULL);
DO $test$ BEGIN BEGIN PERFORM phase19_hq_scope_fixture.team_hq_publish_moderated_update('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','99999999-9999-4999-8999-999999999999','wrong club',NULL); RAISE EXCEPTION 'Wrong club published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $test$; RESET ROLE;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true),set_config('request.jwt.claims','{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","session_id":"fixture","aal":"aal2"}',true); DELETE FROM phase19_hq_scope_fixture.team_fanfeed_posts WHERE author_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'; RESET ROLE;
DO $test$ BEGIN IF EXISTS(SELECT FROM phase19_hq_scope_fixture.team_fanfeed_posts) THEN RAISE EXCEPTION 'Own post deletion failed'; END IF; END $test$;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','cccccccc-cccc-4ccc-8ccc-cccccccccccc',true),set_config('request.jwt.claims','{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
DO $test$ BEGIN IF phase19_hq_scope_fixture.is_team_fan_group_moderator('11111111-1111-4111-8111-111111111111','cccccccc-cccc-4ccc-8ccc-cccccccccccc') OR phase19_hq_scope_fixture.is_team_fan_group_member('11111111-1111-4111-8111-111111111111','cccccccc-cccc-4ccc-8ccc-cccccccccccc') OR EXISTS(SELECT FROM phase19_hq_scope_fixture.team_hq_delegated_clubs()) THEN RAISE EXCEPTION 'Unrelated access granted'; END IF; END $test$; RESET ROLE;
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated","session_id":"fixture","aal":"aal2"}',true); SELECT phase19_hq_scope_fixture.team_hq_staff_execute('{"action":"revoke","directory":"men","clubId":"11111111-1111-4111-8111-111111111111","userId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"}'); RESET ROLE;
DELETE FROM phase19_hq_scope_fixture.team_fan_group_moderators WHERE team_id='11111111-1111-4111-8111-111111111111' AND user_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' AND moderator_type='platform';
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true),set_config('request.jwt.claims','{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated","session_id":"fixture","aal":"aal2"}',true);
DO $test$ BEGIN IF phase19_hq_scope_fixture.is_team_fan_group_moderator('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') OR phase19_hq_scope_fixture.is_team_fan_group_member('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') OR EXISTS(SELECT FROM phase19_hq_scope_fixture.team_hq_delegated_clubs()) THEN RAISE EXCEPTION 'Revoked group access'; END IF; END $test$; RESET ROLE;
SET LOCAL ROLE service_role; DO $test$ BEGIN BEGIN PERFORM phase19_hq_scope_fixture.team_hq_publish_moderated_update('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111','revoked',NULL); RAISE EXCEPTION 'Revoked publish allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $test$; RESET ROLE;
SELECT 'staff group scope, identity fence, delegated listing, moderated writer isolation, own deletion and revocation passed' AS result; ROLLBACK;