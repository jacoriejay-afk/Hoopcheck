-- Fresh review-only extension against main 0f867e5b + rebuilt follow core.
-- Existing deletion v1 and active V5 untouched. No issuer, registration, approval,
-- policy switch or provider operation. Separate future reviewed scopes only.
BEGIN;
CREATE FUNCTION hoopcheck_deletion_private.follow_privacy_contract_ok() RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT public.hoopcheck_account_privacy_policy_active()
 AND NOT EXISTS(
  SELECT 1 FROM (VALUES
   ('hoopcheck_follow_private.lock_graph()','555cd031c018d35e788d961194d7139c',true),
   ('hoopcheck_follow_private.lock_graph_trigger()','6f57be0bbce641ea0dce1a14362cbaa4',true),
   ('hoopcheck_follow_private.guard_follow_write()','28bc632496b5cc41e9841bbd3305f0d7',false),
   ('hoopcheck_follow_private.block_insert_cleanup()','8bbd7c3cd66a5a58e87cbac6c980e3c1',true),
   ('hoopcheck_follow_private.pending_count(uuid)','9673290cf12345a8c76031c88ac85f16',true),
   ('hoopcheck_follow_private.available(uuid)','fb9e93e41c71465f4f9eb82aa3947074',true),
   ('hoopcheck_follow_private.blocked(uuid,uuid)','c45db512f8e8e0d3ee47af2feb19b7f1',true),
   ('hoopcheck_follow_private.mode_for(uuid)','76755148119c18a8c568d9b29d2b80a5',true)
  ) AS x(sig,body_md5,sd)
  WHERE NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(x.sig) AND md5(p.prosrc)=x.body_md5
   AND pg_get_userbyid(p.proowner)='postgres' AND p.prosecdef=x.sd AND p.proconfig=ARRAY['search_path=""']
   AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl WHERE acl.grantee<>p.proowner))
 )
 AND EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('public.hoopcheck_account_privacy_policy_active()')
   AND md5(p.prosrc)='6f6ec5a0e1acd9f83fc5296e5f549754' AND pg_get_userbyid(p.proowner)='postgres'
   AND p.prosecdef AND p.proconfig=ARRAY['search_path=""'])
 AND NOT EXISTS(SELECT 1 FROM (VALUES ('public.follow_relationships'),('public.user_blocks'),('hoopcheck_follow_private.account_modes'),('hoopcheck_follow_private.requests')) x(rel)
  WHERE NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid=to_regclass(x.rel) AND c.relkind='r' AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres'))
 AND NOT EXISTS(SELECT 1 FROM (VALUES ('hoopcheck_follow_private.account_modes'),('hoopcheck_follow_private.requests')) x(rel)
  JOIN pg_class c ON c.oid=to_regclass(x.rel)
  WHERE EXISTS(SELECT 1 FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE a.grantee<>c.relowner)
  OR EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attacl IS NOT NULL))
 AND NOT EXISTS(SELECT 1 FROM (VALUES ('hoopcheck_follow_private.account_modes','owner_id'),('hoopcheck_follow_private.requests','owner_id'),
 ('hoopcheck_follow_private.requests','requester_id'),('public.follow_relationships','follower_id')) x(rel,col)
 WHERE NOT EXISTS(SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attname=x.col
  WHERE c.conrelid=to_regclass(x.rel) AND c.confrelid='public.profiles'::regclass AND c.contype='f'
  AND c.confdeltype='c' AND c.convalidated AND c.conkey=ARRAY[a.attnum] AND a.atttypid='uuid'::regtype AND a.attnotnull))
 AND NOT EXISTS(SELECT 1 FROM pg_constraint c WHERE c.contype='f' AND c.confrelid IN
 (to_regclass('hoopcheck_follow_private.account_modes'),to_regclass('hoopcheck_follow_private.requests'),to_regclass('public.follow_relationships')))
 AND NOT EXISTS(SELECT 1 FROM pg_trigger t WHERE NOT t.tgisinternal AND t.tgrelid IN
 (to_regclass('hoopcheck_follow_private.account_modes'),to_regclass('hoopcheck_follow_private.requests')))
 AND NOT EXISTS(SELECT 1 FROM pg_trigger t WHERE NOT t.tgisinternal AND t.tgrelid='public.follow_relationships'::regclass
 AND t.tgname NOT IN ('follow_privacy_serial_follow','follow_privacy_guard_follow','hoopcheck_follow_alert_after_insert'))
 AND NOT EXISTS(SELECT 1 FROM pg_trigger t WHERE NOT t.tgisinternal AND t.tgrelid='public.follow_relationships'::regclass
 AND t.tgname='hoopcheck_follow_alert_after_insert' AND t.tgtype<>5)
 AND NOT EXISTS(SELECT 1 FROM (VALUES
  ('public.follow_relationships','follow_privacy_serial_follow','hoopcheck_follow_private.lock_graph_trigger()',30),
  ('public.follow_relationships','follow_privacy_guard_follow','hoopcheck_follow_private.guard_follow_write()',31),
  ('public.user_blocks','follow_privacy_serial_block','hoopcheck_follow_private.lock_graph_trigger()',30),
  ('public.user_blocks','follow_privacy_cleanup_block','hoopcheck_follow_private.block_insert_cleanup()',21)
 ) x(rel,trig,fn,typ) WHERE NOT EXISTS(SELECT 1 FROM pg_trigger t WHERE t.tgrelid=to_regclass(x.rel)
   AND t.tgname=x.trig AND t.tgfoid=to_regprocedure(x.fn) AND t.tgtype=x.typ AND t.tgenabled='O'))
$$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.follow_privacy_contract_ok() FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_deletion_private.follow_privacy_approvals(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL CHECK(policy_version='hoopcheck-deletion-v2-follow-privacy-review'),
 graph_scope_cleared boolean NOT NULL DEFAULT false,dependency_review_cleared boolean NOT NULL DEFAULT false,
 related_writes_frozen boolean NOT NULL DEFAULT false,legal_hold_cleared boolean NOT NULL DEFAULT false);
CREATE TABLE hoopcheck_deletion_private.follow_privacy_receipts(
 request_id uuid PRIMARY KEY REFERENCES public.account_deletion_requests(id) ON DELETE RESTRICT,
 policy_version text NOT NULL CHECK(policy_version='hoopcheck-deletion-v2-follow-privacy-review'),
 modes_erased bigint NOT NULL CHECK(modes_erased BETWEEN 0 AND 1),
 outgoing_requests_erased bigint NOT NULL CHECK(outgoing_requests_erased>=0),
 incoming_requests_erased bigint NOT NULL CHECK(incoming_requests_erased>=0),
 outgoing_edges_erased bigint NOT NULL CHECK(outgoing_edges_erased>=0),
 incoming_account_edges_erased bigint NOT NULL CHECK(incoming_account_edges_erased>=0));
ALTER TABLE hoopcheck_deletion_private.follow_privacy_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_deletion_private.follow_privacy_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.follow_privacy_approvals,hoopcheck_deletion_private.follow_privacy_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.follow_privacy_absent(p_owner uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT p_owner IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_follow_private.account_modes m WHERE m.owner_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_follow_private.requests r WHERE r.owner_id=p_owner OR r.requester_id=p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.follow_relationships f WHERE f.follower_id=p_owner OR (f.target_id=p_owner AND f.target_type IN ('player','fan','account')))
$$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.follow_privacy_absent(uuid) FROM PUBLIC,anon,authenticated,service_role;
-- New content proof references auth.users ON DELETE RESTRICT. Do not release or
-- delete a provider/writer fence here. Require independently reviewed absence
-- of that record before graph cleanup/any later auth deletion confirmation.
CREATE FUNCTION hoopcheck_deletion_private.follow_privacy_media_absent(p_owner uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
 DECLARE present boolean;
 BEGIN
 IF to_regclass('hoopcheck_follow_private.media_transition_proofs') IS NULL THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('hoopcheck_follow_private.media_transition_proofs') AND c.relrowsecurity
 AND pg_get_userbyid(c.relowner)='postgres' AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE a.grantee<>c.relowner))
 OR NOT EXISTS(SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attname='owner_id'
 WHERE c.conrelid=to_regclass('hoopcheck_follow_private.media_transition_proofs') AND c.confrelid='auth.users'::regclass
 AND c.contype='f' AND c.confdeltype='r' AND c.convalidated AND c.conkey=ARRAY[a.attnum])
 THEN RETURN false; END IF;
 EXECUTE 'SELECT EXISTS(SELECT 1 FROM hoopcheck_follow_private.media_transition_proofs WHERE owner_id=$1)' INTO present USING p_owner;
 RETURN p_owner IS NOT NULL AND NOT present;
 END
$$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.follow_privacy_media_absent(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.follow_privacy_worker_contract_ok() RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT 1 FROM (VALUES
 ('public.assert_account_deletion_worker(uuid,uuid,uuid)','1a4af172611feb3ea11e8bd2547100de',false),
 ('hoopcheck_deletion_private.assert_account_deletion_worker(uuid,uuid,uuid)','d7f86e9e4d6240bee08ccc56ad319d8d',true)
 ) x(sig,body_hash,sd)
 WHERE NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(x.sig) AND md5(p.prosrc)=x.body_hash AND p.prosecdef=x.sd
 AND pg_get_userbyid(p.proowner)='postgres' AND p.proconfig=ARRAY['search_path=""'] AND has_function_privilege('service_role',p.oid,'EXECUTE')
 AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee<>p.proowner
  AND (a.grantee<>(SELECT oid FROM pg_roles WHERE rolname='service_role') OR a.is_grantable))))
$$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.follow_privacy_worker_contract_ok() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_deletion_private.follow_privacy_step(p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_step integer) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $$
 DECLARE version text; prior boolean; modes bigint; outgoing_requests bigint; incoming_requests bigint; outgoing_edges bigint; incoming_edges bigint;
 BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS DISTINCT FROM 'hoopcheck-deletion-v2-follow-privacy-review' OR p_step IS NULL OR p_step NOT IN (8,9,10) THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 PERFORM hoopcheck_follow_private.lock_graph();
 SELECT w.policy_version INTO version FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
 WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence AND w.next_step=p_step FOR UPDATE OF r,w;
 IF NOT FOUND OR version IS DISTINCT FROM p_policy OR NOT hoopcheck_deletion_private.follow_privacy_worker_contract_ok()
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 OR EXISTS(SELECT 1 FROM auth.sessions s WHERE s.user_id=p_owner) THEN RETURN false; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.owner_residual_approvals a WHERE a.request_id=p_request AND a.policy_version=version
 AND a.owner_residuals_cleared AND a.dependency_review_cleared AND a.related_writes_frozen AND a.legal_hold_cleared FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.follow_privacy_approvals a WHERE a.request_id=p_request AND a.policy_version=version
 AND a.graph_scope_cleared AND a.dependency_review_cleared AND a.related_writes_frozen AND a.legal_hold_cleared FOR SHARE;
 IF NOT FOUND OR NOT coalesce(hoopcheck_deletion_private.follow_privacy_contract_ok(),false)
 OR NOT coalesce(hoopcheck_deletion_private.follow_privacy_media_absent(p_owner),false) THEN RETURN false; END IF;
 LOCK TABLE hoopcheck_follow_private.account_modes,hoopcheck_follow_private.requests,public.follow_relationships IN SHARE ROW EXCLUSIVE MODE;
 IF NOT coalesce(hoopcheck_deletion_private.follow_privacy_contract_ok(),false)
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT coalesce(hoopcheck_deletion_private.follow_privacy_media_absent(p_owner),false) THEN RETURN false; END IF;
 prior:=EXISTS(SELECT 1 FROM hoopcheck_deletion_private.follow_privacy_receipts r WHERE r.request_id=p_request AND r.policy_version=version);
 IF p_step<>8 OR prior THEN RETURN prior AND coalesce(hoopcheck_deletion_private.follow_privacy_absent(p_owner),false)
 AND coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false); END IF;
 DELETE FROM hoopcheck_follow_private.account_modes WHERE owner_id=p_owner; GET DIAGNOSTICS modes=ROW_COUNT;
 DELETE FROM hoopcheck_follow_private.requests WHERE requester_id=p_owner; GET DIAGNOSTICS outgoing_requests=ROW_COUNT;
 DELETE FROM hoopcheck_follow_private.requests WHERE owner_id=p_owner; GET DIAGNOSTICS incoming_requests=ROW_COUNT;
 DELETE FROM public.follow_relationships WHERE follower_id=p_owner; GET DIAGNOSTICS outgoing_edges=ROW_COUNT;
 DELETE FROM public.follow_relationships WHERE target_id=p_owner AND target_type IN ('player','fan','account'); GET DIAGNOSTICS incoming_edges=ROW_COUNT;
 IF NOT coalesce(hoopcheck_deletion_private.follow_privacy_absent(p_owner),false) OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT coalesce(hoopcheck_deletion_private.follow_privacy_media_absent(p_owner),false)
 THEN RAISE EXCEPTION 'Follow graph erasure proof held'; END IF;
 INSERT INTO hoopcheck_deletion_private.follow_privacy_receipts VALUES(p_request,version,modes,outgoing_requests,incoming_requests,outgoing_edges,incoming_edges);
 RETURN true;
 END
$$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.follow_privacy_step(uuid,uuid,uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.erase_approved_deletion_follow_privacy(p_request uuid,p_owner uuid,p_fence uuid,p_policy text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT hoopcheck_deletion_private.follow_privacy_step(p_request,p_owner,p_fence,p_policy,8)
$$;
CREATE FUNCTION public.verify_approved_deletion_follow_privacy_before_auth(p_request uuid,p_owner uuid,p_fence uuid,p_policy text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT hoopcheck_deletion_private.follow_privacy_step(p_request,p_owner,p_fence,p_policy,9)
$$;
CREATE FUNCTION public.verify_approved_deletion_follow_privacy_absent(p_request uuid,p_owner uuid,p_fence uuid,p_policy text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT hoopcheck_deletion_private.follow_privacy_step(p_request,p_owner,p_fence,p_policy,10)
$$;
REVOKE ALL ON FUNCTION public.erase_approved_deletion_follow_privacy(uuid,uuid,uuid,text),public.verify_approved_deletion_follow_privacy_before_auth(uuid,uuid,uuid,text),
 public.verify_approved_deletion_follow_privacy_absent(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.erase_approved_deletion_follow_privacy(uuid,uuid,uuid,text),public.verify_approved_deletion_follow_privacy_before_auth(uuid,uuid,uuid,text),
 public.verify_approved_deletion_follow_privacy_absent(uuid,uuid,uuid,text) TO service_role;
-- Export subprojection is private worker-only, not active V5 registration.
CREATE FUNCTION hoopcheck_export_private.follow_privacy_owned(p_scope text,p_job uuid,p_owner uuid) RETURNS TABLE(section text,payload jsonb)
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $$
 DECLARE row_bound integer; mode_value text; mode_updated timestamptz; account_edges bigint; directory_edges bigint; requests_out bigint; requests_in bigint;
 BEGIN
 IF p_scope IS DISTINCT FROM 'owned-records-v5-follow-privacy-review' THEN RETURN; END IF;
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_job IS NULL OR p_owner IS NULL THEN RAISE EXCEPTION 'Verified export job required'; END IF;
 IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001))
 OR NOT pg_catalog.pg_try_advisory_xact_lock(18305914,20261225) THEN RAISE EXCEPTION 'Follow privacy export held'; END IF;
 SELECT pol.max_rows INTO row_bound FROM hoopcheck_export_private.policy pol JOIN hoopcheck_export_private.jobs j ON j.id=p_job AND j.owner_id=p_owner AND j.scope_version=pol.scope_version
 WHERE pol.singleton AND pol.enabled AND pol.scope_version=p_scope AND j.state='queued' FOR SHARE OF pol,j;
 IF NOT FOUND OR row_bound IS NULL OR row_bound<1 OR EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner)
 OR NOT EXISTS(SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=p_owner AND p.moderation_status IN ('normal','warned','flagged') AND u.email_confirmed_at IS NOT NULL)
 OR NOT coalesce(hoopcheck_deletion_private.follow_privacy_contract_ok(),false) THEN RAISE EXCEPTION 'Verified export scope held'; END IF;
 SELECT m.mode,m.updated_at INTO mode_value,mode_updated FROM hoopcheck_follow_private.account_modes m WHERE m.owner_id=p_owner;
 SELECT count(DISTINCT f.target_id) INTO account_edges FROM public.follow_relationships f WHERE f.follower_id=p_owner AND f.target_type IN ('player','fan','account');
 SELECT count(*) INTO directory_edges FROM public.follow_relationships f WHERE f.follower_id=p_owner AND f.target_type IN ('team','league');
 SELECT count(*) INTO requests_out FROM hoopcheck_follow_private.requests r WHERE r.requester_id=p_owner;
 requests_in:=hoopcheck_follow_private.pending_count(p_owner);
 IF account_edges+directory_edges+requests_out+2>row_bound THEN RAISE EXCEPTION 'Follow privacy export row bound exceeded'; END IF;
 RETURN QUERY SELECT 'follow_account_mode'::text,jsonb_strip_nulls(jsonb_build_object('mode',coalesce(mode_value,'public'),'updated_at',mode_updated))
 UNION ALL SELECT 'owned_profile_follows'::text,jsonb_build_object('target_kind','account','followed_at',min(f.created_at),
 'notification_preferences',jsonb_agg(DISTINCT jsonb_build_object('reviews',f.notify_reviews,'ratings',f.notify_ratings,'updates',f.notify_updates)
 ORDER BY jsonb_build_object('reviews',f.notify_reviews,'ratings',f.notify_ratings,'updates',f.notify_updates)))
 FROM public.follow_relationships f WHERE f.follower_id=p_owner AND f.target_type IN ('player','fan','account') GROUP BY f.target_id
 UNION ALL SELECT 'owned_directory_follows'::text,jsonb_build_object('target_kind',f.target_type,'directory_id',f.target_id,'followed_at',f.created_at,
 'notification_preferences',jsonb_build_object('reviews',f.notify_reviews,'ratings',f.notify_ratings,'updates',f.notify_updates))
 FROM public.follow_relationships f WHERE f.follower_id=p_owner AND f.target_type IN ('team','league')
 UNION ALL SELECT 'outgoing_follow_requests'::text,jsonb_build_object('state','pending','requested_at',r.requested_at)
 FROM hoopcheck_follow_private.requests r WHERE r.requester_id=p_owner
 UNION ALL SELECT 'follow_privacy_scope_receipt'::text,jsonb_build_object('owned_mode_rows',1,'owned_profile_count',account_edges,
 'owned_directory_count',directory_edges,'outgoing_pending_count',requests_out,'incoming_eligible_pending_count',requests_in);
 END
$$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.follow_privacy_owned(text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
ROLLBACK;
