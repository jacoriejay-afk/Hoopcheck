-- Review only. Install first in an isolated environment; rollout remains disabled.
BEGIN;
CREATE SCHEMA hoopcheck_premium_badges;
REVOKE ALL ON SCHEMA hoopcheck_premium_badges FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE hoopcheck_premium_badges.rollout (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  verified_export_and_erasure boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_premium_badges.rollout VALUES (true, false);
CREATE TABLE hoopcheck_premium_badges.catalog (
  badge_id text PRIMARY KEY CHECK(badge_id ~ '^[a-z][a-z0-9_-]{1,59}$'),
  account_role text NOT NULL, label text NOT NULL, description text NOT NULL, sort_key int NOT NULL,
  UNIQUE(account_role,sort_key)
);
INSERT INTO hoopcheck_premium_badges.catalog(badge_id, account_role, label, description, sort_key) VALUES
 ('player-paint-artist','player','Paint Artist','A personal badge for players who live in the paint.',1),
 ('player-road-runner','player','Road Runner','For players who bring their game from court to court.',2),
 ('player-film-student','player','Film Student','A nod to players who put in the film room work.',3),
 ('fan-courtside-regular','fan','Courtside Regular','For fans who always find their way to the game.',1),
 ('fan-away-day','fan','Away Day','For fans who follow their teams beyond home court.',2),
 ('fan-full-court-fan','fan','Full Court Fan','Show that you follow the game end to end.',3),
 ('coach-chalkboard','coach','Chalkboard','A personal badge inspired by the coach’s playbook.',1),
 ('coach-film-room','coach','Film Room','For coaches who love studying the game.',2),
 ('coach-bench-brain','coach','Bench Brain','A nod to the decisions made before the next possession.',3),
 ('scout-floor-reader','scout','Floor Reader','For scouts who see how the whole floor moves.',1),
 ('scout-film-notes','scout','Film Notes','A personal badge inspired by scouting notebooks.',2),
 ('scout-hidden-gem','scout','Hidden Gem','For scouts who enjoy finding overlooked talent.',3),
 ('agent-next-move','agent','Next Move','A personal badge inspired by planning a player’s next step.',1),
 ('agent-global-game','agent','Global Game','For agents who follow basketball across borders.',2),
 ('agent-roster-connector','agent','Roster Connector','A nod to the relationships that make the game work.',3),
 ('manager-roster-canvas','manager','Roster Canvas','For team managers who love putting the pieces together.',1),
 ('manager-game-day-desk','manager','Game Day Desk','A badge inspired by the details behind tip-off.',2),
 ('manager-travel-board','manager','Travel Board','A nod to the work that gets a team on the road.',3),
 ('club_admin-club-builder','club_admin','Club Builder','A personal badge for building a club’s basketball community.',1),
 ('club_admin-home-court','club_admin','Home Court','A nod to the work behind the club’s home floor.',2),
 ('club_admin-club-playbook','club_admin','Club Playbook','For club administrators who keep the details organized.',3),
 ('admin-courtside-notebook','admin','Courtside Notebook','A personal basketball badge, not a staff mark.',1),
 ('admin-tipoff-clock','admin','Tipoff Clock','A personal badge inspired by the opening tip.',2),
 ('admin-whiteboard','admin','Whiteboard','A personal badge inspired by the game’s diagrams.',3);
CREATE TABLE hoopcheck_premium_badges.collected (
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  badge_id text NOT NULL REFERENCES hoopcheck_premium_badges.catalog(badge_id),
  collected_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY(owner_id,badge_id)
);
CREATE TABLE hoopcheck_premium_badges.selected (
  owner_id uuid PRIMARY KEY,
  badge_id text NOT NULL,
  FOREIGN KEY(owner_id,badge_id) REFERENCES hoopcheck_premium_badges.collected(owner_id,badge_id) ON DELETE CASCADE
);
ALTER TABLE hoopcheck_premium_badges.rollout ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_premium_badges.catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_premium_badges.collected ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_premium_badges.selected ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_premium_badges FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION hoopcheck_premium_badges.is_open() RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS (SELECT 1 FROM hoopcheck_premium_badges.rollout WHERE singleton AND verified_export_and_erasure)
   AND EXISTS(SELECT 1 FROM hoopcheck_export_private.policy WHERE singleton AND enabled AND scope_version='owned-records-v6-premium-badges')
   AND EXISTS(SELECT 1 FROM pg_catalog.pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_export_private.work_one()')
    AND md5(p.prosrc)='1955068853964e98e01f62bf532fee0f' AND p.prosecdef AND pg_get_userbyid(p.proowner)='postgres'
    AND p.proconfig=ARRAY['search_path=""']
    AND p.proacl=ARRAY['postgres=X/postgres'::aclitem,'service_role=X/postgres'::aclitem])
$$;
CREATE FUNCTION hoopcheck_premium_badges.active_premium(p_owner uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS (
  SELECT 1 FROM public.membership_entitlements e
   WHERE e.user_id=p_owner AND e.plan='premium' AND e.status IN ('active','trialing')
    AND (e.current_period_end IS NULL OR e.current_period_end>statement_timestamp())
 )
$$;
CREATE FUNCTION hoopcheck_premium_badges.active_role(p_owner uuid) RETURNS text
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT p.account_type::text FROM public.profiles p WHERE p.id=p_owner
   AND p.moderation_status IN ('normal','warned','flagged')
$$;
CREATE FUNCTION hoopcheck_premium_badges.authorized_actor() RETURNS uuid
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT auth.uid() WHERE auth.uid() IS NOT NULL
  AND coalesce(auth.jwt()->>'is_anonymous','false')='false'
  AND coalesce(public.confirm_active_account_session(),false)
  AND coalesce(hoopcheck_security.mfa_satisfied(),false)
  AND hoopcheck_premium_badges.active_role(auth.uid()) IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=auth.uid())
$$;
CREATE FUNCTION hoopcheck_premium_badges.owner_state(p_owner uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path='' AS $$
 WITH identity AS (
   SELECT hoopcheck_premium_badges.active_role(p_owner) AS account_role,
          hoopcheck_premium_badges.active_premium(p_owner) AS premium
 )
 SELECT jsonb_build_object(
  'eligible',i.premium AND EXISTS(SELECT 1 FROM hoopcheck_premium_badges.catalog c WHERE c.account_role=i.account_role),
  'catalog',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.badge_id,'label',c.label,'description',c.description) ORDER BY c.sort_key)
    FROM hoopcheck_premium_badges.catalog c WHERE c.account_role=i.account_role AND i.premium),'[]'::jsonb),
  'collected',coalesce((SELECT jsonb_agg(c.badge_id ORDER BY c.collected_at,c.badge_id)
    FROM hoopcheck_premium_badges.collected c WHERE c.owner_id=p_owner),'[]'::jsonb),
  'selected',(SELECT s.badge_id FROM hoopcheck_premium_badges.selected s
    JOIN hoopcheck_premium_badges.catalog c ON c.badge_id=s.badge_id
    WHERE s.owner_id=p_owner AND c.account_role=i.account_role AND i.premium)
 ) FROM identity i
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_premium_badges FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.profile_premium_badges() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_owner uuid := hoopcheck_premium_badges.authorized_actor();
BEGIN
 IF v_owner IS NULL OR NOT hoopcheck_premium_badges.is_open() THEN
   RAISE EXCEPTION 'Badge case unavailable' USING ERRCODE='42501';
 END IF;
 RETURN hoopcheck_premium_badges.owner_state(v_owner);
END $$;

CREATE FUNCTION public.set_profile_premium_badge(p_badge_id text,p_action text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_owner uuid;
        v_role text;
BEGIN
 v_owner := hoopcheck_premium_badges.authorized_actor();
 IF v_owner IS NULL OR NOT hoopcheck_premium_badges.is_open() THEN
   RAISE EXCEPTION 'Badge case unavailable' USING ERRCODE='42501';
 END IF;
 -- Serialize with v6 scope changes; if a cutover changes the gate while
 -- we are waiting, re-read before touching the owner collection.
 PERFORM 1 FROM hoopcheck_export_private.policy WHERE singleton FOR SHARE;
 PERFORM 1 FROM hoopcheck_premium_badges.rollout WHERE singleton FOR SHARE;
 IF NOT hoopcheck_premium_badges.is_open() THEN RAISE EXCEPTION 'Badge case unavailable' USING ERRCODE='42501'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('collect','select')
    OR (p_badge_id IS NULL AND p_action<>'select')
    OR (p_badge_id IS NOT NULL AND (octet_length(p_badge_id)>60 OR p_badge_id !~ '^[a-z][a-z0-9_-]{1,59}$')) THEN
   RAISE EXCEPTION 'Invalid badge action' USING ERRCODE='22023';
 END IF;
 -- Serialize collection/selection changes; account erasure's canonical fence
 -- also serializes worker reads and excludes post-freeze writes.
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(v_owner::text,17001)) THEN
   RAISE EXCEPTION 'Badge case busy; retry' USING ERRCODE='55P03';
 END IF;
 IF hoopcheck_premium_badges.authorized_actor() IS DISTINCT FROM v_owner
    OR EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=v_owner) THEN
   RAISE EXCEPTION 'Badge case unavailable' USING ERRCODE='42501';
 END IF;
 -- Stopping display is always permitted, including after the plan lapses.
 IF p_action='select' AND p_badge_id IS NULL THEN
   DELETE FROM hoopcheck_premium_badges.selected WHERE owner_id=v_owner;
   RETURN hoopcheck_premium_badges.owner_state(v_owner);
 END IF;
 v_role := hoopcheck_premium_badges.active_role(v_owner);
 IF NOT hoopcheck_premium_badges.active_premium(v_owner) OR NOT EXISTS(
   SELECT 1 FROM hoopcheck_premium_badges.catalog c WHERE c.badge_id=p_badge_id AND c.account_role=v_role) THEN
   RAISE EXCEPTION 'Badge unavailable for your membership or role' USING ERRCODE='42501';
 END IF;
 IF p_action='collect' THEN
   INSERT INTO hoopcheck_premium_badges.collected(owner_id,badge_id) VALUES(v_owner,p_badge_id)
   ON CONFLICT(owner_id,badge_id) DO NOTHING;
 ELSE
   IF NOT EXISTS(SELECT 1 FROM hoopcheck_premium_badges.collected WHERE owner_id=v_owner AND badge_id=p_badge_id) THEN
     RAISE EXCEPTION 'Collect this badge before selecting it' USING ERRCODE='42501';
   END IF;
   INSERT INTO hoopcheck_premium_badges.selected(owner_id,badge_id) VALUES(v_owner,p_badge_id)
   ON CONFLICT(owner_id) DO UPDATE SET badge_id=excluded.badge_id;
 END IF;
 RETURN hoopcheck_premium_badges.owner_state(v_owner);
END $$;

CREATE FUNCTION public.get_public_premium_badge(p_profile_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_owner uuid := hoopcheck_premium_badges.authorized_actor();
        v_role text;
BEGIN
 IF v_owner IS NULL OR p_profile_id IS NULL OR NOT hoopcheck_premium_badges.is_open() THEN RETURN NULL; END IF;
 IF p_profile_id<>v_owner AND EXISTS(
  SELECT 1 FROM public.user_blocks b WHERE (b.blocker_id=v_owner AND b.blocked_id=p_profile_id)
   OR (b.blocker_id=p_profile_id AND b.blocked_id=v_owner)
 ) THEN RETURN NULL; END IF;
 v_role := hoopcheck_premium_badges.active_role(p_profile_id);
 IF v_role IS NULL OR EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_profile_id) THEN RETURN NULL; END IF;
 IF p_profile_id<>v_owner THEN
  -- Exact canonical player profile and only explicitly public fan profiles.
  -- Other roles have the owner badge case; no new public profile routes.
  IF v_role='player' THEN
   IF hoopcheck_premium_badges.active_role(v_owner) NOT IN ('player','coach','agent','scout','manager','club_admin')
     OR NOT EXISTS(SELECT 1 FROM public.get_public_player_profile(p_profile_id) p WHERE p.id=p_profile_id)
   THEN RETURN NULL; END IF;
  ELSIF v_role='fan' THEN
   IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_profile_id AND p.profile_visibility='public') THEN RETURN NULL; END IF;
  ELSE RETURN NULL;
  END IF;
 END IF;
 RETURN (SELECT jsonb_build_object('id',c.badge_id,'label',c.label,'description',c.description)
  FROM hoopcheck_premium_badges.selected s JOIN hoopcheck_premium_badges.catalog c ON c.badge_id=s.badge_id
  WHERE s.owner_id=p_profile_id AND c.account_role=v_role AND hoopcheck_premium_badges.active_premium(p_profile_id));
END $$;
REVOKE ALL ON FUNCTION public.profile_premium_badges(),public.set_profile_premium_badge(text,text),public.get_public_premium_badge(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.profile_premium_badges(),public.set_profile_premium_badge(text,text),public.get_public_premium_badge(uuid) TO authenticated;

-- An export worker may call this only for its already-fenced, verified job owner.
-- Do not enable rollout until the production worker actually includes the rows.
CREATE FUNCTION hoopcheck_export_private.premium_badges_owned(p_scope text,p_owner uuid)
RETURNS TABLE(section text,payload jsonb)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT 'premium_profile_badges'::text,jsonb_build_object('badge_id',c.badge_id,'collected_at',c.collected_at,'selected',s.badge_id IS NOT NULL)
 FROM hoopcheck_premium_badges.collected c
 LEFT JOIN hoopcheck_premium_badges.selected s ON s.owner_id=c.owner_id AND s.badge_id=c.badge_id
 WHERE p_scope='owned-records-v6-premium-badges' AND p_owner IS NOT NULL AND c.owner_id=p_owner
$$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.premium_badges_owned(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
