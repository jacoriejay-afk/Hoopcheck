-- Production read-only preflight. Never enables a worker or issues a budget.
-- Function bodies were matched to the reviewed Reel and Story candidates.
-- Metadata hashes pin the observed production definitions and ACLs for review.
-- Run as the catalog-reading operator against the pinned production database.
WITH wanted(name, body, metadata) AS (VALUES
    ('hoopcheck_deletion_private.reel_erasure', '92a07f631d7e2ce786715008f760e679', '6e156cd09d9728a22da0a07396b8cd00'),
    ('hoopcheck_deletion_private.storage_reel_deletion_list', '27308fcea52b8325002ee8c036b7526c', 'b76f6f16b3b2b94a6f16c01d280ff6d8'),
    ('hoopcheck_reel_submission_private.deny_mux_overlap', '5030ac6a52f7909e4c8149c7f1019662', '0d152c8022a2871426001dee80f7382f'),
    ('hoopcheck_reel_submission_private.storage_catalog', 'b6e7cf295447914e03a058fa918a02e8', 'fd573440cf4581f7d1cda9c971409a2d'),
    ('hoopcheck_reel_submission_private.storage_cleanup_action', 'bf84457eb055c3baf7f6b91c893e4285', '02b161e46373cf2b4d586dab6bf47191'),
    ('hoopcheck_reel_submission_private.storage_delivery', 'd15110726f13290cc8da199b828aec5f', 'fe5caaf6fe7484211cd49a73ae3748d4'),
    ('hoopcheck_reel_submission_private.storage_next', '124d1e3785b05534629efed568cf2811', '1c4a80055c3733f7c0cd79f415eed5e0'),
    ('hoopcheck_reel_submission_private.storage_outputs_current', '5e6e2e452945685c99a453cac90b573c', 'a62ced603680948b08eda219ad9a0077'),
    ('hoopcheck_reel_submission_private.storage_source_current', '255e541085512b5ab60d788fad6e66f2', '7aee42b6badb9fba2965e6f1d4c1acfd'),
    ('hoopcheck_reel_submission_private.storage_worker', '37b486768d7cab311e1cf3c6032254d3', 'caa0e42f7ede8c2c03c849e7c3e686e3'),
    ('hoopcheck_story_inspection.claim_with_technical_budget', '9a35ed544ee2b12f5e46c910f66da48c', '7b7536637ebbf10a9d55567ffb0e8188'),
    ('hoopcheck_story_inspection.technical_budget_capacity_ok', 'ae645853f3981598f85f1e1a490bd1f3', '03e391beb4eef0cc2ddfdfacd0df9a60'),
    ('hoopcheck_story_inspection.technical_budget_window_ok', '42d7b62bcf009ae6ea326f5136a6fc5d', 'c93a37c895069cbf201704f5c97a398f'),
    ('public.next_storage_reel', 'c2614497c08f7c3d140822fc7b4f527f', 'd509fc2f9ccc2d2aefc90bf1b54d0ab1'),
    ('public.read_durable_storage_reel_catalog', '1f2c84725e90b282aec5b17d7e510320', 'fc6e75395220e58f35b306a40e36aedf'),
    ('public.reserve_storage_reel_delivery', '32834533866b81269025debfa63e4d50', '3dbabbcda7b8e3e8facba7df3f0f00af'),
    ('public.storage_reel_cleanup', 'd15d2c751bbf3618704057546dcd3ed9', 'ce5e8c960679587908e70cd12b95c0b3'),
    ('public.storage_reel_deletion_list', 'd99ac9329beb8d01903b81a6b2ab83e9', '95ab3d67747ef5af1e8fc6db2bd6da54'),
    ('public.storage_reel_worker', '6d71f11ad78bad5c14720014124165cb', '590322af8597d07710a8cab66a6ad216')
), pins AS (
 SELECT w.name, count(p.oid)=1 AND coalesce(bool_and(
  md5(p.prosrc)=w.body AND md5(jsonb_build_object(
   'definition',pg_get_functiondef(p.oid),'owner',pg_get_userbyid(p.proowner),
   'acl',p.proacl::text,'security_definer',p.prosecdef,'config',p.proconfig
  )::text)=w.metadata),false) AS matches
 FROM wanted w
 LEFT JOIN pg_namespace n ON n.nspname=split_part(w.name,'.',1)
 LEFT JOIN pg_proc p ON p.pronamespace=n.oid AND p.proname=split_part(w.name,'.',2)
 GROUP BY w.name
), target AS (
 SELECT (SELECT system_identifier::text FROM pg_control_system())='7690937582311211359' AS matches
), reel AS (
 SELECT count(*)=1 AS present, coalesce(bool_or(worker_enabled),false) AS mux_worker,
  coalesce(bool_or(storage_worker_enabled),false) AS storage_worker,
  coalesce(bool_or(storage_delivery_enabled),false) AS delivery,
  coalesce(bool_or(storage_cleanup_qualified),false) AS cleanup_qualified,
  coalesce(bool_or(storage_allowance_evidence IS NOT NULL AND
   storage_allowance_until>clock_timestamp()),false) AS allowance_current
 FROM hoopcheck_reel_submission_private.config WHERE singleton
), story AS (
 SELECT count(*)=1 AS present, coalesce(bool_or(enabled),false) AS budget_enabled,
  coalesce(bool_or(allowance_evidence_sha256 IS NOT NULL),false) AS evidence_present
 FROM hoopcheck_story_inspection.technical_budget_config WHERE singleton
), hold AS (
 SELECT EXISTS(SELECT FROM pg_constraint
  WHERE conrelid='hoopcheck_story_inspection.technical_budget_config'::regclass
  AND conname='story_production_credential_only_hold' AND convalidated
  AND pg_get_constraintdef(oid)='CHECK ((NOT enabled))') AS present
)
SELECT jsonb_build_object(
 'preflight_only',true,'activation_authorized',false,
 'production_cluster_matches',(SELECT matches FROM target),
 'function_pins_total',(SELECT count(*) FROM pins),
 'function_pins_matching',(SELECT count(*) FROM pins WHERE matches),
 'function_pin_mismatches',(SELECT coalesce(jsonb_agg(name ORDER BY name),'[]'::jsonb) FROM pins WHERE NOT matches),
 'reel',(SELECT to_jsonb(reel) FROM reel),
 'story',(SELECT to_jsonb(story)||jsonb_build_object('hard_hold',hold.present) FROM story CROSS JOIN hold),
 'external_evidence_required',jsonb_build_array(
  'verified current $0 provider capacity and bounded admission',
  'confirmed Reel cleanup qualification and exclusive worker handover',
  'reviewed Story activation procedure preserving credential boundaries',
  'approved rollout and rollback evidence'
 )
)::text AS report
FROM target;
