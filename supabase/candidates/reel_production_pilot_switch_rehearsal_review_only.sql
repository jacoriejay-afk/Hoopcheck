-- Review-only Reel pilot switch rehearsal. Never replace ROLLBACK with COMMIT.
-- This does not issue allowance, qualify cleanup or prove external worker drain.
-- Before a real cutover, independently verify $0 org-wide capacity, cleanup
-- receipts, worker drain and rollback, then review a separate activation procedure.
-- Requires the exact production cluster and an already qualified, one-use budget.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='15s';
SET LOCAL search_path=pg_catalog,public,extensions;
DO $target$
BEGIN
 IF current_user<>'postgres' OR
 (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7690937582311211359'
 THEN RAISE EXCEPTION 'Reel rehearsal target denied'; END IF;
END $target$;
-- NOWAIT avoids waiting behind live writers. This is never an online rollout.
LOCK TABLE hoopcheck_reel_submission_private.config,
 hoopcheck_reel_submission_private.work,
 hoopcheck_reel_submission_private.storage_work IN SHARE ROW EXCLUSIVE MODE NOWAIT;
DO $rehearsal$
DECLARE before_row jsonb; after_row jsonb; matched integer;
BEGIN
 IF EXISTS(SELECT FROM pg_trigger WHERE tgrelid='hoopcheck_reel_submission_private.config'::regclass)
 OR EXISTS(SELECT FROM pg_rewrite WHERE ev_class='hoopcheck_reel_submission_private.config'::regclass)
 OR EXISTS(SELECT FROM pg_inherits WHERE inhparent='hoopcheck_reel_submission_private.config'::regclass)
 THEN RAISE EXCEPTION 'Reel config side effects require review'; END IF;
 WITH wanted(name,body,metadata) AS (VALUES
   ('hoopcheck_reel_submission_private.deny_mux_overlap', '5030ac6a52f7909e4c8149c7f1019662', '0d152c8022a2871426001dee80f7382f'),
   ('hoopcheck_reel_submission_private.storage_cleanup_action', 'bf84457eb055c3baf7f6b91c893e4285', '02b161e46373cf2b4d586dab6bf47191'),
   ('hoopcheck_reel_submission_private.storage_delivery', 'd15110726f13290cc8da199b828aec5f', 'fe5caaf6fe7484211cd49a73ae3748d4'),
   ('hoopcheck_reel_submission_private.storage_next', '124d1e3785b05534629efed568cf2811', '1c4a80055c3733f7c0cd79f415eed5e0'),
   ('hoopcheck_reel_submission_private.storage_worker', '37b486768d7cab311e1cf3c6032254d3', 'caa0e42f7ede8c2c03c849e7c3e686e3'),
   ('public.reserve_storage_reel_delivery', '32834533866b81269025debfa63e4d50', '3dbabbcda7b8e3e8facba7df3f0f00af'),
   ('public.storage_reel_cleanup', 'd15d2c751bbf3618704057546dcd3ed9', 'ce5e8c960679587908e70cd12b95c0b3')
 ), pins AS (
  SELECT w.name,count(p.oid)=1 AND coalesce(bool_and(
   md5(p.prosrc)=w.body AND md5(jsonb_build_object(
    'definition',pg_get_functiondef(p.oid),'owner',pg_get_userbyid(p.proowner),
    'acl',p.proacl::text,'security_definer',p.prosecdef,'config',p.proconfig
   )::text)=w.metadata),false) AS matches
  FROM wanted w LEFT JOIN pg_namespace n ON n.nspname=split_part(w.name,'.',1)
  LEFT JOIN pg_proc p ON p.pronamespace=n.oid AND p.proname=split_part(w.name,'.',2)
  GROUP BY w.name
 ) SELECT count(*) FILTER (WHERE matches) INTO matched FROM pins;
 IF matched<>7 THEN RAISE EXCEPTION 'Reel function pins drifted'; END IF;
 IF EXISTS(SELECT FROM hoopcheck_reel_submission_private.work)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.storage_work)
 THEN RAISE EXCEPTION 'Reel work must be reconciled before this pilot'; END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_reel_submission_private.config
  WHERE singleton AND enabled AND publication_enabled AND worker_enabled
  AND NOT storage_worker_enabled AND NOT storage_delivery_enabled
  AND storage_cleanup_qualified
  AND storage_allowance_evidence ~ '^[0-9a-f]{64}$'
  AND storage_allowance_until>clock_timestamp()+interval '20 minutes'
  AND storage_lifetime_budget-storage_lifetime_used=1
  AND storage_delivery_budget-storage_delivery_used=1
 ) THEN RAISE EXCEPTION 'Reel pilot prerequisites absent or expired'; END IF;
 SELECT to_jsonb(c) INTO STRICT before_row
 FROM hoopcheck_reel_submission_private.config c WHERE singleton;
 -- Only the three routing switches change in this uncommitted transaction.
 UPDATE hoopcheck_reel_submission_private.config AS c
 SET worker_enabled=false,storage_worker_enabled=true,storage_delivery_enabled=true
 WHERE singleton RETURNING to_jsonb(c) INTO STRICT after_row;
 IF after_row IS DISTINCT FROM (before_row || jsonb_build_object(
  'worker_enabled',false,'storage_worker_enabled',true,'storage_delivery_enabled',true))
 THEN RAISE EXCEPTION 'Reel rehearsal postimage drifted'; END IF;
END $rehearsal$;
-- The transaction must never be promoted by replacing this statement.
ROLLBACK;
