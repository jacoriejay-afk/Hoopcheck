-- REVIEW ONLY: restore contained schema definitions, not unsafe pre-containment ACLs.
-- This is a secure re-containment candidate; after live operation preserve quota usage and user data.
BEGIN;
SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s'; SET LOCAL search_path TO public;
REVOKE ALL ON FUNCTION public.player_market_execute(jsonb) FROM PUBLIC,anon,authenticated,service_role;
ALTER FUNCTION public.player_market_execute(jsonb) OWNER TO postgres;
ALTER FUNCTION public.player_market_execute(jsonb) SECURITY INVOKER;
DROP POLICY pm_executor_profile_read ON public.profiles;
DROP POLICY pm_executor_team_read ON public.teams;
ALTER POLICY "pm_alert_preferences_delete" ON hoopcheck_player_market."alert_preferences" TO authenticated USING ((user_id = auth.uid()));
ALTER POLICY "pm_alert_preferences_insert" ON hoopcheck_player_market."alert_preferences" TO authenticated WITH CHECK ((user_id = auth.uid()));
ALTER POLICY "pm_alert_preferences_select" ON hoopcheck_player_market."alert_preferences" TO authenticated USING ((user_id = auth.uid()));
ALTER POLICY "pm_alert_preferences_update" ON hoopcheck_player_market."alert_preferences" TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));
ALTER POLICY "pm_applications_insert" ON hoopcheck_player_market."applications" TO authenticated WITH CHECK ((player_id = auth.uid()));
ALTER POLICY "pm_applications_select" ON hoopcheck_player_market."applications" TO authenticated USING (((player_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM hoopcheck_player_market.opportunities o
  WHERE ((o.id = applications.opportunity_id) AND (o.recruiter_id = auth.uid()))))));
ALTER POLICY "pm_applications_update" ON hoopcheck_player_market."applications" TO authenticated USING (((player_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM hoopcheck_player_market.opportunities o
  WHERE ((o.id = applications.opportunity_id) AND (o.recruiter_id = auth.uid())))))) WITH CHECK (((player_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM hoopcheck_player_market.opportunities o
  WHERE ((o.id = applications.opportunity_id) AND (o.recruiter_id = auth.uid()))))));
ALTER POLICY "pm_availability_delete" ON hoopcheck_player_market."availability" TO authenticated USING ((player_id = auth.uid()));
ALTER POLICY "pm_availability_insert" ON hoopcheck_player_market."availability" TO authenticated WITH CHECK ((player_id = auth.uid()));
ALTER POLICY "pm_availability_select" ON hoopcheck_player_market."availability" TO authenticated USING (((player_id = auth.uid()) OR ((expires_at > now()) AND (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = availability.player_id) AND (p.profile_visibility = 'public'::text) AND hoopcheck_player_market.eligible(p.id, ARRAY['player'::text]) AND hoopcheck_player_market.unblocked(auth.uid(), p.id)))))));
ALTER POLICY "pm_availability_update" ON hoopcheck_player_market."availability" TO authenticated USING ((player_id = auth.uid())) WITH CHECK ((player_id = auth.uid()));
ALTER POLICY "pm_dismissed_alerts_delete" ON hoopcheck_player_market."dismissed_alerts" TO authenticated USING ((user_id = auth.uid()));
ALTER POLICY "pm_dismissed_alerts_insert" ON hoopcheck_player_market."dismissed_alerts" TO authenticated WITH CHECK ((user_id = auth.uid()));
ALTER POLICY "pm_dismissed_alerts_select" ON hoopcheck_player_market."dismissed_alerts" TO authenticated USING ((user_id = auth.uid()));
ALTER POLICY "pm_dismissed_alerts_update" ON hoopcheck_player_market."dismissed_alerts" TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));
ALTER POLICY "pm_bg_counters_insert" ON hoopcheck_player_market."operation_background_counters" TO authenticated WITH CHECK ((actor_id = auth.uid()));
ALTER POLICY "pm_bg_counters_select" ON hoopcheck_player_market."operation_background_counters" TO authenticated USING ((actor_id = auth.uid()));
ALTER POLICY "pm_bg_counters_update" ON hoopcheck_player_market."operation_background_counters" TO authenticated USING ((actor_id = auth.uid())) WITH CHECK ((actor_id = auth.uid()));
ALTER POLICY "pm_quota_counters_insert" ON hoopcheck_player_market."operation_quota_counters" TO authenticated WITH CHECK ((actor_id = auth.uid()));
ALTER POLICY "pm_quota_counters_select" ON hoopcheck_player_market."operation_quota_counters" TO authenticated USING ((actor_id = auth.uid()));
ALTER POLICY "pm_quota_counters_update" ON hoopcheck_player_market."operation_quota_counters" TO authenticated USING ((actor_id = auth.uid())) WITH CHECK ((actor_id = auth.uid()));
ALTER POLICY "pm_quota_limits_select" ON hoopcheck_player_market."operation_quota_limits" TO authenticated USING (true);
ALTER POLICY "pm_opportunities_insert" ON hoopcheck_player_market."opportunities" TO authenticated WITH CHECK ((recruiter_id = auth.uid()));
ALTER POLICY "pm_opportunities_select" ON hoopcheck_player_market."opportunities" TO authenticated USING (((recruiter_id = auth.uid()) OR ((status = 'active'::text) AND (deadline > now()) AND (vacancy_verified_at IS NOT NULL) AND (moderation_approved_at IS NOT NULL) AND (NOT upfront_fee_required) AND (EXISTS ( SELECT 1
   FROM hoopcheck_player_market.recruiter_authorizations a
  WHERE ((a.recruiter_id = opportunities.recruiter_id) AND (a.team_id = opportunities.team_id) AND (a.expires_at > now())))) AND (EXISTS ( SELECT 1
   FROM teams t
  WHERE ((t.id = opportunities.team_id) AND (t.active IS TRUE)))) AND (hoopcheck_player_market.recruiter_eligible(recruiter_id) OR hoopcheck_player_market.recruiter_publishable(recruiter_id)) AND hoopcheck_player_market.unblocked(auth.uid(), recruiter_id))));
ALTER POLICY "pm_opportunities_update" ON hoopcheck_player_market."opportunities" TO authenticated USING ((recruiter_id = auth.uid())) WITH CHECK ((recruiter_id = auth.uid()));
ALTER POLICY "pm_recruiter_authorizations_select" ON hoopcheck_player_market."recruiter_authorizations" TO authenticated USING (((recruiter_id = auth.uid()) OR (expires_at > now())));
ALTER POLICY "pm_publish_opt_in_delete" ON hoopcheck_player_market."recruiter_publish_opt_in" TO authenticated USING ((recruiter_id = auth.uid()));
ALTER POLICY "pm_publish_opt_in_insert" ON hoopcheck_player_market."recruiter_publish_opt_in" TO authenticated WITH CHECK ((recruiter_id = auth.uid()));
ALTER POLICY "pm_publish_opt_in_select" ON hoopcheck_player_market."recruiter_publish_opt_in" TO authenticated USING ((recruiter_id = auth.uid()));
ALTER POLICY "pm_saved_opportunities_delete" ON hoopcheck_player_market."saved_opportunities" TO authenticated USING ((user_id = auth.uid()));
ALTER POLICY "pm_saved_opportunities_insert" ON hoopcheck_player_market."saved_opportunities" TO authenticated WITH CHECK ((user_id = auth.uid()));
ALTER POLICY "pm_saved_opportunities_select" ON hoopcheck_player_market."saved_opportunities" TO authenticated USING ((user_id = auth.uid()));
ALTER POLICY "pm_saved_opportunities_update" ON hoopcheck_player_market."saved_opportunities" TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));
ALTER POLICY "pm_saved_players_delete" ON hoopcheck_player_market."saved_players" TO authenticated USING ((user_id = auth.uid()));
ALTER POLICY "pm_saved_players_insert" ON hoopcheck_player_market."saved_players" TO authenticated WITH CHECK ((user_id = auth.uid()));
ALTER POLICY "pm_saved_players_select" ON hoopcheck_player_market."saved_players" TO authenticated USING ((user_id = auth.uid()));
ALTER POLICY "pm_saved_players_update" ON hoopcheck_player_market."saved_players" TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));
CREATE OR REPLACE FUNCTION hoopcheck_player_market.actor()
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
SELECT p.id FROM public.profiles p
WHERE p.id=auth.uid() AND p.is_adult IS TRUE AND p.moderation_status='normal'
AND p.account_type IN ('player','coach','agent','scout','manager')
AND auth.jwt()->>'role'='authenticated'
AND coalesce(auth.jwt()->>'is_anonymous','false')='false'
AND NOT (auth.jwt() ? 'client_id')
AND public.confirm_active_account_session() IS TRUE
AND hoopcheck_security.mfa_satisfied() IS TRUE
AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p.id AND d.status IN ('pending','processing','failed','completed'))
$function$
;
CREATE OR REPLACE FUNCTION hoopcheck_player_market.apply(p_job uuid, p_share boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE a uuid:=hoopcheck_player_market.actor(); result uuid;
BEGIN
 IF p_share IS DISTINCT FROM true OR NOT hoopcheck_player_market.eligible(a,ARRAY['player']) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM hoopcheck_player_market.opportunities WHERE id=p_job FOR UPDATE;
 IF NOT hoopcheck_player_market.job_visible(p_job,a) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO hoopcheck_player_market.applications(opportunity_id,player_id,share_consented_at) VALUES(p_job,a,now()) RETURNING id INTO result;
 RETURN result;
END $function$
;
CREATE OR REPLACE FUNCTION hoopcheck_player_market.eligible(p_id uuid, p_roles text[])
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
SELECT CASE
WHEN cardinality(p_roles)>0 AND p_roles <@ ARRAY['coach','agent','scout','manager']::text[]
THEN hoopcheck_player_market.recruiter_eligible(p_id)
ELSE EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_id AND p.account_type=ANY(p_roles)
AND p.is_adult IS TRUE AND p.moderation_status='normal'
AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p.id AND d.status IN ('pending','processing','failed','completed')))
END
$function$
;
CREATE OR REPLACE FUNCTION hoopcheck_player_market.execute_operation(p_operation jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE a uuid:=hoopcheck_player_market.actor(); op text:=p_operation->>'action'; out_data jsonb; caller_role text; expected_keys text[]; field text;
BEGIN
 IF a IS NULL OR jsonb_typeof(p_operation) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 SELECT account_type INTO caller_role FROM public.profiles WHERE id=a;
 IF caller_role IS NULL OR caller_role NOT IN ('player','coach','agent','scout','manager') THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF (op IN ('my_applications','set_availability','apply','withdraw','my_alert_preferences','set_alert_preferences','my_matching_alerts','dismiss_alert') AND caller_role<>'player')
 OR (op IN ('save_player','recruiter_teams','recruiter_jobs','recruiter_applicants','draft_job','close_job','recruiter_transition') AND caller_role='player')
 THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 expected_keys:=CASE op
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
 IF expected_keys IS NULL OR NOT (p_operation ?& expected_keys)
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
  IF jsonb_typeof(p_operation->field) NOT IN ('boolean','string') THEN RAISE EXCEPTION 'Invalid consent or boolean' USING ERRCODE='22023'; END IF;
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
  op IN ('withdraw','close_job','dismiss_alert','set_publish_opt_in')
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
  ELSIF NOT hoopcheck_player_market.consume_operation_quota(op)
  THEN RAISE EXCEPTION 'Operation quota unavailable or exhausted' USING ERRCODE='54000'; END IF;
 END IF;

 CASE op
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
END $function$
;
CREATE OR REPLACE FUNCTION hoopcheck_player_market.job_visible(p_job uuid, p_viewer uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT p_viewer IS NOT NULL AND p_viewer=hoopcheck_player_market.actor() AND EXISTS(
 SELECT 1 FROM hoopcheck_player_market.opportunities j
 JOIN hoopcheck_player_market.recruiter_authorizations a USING(recruiter_id,team_id)
 JOIN public.teams t ON t.id=j.team_id
 WHERE j.id=p_job AND j.status='active' AND j.deadline>now()
 AND j.vacancy_verified_at IS NOT NULL AND j.moderation_approved_at IS NOT NULL AND NOT j.upfront_fee_required
 AND a.expires_at>now() AND t.active IS TRUE AND (hoopcheck_player_market.recruiter_eligible(j.recruiter_id) OR hoopcheck_player_market.recruiter_publishable(j.recruiter_id))
 AND hoopcheck_player_market.unblocked(p_viewer,j.recruiter_id))
$function$
;
CREATE OR REPLACE FUNCTION hoopcheck_player_market.pm_public_recruiter_card(p_recruiter uuid)
 RETURNS TABLE(recruiter_id uuid, username text, display_name text, account_type text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT p.id, p.username, p.display_name, p.account_type FROM public.profiles p
WHERE p.id=p_recruiter AND hoopcheck_player_market.recruiter_publishable(p_recruiter)
$function$
;
CREATE OR REPLACE FUNCTION hoopcheck_player_market.recruiter_publishable(p_recruiter uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT EXISTS(
SELECT 1 FROM hoopcheck_player_market.recruiter_publish_opt_in o
JOIN public.profiles p ON p.id=o.recruiter_id
WHERE o.recruiter_id=p_recruiter
AND p.account_type=ANY(ARRAY['coach','agent','scout','manager'])
AND p.is_adult IS TRUE AND p.moderation_status='normal'
AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=p.id AND d.status IN ('pending','processing','failed','completed'))
)
$function$
;
CREATE OR REPLACE FUNCTION hoopcheck_player_market.set_publish_opt_in(p_publish boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE a uuid:=hoopcheck_player_market.actor();
BEGIN
IF a IS NULL OR p_publish IS NULL OR NOT hoopcheck_player_market.eligible(a,ARRAY['coach','agent','scout','manager']) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
IF NOT p_publish THEN DELETE FROM hoopcheck_player_market.recruiter_publish_opt_in WHERE recruiter_id=a; RETURN; END IF;
INSERT INTO hoopcheck_player_market.recruiter_publish_opt_in(recruiter_id) VALUES(a) ON CONFLICT (recruiter_id) DO NOTHING;
END $function$
;
CREATE OR REPLACE FUNCTION hoopcheck_player_market.unblocked(a uuid, b uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT a IS NOT NULL AND b IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.user_blocks x WHERE (x.blocker_id=a AND x.blocked_id=b) OR (x.blocker_id=b AND x.blocked_id=a))
$function$
;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_player_market FROM hoopcheck_market_executor;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_player_market FROM hoopcheck_market_executor;
REVOKE SELECT (id,is_adult,moderation_status,account_type,profile_visibility,username,display_name,position,years_pro) ON public.profiles FROM hoopcheck_market_executor;
REVOKE SELECT (id,name,country,active) ON public.teams FROM hoopcheck_market_executor;
REVOKE USAGE ON SCHEMA hoopcheck_player_market,public FROM hoopcheck_market_executor;
DROP FUNCTION hoopcheck_player_market.lock_visible_job(uuid);
DROP FUNCTION hoopcheck_player_market.deletion_blocked(uuid);
DROP FUNCTION hoopcheck_player_market.caller_session_ok();
DROP FUNCTION hoopcheck_player_market.caller_uid();
-- Preserve committed quota counters if the feature has ever been used.
DELETE FROM hoopcheck_player_market.operation_quota_limits WHERE action='set_publish_opt_in' AND NOT EXISTS(SELECT 1 FROM hoopcheck_player_market.operation_quota_counters WHERE action='set_publish_opt_in');
-- Restore the original quota action constraint only when no committed opt-in counters exist.
DO $quota$ BEGIN IF NOT EXISTS(SELECT 1 FROM hoopcheck_player_market.operation_quota_limits WHERE action='set_publish_opt_in') THEN
ALTER TABLE hoopcheck_player_market.operation_quota_limits DROP CONSTRAINT operation_quota_limits_action_check;
ALTER TABLE hoopcheck_player_market.operation_quota_limits ADD CONSTRAINT operation_quota_limits_action_check CHECK ((action = ANY (ARRAY['discover'::text, 'jobs'::text, 'my_applications'::text, 'set_availability'::text, 'apply'::text, 'withdraw'::text, 'save_job'::text, 'save_player'::text, 'recruiter_teams'::text, 'recruiter_jobs'::text, 'recruiter_applicants'::text, 'draft_job'::text, 'close_job'::text, 'recruiter_transition'::text, 'my_alert_preferences'::text, 'set_alert_preferences'::text, 'my_matching_alerts'::text, 'dismiss_alert'::text])));
END IF; END $quota$;
DROP ROLE hoopcheck_market_executor;
DO $guard$ BEGIN
IF current_user<>'postgres' OR (SELECT count(*) FROM pg_policies WHERE schemaname='hoopcheck_player_market')<>37 OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind IN ('r','p','v','m','f','S') AND (c.relkind<>'r' OR NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR pg_get_userbyid(c.relowner)<>'postgres')) OR EXISTS(SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND a.attacl IS NOT NULL) OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')) AND (p.prokind<>'f' OR pg_get_userbyid(p.proowner)<>'postgres')) THEN RAISE EXCEPTION 'Object topology drift'; END IF;
IF (jsonb_build_object('schema',(SELECT nspacl::text FROM pg_namespace WHERE nspname='hoopcheck_player_market'),'tables',(SELECT jsonb_agg(jsonb_build_array(c.relname,c.relacl::text) ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind='r'),'functions',(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),p.proacl::text,p.prosecdef) ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')))) IS DISTINCT FROM '{"schema":"{postgres=UC/postgres}","tables":[["alert_preferences","{postgres=arwdDxtm/postgres}"],["applications","{postgres=arwdDxtm/postgres}"],["availability","{postgres=arwdDxtm/postgres}"],["dismissed_alerts","{postgres=arwdDxtm/postgres}"],["operation_background_counters","{postgres=arwdDxtm/postgres}"],["operation_quota_counters","{postgres=arwdDxtm/postgres}"],["operation_quota_limits","{postgres=arwdDxtm/postgres}"],["opportunities","{postgres=arwdDxtm/postgres}"],["recruiter_authorizations","{postgres=arwdDxtm/postgres}"],["recruiter_publish_opt_in","{postgres=arwdDxtm/postgres}"],["saved_opportunities","{postgres=arwdDxtm/postgres}"],["saved_players","{postgres=arwdDxtm/postgres}"]],"functions":[["hoopcheck_player_market","actor","","{postgres=X/postgres}",false],["hoopcheck_player_market","apply","p_job uuid, p_share boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","close_job","p_job uuid, p_filled boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","consume_background_refresh","p_action text","{postgres=X/postgres}",false],["hoopcheck_player_market","consume_operation_quota","p_action text","{postgres=X/postgres}",false],["hoopcheck_player_market","discover","p_position text, p_region text, p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","dismiss_alert","p_job uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","draft_job","p_team uuid, p_title text, p_position text, p_description text, p_deadline timestamp with time zone","{postgres=X/postgres}",false],["hoopcheck_player_market","eligible","p_id uuid, p_roles text[]","{postgres=X/postgres}",false],["hoopcheck_player_market","execute_operation","p_operation jsonb","{postgres=X/postgres}",false],["hoopcheck_player_market","job_visible","p_job uuid, p_viewer uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","jobs","p_position text, p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","my_alert_preferences","","{postgres=X/postgres}",false],["hoopcheck_player_market","my_applications","","{postgres=X/postgres}",false],["hoopcheck_player_market","my_matching_alerts","p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","pm_public_recruiter_card","p_recruiter uuid","{postgres=X/postgres}",true],["hoopcheck_player_market","recruiter_applicants","p_job uuid, p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_eligible","p_recruiter uuid","{postgres=X/postgres}",true],["hoopcheck_player_market","recruiter_for","p_team uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_jobs","p_limit integer, p_offset integer","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_publishable","p_recruiter uuid","{postgres=X/postgres}",true],["hoopcheck_player_market","recruiter_teams","","{postgres=X/postgres}",false],["hoopcheck_player_market","recruiter_transition","p_application uuid, p_status text","{postgres=X/postgres}",false],["hoopcheck_player_market","save_job","p_job uuid, p_save boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","save_player","p_player uuid, p_save boolean","{postgres=X/postgres}",false],["hoopcheck_player_market","set_alert_preferences","p_enabled boolean, p_position text, p_country text","{postgres=X/postgres}",false],["hoopcheck_player_market","set_availability","p_days integer, p_regions text[], p_from date","{postgres=X/postgres}",false],["hoopcheck_player_market","set_publish_opt_in","p_publish boolean","{postgres=X/postgres}",true],["hoopcheck_player_market","unblocked","a uuid, b uuid","{postgres=X/postgres}",false],["hoopcheck_player_market","withdraw","p_application uuid","{postgres=X/postgres}",false],["public","player_market_execute","p_operation jsonb","{postgres=X/postgres}",false]]}'::jsonb THEN RAISE EXCEPTION 'Exact ACL snapshot mismatch'; END IF;
IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND ((tablename='account_deletion_requests' AND policyname IN ('Admins can read deletion requests','Users can read their own deletion request')) OR (tablename='user_blocks' AND policyname='user blocks own select')))<>3 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename IN ('account_deletion_requests','user_blocks') AND policyname='hoopcheck_deletion_freeze' AND permissive='RESTRICTIVE')<>2 OR NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='user_blocks' AND policyname='hoopcheck_opted_in_mfa' AND permissive='RESTRICTIVE') THEN RAISE EXCEPTION 'Shared protections absent'; END IF;
IF EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND ((tablename='account_deletion_requests' AND policyname='account_deletion_requests_pm_eligibility_read') OR (tablename='user_blocks' AND policyname='user_blocks_pm_bilateral_read'))) THEN RAISE EXCEPTION 'Shared market policy remains'; END IF;IF EXISTS(SELECT 1 FROM (VALUES ('anon'),('authenticated')) r(role) WHERE has_schema_privilege(r.role,'hoopcheck_player_market','USAGE,CREATE') OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='hoopcheck_player_market' OR (n.nspname='public' AND p.proname='player_market_execute')) AND has_function_privilege(r.role,p.oid,'EXECUTE')) OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hoopcheck_player_market' AND c.relkind='r' AND (has_table_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(r.role,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))) THEN RAISE EXCEPTION 'Effective market permissions remain'; END IF;
END $guard$;
ROLLBACK;
