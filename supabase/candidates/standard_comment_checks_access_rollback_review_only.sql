-- Verified on a disposable database. Also the reference operational access
-- rollback. Preserve existing mutual Checks and owner export visibility.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='12s';
REVOKE EXECUTE ON FUNCTION
 public.hoopfeed_comment_check_state(uuid,uuid[]),public.hoopfeed_exact_comment(uuid,uuid),public.hoopfeed_set_comment_check(uuid,uuid,boolean),
 public.hoopgroups_comment_check_state(uuid,uuid[]),public.hoopgroups_exact_comment(uuid,uuid),public.hoopgroups_set_comment_check(uuid,uuid,boolean),
 public.clubgroup_comment_check_state(uuid,uuid[]),public.clubgroup_exact_comment(uuid,uuid),public.clubgroup_set_comment_check(uuid,uuid,boolean),
 public.fanfeed_comment_check_state(uuid,uuid[]),public.fanfeed_exact_comment(uuid,uuid),public.fanfeed_set_comment_check(uuid,uuid,boolean)
 FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
