-- REVIEW ONLY: targets a rehearsal's exact null-returning private stub.
-- No replacement of the existing working production function, and no grants to
-- owners or guests. Keep the public SECURITY INVOKER wrapper and its ACL intact.
BEGIN;
DO $guard$
DECLARE impl pg_catalog.pg_proc%ROWTYPE; wrapper pg_catalog.pg_proc%ROWTYPE;
BEGIN
  SELECT * INTO impl FROM pg_catalog.pg_proc WHERE oid=pg_catalog.to_regprocedure('private.admin_update_support_ticket(uuid,text)');
  SELECT * INTO wrapper FROM pg_catalog.pg_proc WHERE oid=pg_catalog.to_regprocedure('public.admin_update_support_ticket(uuid,text)');
  IF impl.oid IS NULL OR wrapper.oid IS NULL OR NOT impl.prosecdef OR wrapper.prosecdef
     OR pg_catalog.to_regprocedure('hoopcheck_deletion_private.active_caller_session()') IS NULL
     OR pg_catalog.to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
     OR impl.prorettype <> 'boolean'::regtype OR wrapper.prorettype <> 'boolean'::regtype
     OR pg_catalog.regexp_replace(pg_catalog.lower(impl.prosrc), '[[:space:]]', '', 'g') NOT IN ('selectnull::boolean;', 'selectnull::boolean')
     OR pg_catalog.regexp_replace(pg_catalog.lower(wrapper.prosrc), '[[:space:]]', '', 'g') NOT IN ('selectprivate.admin_update_support_ticket($1,$2)', 'selectprivate.admin_update_support_ticket($1,$2);')
  THEN RAISE EXCEPTION 'Unexpected Support status RPC catalog; do not apply'; END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION private.admin_update_support_ticket(p_ticket_id uuid,p_status text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $status$
BEGIN
  -- The SECURITY DEFINER owner bypasses RLS, so repeat the rehearsal's
  -- restrictive deletion and MFA policy predicates before any write.
  IF (SELECT auth.uid()) IS NULL OR (SELECT public.is_current_user_admin_or_moderator()) IS NOT TRUE
     OR (SELECT hoopcheck_deletion_private.active_caller_session()) IS NOT TRUE
     OR (SELECT hoopcheck_security.mfa_satisfied()) IS NOT TRUE THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('open','in_progress','waiting_on_user','resolved','closed') THEN
    RAISE EXCEPTION 'Invalid support ticket status' USING ERRCODE='22023';
  END IF;
  UPDATE public.support_tickets
  SET status=p_status,updated_at=pg_catalog.now(),
      resolved_at=CASE WHEN p_status IN ('resolved','closed') THEN pg_catalog.now() ELSE NULL END
  WHERE id=p_ticket_id;
  RETURN FOUND;
END
$status$;

-- The rehearsal already has authenticated SELECT with owner RLS. Add only
-- the staff read permission needed to run the queue and exact receipt readback.
CREATE POLICY "support ticket staff queue read" ON public.support_tickets FOR SELECT TO authenticated
  USING ((SELECT public.is_current_user_admin_or_moderator()));

COMMIT;
