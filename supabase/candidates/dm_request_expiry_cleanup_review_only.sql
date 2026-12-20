-- REVIEW ONLY: install after dm_requests_across_roles_review_only.sql in
-- a disposable fixture. No production migration, cron, grant, or flag change.
-- The existing request lifecycle treats all states as expired at 30 days.
-- Established conversations have their own acceptance timestamp and are not
-- deleted or modified here.
CREATE INDEX hoop_dm_requests_expiry_cursor
 ON hoop_dm_private.requests(created_at,id);

CREATE FUNCTION hoop_dm_private.purge_expired_requests()
RETURNS integer
LANGUAGE sql VOLATILE SECURITY INVOKER
SET search_path = ''
AS $$
 WITH due AS (
  SELECT r.id
  FROM hoop_dm_private.requests r
  WHERE r.created_at <= pg_catalog.now() - interval '30 days'
  ORDER BY r.created_at,r.id
  LIMIT 100 FOR UPDATE SKIP LOCKED
 ), removed AS (
  DELETE FROM hoop_dm_private.requests r USING due
  WHERE r.id=due.id AND r.created_at <= pg_catalog.now() - interval '30 days'
  RETURNING 1
 )
 SELECT count(*)::integer FROM removed
$$;
REVOKE ALL ON FUNCTION hoop_dm_private.purge_expired_requests()
 FROM PUBLIC,anon,authenticated,service_role;
