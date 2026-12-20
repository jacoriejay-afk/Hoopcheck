-- Keep the shared lifetime cap, opt-out switch, individual daily limits and independent review.
-- Apply only after signed-client acceptance. No grants or worker settings change.
CREATE OR REPLACE FUNCTION hoopcheck_reel_submission_private.enforce_owner_pilot_intake()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
 UPDATE hoopcheck_reel_submission_private.owner_pilot_intake
 SET accepted_count=accepted_count+1
 WHERE singleton AND enabled AND NEW.owner_id=auth.uid() AND auth.role()='authenticated' AND accepted_count<10;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reel pilot intake unavailable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $function$;
