-- REVIEW ONLY. No hosted execution. Install on a disposable actual-schema restore.
-- Volume 01 starts on the owner-selected UTC day, for 90 days. No backdating.
BEGIN;
CREATE SCHEMA hoopcheck_rewards;
REVOKE ALL ON SCHEMA hoopcheck_rewards FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA hoopcheck_rewards TO authenticated;
CREATE TABLE hoopcheck_rewards.config (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 privacy_reviewed boolean NOT NULL DEFAULT false,
 starts_on date,
 reel_rewards boolean NOT NULL DEFAULT false,
 arena_rewards boolean NOT NULL DEFAULT false,
 CHECK(NOT enabled OR (privacy_reviewed AND starts_on IS NOT NULL))
);
INSERT INTO hoopcheck_rewards.config DEFAULT VALUES;
CREATE TABLE hoopcheck_rewards.days (
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 day date NOT NULL,
 protected boolean NOT NULL DEFAULT false,
 PRIMARY KEY(owner_id,day)
);
CREATE TABLE hoopcheck_rewards.ledger (
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('checkin','profile','feed','story','reel','arena','weekly','milestone','redeem')),
 source_key text NOT NULL CHECK(length(source_key) BETWEEN 1 AND 80),
 points integer NOT NULL CHECK(points BETWEEN -1000 AND 500 AND points<>0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(owner_id,kind,source_key),
 CHECK((kind='redeem' AND points<0) OR (kind<>'redeem' AND points>0))
);
CREATE TABLE hoopcheck_rewards.unlocks (
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 reward_id text NOT NULL CHECK(reward_id IN ('rookie','tipoff','momentum','playmaker','allstar','elite','legend','ring','theme','gold-kit','protection')),
 earned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(owner_id,reward_id)
);
CREATE TABLE hoopcheck_rewards.preferences (
 owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 badge text,
 style text,
 rank_opt_in boolean NOT NULL DEFAULT false,
 CHECK(badge IS NULL OR badge IN ('rookie','tipoff','momentum','playmaker','allstar','elite','legend')),
 CHECK(style IS NULL OR style IN ('ring','theme','gold-kit')),
 FOREIGN KEY(owner_id,badge) REFERENCES hoopcheck_rewards.unlocks(owner_id,reward_id) ON DELETE CASCADE,
 FOREIGN KEY(owner_id,style) REFERENCES hoopcheck_rewards.unlocks(owner_id,reward_id) ON DELETE CASCADE
);
CREATE TABLE hoopcheck_rewards.protection_used (
 owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 day date NOT NULL
);
ALTER TABLE hoopcheck_rewards.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_rewards.days ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_rewards.ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_rewards.unlocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_rewards.preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_rewards.protection_used ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_rewards FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_rewards.actor() RETURNS uuid LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT auth.uid() WHERE auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated'
 AND coalesce(auth.jwt()->>'is_anonymous','false')='false'
 AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND EXISTS(SELECT FROM public.profiles p WHERE p.id=auth.uid()
  AND p.moderation_status='normal' AND p.agreed_to_terms IS TRUE)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=auth.uid())
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=auth.uid()
   AND d.status IN ('pending','processing','failed','completed'))
$$;
CREATE FUNCTION hoopcheck_rewards.credit(p_owner uuid,p_kind text,p_key text,p_points integer)
RETURNS void LANGUAGE sql SET search_path='' AS $$
 INSERT INTO hoopcheck_rewards.ledger(owner_id,kind,source_key,points)
 VALUES(p_owner,p_kind,p_key,p_points) ON CONFLICT DO NOTHING
$$;
CREATE FUNCTION hoopcheck_rewards.unlock(p_owner uuid,p_reward text)
RETURNS void LANGUAGE sql SET search_path='' AS $$
 INSERT INTO hoopcheck_rewards.unlocks(owner_id,reward_id) VALUES(p_owner,p_reward) ON CONFLICT DO NOTHING
$$;
CREATE FUNCTION hoopcheck_rewards.balance(p_owner uuid) RETURNS integer LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce(sum(points),0)::integer FROM hoopcheck_rewards.ledger WHERE owner_id=p_owner
$$;
-- Protected days bridge a single gap but never themselves earn HP or advance a milestone.
CREATE FUNCTION hoopcheck_rewards.streaks(p_owner uuid,p_today date)
RETURNS TABLE(current_streak integer,longest_streak integer) LANGUAGE sql STABLE SET search_path='' AS $$
 WITH runs AS (
  SELECT day,protected,day-(row_number() OVER(ORDER BY day))::int AS run
  FROM hoopcheck_rewards.days WHERE owner_id=p_owner AND day<=p_today
 ), counts AS (
  SELECT max(day) AS last_day,count(*) FILTER(WHERE NOT protected)::int AS n FROM runs GROUP BY run
 )
 SELECT coalesce(max(n) FILTER(WHERE last_day>=p_today-1),0),coalesce(max(n),0) FROM counts
$$;
CREATE FUNCTION hoopcheck_rewards.complete_profile(p_owner uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce((
 SELECT CASE WHEN p.account_type='player' THEN
  nullif(btrim(p.avatar_url),'') IS NOT NULL AND nullif(btrim(p.position),'') IS NOT NULL
  AND (p.free_agent IS TRUE OR nullif(btrim(p.current_team),'') IS NOT NULL)
  AND coalesce(nullif(btrim(p.current_country),''),nullif(btrim(p.favorite_leagues),'')) IS NOT NULL
  AND nullif(btrim(p.height),'') IS NOT NULL AND nullif(btrim(p.bio),'') IS NOT NULL AND nullif(btrim(p.hometown),'') IS NOT NULL
 ELSE
  nullif(btrim(p.display_name),'') IS NOT NULL AND nullif(btrim(p.bio),'') IS NOT NULL
  AND nullif(btrim(p.hometown),'') IS NOT NULL AND nullif(btrim(p.nationality),'') IS NOT NULL
  AND (p.account_type NOT IN ('fan','coach','scout','agent') OR nullif(btrim(p.interests),'') IS NOT NULL)
  AND (p.account_type NOT IN ('scout','agent') OR nullif(btrim(p.favorite_leagues),'') IS NOT NULL)
 END FROM public.profiles p WHERE p.id=p_owner),false)
$$;
-- Source reconciliation uses trusted DB rows only. No caller-supplied dates,
-- content IDs, point amounts, role, subscription tier or verification claims.
-- Only one award per source category per UTC day, no reposts or pending content.
CREATE FUNCTION hoopcheck_rewards.reconcile(p_owner uuid,p_start date,p_today date,p_reel boolean,p_arena boolean)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE d date;
BEGIN
 IF hoopcheck_rewards.complete_profile(p_owner) THEN
  PERFORM hoopcheck_rewards.credit(p_owner,'profile','vol01',100);
 END IF;
 FOR d IN
  SELECT DISTINCT (r.created_at AT TIME ZONE 'UTC')::date
  FROM hoopcheck_feed_publication.receipts r JOIN public.feed_posts p ON p.id=r.post_id
  WHERE r.owner_id=p_owner AND p.author_id=p_owner AND r.digest IS NOT NULL AND p.status='approved'
   AND p.post_kind IN ('discussion','poll','news') AND p.shared_post_id IS NULL AND p.expires_at IS NULL
   AND r.created_at>=p_start::timestamp AT TIME ZONE 'UTC' AND r.created_at<(p_today+1)::timestamp AT TIME ZONE 'UTC'
 LOOP PERFORM hoopcheck_rewards.credit(p_owner,'feed',d::text,15); END LOOP;
 -- Approved stories are server-created; live baseline has no permissive authenticated INSERT or UPDATE policy.
 -- Recheck that boundary on activation. Stories count only if present, unexpired, and not a reshare.
 FOR d IN
  SELECT DISTINCT (p.created_at AT TIME ZONE 'UTC')::date FROM public.feed_posts p
  WHERE p.author_id=p_owner AND p.post_kind='story' AND p.status='approved' AND p.shared_post_id IS NULL
   AND p.expires_at>statement_timestamp() AND (p.image_url IS NOT NULL OR p.video_url IS NOT NULL)
   AND NOT EXISTS(SELECT FROM pg_catalog.pg_policy pol WHERE pol.polrelid='public.feed_posts'::regclass
    AND pol.polpermissive AND pol.polcmd IN ('a','w','*')
    AND (0=ANY(pol.polroles) OR 'authenticated'::regrole::oid=ANY(pol.polroles) OR 'anon'::regrole::oid=ANY(pol.polroles)))
   AND p.created_at>=p_start::timestamp AT TIME ZONE 'UTC' AND p.created_at<(p_today+1)::timestamp AT TIME ZONE 'UTC'
 LOOP PERFORM hoopcheck_rewards.credit(p_owner,'story',d::text,10); END LOOP;
 -- Held independently until the Reel catalog/provider acceptance and Arena issuer proof are approved.
 IF p_reel AND EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND enabled AND publication_enabled) THEN
  FOR d IN SELECT DISTINCT (r.decided_at AT TIME ZONE 'UTC')::date
   FROM hoopcheck_reel_submission_private.reviews r JOIN hoopcheck_reel_submission_private.work w ON w.post_id=r.post_id
   WHERE w.owner_id=p_owner AND r.decision='approved' AND r.revoked_at IS NULL AND r.reviewer_id IS NOT NULL
    AND r.fence=w.fence AND r.source_sha256=w.approved_sha256 AND r.asset_id=w.asset_id
    AND r.playback_id=w.playback_id AND r.moderation_id=w.moderation_id
    AND hoopcheck_reel_submission_private.reviewable(w.post_id)
    AND r.decided_at>=p_start::timestamp AT TIME ZONE 'UTC' AND r.decided_at<(p_today+1)::timestamp AT TIME ZONE 'UTC'
  LOOP PERFORM hoopcheck_rewards.credit(p_owner,'reel',d::text,25); END LOOP;
 END IF;
 IF p_arena THEN
  FOR d IN SELECT DISTINCT (a.checked_in_at AT TIME ZONE 'UTC')::date
   FROM public.native2_arena_checkins a WHERE a.user_id=p_owner AND a.status='verified'
   AND a.venue_id IS NOT NULL AND a.consent_recorded_at IS NOT NULL
   AND a.checked_in_at>=p_start::timestamp AT TIME ZONE 'UTC' AND a.checked_in_at<(p_today+1)::timestamp AT TIME ZONE 'UTC'
  LOOP PERFORM hoopcheck_rewards.credit(p_owner,'arena',d::text,50); END LOOP;
 END IF;
END $$;
CREATE FUNCTION hoopcheck_rewards.progress(p_owner uuid,p_start date,p_today date)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE best int; week_no integer; m record;
BEGIN
 SELECT longest_streak INTO best FROM hoopcheck_rewards.streaks(p_owner,p_today);
 FOR m IN SELECT * FROM (VALUES (3,'rookie'),(7,'tipoff'),(14,'momentum'),(21,'playmaker'),(30,'allstar'),(60,'elite'),(90,'legend')) AS x(days,badge)
 LOOP
  IF best>=m.days THEN PERFORM hoopcheck_rewards.unlock(p_owner,m.badge); END IF;
 END LOOP;
 IF best>=3 THEN PERFORM hoopcheck_rewards.credit(p_owner,'milestone','3',100); END IF;
 IF best>=14 THEN PERFORM hoopcheck_rewards.unlock(p_owner,'ring'); END IF;
 IF best>=21 THEN PERFORM hoopcheck_rewards.unlock(p_owner,'theme'); END IF;
 IF best>=30 THEN PERFORM hoopcheck_rewards.credit(p_owner,'milestone','30',500); END IF;
 FOR week_no IN SELECT (day-p_start)/7 FROM hoopcheck_rewards.days
  WHERE owner_id=p_owner AND NOT protected AND day BETWEEN p_start AND p_today
  GROUP BY (day-p_start)/7 HAVING count(*)>=5
 LOOP PERFORM hoopcheck_rewards.credit(p_owner,'weekly',week_no::text,100); END LOOP;
END $$;
CREATE FUNCTION hoopcheck_rewards.state(p_owner uuid,p_cfg hoopcheck_rewards.config,p_today date)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_build_object(
  'season','vol01','startsOn',p_cfg.starts_on,'endsOn',p_cfg.starts_on+89,'today',p_today,
  'status',CASE WHEN p_today<p_cfg.starts_on THEN 'upcoming' WHEN p_today>p_cfg.starts_on+89 THEN 'archived' ELSE 'active' END,
  'points',hoopcheck_rewards.balance(p_owner),'earned',coalesce((SELECT sum(points) FROM hoopcheck_rewards.ledger WHERE owner_id=p_owner AND points>0),0),
  'streak',s.current_streak,'best',s.longest_streak,
  'checkedIn',EXISTS(SELECT FROM hoopcheck_rewards.days WHERE owner_id=p_owner AND day=p_today AND NOT protected),
  'days',coalesce((SELECT jsonb_agg(jsonb_build_object('day',d.day,'protected',d.protected) ORDER BY d.day)
   FROM hoopcheck_rewards.days d WHERE d.owner_id=p_owner AND d.day BETWEEN p_today-6 AND p_today),'[]'::jsonb),
  'weekly',CASE WHEN p_today BETWEEN p_cfg.starts_on AND p_cfg.starts_on+89 THEN
   (SELECT count(*) FROM hoopcheck_rewards.days WHERE owner_id=p_owner AND NOT protected
    AND day>=p_cfg.starts_on+((p_today-p_cfg.starts_on)/7)*7 AND day<=p_today) ELSE 0 END,
  'unlocks',coalesce((SELECT jsonb_agg(reward_id ORDER BY earned_at,reward_id) FROM hoopcheck_rewards.unlocks WHERE owner_id=p_owner),'[]'::jsonb),
  'badge',pref.badge,'style',pref.style,
  'rankOptIn',coalesce(pref.rank_opt_in,false),
  'rank',CASE WHEN pref.rank_opt_in THEN 1+(SELECT count(*) FROM hoopcheck_rewards.preferences v JOIN public.profiles p ON p.id=v.owner_id
     WHERE v.rank_opt_in AND v.owner_id<>p_owner AND p.moderation_status='normal'
     AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=v.owner_id)
     AND (SELECT coalesce(sum(l.points) FILTER(WHERE l.points>0),0) FROM hoopcheck_rewards.ledger l WHERE l.owner_id=v.owner_id)>
         (SELECT coalesce(sum(l.points) FILTER(WHERE l.points>0),0) FROM hoopcheck_rewards.ledger l WHERE l.owner_id=p_owner)) ELSE NULL END,
  'protectionAvailable',EXISTS(SELECT FROM hoopcheck_rewards.unlocks WHERE owner_id=p_owner AND reward_id='protection')
   AND NOT EXISTS(SELECT FROM hoopcheck_rewards.protection_used WHERE owner_id=p_owner),
  'canProtect',p_today BETWEEN p_cfg.starts_on+2 AND p_cfg.starts_on+89
   AND EXISTS(SELECT FROM hoopcheck_rewards.days WHERE owner_id=p_owner AND day=p_today-2 AND NOT protected)
   AND NOT EXISTS(SELECT FROM hoopcheck_rewards.days WHERE owner_id=p_owner AND day=p_today-1)
   AND NOT EXISTS(SELECT FROM hoopcheck_rewards.protection_used WHERE owner_id=p_owner),
  'reelRewards',p_cfg.reel_rewards,'arenaRewards',p_cfg.arena_rewards
 ) FROM hoopcheck_rewards.streaks(p_owner,p_today) s LEFT JOIN hoopcheck_rewards.preferences pref ON pref.owner_id=p_owner
$$;
-- Owner export projection; no source records, venue details, or third-party information.
-- Worker scope review is required before opening config. All rows cascade on auth deletion.
CREATE FUNCTION hoopcheck_rewards.export_owned(p_owner uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_build_object(
 'days',coalesce((SELECT jsonb_agg(to_jsonb(d)-'owner_id' ORDER BY day) FROM hoopcheck_rewards.days d WHERE owner_id=p_owner),'[]'::jsonb),
 'ledger',coalesce((SELECT jsonb_agg(to_jsonb(l)-'owner_id' ORDER BY created_at,kind,source_key) FROM hoopcheck_rewards.ledger l WHERE owner_id=p_owner),'[]'::jsonb),
 'unlocks',coalesce((SELECT jsonb_agg(to_jsonb(u)-'owner_id' ORDER BY earned_at,reward_id) FROM hoopcheck_rewards.unlocks u WHERE owner_id=p_owner),'[]'::jsonb),
 'preferences',(SELECT to_jsonb(p)-'owner_id' FROM hoopcheck_rewards.preferences p WHERE owner_id=p_owner),
 'protection',(SELECT day FROM hoopcheck_rewards.protection_used WHERE owner_id=p_owner))
$$;
CREATE FUNCTION hoopcheck_rewards.execute(p_action text,p_value text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE member uuid:=hoopcheck_rewards.actor(); cfg hoopcheck_rewards.config%ROWTYPE;
 today date:=(clock_timestamp() AT TIME ZONE 'UTC')::date; price int;
BEGIN
 IF member IS NULL THEN RAISE EXCEPTION 'Rewards access denied' USING ERRCODE='42501'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('status','checkin','sync','redeem','protect','badge','style','rank','export') OR length(coalesce(p_value,''))>40
 OR (p_action IN ('status','checkin','sync','protect','export') AND p_value IS NOT NULL)
 THEN RAISE EXCEPTION 'Invalid rewards action' USING ERRCODE='22023'; END IF;
 SELECT * INTO cfg FROM hoopcheck_rewards.config WHERE singleton FOR SHARE;
 IF NOT FOUND OR NOT cfg.enabled OR NOT cfg.privacy_reviewed THEN RETURN NULL; END IF;
 IF p_action='status' THEN RETURN hoopcheck_rewards.state(member,cfg,today); END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended(member::text,17001)) THEN
  RAISE EXCEPTION 'Rewards busy' USING ERRCODE='55P03'; END IF;
 IF hoopcheck_rewards.actor() IS DISTINCT FROM member THEN RAISE EXCEPTION 'Rewards access denied' USING ERRCODE='42501'; END IF;
 today:=(clock_timestamp() AT TIME ZONE 'UTC')::date;
 IF p_action='export' THEN RETURN hoopcheck_rewards.export_owned(member); END IF;
 IF p_action IN ('checkin','sync','protect','redeem') AND today NOT BETWEEN cfg.starts_on AND cfg.starts_on+89 THEN
  RAISE EXCEPTION 'Season not active' USING ERRCODE='22023'; END IF;
 IF p_action IN ('sync','checkin') THEN
  IF p_action='checkin' THEN
   INSERT INTO hoopcheck_rewards.days(owner_id,day) VALUES(member,today) ON CONFLICT DO NOTHING;
   PERFORM hoopcheck_rewards.credit(member,'checkin',today::text,10);
  END IF;
  PERFORM hoopcheck_rewards.reconcile(member,cfg.starts_on,today,cfg.reel_rewards,cfg.arena_rewards);
  PERFORM hoopcheck_rewards.progress(member,cfg.starts_on,today);
 ELSIF p_action='redeem' THEN
  price:=CASE p_value WHEN 'gold-kit' THEN 750 WHEN 'protection' THEN 1000 ELSE NULL END;
  IF price IS NULL THEN RAISE EXCEPTION 'Reward unavailable' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS(SELECT FROM hoopcheck_rewards.unlocks WHERE owner_id=member AND reward_id=p_value) THEN
   IF hoopcheck_rewards.balance(member)<price THEN RAISE EXCEPTION 'Insufficient points' USING ERRCODE='22023'; END IF;
   PERFORM hoopcheck_rewards.credit(member,'redeem',p_value,-price);
   PERFORM hoopcheck_rewards.unlock(member,p_value);
  END IF;
 ELSIF p_action='protect' THEN
  IF EXISTS(SELECT FROM hoopcheck_rewards.protection_used WHERE owner_id=member AND day=today-1) THEN
   RETURN hoopcheck_rewards.state(member,cfg,today); END IF;
  IF NOT EXISTS(SELECT FROM hoopcheck_rewards.unlocks WHERE owner_id=member AND reward_id='protection')
   OR today<cfg.starts_on+2 OR NOT EXISTS(SELECT FROM hoopcheck_rewards.days WHERE owner_id=member AND day=today-2 AND NOT protected)
   OR EXISTS(SELECT FROM hoopcheck_rewards.days WHERE owner_id=member AND day=today-1)
   OR EXISTS(SELECT FROM hoopcheck_rewards.protection_used WHERE owner_id=member)
  THEN RAISE EXCEPTION 'Protection unavailable' USING ERRCODE='22023'; END IF;
  INSERT INTO hoopcheck_rewards.days(owner_id,day,protected) VALUES(member,today-1,true);
  INSERT INTO hoopcheck_rewards.protection_used(owner_id,day) VALUES(member,today-1);
  PERFORM hoopcheck_rewards.progress(member,cfg.starts_on,today);
 ELSIF p_action IN ('badge','style') THEN
  IF p_value IS NOT NULL AND (NOT EXISTS(SELECT FROM hoopcheck_rewards.unlocks WHERE owner_id=member AND reward_id=p_value)
    OR (p_action='badge' AND p_value NOT IN ('rookie','tipoff','momentum','playmaker','allstar','elite','legend'))
    OR (p_action='style' AND p_value NOT IN ('ring','theme','gold-kit'))) THEN
   RAISE EXCEPTION 'Reward not unlocked' USING ERRCODE='22023'; END IF;
  INSERT INTO hoopcheck_rewards.preferences(owner_id) VALUES(member) ON CONFLICT DO NOTHING;
  IF p_action='badge' THEN UPDATE hoopcheck_rewards.preferences SET badge=p_value WHERE owner_id=member;
  ELSE UPDATE hoopcheck_rewards.preferences SET style=p_value WHERE owner_id=member; END IF;
 ELSIF p_action='rank' THEN
  IF p_value IS NULL OR p_value NOT IN ('on','off') THEN RAISE EXCEPTION 'Invalid rank preference' USING ERRCODE='22023'; END IF;
  INSERT INTO hoopcheck_rewards.preferences(owner_id,rank_opt_in) VALUES(member,p_value='on')
  ON CONFLICT(owner_id) DO UPDATE SET rank_opt_in=excluded.rank_opt_in;
 END IF;
 RETURN hoopcheck_rewards.state(member,cfg,today);
END $$;
CREATE FUNCTION hoopcheck_rewards.public_display(p_profile uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE viewer uuid:=hoopcheck_rewards.actor(); v_role text;
BEGIN
 IF viewer IS NULL OR p_profile IS NULL OR NOT EXISTS(SELECT FROM hoopcheck_rewards.config WHERE enabled AND privacy_reviewed) THEN RETURN NULL; END IF;
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=p_profile)
 OR EXISTS(SELECT FROM public.user_blocks b WHERE (b.blocker_id=viewer AND b.blocked_id=p_profile) OR (b.blocker_id=p_profile AND b.blocked_id=viewer)) THEN RETURN NULL; END IF;
 IF p_profile<>viewer THEN
  SELECT account_type INTO v_role FROM public.profiles WHERE id=p_profile AND moderation_status='normal';
  IF v_role='player' THEN
   IF NOT EXISTS(SELECT FROM public.profiles WHERE id=viewer AND account_type IN ('player','coach','agent','scout','manager','club_admin'))
    OR NOT EXISTS(SELECT FROM public.get_public_player_profile(p_profile) p WHERE p.id=p_profile) THEN RETURN NULL; END IF;
  ELSIF v_role='fan' THEN
   IF NOT EXISTS(SELECT FROM public.profiles WHERE id=p_profile AND profile_visibility='public') THEN RETURN NULL; END IF;
  ELSE RETURN NULL; END IF;
 END IF;
 RETURN (SELECT jsonb_build_object('badge',badge,'style',style) FROM hoopcheck_rewards.preferences WHERE owner_id=p_profile);
END $$;
-- Operator-only control. The first launch uses the server's UTC date.
-- Pausing and resuming never reset the 90-day window or erase earned rewards.
-- Privacy approval is recorded separately after the reviewed export and
-- erasure integration has been installed and verified.
CREATE FUNCTION hoopcheck_rewards.set_season_enabled(p_enabled boolean)
RETURNS date LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE cfg hoopcheck_rewards.config%ROWTYPE;
 today date:=(clock_timestamp() AT TIME ZONE 'UTC')::date;
BEGIN
 IF current_user<>'postgres' OR p_enabled IS NULL THEN
  RAISE EXCEPTION 'Season operator required' USING ERRCODE='42501';
 END IF;
 SELECT * INTO STRICT cfg FROM hoopcheck_rewards.config WHERE singleton FOR UPDATE;
 IF p_enabled AND (NOT cfg.privacy_reviewed OR (cfg.starts_on IS NOT NULL AND cfg.starts_on>today)) THEN
  RAISE EXCEPTION 'Season release is not approved' USING ERRCODE='42501';
 END IF;
 UPDATE hoopcheck_rewards.config
 SET enabled=p_enabled,starts_on=CASE WHEN p_enabled THEN coalesce(cfg.starts_on,today) ELSE cfg.starts_on END
 WHERE singleton RETURNING starts_on INTO cfg.starts_on;
 RETURN cfg.starts_on;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_rewards FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_rewards.execute(text,text),hoopcheck_rewards.public_display(uuid) TO authenticated;
CREATE FUNCTION public.volume01_rewards(p_action text,p_value text DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT hoopcheck_rewards.execute(p_action,p_value)
$$;
CREATE FUNCTION public.volume01_profile_display(p_profile uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT hoopcheck_rewards.public_display(p_profile)
$$;
REVOKE ALL ON FUNCTION public.volume01_rewards(text,text),public.volume01_profile_display(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.volume01_rewards(text,text),public.volume01_profile_display(uuid) TO authenticated;
COMMIT;
