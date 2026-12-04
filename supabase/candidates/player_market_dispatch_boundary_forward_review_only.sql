-- FORWARD REVIEW CANDIDATE ONLY. Requires the existing private dispatcher and
-- session/MFA actor; evaluate in a disposable transaction before any deployment.
-- No grants, policies, role changes, or activation. Existing invoker retained.
DO $guard$ BEGIN
 IF to_regprocedure('hoopcheck_player_market.execute_operation(jsonb)') IS NULL
 OR to_regprocedure('hoopcheck_player_market.actor()') IS NULL
 OR to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 THEN RAISE EXCEPTION 'Existing dispatcher and session/MFA baseline required'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION hoopcheck_player_market.execute_operation(p_operation jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $fn$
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
 WHEN 'dismiss_alert' THEN ARRAY['action','jobId'] ELSE NULL END;
 IF expected_keys IS NULL OR NOT (p_operation ?& expected_keys)
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_operation) AS k(key) WHERE NOT (k.key=ANY(expected_keys)))
 THEN RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023'; END IF;
 FOREACH field IN ARRAY expected_keys LOOP
  IF field IN ('offset','days') THEN
   IF jsonb_typeof(p_operation->field) IS DISTINCT FROM 'number' OR (p_operation->>field)!~'^[0-9]{1,5} WHEN 'discover' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.discover(p_operation->>'position',p_operation->>'region',24,(p_operation->>'offset')::integer) x;
 WHEN 'jobs' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.jobs(p_operation->>'position',24,(p_operation->>'offset')::integer) x;
 WHEN 'my_applications' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.my_applications() x;
 WHEN 'set_availability' THEN
  PERFORM hoopcheck_player_market.set_availability((p_operation->>'days')::integer,ARRAY(SELECT jsonb_array_elements_text(p_operation->'regions')),(p_operation->>'from')::date);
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
END $fn$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.execute_operation(jsonb) FROM PUBLIC,anon,authenticated,service_role;

   THEN RAISE EXCEPTION 'Invalid number' USING ERRCODE='22023'; END IF;
   IF (p_operation->>field)::integer>(CASE WHEN field='days' THEN 90 ELSE 10000 END)
   THEN RAISE EXCEPTION 'Invalid number' USING ERRCODE='22023'; END IF;
  ELSIF field IN ('shareConsent','save','filled','enabled') THEN
   IF jsonb_typeof(p_operation->field) IS DISTINCT FROM 'boolean' OR (field='shareConsent' AND p_operation->field IS DISTINCT FROM 'true'::jsonb)
   THEN RAISE EXCEPTION 'Invalid consent or boolean' USING ERRCODE='22023'; END IF;
  ELSIF field='regions' THEN
   IF jsonb_typeof(p_operation->field) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid regions' USING ERRCODE='22023'; END IF;
   IF jsonb_array_length(p_operation->field)>12 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_operation->field) AS item(v) WHERE jsonb_typeof(item.v)<>'string' OR char_length(btrim(item.v#>>'{}')) NOT BETWEEN 1 AND 80)
   THEN RAISE EXCEPTION 'Invalid regions' USING ERRCODE='22023'; END IF;
  ELSIF field='from' AND p_operation->field='null'::jsonb THEN
   CONTINUE;
  ELSE
   IF jsonb_typeof(p_operation->field) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'Invalid string' USING ERRCODE='22023'; END IF;
   IF field IN ('jobId','applicationId','playerId','teamId') AND (p_operation->>field)!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
 END LOOP;
 IF op='set_availability' AND ((p_operation->>'days')::integer=0 AND (p_operation->'from'<>'null'::jsonb OR jsonb_array_length(p_operation->'regions')<>0)
 OR (p_operation->>'days')::integer>0 AND p_operation->'from'='null'::jsonb)
 THEN RAISE EXCEPTION 'Invalid availability' USING ERRCODE='22023'; END IF;
 CASE op
 WHEN 'discover' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.discover(p_operation->>'position',p_operation->>'region',24,(p_operation->>'offset')::integer) x;
 WHEN 'jobs' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.jobs(p_operation->>'position',24,(p_operation->>'offset')::integer) x;
 WHEN 'my_applications' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.my_applications() x;
 WHEN 'set_availability' THEN
  PERFORM hoopcheck_player_market.set_availability((p_operation->>'days')::integer,ARRAY(SELECT jsonb_array_elements_text(p_operation->'regions')),(p_operation->>'from')::date);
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
END $fn$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.execute_operation(jsonb) FROM PUBLIC,anon,authenticated,service_role;

   THEN RAISE EXCEPTION 'Invalid identifier' USING ERRCODE='22023'; END IF;
   IF field IN ('position','region','country','title','description') AND char_length(p_operation->>field)>(CASE field WHEN 'position' THEN 40 WHEN 'title' THEN 120 WHEN 'description' THEN 4000 ELSE 80 END)
   THEN RAISE EXCEPTION 'Invalid string length' USING ERRCODE='22023'; END IF;
   IF field='status' AND (p_operation->>field) NOT IN ('viewed','shortlisted','closed')
   THEN RAISE EXCEPTION 'Invalid transition' USING ERRCODE='22023'; END IF;
   IF field='from' AND (p_operation->>field)!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}
 END LOOP;
 IF op='set_availability' AND ((p_operation->>'days')::integer=0 AND (p_operation->'from'<>'null'::jsonb OR jsonb_array_length(p_operation->'regions')<>0)
 OR (p_operation->>'days')::integer>0 AND p_operation->'from'='null'::jsonb)
 THEN RAISE EXCEPTION 'Invalid availability' USING ERRCODE='22023'; END IF;
 CASE op
 WHEN 'discover' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.discover(p_operation->>'position',p_operation->>'region',24,(p_operation->>'offset')::integer) x;
 WHEN 'jobs' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.jobs(p_operation->>'position',24,(p_operation->>'offset')::integer) x;
 WHEN 'my_applications' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.my_applications() x;
 WHEN 'set_availability' THEN
  PERFORM hoopcheck_player_market.set_availability((p_operation->>'days')::integer,ARRAY(SELECT jsonb_array_elements_text(p_operation->'regions')),(p_operation->>'from')::date);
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
END $fn$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.execute_operation(jsonb) FROM PUBLIC,anon,authenticated,service_role;

   THEN RAISE EXCEPTION 'Invalid date' USING ERRCODE='22023'; END IF;
   IF field='deadline' AND (p_operation->>field)!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z
 END LOOP;
 IF op='set_availability' AND ((p_operation->>'days')::integer=0 AND (p_operation->'from'<>'null'::jsonb OR jsonb_array_length(p_operation->'regions')<>0)
 OR (p_operation->>'days')::integer>0 AND p_operation->'from'='null'::jsonb)
 THEN RAISE EXCEPTION 'Invalid availability' USING ERRCODE='22023'; END IF;
 CASE op
 WHEN 'discover' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.discover(p_operation->>'position',p_operation->>'region',24,(p_operation->>'offset')::integer) x;
 WHEN 'jobs' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.jobs(p_operation->>'position',24,(p_operation->>'offset')::integer) x;
 WHEN 'my_applications' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.my_applications() x;
 WHEN 'set_availability' THEN
  PERFORM hoopcheck_player_market.set_availability((p_operation->>'days')::integer,ARRAY(SELECT jsonb_array_elements_text(p_operation->'regions')),(p_operation->>'from')::date);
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
END $fn$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.execute_operation(jsonb) FROM PUBLIC,anon,authenticated,service_role;

   THEN RAISE EXCEPTION 'Invalid deadline' USING ERRCODE='22023'; END IF;
  END IF;
 END LOOP;
 IF op='set_availability' AND ((p_operation->>'days')::integer=0 AND (p_operation->'from'<>'null'::jsonb OR jsonb_array_length(p_operation->'regions')<>0)
 OR (p_operation->>'days')::integer>0 AND p_operation->'from'='null'::jsonb)
 THEN RAISE EXCEPTION 'Invalid availability' USING ERRCODE='22023'; END IF;
 CASE op
 WHEN 'discover' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.discover(p_operation->>'position',p_operation->>'region',24,(p_operation->>'offset')::integer) x;
 WHEN 'jobs' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.jobs(p_operation->>'position',24,(p_operation->>'offset')::integer) x;
 WHEN 'my_applications' THEN SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO out_data FROM hoopcheck_player_market.my_applications() x;
 WHEN 'set_availability' THEN
  PERFORM hoopcheck_player_market.set_availability((p_operation->>'days')::integer,ARRAY(SELECT jsonb_array_elements_text(p_operation->'regions')),(p_operation->>'from')::date);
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
END $fn$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.execute_operation(jsonb) FROM PUBLIC,anon,authenticated,service_role;
