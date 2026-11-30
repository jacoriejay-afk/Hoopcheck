-- Review-only; apply after market foundation and private operations in an isolated transaction.
-- No scheduling, external push, public API or new grants.
CREATE TABLE hoopcheck_player_market.alert_preferences (
 user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false,
 position text NOT NULL DEFAULT '' CHECK(char_length(position)<=40),
 country text NOT NULL DEFAULT '' CHECK(char_length(country)<=80),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE hoopcheck_player_market.alert_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_player_market.alert_preferences FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_player_market.alert_preferences FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_player_market.dismissed_alerts (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 opportunity_id uuid NOT NULL REFERENCES hoopcheck_player_market.opportunities(id) ON DELETE CASCADE,
 dismissed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,opportunity_id)
);
ALTER TABLE hoopcheck_player_market.dismissed_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_player_market.dismissed_alerts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_player_market.dismissed_alerts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_player_market.set_alert_preferences(p_enabled boolean,p_position text,p_country text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE a uuid:=hoopcheck_player_market.actor();
BEGIN
 IF NOT hoopcheck_player_market.eligible(a,ARRAY['player']) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_enabled IS NULL OR p_position IS NULL OR p_country IS NULL OR char_length(p_position)>40 OR char_length(p_country)>80 THEN RAISE EXCEPTION 'Invalid preference' USING ERRCODE='22023'; END IF;
 INSERT INTO hoopcheck_player_market.alert_preferences(user_id,enabled,position,country)
 VALUES(a,p_enabled,btrim(p_position),btrim(p_country))
 ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,position=excluded.position,country=excluded.country,updated_at=now();
END $fn$;
CREATE FUNCTION hoopcheck_player_market.my_alert_preferences()
RETURNS TABLE(enabled boolean,"position" text,country text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT coalesce(p.enabled,false),coalesce(p.position,''),coalesce(p.country,'')
 FROM (SELECT hoopcheck_player_market.actor() AS id) a
 LEFT JOIN hoopcheck_player_market.alert_preferences p ON p.user_id=a.id
 WHERE hoopcheck_player_market.eligible(a.id,ARRAY['player'])
$fn$;
CREATE FUNCTION hoopcheck_player_market.my_matching_alerts(p_limit integer,p_offset integer)
RETURNS TABLE(id uuid,team_name text,country text,title text,"position" text,description text,deadline timestamptz,match_reason text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT j.id,t.name,t.country,j.title,j.position,j.description,j.deadline,
 CASE WHEN p.position<>'' AND p.country<>'' THEN 'Position and country'
 WHEN p.position<>'' THEN 'Position' WHEN p.country<>'' THEN 'Country' ELSE 'All verified opportunities' END
 FROM hoopcheck_player_market.alert_preferences p
 JOIN hoopcheck_player_market.opportunities j ON true JOIN public.teams t ON t.id=j.team_id
 WHERE p.user_id=hoopcheck_player_market.actor() AND p.enabled IS TRUE
 AND hoopcheck_player_market.eligible(p.user_id,ARRAY['player'])
 AND hoopcheck_player_market.job_visible(j.id,p.user_id)
 AND (p.position='' OR lower(btrim(j.position))=lower(p.position))
 AND (p.country='' OR lower(btrim(t.country))=lower(p.country))
 AND NOT EXISTS(SELECT FROM hoopcheck_player_market.dismissed_alerts d WHERE d.user_id=p.user_id AND d.opportunity_id=j.id)
 AND NOT EXISTS(SELECT FROM hoopcheck_player_market.applications x WHERE x.player_id=p.user_id AND x.opportunity_id=j.id)
 ORDER BY j.created_at DESC,j.id LIMIT greatest(1,least(coalesce(p_limit,24),50)) OFFSET greatest(0,least(coalesce(p_offset,0),10000))
$fn$;
CREATE FUNCTION hoopcheck_player_market.dismiss_alert(p_job uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE a uuid:=hoopcheck_player_market.actor();
BEGIN
 IF NOT hoopcheck_player_market.eligible(a,ARRAY['player']) OR NOT hoopcheck_player_market.job_visible(p_job,a) THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_player_market.alert_preferences p WHERE p.user_id=a AND p.enabled) THEN RETURN false; END IF;
 INSERT INTO hoopcheck_player_market.dismissed_alerts(user_id,opportunity_id) VALUES(a,p_job) ON CONFLICT DO NOTHING;
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.set_alert_preferences(boolean,text,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_player_market.my_alert_preferences() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_player_market.my_matching_alerts(integer,integer) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_player_market.dismiss_alert(uuid) FROM PUBLIC,anon,authenticated,service_role;
