-- Review-only prerequisite. No grants, production configuration or live limits.
-- Apply after the existing Market dispatcher boundary in an isolated transaction.
-- Limits count committed operations, not failed attempts. A gateway abuse limit
-- remains separately required. One UTC-day counter per actor/action; no event history.
DO $guard$ BEGIN
 IF to_regprocedure('hoopcheck_player_market.actor()') IS NULL
 OR to_regprocedure('hoopcheck_player_market.execute_operation(jsonb)') IS NULL
 OR to_regclass('hoopcheck_player_market.operation_quota_limits') IS NOT NULL
 OR to_regclass('hoopcheck_player_market.operation_quota_counters') IS NOT NULL
 THEN RAISE EXCEPTION 'Expected reviewed Player Market quota baseline'; END IF;
END $guard$;
CREATE TABLE hoopcheck_player_market.operation_quota_limits (
 action text PRIMARY KEY CHECK(action IN ('discover','jobs','my_applications','set_availability','apply','withdraw','save_job','save_player','recruiter_teams','recruiter_jobs','recruiter_applicants','draft_job','close_job','recruiter_transition','my_alert_preferences','set_alert_preferences','my_matching_alerts','dismiss_alert')),
 max_per_day integer NOT NULL CHECK(max_per_day BETWEEN 1 AND 10000)
);
CREATE TABLE hoopcheck_player_market.operation_quota_counters (
 actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 action text NOT NULL REFERENCES hoopcheck_player_market.operation_quota_limits(action) ON DELETE CASCADE,
 utc_day date NOT NULL,
 used integer NOT NULL CHECK(used BETWEEN 1 AND 10000),
 PRIMARY KEY(actor_id,action)
);
ALTER TABLE hoopcheck_player_market.operation_quota_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_player_market.operation_quota_limits FORCE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_player_market.operation_quota_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_player_market.operation_quota_counters FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_player_market.operation_quota_limits,hoopcheck_player_market.operation_quota_counters FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_player_market.consume_operation_quota(p_action text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE a uuid:=hoopcheck_player_market.actor(); cap integer; d date:=(clock_timestamp() AT TIME ZONE 'UTC')::date; n integer;
BEGIN
 IF a IS NULL OR p_action IS NULL THEN RETURN false; END IF;
 SELECT max_per_day INTO cap FROM hoopcheck_player_market.operation_quota_limits WHERE action=p_action FOR SHARE;
 IF cap IS NULL THEN RETURN false; END IF;
 INSERT INTO hoopcheck_player_market.operation_quota_counters AS q(actor_id,action,utc_day,used)
 VALUES(a,p_action,d,1)
 ON CONFLICT(actor_id,action) DO UPDATE SET utc_day=excluded.utc_day,
 used=CASE WHEN q.utc_day<excluded.utc_day THEN 1 ELSE q.used+1 END
 WHERE q.utc_day<excluded.utc_day OR (q.utc_day=excluded.utc_day AND q.used<cap)
 RETURNING used INTO n;
 RETURN n IS NOT NULL;
END $fn$;
REVOKE ALL ON FUNCTION hoopcheck_player_market.consume_operation_quota(text) FROM PUBLIC,anon,authenticated,service_role;
-- Intentionally no public wrapper, dispatcher change, grants, rows or activation.
-- Review the policy for privacy-reducing/withdrawal operations before wiring this
-- helper into the dispatcher. Require approved limits, counter cleanup, export
-- and deletion disposition, least-privilege role and concurrent-session tests.
