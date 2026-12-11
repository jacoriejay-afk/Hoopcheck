-- Review-only, isolated rehearsal. Requires the scoped Team HQ foundation.
-- This is not a second live group system and adds no application grants.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $guard$ BEGIN
 IF current_user<>'postgres' OR inet_server_addr() IS NOT NULL
 OR current_database() NOT IN ('hoopcheck_scoped_staff_fixture','hoopcheck_phase19_acceptance')
 OR to_regprocedure('private.team_hq_scoped_lock_grant(text,uuid)') IS NULL
 OR to_regclass('private.fan_group_scoped_identity') IS NOT NULL
 THEN RAISE EXCEPTION 'Only the isolated group identity rehearsal is permitted'; END IF;
END $guard$;

-- Separate foreign keys preserve directory identity even for equal UUIDs.
-- A legacy backing ID is assigned only when provenance is unambiguous.
CREATE TABLE private.fan_group_scoped_identity (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 men_team_id uuid UNIQUE REFERENCES public.teams(id) ON DELETE CASCADE,
 women_team_id uuid UNIQUE REFERENCES public.womens_teams(id) ON DELETE CASCADE,
 legacy_team_id uuid UNIQUE REFERENCES public.team_fan_groups(team_id) ON DELETE RESTRICT,
 migration_state text NOT NULL CHECK(migration_state IN ('mapped','new','review_required')),
 CHECK ((men_team_id IS NULL)<>(women_team_id IS NULL)),
 CHECK ((migration_state='mapped')=(legacy_team_id IS NOT NULL))
);
CREATE TABLE private.fan_group_legacy_review (
 legacy_team_id uuid PRIMARY KEY REFERENCES public.team_fan_groups(team_id) ON DELETE RESTRICT,
 reason text NOT NULL CHECK(reason='ambiguous_or_noncanonical')
);
CREATE TABLE private.fan_group_scoped_members (
 group_id uuid NOT NULL REFERENCES private.fan_group_scoped_identity(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 joined_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(group_id,user_id)
);
CREATE INDEX fan_group_scoped_members_user_idx ON private.fan_group_scoped_members(user_id,group_id);
ALTER TABLE private.fan_group_scoped_identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_identity FORCE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_legacy_review ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_legacy_review FORCE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_members FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.fan_group_scoped_identity,private.fan_group_legacy_review,private.fan_group_scoped_members FROM PUBLIC,anon,authenticated,service_role;

-- Even a canonically male backing row does not prove the intent of legacy
-- joins via an ID-only women's route. Never auto-copy a colliding group's rows.
INSERT INTO private.fan_group_scoped_identity(men_team_id,legacy_team_id,migration_state)
SELECT t.id,CASE WHEN w.id IS NULL THEN g.team_id END,
 CASE WHEN w.id IS NOT NULL THEN 'review_required'
 WHEN g.team_id IS NOT NULL THEN 'mapped' ELSE 'new' END
FROM public.teams t LEFT JOIN public.womens_teams w ON w.id=t.id
LEFT JOIN public.team_fan_groups g ON g.team_id=t.id
WHERE t.basketball_type='mens' AND t.source IS DISTINCT FROM 'womens_teams_mirror';
INSERT INTO private.fan_group_scoped_identity(women_team_id,legacy_team_id,migration_state)
SELECT w.id,CASE WHEN t.basketball_type='womens' AND t.source='womens_teams_mirror' THEN g.team_id END,
 CASE WHEN t.id IS NOT NULL AND NOT (t.basketball_type IS NOT DISTINCT FROM 'womens' AND t.source IS NOT DISTINCT FROM 'womens_teams_mirror') THEN 'review_required'
 WHEN g.team_id IS NOT NULL AND t.basketball_type='womens' AND t.source='womens_teams_mirror' THEN 'mapped' ELSE 'new' END
FROM public.womens_teams w LEFT JOIN public.teams t ON t.id=w.id
LEFT JOIN public.team_fan_groups g ON g.team_id=t.id;
INSERT INTO private.fan_group_legacy_review(legacy_team_id,reason)
SELECT g.team_id,'ambiguous_or_noncanonical' FROM public.team_fan_groups g
WHERE NOT EXISTS(SELECT FROM private.fan_group_scoped_identity i WHERE i.legacy_team_id=g.team_id);

INSERT INTO private.fan_group_scoped_members(group_id,user_id,joined_at)
SELECT i.id,m.user_id,m.joined_at FROM private.fan_group_scoped_identity i
JOIN public.team_fan_group_members m ON m.team_id=i.legacy_team_id
WHERE i.migration_state='mapped';
DO $mapping$ BEGIN
 IF (SELECT count(*) FROM public.team_fan_groups) <>
 (SELECT count(*) FROM private.fan_group_scoped_identity WHERE migration_state='mapped')+
 (SELECT count(*) FROM private.fan_group_legacy_review)
 OR (SELECT count(*) FROM private.fan_group_scoped_members) <>
 (SELECT count(*) FROM public.team_fan_group_members m JOIN private.fan_group_scoped_identity i ON i.legacy_team_id=m.team_id)
 THEN RAISE EXCEPTION 'Legacy group/membership coverage mismatch'; END IF;
END $mapping$;

-- A co-moderator is an explicit, membership-bound appointment, not a
-- migrated legacy grant. The exact issuing claim is retained for revocation.
CREATE TABLE private.fan_group_scoped_co_moderators(
 group_id uuid NOT NULL,
 user_id uuid NOT NULL,
 appointed_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 claim_id uuid REFERENCES public.profile_claim_requests(id) ON DELETE CASCADE,
 appointed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(group_id,user_id),
 FOREIGN KEY(group_id,user_id) REFERENCES private.fan_group_scoped_members(group_id,user_id) ON DELETE CASCADE,
 CHECK(user_id<>appointed_by)
);
ALTER TABLE private.fan_group_scoped_co_moderators ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.fan_group_scoped_co_moderators FORCE ROW LEVEL SECURITY;
REVOKE ALL ON private.fan_group_scoped_co_moderators FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION private.fan_group_scoped_claim_departed() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
 BEGIN
 IF OLD.status='approved' AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.requester_id IS DISTINCT FROM OLD.requester_id OR NEW.entity_id IS DISTINCT FROM OLD.entity_id OR NEW.team_directory IS DISTINCT FROM OLD.team_directory OR NEW.entity_type IS DISTINCT FROM OLD.entity_type) THEN
 DELETE FROM private.fan_group_scoped_co_moderators WHERE claim_id=OLD.id;
 END IF;
 RETURN NULL;
 END $fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_claim_departed() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER fan_group_scoped_claim_departed AFTER UPDATE ON public.profile_claim_requests FOR EACH ROW EXECUTE FUNCTION private.fan_group_scoped_claim_departed();

-- Internal only. Session and identity checks are independent of any supplied
-- target ID. All mutations serialize on the exact directory's group row.
CREATE FUNCTION private.fan_group_scoped_membership(p_directory text,p_club uuid,p_action text,p_target uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); g uuid; state text; kind text; affected integer; issuing_claim uuid; is_admin boolean; appointment record;
BEGIN
 IF a IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT account_type INTO kind FROM public.profiles WHERE id=a AND moderation_status='normal' FOR SHARE;
 IF NOT FOUND OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=a AND status IN ('pending','processing','failed','completed'))
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_club IS NULL OR p_directory IS NULL OR p_directory NOT IN ('men','women')
 OR p_action IS NULL OR p_action NOT IN ('join','leave','remove_member','appoint_co_moderator','remove_co_moderator')
 OR (p_action IN ('join','leave') AND p_target IS NOT NULL)
 OR (p_action IN ('remove_member','appoint_co_moderator','remove_co_moderator') AND (p_target IS NULL OR p_target=a))
 THEN RAISE EXCEPTION 'Invalid membership operation' USING ERRCODE='22023'; END IF;
 IF p_directory='men' THEN
  PERFORM 1 FROM public.teams WHERE id=p_club AND active IS TRUE AND basketball_type='mens' AND source IS DISTINCT FROM 'womens_teams_mirror' FOR SHARE;
 ELSE
  PERFORM 1 FROM public.womens_teams WHERE id=p_club AND active IS TRUE FOR SHARE;
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT i.id,i.migration_state INTO g,state FROM private.fan_group_scoped_identity i
 WHERE (p_directory='men' AND i.men_team_id=p_club) OR (p_directory='women' AND i.women_team_id=p_club)
 FOR UPDATE;
 IF g IS NULL OR state='review_required' THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_action IN ('join','leave') THEN
  IF kind IS DISTINCT FROM 'fan' THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  IF p_action='join' THEN
   INSERT INTO private.fan_group_scoped_members(group_id,user_id) VALUES(g,a) ON CONFLICT DO NOTHING;
  ELSE
   DELETE FROM private.fan_group_scoped_members WHERE group_id=g AND user_id=a;
  END IF;
 ELSE
  -- Authority is either a current platform admin or an exact approved
  -- club owner. Staff grants and legacy moderator rows confer no authority.
  PERFORM 1 FROM public.admin_roles WHERE user_id=a AND role='admin' FOR SHARE;
  is_admin:=FOUND;
  IF NOT is_admin THEN
   issuing_claim:=private.team_hq_scoped_owner(p_directory,p_club,a);
   IF issuing_claim IS NOT NULL THEN
    PERFORM private.team_hq_scoped_lock_grant(p_directory,p_club);
    IF private.team_hq_scoped_owner(p_directory,p_club,a) IS DISTINCT FROM issuing_claim THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
   END IF;
  END IF;
  IF p_action IN ('appoint_co_moderator','remove_co_moderator') THEN
   IF NOT is_admin AND issuing_claim IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
   IF p_action='appoint_co_moderator' THEN
    PERFORM 1 FROM private.fan_group_scoped_members m JOIN public.profiles p ON p.id=m.user_id
    WHERE m.group_id=g AND m.user_id=p_target AND p.account_type='fan' AND p.moderation_status='normal'
    AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=p.id AND d.status IN ('pending','processing','failed','completed'))
    AND NOT EXISTS(SELECT FROM public.admin_roles r WHERE r.user_id=p.id AND r.role IN ('admin','moderator')) FOR SHARE OF m,p;
    IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
    INSERT INTO private.fan_group_scoped_co_moderators(group_id,user_id,appointed_by,claim_id)
    VALUES(g,p_target,a,issuing_claim) ON CONFLICT DO NOTHING;
    IF NOT EXISTS(SELECT FROM private.fan_group_scoped_co_moderators WHERE group_id=g AND user_id=p_target AND appointed_by=a AND claim_id IS NOT DISTINCT FROM issuing_claim)
    THEN RAISE EXCEPTION 'Existing appointment requires review' USING ERRCODE='42501'; END IF;
   ELSE
    DELETE FROM private.fan_group_scoped_co_moderators WHERE group_id=g AND user_id=p_target AND (is_admin OR claim_id=issuing_claim);
    IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
   END IF;
  ELSE
   -- A co-moderator may remove only ordinary members, never a peer or
   -- platform role. Revalidate the issuing claim/admin on every use.
   IF NOT is_admin AND issuing_claim IS NULL THEN
    IF kind IS DISTINCT FROM 'fan' THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
    SELECT cm.claim_id,cm.appointed_by INTO appointment FROM private.fan_group_scoped_co_moderators cm
    WHERE cm.group_id=g AND cm.user_id=a FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
    IF appointment.claim_id IS NULL THEN
     PERFORM 1 FROM public.admin_roles WHERE user_id=appointment.appointed_by AND role='admin' FOR SHARE;
     IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
    ELSE
     PERFORM 1 FROM public.profile_claim_requests WHERE id=appointment.claim_id FOR SHARE;
     IF private.team_hq_scoped_owner(p_directory,p_club,appointment.appointed_by) IS DISTINCT FROM appointment.claim_id THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
    END IF;
    IF EXISTS(SELECT FROM private.fan_group_scoped_co_moderators WHERE group_id=g AND user_id=p_target)
    OR EXISTS(SELECT FROM public.admin_roles WHERE user_id=p_target AND role IN ('admin','moderator'))
    THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
   END IF;
   DELETE FROM private.fan_group_scoped_members WHERE group_id=g AND user_id=p_target;
   GET DIAGNOSTICS affected=ROW_COUNT;
   IF affected<>1 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
 RETURN jsonb_build_object('groupId',g,'directory',p_directory,'clubId',p_club,'action',p_action,'userId',coalesce(p_target,a));
END $fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_membership(text,uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Versioned self-membership transport, closed until full cutover acceptance.
CREATE FUNCTION private.fan_group_scoped_self_summary(p_directory text,p_club uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); g uuid; kind text; member boolean;
BEGIN
 IF a IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT account_type INTO kind FROM public.profiles WHERE id=a AND moderation_status='normal';
 IF NOT FOUND OR kind IS DISTINCT FROM 'fan' OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=a AND status IN ('pending','processing','failed','completed'))
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_directory='men' THEN
  PERFORM 1 FROM public.teams WHERE id=p_club AND active IS TRUE AND basketball_type='mens' AND source IS DISTINCT FROM 'womens_teams_mirror';
 ELSIF p_directory='women' THEN
  PERFORM 1 FROM public.womens_teams WHERE id=p_club AND active IS TRUE;
 ELSE RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT id INTO g FROM private.fan_group_scoped_identity WHERE migration_state IN ('mapped','new')
 AND ((p_directory='men' AND men_team_id=p_club) OR (p_directory='women' AND women_team_id=p_club));
 IF g IS NULL THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT EXISTS(SELECT FROM private.fan_group_scoped_members WHERE group_id=g AND user_id=a) INTO member;
 RETURN jsonb_build_object('groupId',g,'directory',p_directory,'clubId',p_club,'userId',a,'member',member);
END $fn$;
CREATE FUNCTION private.fan_group_scoped_self_mutate(p_directory text,p_club uuid,p_group uuid,p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE summary jsonb; receipt jsonb;
BEGIN
 IF p_action IS NULL OR p_action NOT IN ('join','leave') OR p_group IS NULL THEN RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023'; END IF;
 -- Lock the explicit group before dispatch. No mutation on a stale or
 -- different group identity, even for an otherwise authorized fan.
 PERFORM 1 FROM private.fan_group_scoped_identity i WHERE i.id=p_group
 AND i.migration_state IN ('mapped','new') AND ((p_directory='men' AND i.men_team_id=p_club) OR (p_directory='women' AND i.women_team_id=p_club)) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 summary:=private.fan_group_scoped_self_summary(p_directory,p_club);
 IF (summary->>'groupId')::uuid IS DISTINCT FROM p_group THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 receipt:=private.fan_group_scoped_membership(p_directory,p_club,p_action,NULL);
 IF (receipt->>'groupId')::uuid IS DISTINCT FROM p_group THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 RETURN private.fan_group_scoped_self_summary(p_directory,p_club);
END $fn$;
CREATE FUNCTION public.fan_group_scoped_self_summary(p_directory text,p_club uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.fan_group_scoped_self_summary($1,$2)
$fn$;
CREATE FUNCTION public.fan_group_scoped_self_mutate(p_directory text,p_club uuid,p_group uuid,p_action text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $fn$
 SELECT private.fan_group_scoped_self_mutate($1,$2,$3,$4)
$fn$;
REVOKE ALL ON FUNCTION private.fan_group_scoped_self_summary(text,uuid),private.fan_group_scoped_self_mutate(text,uuid,uuid,text),public.fan_group_scoped_self_summary(text,uuid),public.fan_group_scoped_self_mutate(text,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;

ROLLBACK;
