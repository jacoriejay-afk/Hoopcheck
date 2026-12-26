\set ON_ERROR_STOP on
-- Fresh disposable PostgreSQL only. No account data.
CREATE SCHEMA hoopcheck_deletion_private;
CREATE SCHEMA retirement_fixture;
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
GRANT USAGE ON SCHEMA hoopcheck_deletion_private TO anon,authenticated,service_role;
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY);
\ir ../candidates/account_deletion_retirement_inventory_review_only.sql
DO $$
DECLARE child text;
BEGIN
  IF hoopcheck_deletion_private.completion_retirement_inventory_matches()
    THEN RAISE EXCEPTION 'Skeletal schema was accepted'; END IF;
  FOREACH child IN ARRAY ARRAY[
    'apple_revocation_receipts','arena_erasure_approvals','arena_erasure_receipts',
    'arena_venue_erasure_approvals','arena_venue_erasure_receipts','completion_delivery',
    'export_cleanup_approvals','export_cleanup_receipts','frozen_accounts',
    'owner_residual_approvals','owner_residual_receipts','private_rows_approvals','private_rows_receipts',
    'reel_erasure_approvals','reel_erasure_receipts','review_cleanup_approvals','review_retention_approvals',
    'review_retention_receipts','shared_group_receipts','shared_group_scope_approvals',
    'storage_cleanup_approvals','worker_state'
  ] LOOP
    EXECUTE format('CREATE TABLE hoopcheck_deletion_private.%I (request_id uuid PRIMARY KEY CONSTRAINT expected REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT)',child);
  END LOOP;
END $$;
CREATE TABLE hoopcheck_deletion_private.shared_group_elections(request_id uuid PRIMARY KEY
  REFERENCES hoopcheck_deletion_private.shared_group_scope_approvals(request_id) ON DELETE RESTRICT);
CREATE TABLE hoopcheck_deletion_private.worker_receipts(request_id uuid PRIMARY KEY
  REFERENCES hoopcheck_deletion_private.worker_state(request_id) ON DELETE RESTRICT);
CREATE TABLE hoopcheck_deletion_private.dm_media_cleanup_paths(request_id uuid NOT NULL
  REFERENCES hoopcheck_deletion_private.worker_state(request_id) ON DELETE RESTRICT, storage_path text NOT NULL,
  PRIMARY KEY(request_id,storage_path));
DO $$
DECLARE mutation text;
BEGIN
  IF NOT hoopcheck_deletion_private.completion_retirement_inventory_matches()
    THEN RAISE EXCEPTION 'Exact 25-edge inventory was denied'; END IF;
  IF EXISTS(
    SELECT FROM unnest(ARRAY['anon','authenticated','service_role']) AS r(role_name)
    WHERE has_function_privilege(r.role_name,'hoopcheck_deletion_private.completion_retirement_inventory_matches()','execute')
  ) THEN RAISE EXCEPTION 'Unexpected runtime grant'; END IF;
  FOREACH mutation IN ARRAY ARRAY[
    'ALTER TABLE hoopcheck_deletion_private.dm_media_cleanup_paths DROP CONSTRAINT dm_media_cleanup_paths_request_id_fkey',
    'CREATE TABLE retirement_fixture.unreviewed_dm_path_edge(request_id uuid, storage_path text, FOREIGN KEY(request_id,storage_path) REFERENCES hoopcheck_deletion_private.dm_media_cleanup_paths(request_id,storage_path) ON DELETE CASCADE)',
    'ALTER TABLE hoopcheck_deletion_private.apple_revocation_receipts DROP CONSTRAINT expected',
    'ALTER TABLE hoopcheck_deletion_private.apple_revocation_receipts ADD CONSTRAINT extra FOREIGN KEY(request_id) REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT',
    'ALTER TABLE hoopcheck_deletion_private.apple_revocation_receipts DROP CONSTRAINT expected; ALTER TABLE hoopcheck_deletion_private.apple_revocation_receipts ADD CONSTRAINT expected FOREIGN KEY(request_id) REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT NOT VALID',
    'CREATE TABLE retirement_fixture.unreviewed_transitive_edge(request_id uuid REFERENCES hoopcheck_deletion_private.shared_group_elections(request_id) ON DELETE CASCADE)',
    'ALTER TABLE hoopcheck_deletion_private.apple_revocation_receipts DROP CONSTRAINT expected; ALTER TABLE hoopcheck_deletion_private.apple_revocation_receipts ADD CONSTRAINT expected FOREIGN KEY(request_id) REFERENCES public.account_deletion_requests(id) ON DELETE CASCADE'
  ] LOOP
    BEGIN
      EXECUTE mutation;
      IF hoopcheck_deletion_private.completion_retirement_inventory_matches()
        THEN RAISE EXCEPTION 'Inventory drift was accepted'; END IF;
      RAISE EXCEPTION SQLSTATE 'ZX021' USING MESSAGE='Rollback synthetic drift';
    EXCEPTION WHEN SQLSTATE 'ZX021' THEN NULL;
    END;
    IF NOT hoopcheck_deletion_private.completion_retirement_inventory_matches()
      THEN RAISE EXCEPTION 'Exact inventory did not recover after rollback'; END IF;
  END LOOP;
  IF EXISTS(SELECT FROM public.account_deletion_requests)
    THEN RAISE EXCEPTION 'Inventory unexpectedly wrote account data'; END IF;
END $$;
