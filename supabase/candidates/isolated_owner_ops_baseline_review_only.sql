-- REVIEW ONLY; empty owner baseline for HoopCheck Test oibsppyngtbfaitlxlvl.
-- Do not use in production. No identity or owner role row is created. External project pin required.
BEGIN;
DO $guard$ BEGIN
 IF to_regnamespace('hoopcheck_security') IS NULL OR to_regclass('auth.users') IS NULL
 OR to_regclass('hoopcheck_security.owner_accounts') IS NOT NULL
 OR to_regprocedure('hoopcheck_security.is_approved_owner()') IS NOT NULL OR to_regprocedure('public.is_approved_claim_owner()') IS NOT NULL
 OR md5(pg_get_functiondef(to_regprocedure('public.confirm_active_account_session()'))) IS DISTINCT FROM 'd6f85c8c11635218e426131638268f52'
 OR md5(pg_get_functiondef(to_regprocedure('public.get_current_user_admin_role()'))) IS DISTINCT FROM '852fc7b7151ab5ea082585709f20a249'
 THEN RAISE EXCEPTION 'Expected empty isolated owner authority baseline'; END IF;
END $guard$;
CREATE TABLE hoopcheck_security.owner_accounts (user_id uuid PRIMARY KEY REFERENCES auth.users(id));
REVOKE ALL ON TABLE hoopcheck_security.owner_accounts FROM PUBLIC,anon,authenticated,service_role;
-- Exact deployed owner function definition, private and not caller-executable.
CREATE OR REPLACE FUNCTION hoopcheck_security.is_approved_owner()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select exists(select 1 from hoopcheck_security.owner_accounts o where o.user_id=(select auth.uid())) $function$
;
REVOKE ALL ON FUNCTION hoopcheck_security.is_approved_owner() FROM PUBLIC,anon,authenticated,service_role;
-- Exact wrapper from merged 20261113180000, without unrelated profile-claim policy.
CREATE OR REPLACE FUNCTION public.is_approved_claim_owner()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ SELECT hoopcheck_security.is_approved_owner() $function$
;
REVOKE ALL ON FUNCTION public.is_approved_claim_owner() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.is_approved_claim_owner() TO authenticated;
DO $verify$ BEGIN
 IF EXISTS(SELECT 1 FROM hoopcheck_security.owner_accounts)
 OR has_table_privilege('anon','hoopcheck_security.owner_accounts','SELECT') OR has_table_privilege('authenticated','hoopcheck_security.owner_accounts','SELECT') OR has_table_privilege('service_role','hoopcheck_security.owner_accounts','SELECT')
 OR has_table_privilege('anon','hoopcheck_security.owner_accounts','INSERT') OR has_table_privilege('authenticated','hoopcheck_security.owner_accounts','INSERT') OR has_table_privilege('service_role','hoopcheck_security.owner_accounts','INSERT')
 OR has_function_privilege('anon','public.is_approved_claim_owner()','EXECUTE') OR NOT has_function_privilege('authenticated','public.is_approved_claim_owner()','EXECUTE')
 OR has_function_privilege('authenticated','hoopcheck_security.is_approved_owner()','EXECUTE') OR has_function_privilege('service_role','hoopcheck_security.is_approved_owner()','EXECUTE')
 OR md5(pg_get_functiondef(to_regprocedure('public.is_approved_claim_owner()'))) IS DISTINCT FROM '88b68d6ef6326fcc8f28510501679da3'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_security.is_approved_owner()'))) IS DISTINCT FROM '269ef43c8e13e9f8d5134dbcd0fa7d6c'
 THEN RAISE EXCEPTION 'Owner baseline verification failed'; END IF;
END $verify$;
ROLLBACK;
