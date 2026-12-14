-- Containment preserves all staff data and closes the only client entry point.
BEGIN;
REVOKE EXECUTE ON FUNCTION public.team_hq_staff_execute(jsonb) FROM PUBLIC,anon,authenticated,service_role;
-- Do not restore raw-actor service grants. Staff data and audit retained.
ROLLBACK;
