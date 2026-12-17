-- Containment rollback: keep blocked-account filtering, remove roster API
-- access if an incident requires shutting off member browsing. Do not restore
-- the older unfiltered directory or modify any accounts, bans or group data.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='12s';
REVOKE EXECUTE ON FUNCTION public.hoop_group_member_page(uuid,uuid,text)
  FROM PUBLIC,anon,authenticated,service_role;
REVOKE EXECUTE ON FUNCTION hoopcheck_group_access.member_page(uuid,uuid,text)
  FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
