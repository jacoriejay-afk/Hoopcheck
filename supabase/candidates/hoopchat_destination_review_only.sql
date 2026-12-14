-- Review-only. Run in a disposable database before schema acceptance.
-- A destination lookup exposes an accepted conversation only to a current,
-- unblocked participant. It returns the same empty result for every denial.
BEGIN;

DO $prerequisites$ BEGIN
  IF to_regprocedure('public.confirm_active_account_session()') IS NULL
    OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL THEN
    RAISE EXCEPTION 'Reviewed active-session and MFA helpers required';
  END IF;
END $prerequisites$;

CREATE FUNCTION public.resolve_hoopchat_destination(p_request_id uuid)
RETURNS TABLE(id uuid, requester_id uuid, player_id uuid, status text, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_caller uuid := auth.uid();
BEGIN
  -- Do not depend on the Data API pre-request hook or caller-side checks.
  -- Keep all denials indistinguishable from an unavailable conversation.
  IF v_caller IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
    OR coalesce(auth.jwt()->>'is_anonymous','false') <> 'false'
    OR (auth.jwt() ? 'client_id') THEN RETURN; END IF;
  IF public.confirm_active_account_session() IS NOT TRUE
    OR hoopcheck_security.mfa_satisfied() IS NOT TRUE THEN RETURN; END IF;
  RETURN QUERY SELECT r.id, r.requester_id, r.player_id, r.status::text, r.created_at
  FROM public.player_contact_requests AS r
  WHERE r.id = p_request_id AND r.status = 'accepted'
    AND v_caller IN (r.requester_id, r.player_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks AS b
      WHERE (b.blocker_id = r.requester_id AND b.blocked_id = r.player_id)
         OR (b.blocker_id = r.player_id AND b.blocked_id = r.requester_id)
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.resolve_hoopchat_destination(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_hoopchat_destination(uuid) TO authenticated;
COMMIT;
