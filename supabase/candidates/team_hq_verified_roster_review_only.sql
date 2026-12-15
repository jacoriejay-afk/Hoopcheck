-- REVIEW ONLY: current-schema disposable restore. Do not replay historical
-- club_roster_entries migration. Canonical verified affiliations are the only
-- source; no club-authored identities, public roster, or raw evidence access.
DO $guard$ BEGIN
 IF to_regnamespace('hoopcheck_club_roster_private') IS NOT NULL
 OR to_regclass('public.player_team_affiliations') IS NULL
 OR to_regclass('public.profile_claim_requests') IS NULL
 OR NOT EXISTS(SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='profile_claim_requests' AND column_name='team_directory')
 OR to_regclass('public.admin_roles') IS NULL
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 THEN RAISE EXCEPTION 'Verified roster baseline drift'; END IF;
END $guard$;
CREATE SCHEMA hoopcheck_club_roster_private;
REVOKE ALL ON SCHEMA hoopcheck_club_roster_private FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA hoopcheck_club_roster_private TO authenticated;
CREATE TABLE hoopcheck_club_roster_private.config(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoopcheck_club_roster_private.config DEFAULT VALUES;
CREATE TABLE hoopcheck_club_roster_private.consent(
 affiliation_id uuid PRIMARY KEY REFERENCES public.player_team_affiliations(id) ON DELETE CASCADE,
 owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
 consented_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE hoopcheck_club_roster_private.disputes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 affiliation_id uuid NOT NULL REFERENCES public.player_team_affiliations(id) ON DELETE CASCADE,
 owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
 reason text NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 10 AND 1000),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','upheld','rejected')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reviewed_at timestamptz,
 reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 CHECK((status='pending')=(reviewed_at IS NULL))
);
CREATE UNIQUE INDEX roster_disputes_pending_once ON hoopcheck_club_roster_private.disputes(affiliation_id) WHERE status='pending';
ALTER TABLE hoopcheck_club_roster_private.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_club_roster_private.config FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_club_roster_private.consent ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_club_roster_private.consent FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_club_roster_private.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_club_roster_private.disputes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_club_roster_private FROM PUBLIC,anon,authenticated,service_role;

-- A deliberately narrow private definer is necessary to project a consented
-- roster across owners without granting access to raw private affiliations.
-- Every operation binds the actual caller, session, MFA and account state.
-- No dynamic SQL, caller-supplied owner, raw evidence URL or manager write.
CREATE FUNCTION hoopcheck_club_roster_private.execute(p_action text,p_id uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE caller uuid:=auth.uid(); actor_role text; v_affiliation public.player_team_affiliations%ROWTYPE;
DECLARE d hoopcheck_club_roster_private.disputes%ROWTYPE; result jsonb; new_id uuid;
BEGIN
 IF caller IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR auth.jwt() ? 'client_id'
 OR public.confirm_active_account_session() IS DISTINCT FROM true
 OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Roster access denied' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller::text,17001));
 SELECT account_type INTO actor_role FROM public.profiles
 WHERE id=caller AND is_adult IS TRUE AND moderation_status='normal';
 IF NOT FOUND OR actor_role IS NULL OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=caller AND status IN ('pending','processing','failed','completed'))
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=caller)
 THEN RAISE EXCEPTION 'Roster access denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM hoopcheck_club_roster_private.config WHERE singleton AND enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Roster feature held' USING ERRCODE='42501'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('mine','share','unshare','dispute','club','queue','uphold','reject')
 OR ((p_action IN ('mine','queue')) IS DISTINCT FROM (p_id IS NULL))
 OR ((p_action='dispute') IS DISTINCT FROM (p_reason IS NOT NULL))
 OR (p_reason IS NOT NULL AND char_length(btrim(p_reason)) NOT BETWEEN 10 AND 1000)
 THEN RAISE EXCEPTION 'Invalid roster operation' USING ERRCODE='22023'; END IF;
 IF p_action IN ('mine','share','unshare','dispute') AND actor_role<>'player'
 OR p_action='club' AND actor_role NOT IN ('coach','manager','club_admin')
 OR p_action IN ('queue','uphold','reject') AND NOT EXISTS(SELECT FROM public.admin_roles WHERE user_id=caller AND lower(btrim(role))='admin')
 THEN RAISE EXCEPTION 'Roster access denied' USING ERRCODE='42501'; END IF;

 IF p_action='mine' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (
   SELECT a.id AS affiliation_id,a.team_id,t.name AS team_name,a.relationship,a.verified,
     EXISTS(SELECT FROM hoopcheck_club_roster_private.consent c WHERE c.affiliation_id=a.id AND c.owner_id=caller AND c.team_id=a.team_id) AS shared,
     coalesce((SELECT x.status FROM hoopcheck_club_roster_private.disputes x WHERE x.affiliation_id=a.id AND x.owner_id=caller ORDER BY x.created_at DESC,x.id DESC LIMIT 1),'none') AS dispute_status
   FROM public.player_team_affiliations a JOIN public.teams t ON t.id=a.team_id
   WHERE a.user_id=caller AND (a.verified IS TRUE OR EXISTS(SELECT FROM hoopcheck_club_roster_private.disputes x WHERE x.affiliation_id=a.id AND x.owner_id=caller))
   ORDER BY a.id LIMIT 201) q;
  IF jsonb_array_length(result)>200 THEN RAISE EXCEPTION 'Roster result exceeds bound'; END IF;
  RETURN result;
 END IF;
 IF p_action='club' THEN
  IF NOT EXISTS(SELECT FROM public.profile_claim_requests WHERE requester_id=caller AND entity_type='team' AND team_directory='men' AND entity_id=p_id AND status='approved')
  OR NOT EXISTS(SELECT FROM public.teams WHERE id=p_id AND active IS TRUE)
  THEN RAISE EXCEPTION 'Roster access denied' USING ERRCODE='42501'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (
   SELECT a.id AS affiliation_id,p.display_name AS player_name
   FROM public.player_team_affiliations a JOIN public.profiles p ON p.id=a.user_id
   JOIN hoopcheck_club_roster_private.consent c ON c.affiliation_id=a.id AND c.owner_id=a.user_id AND c.team_id=a.team_id
   WHERE a.team_id=p_id AND a.verified IS TRUE AND a.relationship='current'
   AND (a.start_date IS NULL OR a.start_date<=current_date) AND (a.end_date IS NULL OR a.end_date>=current_date)
   AND p.account_type='player' AND p.player_verified IS TRUE AND p.is_adult IS TRUE AND p.moderation_status='normal'
   AND char_length(btrim(p.display_name)) BETWEEN 1 AND 120
   AND NOT EXISTS(SELECT FROM public.account_deletion_requests x WHERE x.user_id=a.user_id AND x.status IN ('pending','processing','failed','completed'))
   AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts x WHERE x.owner_id=a.user_id)
   AND NOT EXISTS(SELECT FROM public.user_blocks x WHERE (x.blocker_id=caller AND x.blocked_id=a.user_id) OR (x.blocker_id=a.user_id AND x.blocked_id=caller))
   AND NOT EXISTS(SELECT FROM hoopcheck_club_roster_private.disputes x WHERE x.affiliation_id=a.id AND x.status='pending')
   ORDER BY a.id LIMIT 201) q;
  IF jsonb_array_length(result)>200 THEN RAISE EXCEPTION 'Roster result exceeds bound'; END IF;
  RETURN result;
 END IF;
 IF p_action='queue' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (
   SELECT x.id AS dispute_id,x.affiliation_id,x.owner_id,t.name AS team_name,x.reason
   FROM hoopcheck_club_roster_private.disputes x JOIN public.teams t ON t.id=x.team_id
   WHERE x.status='pending' AND x.owner_id<>caller
   AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=x.owner_id)
   AND NOT EXISTS(SELECT FROM public.account_deletion_requests z WHERE z.user_id=x.owner_id AND z.status IN ('pending','processing','failed','completed'))
   ORDER BY x.created_at,x.id LIMIT 101) q;
  IF jsonb_array_length(result)>100 THEN RAISE EXCEPTION 'Roster queue exceeds bound'; END IF;
  RETURN result;
 END IF;
 IF p_action IN ('uphold','reject') THEN
  SELECT * INTO d FROM hoopcheck_club_roster_private.disputes WHERE id=p_id AND status='pending';
  IF NOT FOUND OR d.owner_id=caller THEN RAISE EXCEPTION 'Roster access denied' USING ERRCODE='42501'; END IF;
  -- Do not take a second owner lock while holding the caller lock. The
  -- existing pending record and canonical affiliation are serialized by row.
  SELECT * INTO v_affiliation FROM public.player_team_affiliations WHERE id=d.affiliation_id FOR UPDATE;
  IF NOT FOUND OR v_affiliation.user_id<>d.owner_id OR v_affiliation.team_id<>d.team_id
  OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=d.owner_id)
  OR EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=d.owner_id AND status IN ('pending','processing','failed','completed'))
  THEN RAISE EXCEPTION 'Roster access denied' USING ERRCODE='42501'; END IF;
  -- Uphold only after an independently authorized canonical correction.
  -- No operation here can change verified affiliation/identity status.
  IF p_action='uphold' AND v_affiliation.verified IS TRUE THEN RAISE EXCEPTION 'Correct canonical affiliation first' USING ERRCODE='22023'; END IF;
  UPDATE hoopcheck_club_roster_private.disputes SET status=CASE WHEN p_action='uphold' THEN 'upheld' ELSE 'rejected' END,reviewed_at=clock_timestamp(),reviewer_id=caller
  WHERE id=d.id AND status='pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Roster decision changed' USING ERRCODE='40001'; END IF;
  RETURN jsonb_build_object('id',d.id,'status',CASE WHEN p_action='uphold' THEN 'upheld' ELSE 'rejected' END);
 END IF;
 SELECT * INTO v_affiliation FROM public.player_team_affiliations WHERE id=p_id AND user_id=caller FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Roster access denied' USING ERRCODE='42501'; END IF;
 IF p_action='unshare' THEN
  DELETE FROM hoopcheck_club_roster_private.consent WHERE affiliation_id=v_affiliation.id AND owner_id=caller;
  RETURN jsonb_build_object('id',v_affiliation.id,'shared',false);
 END IF;
 IF v_affiliation.verified IS DISTINCT FROM true OR NOT EXISTS(SELECT FROM public.profiles WHERE id=caller AND player_verified IS TRUE)
 THEN RAISE EXCEPTION 'Roster access denied' USING ERRCODE='42501'; END IF;
 IF p_action='share' THEN
  IF v_affiliation.relationship<>'current' OR (v_affiliation.start_date IS NOT NULL AND v_affiliation.start_date>current_date)
  OR (v_affiliation.end_date IS NOT NULL AND v_affiliation.end_date<current_date)
  OR NOT EXISTS(SELECT FROM public.teams WHERE id=v_affiliation.team_id AND active IS TRUE)
  OR EXISTS(SELECT FROM hoopcheck_club_roster_private.disputes WHERE affiliation_id=v_affiliation.id AND status='pending')
  THEN RAISE EXCEPTION 'Roster access denied' USING ERRCODE='42501'; END IF;
  INSERT INTO hoopcheck_club_roster_private.consent(affiliation_id,owner_id,team_id) VALUES(v_affiliation.id,caller,v_affiliation.team_id)
  ON CONFLICT(affiliation_id) DO UPDATE SET owner_id=excluded.owner_id,team_id=excluded.team_id,consented_at=clock_timestamp();
  RETURN jsonb_build_object('id',v_affiliation.id,'shared',true);
 END IF;
 -- A dispute immediately removes roster sharing, without editing canonical
 -- verification, and cannot be created by a club or a different player.
 IF v_affiliation.relationship NOT IN ('current','former') OR
 EXISTS(SELECT FROM hoopcheck_club_roster_private.disputes WHERE affiliation_id=v_affiliation.id AND status='pending')
 OR (SELECT count(*) FROM hoopcheck_club_roster_private.disputes WHERE owner_id=caller AND created_at>clock_timestamp()-interval '24 hours')>=3
 THEN RAISE EXCEPTION 'Roster dispute unavailable' USING ERRCODE='42501'; END IF;
 DELETE FROM hoopcheck_club_roster_private.consent WHERE affiliation_id=v_affiliation.id AND owner_id=caller;
 INSERT INTO hoopcheck_club_roster_private.disputes(affiliation_id,owner_id,team_id,reason)
 VALUES(v_affiliation.id,caller,v_affiliation.team_id,btrim(p_reason)) RETURNING id INTO new_id;
 RETURN jsonb_build_object('id',new_id,'status','pending');
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_club_roster_private.execute(text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_club_roster_private.execute(text,uuid,text) TO authenticated;
CREATE FUNCTION public.club_roster_execute(p_action text,p_id uuid DEFAULT NULL,p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_club_roster_private.execute(p_action,p_id,p_reason)
$f$;
REVOKE ALL ON FUNCTION public.club_roster_execute(text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.club_roster_execute(text,uuid,text) TO authenticated;
-- No production grant or apply. Confirm actual-schema function ownership,
-- locking, retention/erasure and signed-session acceptance before activation.
