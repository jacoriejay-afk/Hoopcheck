-- Source-only promotion of the exact reviewed competition-division rollback candidate.
-- All new database/API/UI gates default off; separate authorized installation and activation required.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
DO $guard$
DECLARE x record;
BEGIN
 FOR x IN SELECT * FROM (VALUES
 ('hoopcheck_player_market.discover(text,text,integer,integer)'::regprocedure,'a95af0a66369ea6987f7b98303ba9c85','s'),
 ('hoopcheck_player_market.jobs(text,integer,integer)'::regprocedure,'5d76f165a8d6bef1bd05ee92b86edd28','s'),
 ('hoopcheck_player_market.execute_operation(jsonb)'::regprocedure,'60864abae92189963b5303c70ea59fea','v'),
 ('hoopcheck_player_market.job_visible(uuid,uuid)'::regprocedure,'b68064d445b69d89fdb78e7f6dfe4108','s')
 ) v(id,digest,vol)
 LOOP
 IF NOT EXISTS(SELECT FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner WHERE p.oid=x.id AND md5(p.prosrc)=x.digest AND NOT p.prosecdef AND p.provolatile::text=x.vol AND r.rolname='postgres' AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres,hoopcheck_market_executor=X/postgres}') THEN RAISE EXCEPTION 'Market live contract drift'; END IF;
 END LOOP;
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid='public.player_market_execute(jsonb)'::regprocedure AND md5(p.prosrc)='248ea268eaf0d0e084696044727971d0' AND p.prosecdef AND pg_get_userbyid(p.proowner)='hoopcheck_market_executor' AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{hoopcheck_market_executor=X/hoopcheck_market_executor,authenticated=X/hoopcheck_market_executor}') THEN RAISE EXCEPTION 'Market Premium gateway drift'; END IF;
 IF has_column_privilege('hoopcheck_market_executor','public.profiles','gender','SELECT') THEN RAISE EXCEPTION 'Unexpected private gender access'; END IF;
END $guard$;
-- Private per-feature activation; installing these read functions alone cannot expose them.
CREATE TABLE hoopcheck_player_market.division_config (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_player_market.division_config(singleton) VALUES(true);
ALTER TABLE hoopcheck_player_market.division_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_player_market.division_config FROM PUBLIC,anon,authenticated,service_role,hoopcheck_market_executor;
GRANT SELECT (enabled) ON hoopcheck_player_market.division_config TO hoopcheck_market_executor;
CREATE POLICY market_division_config_read ON hoopcheck_player_market.division_config FOR SELECT TO hoopcheck_market_executor USING(singleton);
-- Division is competition classification only. Never read or infer from gender, name or profile basketball_type.
-- The helper's sole output is already eligible/consented player's verified current competition,
-- no team ID, gender, private fields or profile record. Restrict EXECUTE to private executor.
CREATE FUNCTION hoopcheck_player_market.verified_market_competition(p_player uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT CASE WHEN t.basketball_type IN ('mens','womens') AND
             (p.selected_womens_team_id IS NULL OR (t.basketball_type='womens' AND
                EXISTS(SELECT 1 FROM public.womens_teams w WHERE w.id=p.selected_womens_team_id AND w.active IS TRUE)))
             THEN t.basketball_type END
 FROM public.profiles p
 JOIN public.teams t ON t.id=coalesce(p.selected_womens_team_id,p.selected_team_id) AND t.active IS TRUE
 CROSS JOIN (SELECT hoopcheck_player_market.actor() AS id) viewer
 WHERE p.id=p_player AND viewer.id IS NOT NULL
 AND hoopcheck_player_market.caller_has_active_premium()
 AND EXISTS(SELECT FROM hoopcheck_player_market.division_config WHERE enabled)
 AND p.profile_visibility='public' AND hoopcheck_player_market.eligible(p.id,ARRAY['player'])
 AND hoopcheck_player_market.unblocked(viewer.id,p.id)
 AND EXISTS (SELECT FROM hoopcheck_player_market.availability a WHERE a.player_id=p.id AND a.expires_at>now())
 AND p.player_verified IS TRUE AND p.selected_team_verified IS TRUE AND p.free_agent IS NOT TRUE
 AND (p.selected_team_id IS NULL OR p.selected_womens_team_id IS NULL OR p.selected_team_id=p.selected_womens_team_id)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.verified_market_competition(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.verified_market_competition(uuid) TO hoopcheck_market_executor;
-- Public canonical team competition column only. Never grant additional profile column privileges.
GRANT SELECT (basketball_type) ON public.teams TO hoopcheck_market_executor;
CREATE FUNCTION hoopcheck_player_market.discover_division(p_position text,p_region text,p_limit integer,p_offset integer,p_division text)
RETURNS TABLE(player_id uuid,username text,display_name text,"position" text,years_pro integer,available_from date,expires_at timestamptz,division text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT p.id,p.username,p.display_name,p.position,p.years_pro,a.available_from,a.expires_at,competition.division
 FROM hoopcheck_player_market.availability a JOIN public.profiles p ON p.id=a.player_id
 CROSS JOIN (SELECT hoopcheck_player_market.actor() AS id) viewer
 CROSS JOIN LATERAL (SELECT hoopcheck_player_market.verified_market_competition(p.id) AS division) competition
 WHERE viewer.id IS NOT NULL AND p.profile_visibility='public' AND hoopcheck_player_market.eligible(p.id,ARRAY['player'])
 AND hoopcheck_player_market.unblocked(viewer.id,p.id) AND a.expires_at>now()
 AND EXISTS(SELECT FROM hoopcheck_player_market.division_config WHERE enabled)
 AND p_division IN ('all','mens','womens') AND (p_division='all' OR competition.division=p_division)
 AND char_length(coalesce(p_position,''))<=40 AND char_length(coalesce(p_region,''))<=80
 AND (nullif(btrim(p_position),'') IS NULL OR lower(btrim(p.position))=lower(btrim(p_position)))
 AND (nullif(btrim(p_region),'') IS NULL OR EXISTS(SELECT 1 FROM unnest(a.preferred_regions) v WHERE lower(btrim(v))=lower(btrim(p_region))))
 ORDER BY a.available_from,p.id LIMIT greatest(1,least(coalesce(p_limit,24),50)) OFFSET greatest(0,least(coalesce(p_offset,0),10000))
$f$;
CREATE FUNCTION hoopcheck_player_market.jobs_division(p_position text,p_limit integer,p_offset integer,p_division text)
RETURNS TABLE(id uuid,team_name text,country text,title text,"position" text,description text,deadline timestamptz,recruiter_username text,recruiter_display_name text,recruiter_role text,division text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $f$
 SELECT j.id,t.name,t.country,j.title,j.position,j.description,j.deadline,card.username,card.display_name,card.account_type,CASE WHEN t.basketball_type IN ('mens','womens') THEN t.basketball_type END AS division FROM hoopcheck_player_market.opportunities j
 JOIN public.teams t ON t.id=j.team_id
 LEFT JOIN LATERAL hoopcheck_player_market.pm_public_recruiter_card(j.recruiter_id) AS card ON true
 WHERE hoopcheck_player_market.job_visible(j.id,hoopcheck_player_market.actor())
 AND EXISTS(SELECT FROM hoopcheck_player_market.division_config WHERE enabled)
 AND p_division IN ('all','mens','womens') AND (p_division='all' OR t.basketball_type=p_division)
 AND char_length(coalesce(p_position,''))<=40 AND (nullif(btrim(p_position),'') IS NULL OR lower(btrim(j.position))=lower(btrim(p_position)))
 ORDER BY j.deadline,j.id LIMIT greatest(1,least(coalesce(p_limit,24),50)) OFFSET greatest(0,least(coalesce(p_offset,0),10000))
$f$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.discover_division(text,text,integer,integer,text),hoopcheck_player_market.jobs_division(text,integer,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_player_market.discover_division(text,text,integer,integer,text),hoopcheck_player_market.jobs_division(text,integer,integer,text) TO hoopcheck_market_executor;
-- Exact legacy dispatcher preserved except two explicit read operations and shared existing quotas.
CREATE OR REPLACE FUNCTION hoopcheck_player_market.execute_operation(p_operation jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE a uuid:=hoopcheck_player_market.actor(); op text:=p_operation->>'action'; out_data jsonb; caller_role text; expected_keys text[]; field text;
BEGIN
 IF a IS NULL OR jsonb_typeof(p_operation) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT account_type INTO caller_role FROM public.profiles WHERE id=a;
 IF op IN ('discover_division','jobs_division') AND NOT EXISTS(SELECT FROM hoopcheck_player_market.division_config WHERE enabled) THEN RAISE EXCEPTION 'Division filtering unavailable' USING ERRCODE='42501'; END IF;
 IF caller_role IS NULL OR caller_role NOT IN ('player','coach','agent','scout','manager') THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF (op IN ('my_applications','set_availability','apply','withdraw','my_alert_preferences','set_alert_preferences','my_matching_alerts','dismiss_alert') AND caller_role<>'player')
 OR (op IN ('save_player','recruiter_teams','recruiter_jobs','recruiter_applicants','draft_job','close_job','recruiter_transition','set_publish_opt_in') AND caller_role='player')
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 expected_keys:=CASE op
 WHEN 'discover_division' THEN ARRAY['action','position','region','offset','division']
 WHEN 'jobs_division' THEN ARRAY['action','position','offset','division']
 WHEN 'discover' THEN ARRAY['action','position','region','offset']
 WHEN 'jobs' THEN ARRAY['action','position','offset']
 WHEN 'my_applications' THEN ARRAY['action']
 WHEN 'set_availability' THEN ARRAY['action','days','regions','from']
 WHEN 'apply' THEN ARRAY['action','jobId','shareConsent']
 WHEN 'withdraw' THEN ARRAY['action','applicationId']
 WHEN 'save_job' THEN ARRAY['action','jobId','save']
 WHEN 'save_player' THEN ARRAY['action','playerId','save']
 WHEN 'recruiter_teams' THEN ARRAY['action']
 WHEN 'recruiter_jobs' THEN ARRAY['action','offset']
 WHEN 'recruiter_applicants' THEN ARRAY['action','jobId','offset']
 WHEN 'draft_job' THEN ARRAY['action','teamId','title','position','description','deadline']
 WHEN 'close_job' THEN ARRAY['action','jobId','filled']
 WHEN 'recruiter_transition' THEN ARRAY['action','applicationId','status']
 WHEN 'my_alert_preferences' THEN ARRAY['action']
 WHEN 'set_alert_preferences' THEN ARRAY['action','enabled','position','country']
 WHEN 'my_matching_alerts' THEN ARRAY['action','offset']
 WHEN 'dismiss_alert' THEN ARRAY['action','jobId']
WHEN 'set_publish_opt_in' THEN ARRAY['action','publish'] ELSE NULL END;
 IF (p_operation ? 'background' AND (jsonb_typeof(p_operation->'background') IS DISTINCT FROM 'boolean' OR op NOT IN ('discover','jobs','my_applications','recruiter_teams','recruiter_jobs','recruiter_applicants','my_alert_preferences','my_matching_alerts'))) OR expected_keys IS NULL OR NOT (p_operation ?& expected_keys)
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_operation) AS k(key) WHERE NOT (k.key=ANY(expected_keys)) AND k.key<>'background')
 THEN RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023'; END IF;
 FOREACH field IN ARRAY expected_keys LOOP
  IF field IN ('offset','days') THEN
   IF jsonb_typeof(p_operation->field) IS DISTINCT FROM 'number' OR (p_operation->>field)!~'^[0-9]{1,5}$'
   THEN RAISE EXCEPTION 'Invalid number' USING ERRCODE='22023'; END IF;
   IF (p_operation->>field)::integer>(CASE WHEN field='days' THEN 90 ELSE 10000 END)
   THEN RAISE EXCEPTION 'Invalid number' USING ERRCODE='22023'; END IF;
  ELSIF field IN ('shareConsent','save','filled','enabled') THEN
   IF jsonb_typeof(p_operation->field) IS DISTINCT FROM 'boolean' OR (field='shareConsent' AND p_operation->field IS DISTINCT FROM 'true'::jsonb)
   THEN RAISE EXCEPTION 'Invalid consent or boolean' USING ERRCODE='22023'; END IF;
  ELSIF field='publish' THEN
  IF jsonb_typeof(p_operation->field) IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid consent or boolean' USING ERRCODE='22023'; END IF;
  ELSIF field='regions' THEN
   IF jsonb_typeof(p_operation->field) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid regions' USING ERRCODE='22023'; END IF;
   IF jsonb_array_length(p_operation->field)>12 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_operation->field) AS item(v) WHERE jsonb_typeof(item.v)<>'string' OR char_length(btrim(item.v#>>'{}')) NOT BETWEEN 1 AND 80)
   THEN RAISE EXCEPTION 'Invalid regions' USING ERRCODE='22023'; END IF;
  ELSIF field='from' AND p_operation->field='null'::jsonb THEN
   CONTINUE;
  ELSE
   IF jsonb_typeof(p_operation->field) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'Invalid string' USING ERRCODE='22023'; END IF;
   IF field IN ('jobId','applicationId','playerId','teamId') AND (p_operation->>field)!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   THEN RAISE EXCEPTION 'Invalid identifier' USING ERRCODE='22023'; END IF;
   IF field IN ('position','region','country','title','description') AND char_length(p_operation->>field)>(CASE field WHEN 'position' THEN 40 WHEN 'title' THEN 120 WHEN 'description' THEN 4000 ELSE 80 END)
   THEN RAISE EXCEPTION 'Invalid string length' USING ERRCODE='22023'; END IF;
   IF field='division' AND (p_operation->>field) NOT IN ('all','mens','womens') THEN RAISE EXCEPTION 'Invalid division' USING ERRCODE='22023'; END IF;
   IF field='status' AND (p_operation->>field) NOT IN ('viewed','shortlisted','closed')
   THEN RAISE EXCEPTION 'Invalid transition' USING ERRCODE='22023'; END IF;
   IF field='from' AND (p_operation->>field)!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
   THEN RAISE EXCEPTION 'Invalid date' USING ERRCODE='22023'; END IF;
   IF field='deadline' AND (p_operation->>field)!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$'
   THEN RAISE EXCEPTION 'Invalid deadline' USING ERRCODE='22023'; END IF;
  END IF;
 END LOOP;
 IF op='set_availability' AND ((p_operation->>'days')::integer=0 AND (p_operation->'from'<>'null'::jsonb OR jsonb_array_length(p_operation->'regions')<>0)
 OR (p_operation->>'days')::integer>0 AND p_operation->'from'='null'::jsonb)
 THEN RAISE EXCEPTION 'Invalid availability' USING ERRCODE='22023'; END IF;
 -- Reserve in the same transaction, after identity, role and input checks.
 -- Opt-outs and other privacy-reducing actions must remain available even
 -- without a quota configuration or after the actor exhausts a quota.
 -- The gateway must independently limit abusive attempts (rolled-back
 -- transactions do not consume this committed-operation quota).
 IF NOT (
  op IN ('withdraw','close_job','dismiss_alert')
  OR (op='set_publish_opt_in' AND (p_operation->>'publish')::boolean IS FALSE)
  OR (op='set_availability' AND (p_operation->>'days')::integer=0)
  OR (op IN ('save_job','save_player') AND (p_operation->>'save')::boolean IS FALSE)
  OR (op='set_alert_preferences' AND (p_operation->>'enabled')::boolean IS FALSE)
  OR (op='recruiter_transition' AND p_operation->>'status'='closed')
 ) THEN
  -- Background/polling refresh reads do not drain the 200/day user read quota.
  -- They consume a separate background budget (consume_background_refresh,
  -- 1000/day per action) so polling cannot exhaust a user's user-initiated
  -- quota. Only the whitelisted read-only refresh operations may use the
  -- background budget; writes and all other operations always consume the
  -- user quota. A client that marks every read as background is bounded by
  -- the background cap and gains no additional data (background reads return
  -- the same rows as user reads).
  IF (p_operation->>'background')='true' AND op IN ('discover','jobs','my_applications','recruiter_teams','recruiter_jobs','recruiter_applicants','my_alert_preferences','my_matching_alerts') THEN
    IF NOT hoopcheck_player_market.consume_background_refresh(op)
    THEN RAISE EXCEPTION 'Background refresh quota unavailable or exhausted' USING ERRCODE='54000'; END IF;
  ELSIF NOT hoopcheck_player_market.consume_operation_quota(CASE op WHEN 'discover_division' THEN 'discover' WHEN 'jobs_division' THEN 'jobs' ELSE op END)
  THEN RAISE EXCEPTION 'Operation quota unavailable or exhausted' USING ERRCODE='54000'; END IF;
 END IF;

 CASE op
 WHEN 'discover_division' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.discover_division(p_operation->>'position',p_operation->>'region',24,(p_operation->>'offset')::integer,p_operation->>'division') x;
 WHEN 'jobs_division' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.jobs_division(p_operation->>'position',24,(p_operation->>'offset')::integer,p_operation->>'division') x;
 WHEN 'discover' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.discover(p_operation->>'position',p_operation->>'region',24,(p_operation->>'offset')::integer) x;
 WHEN 'jobs' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.jobs(p_operation->>'position',24,(p_operation->>'offset')::integer) x;
 WHEN 'my_applications' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.my_applications() x;
 WHEN 'set_availability' THEN
  PERFORM hoopcheck_player_market.set_availability((p_operation->>'days')::integer,ARRAY(SELECT jsonb_array_elements_text(p_operation->'regions')),(p_operation->>'from')::date);
  out_data:='null'::jsonb;
WHEN 'set_publish_opt_in' THEN
PERFORM hoopcheck_player_market.set_publish_opt_in((p_operation->>'publish')::boolean);
out_data:='null'::jsonb;
 WHEN 'apply' THEN out_data:=to_jsonb(hoopcheck_player_market.apply((p_operation->>'jobId')::uuid,(p_operation->>'shareConsent')::boolean));
 WHEN 'withdraw' THEN out_data:=to_jsonb(hoopcheck_player_market.withdraw((p_operation->>'applicationId')::uuid));
 WHEN 'save_job' THEN PERFORM hoopcheck_player_market.save_job((p_operation->>'jobId')::uuid,(p_operation->>'save')::boolean); out_data:='null'::jsonb;
 WHEN 'save_player' THEN PERFORM hoopcheck_player_market.save_player((p_operation->>'playerId')::uuid,(p_operation->>'save')::boolean); out_data:='null'::jsonb;
 WHEN 'recruiter_teams' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.recruiter_teams() x;
 WHEN 'recruiter_jobs' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.recruiter_jobs(24,(p_operation->>'offset')::integer) x;
 WHEN 'recruiter_applicants' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.recruiter_applicants((p_operation->>'jobId')::uuid,24,(p_operation->>'offset')::integer) x;
 WHEN 'draft_job' THEN out_data:=to_jsonb(hoopcheck_player_market.draft_job((p_operation->>'teamId')::uuid,p_operation->>'title',p_operation->>'position',p_operation->>'description',(p_operation->>'deadline')::timestamptz));
 WHEN 'close_job' THEN out_data:=to_jsonb(hoopcheck_player_market.close_job((p_operation->>'jobId')::uuid,(p_operation->>'filled')::boolean));
 WHEN 'recruiter_transition' THEN out_data:=to_jsonb(hoopcheck_player_market.recruiter_transition((p_operation->>'applicationId')::uuid,p_operation->>'status'));
 WHEN 'my_alert_preferences' THEN SELECT to_jsonb(x) INTO out_data FROM hoopcheck_player_market.my_alert_preferences() x;
 WHEN 'set_alert_preferences' THEN PERFORM hoopcheck_player_market.set_alert_preferences((p_operation->>'enabled')::boolean,p_operation->>'position',p_operation->>'country'); out_data:='null'::jsonb;
 WHEN 'my_matching_alerts' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.my_matching_alerts(24,(p_operation->>'offset')::integer) x;
 WHEN 'dismiss_alert' THEN out_data:=to_jsonb(hoopcheck_player_market.dismiss_alert((p_operation->>'jobId')::uuid));
 ELSE RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023';
 END CASE;
 RETURN out_data;
END $f$;
COMMIT;
