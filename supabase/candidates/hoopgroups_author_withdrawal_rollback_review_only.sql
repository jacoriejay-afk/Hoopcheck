-- Emergency access rollback; disable native/web feature switches first.
-- Preserve all prior withdrawals, replies and staff audit history.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='12s';
REVOKE EXECUTE ON FUNCTION public.withdraw_own_hoop_group_post(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
