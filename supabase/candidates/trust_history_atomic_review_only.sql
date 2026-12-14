-- REVIEW ONLY: stage only in a disposable actual-schema restore. No migration,
-- new table grants, client grants, flags or service scheduling.
DO $guard$ BEGIN
 IF to_regprocedure('public.record_trust_history_atomic(text,text,uuid,integer,date)') IS NOT NULL
 OR to_regclass('public.trust_score_snapshots') IS NULL
 OR to_regclass('public.trust_score_monthly_snapshots') IS NULL
 OR to_regclass('public.user_watchlists') IS NULL
 OR to_regclass('public.user_preferences') IS NULL
 OR to_regclass('public.notifications') IS NULL
 THEN RAISE EXCEPTION 'Atomic history baseline mismatch'; END IF;
END $guard$;
CREATE FUNCTION public.record_trust_history_atomic(p_model text,p_target_type text,p_target_id uuid,p_score integer,p_day date)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE prior_score integer; inserted integer; notices integer;
BEGIN
 IF current_user<>'service_role' THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF p_model IS NULL OR p_model NOT IN ('v1','v2-utc-month')
 OR p_target_type IS NULL OR p_target_type NOT IN ('team','coach','womens-team')
 OR (p_model='v1' AND p_target_type='womens-team')
 OR p_target_id IS NULL OR p_score IS NULL OR p_score NOT BETWEEN 0 AND 100
 OR p_day IS DISTINCT FROM (statement_timestamp() AT TIME ZONE 'UTC')::date
 THEN RAISE EXCEPTION 'Invalid history' USING ERRCODE='22023'; END IF;
 IF p_model='v1' THEN
  SELECT s.score INTO prior_score FROM public.trust_score_snapshots s
   WHERE s.target_type=p_target_type AND s.target_id=p_target_id AND s.snapshot_day>=p_day-30 AND s.snapshot_day<p_day
   ORDER BY s.snapshot_day DESC LIMIT 1;
  INSERT INTO public.trust_score_snapshots(target_type,target_id,score,snapshot_day)
   VALUES(p_target_type,p_target_id,p_score,p_day)
   ON CONFLICT(target_type,target_id,snapshot_day) DO NOTHING;
 ELSE
  SELECT s.score INTO prior_score FROM public.trust_score_monthly_snapshots s
   WHERE s.target_type=p_target_type AND s.target_id=p_target_id AND s.model_version='v2-utc-month'
   AND s.snapshot_day>=p_day-30 AND s.snapshot_day<p_day ORDER BY s.snapshot_day DESC LIMIT 1;
  INSERT INTO public.trust_score_monthly_snapshots(target_type,target_id,score,snapshot_day,model_version)
   VALUES(p_target_type,p_target_id,p_score,p_day,'v2-utc-month')
   ON CONFLICT(target_type,target_id,snapshot_day) DO NOTHING;
 END IF;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 -- Unique daily snapshot chooses a single transaction; failure in any subsequent
 -- notice insertion aborts that transaction, including its snapshot.
 IF inserted=0 OR prior_score IS NULL OR abs(p_score-prior_score)<=5 OR p_target_type='womens-team' THEN RETURN true; END IF;
 INSERT INTO public.notifications(user_id,target_type,target_id,notification_type,title,body)
 SELECT DISTINCT w.user_id,p_target_type,p_target_id,'trust_score','Trust Score changed',
  format('HoopCheck Trust Score moved from %s to %s in the last 30 days.',prior_score,p_score)
 FROM public.user_watchlists w JOIN public.user_preferences p ON p.user_id=w.user_id
 WHERE w.target_type=p_target_type AND w.target_id=p_target_id
 AND w.follow IS TRUE AND w.alert_trust_score IS TRUE AND w.muted IS FALSE AND p.notifications_enabled IS TRUE
 LIMIT 5001;
 GET DIAGNOSTICS notices=ROW_COUNT;
 IF notices>5000 THEN RAISE EXCEPTION 'Trust alert recipient bound exceeded' USING ERRCODE='54000'; END IF;
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.record_trust_history_atomic(text,text,uuid,integer,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.record_trust_history_atomic(text,text,uuid,integer,date) TO service_role;
