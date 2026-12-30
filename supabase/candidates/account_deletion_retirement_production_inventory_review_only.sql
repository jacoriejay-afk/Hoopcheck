-- REVIEW ONLY: production successor to the original 25-edge inventory.
-- Catalog-only, no row reads, retirement, receipt insertion, or worker wiring.
-- Keep existing historical fixture and source unchanged.
-- This exact inventory gate is one prerequisite for a future atomic finalizer.
-- Only the three explicitly reviewed CASCADE edges are accepted; every drift fails closed.
BEGIN;
CREATE FUNCTION hoopcheck_deletion_private.completion_retirement_production_inventory_matches()
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $function$
  WITH expected_names(child_name,parent_schema,parent_name,parent_key,delete_action) AS (
    SELECT n,'public','account_deletion_requests','id','r'::"char"
    FROM pg_catalog.unnest(ARRAY[
      'apple_revocation_receipts',
      'arena_erasure_approvals','arena_erasure_receipts',
      'arena_venue_erasure_approvals','arena_venue_erasure_receipts',
      'completion_delivery','export_cleanup_approvals','export_cleanup_receipts',
      'feed_comment_approvals','feed_comment_receipts',
      'frozen_accounts','owner_residual_approvals','owner_residual_receipts',
      'private_rows_approvals','private_rows_receipts',
      'reel_erasure_approvals','reel_erasure_receipts',
      'review_cleanup_approvals','review_retention_approvals','review_retention_receipts',
      'shared_group_receipts','shared_group_scope_approvals','storage_cleanup_approvals','worker_state'
    ]) AS n
    UNION ALL VALUES
      ('shared_group_elections','hoopcheck_deletion_private','shared_group_scope_approvals','request_id','r'::"char"),
      ('worker_receipts','hoopcheck_deletion_private','worker_state','request_id','r'::"char"),
      ('dm_media_cleanup_paths','hoopcheck_deletion_private','worker_state','request_id','r'::"char"),
      ('ordinary_zero_arena_receipts','public','account_deletion_requests','id','c'::"char"),
      ('ordinary_zero_review_receipts','public','account_deletion_requests','id','c'::"char"),
      ('zero_financial_request_admission','public','account_deletion_requests','id','c'::"char")
  ), expected(child_schema, child_name, child_keys, parent_schema, parent_name, parent_keys,
             update_action, delete_action, validated, is_deferrable, init_deferred) AS (
    SELECT 'hoopcheck_deletion_private'::text, child_name,
      ARRAY['request_id']::name[], parent_schema, parent_name, ARRAY[parent_key]::name[],
      'a'::"char",delete_action,true,false,false
    FROM expected_names
  ), boundary(schema_name,table_name) AS (
    SELECT 'public','account_deletion_requests'
    UNION
    SELECT child_schema,child_name FROM expected
  ), actual AS (
    SELECT cn.nspname::text, c.relname::text,
      ARRAY(SELECT a.attname FROM pg_catalog.unnest(k.conkey) WITH ORDINALITY AS x(attnum,pos)
        JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum=x.attnum ORDER BY x.pos),
      pn.nspname::text, p.relname::text,
      ARRAY(SELECT a.attname FROM pg_catalog.unnest(k.confkey) WITH ORDINALITY AS x(attnum,pos)
        JOIN pg_catalog.pg_attribute a ON a.attrelid=p.oid AND a.attnum=x.attnum ORDER BY x.pos),
      k.confupdtype,k.confdeltype,k.convalidated,k.condeferrable,k.condeferred
    FROM pg_catalog.pg_constraint k
    JOIN pg_catalog.pg_class c ON c.oid=k.conrelid
    JOIN pg_catalog.pg_namespace cn ON cn.oid=c.relnamespace
    JOIN pg_catalog.pg_class p ON p.oid=k.confrelid
    JOIN pg_catalog.pg_namespace pn ON pn.oid=p.relnamespace
    JOIN boundary b ON b.schema_name=pn.nspname::text AND b.table_name=p.relname::text
    WHERE k.contype='f'
  )
  SELECT NOT EXISTS (SELECT * FROM actual EXCEPT ALL SELECT * FROM expected)
     AND NOT EXISTS (SELECT * FROM expected EXCEPT ALL SELECT * FROM actual);
$function$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.completion_retirement_production_inventory_matches() FROM PUBLIC,anon,authenticated,service_role;
ROLLBACK;
