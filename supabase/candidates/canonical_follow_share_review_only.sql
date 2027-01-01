-- Review only: exact Production preimages observed 2027-01-01.
-- Install only with the reviewed canonical author/People prerequisites, while dark.
-- The legacy RPC remains unchanged. This is a separate, service-only atomic lane.
BEGIN;
DO $guard$
DECLARE bad integer;
BEGIN
 SELECT count(*) INTO bad FROM (VALUES
 ('public.hoopfeed_send_share_atomic(uuid,uuid,uuid)','3ca1e0d8744d172497e765e73fc9d07c','{postgres=X/postgres,service_role=X/postgres}',true,'v'),
 ('public.hoopcheck_account_privacy_enabled()','4f6883f925b6f35e15bdd75db0bbfc52','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}',true,'s'),
 ('public.hoopcheck_account_privacy_policy_active()','6f6ec5a0e1acd9f83fc5296e5f549754','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}',true,'s'),
 ('hoopcheck_follow_private.lock_graph()','555cd031c018d35e788d961194d7139c','{postgres=X/postgres}',true,'v'),
 ('hoopcheck_follow_private.accepted(uuid,uuid)','1a85e0e8f47df5f4997a176f509d3a3d','{postgres=X/postgres}',true,'s'),
 ('hoopcheck_follow_private.social_access_for(uuid,uuid)','9123a7ed54ef4ea0cdaf504eaa60127e','{postgres=X/postgres}',true,'s'),
 ('hoopcheck_follow_private.available(uuid)','fb9e93e41c71465f4f9eb82aa3947074','{postgres=X/postgres}',true,'s'),
 ('public.can_use_unified_hoopfeed()','3e79ff2a7d973f29e9100135a4216aee','{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}',false,'s'),
 ('private.hoopfeed_can_read_reshare_source(uuid)','5876c74a3e8e844e5201b81bca1eb738','{postgres=X/postgres,authenticated=X/postgres}',true,'s'),
 ('private.hoopfeed_can_read_post_author(uuid,boolean)','8b1eb92dc66ae56f511c7985e5888f3e','{postgres=X/postgres,authenticated=X/postgres}',true,'s')
 ) AS e(signature,body_md5,acl,definer,volatility)
 LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
 WHERE p.oid IS NULL OR md5(p.prosrc) IS DISTINCT FROM e.body_md5
 OR pg_get_userbyid(p.proowner) IS DISTINCT FROM 'postgres'
 OR p.prosecdef IS DISTINCT FROM e.definer OR p.provolatile::text IS DISTINCT FROM e.volatility
 OR p.proconfig IS DISTINCT FROM ARRAY['search_path=""']::text[] OR p.proacl::text IS DISTINCT FROM e.acl;
 IF bad<>0 THEN RAISE EXCEPTION 'Canonical share catalog preimage mismatch'; END IF;
 IF public.hoopcheck_account_privacy_enabled() IS DISTINCT FROM false
 OR public.hoopcheck_account_privacy_policy_active() IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Canonical share installation must remain dark'; END IF;
 IF to_regprocedure('public.hoopfeed_send_canonical_share_atomic(uuid,uuid,uuid)') IS NOT NULL
 THEN RAISE EXCEPTION 'Canonical share function already present; reconcile'; END IF;
END $guard$;

CREATE FUNCTION public.hoopfeed_send_canonical_share_atomic(p_post_id uuid,p_sender_id uuid,p_recipient_id uuid)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $share$
DECLARE recent_count integer;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
 OR p_post_id IS NULL OR p_sender_id IS NULL OR p_recipient_id IS NULL OR p_sender_id=p_recipient_id
 THEN RETURN 'invalid'; END IF;
 -- Same graph and sender locks as legacy sends; no separate rate-limit lane.
 PERFORM hoopcheck_follow_private.lock_graph();
 IF public.hoopcheck_account_privacy_enabled() IS DISTINCT FROM true
 OR public.hoopcheck_account_privacy_policy_active() IS DISTINCT FROM true THEN RETURN 'invalid'; END IF;
 IF hoopcheck_follow_private.available(p_sender_id) IS DISTINCT FROM true
 OR hoopcheck_follow_private.available(p_recipient_id) IS DISTINCT FROM true
 OR hoopcheck_follow_private.accepted(p_sender_id,p_recipient_id) IS DISTINCT FROM true
 OR hoopcheck_follow_private.social_access_for(p_sender_id,p_recipient_id) IS DISTINCT FROM true
 OR hoopcheck_follow_private.social_access_for(p_recipient_id,p_sender_id) IS DISTINCT FROM true THEN RETURN 'invalid'; END IF;
 -- Match the actual Production membership authorization authority. No inferred
 -- subscription, free tier or copied role. Recipient must be able to open Feed.
 IF (SELECT count(*) FROM public.profiles p
 WHERE p.id IN (p_sender_id,p_recipient_id)
 AND p.account_type IN ('player','fan','coach','scout','agent','manager','club_admin')
 AND EXISTS(SELECT 1 FROM public.membership_authorizations m WHERE m.user_id=p.id
 AND m.plan IN ('pro','premium') AND m.status IN ('active','trialing')
 AND coalesce(m.access_status,'active') IN ('active','trialing','pro','premium')
 AND (m.current_period_end IS NULL OR m.current_period_end>now())))<>2
 THEN RETURN 'invalid'; END IF;
 -- Both parties must be eligible for every original ancestor. The signed
 -- HTTP route already applies sender RLS; the atomic recheck remains restrictive.
 -- Recipient follows each author or is that author; community visibility never
 -- substitutes for recipient following. Nonterminal/missing/cyclic chains deny.
 IF NOT (
  WITH RECURSIVE sources AS (
   SELECT id,author_id,shared_post_id,status,expires_at,community_visible,post_kind,video_url FROM public.feed_posts WHERE id=p_post_id
   UNION
   SELECT p.id,p.author_id,p.shared_post_id,p.status,p.expires_at,p.community_visible,p.post_kind,p.video_url
   FROM public.feed_posts p JOIN sources s ON p.id=s.shared_post_id
  )
  SELECT COALESCE(bool_or(shared_post_id IS NULL),false) AND COALESCE(bool_and(
   COALESCE(status='approved' AND expires_at IS NULL AND post_kind IS DISTINCT FROM 'story'
     AND COALESCE(video_url,'') NOT LIKE '%story-processed/%'
     AND hoopcheck_follow_private.social_access_for(p_sender_id,author_id)
     AND hoopcheck_follow_private.social_access_for(p_recipient_id,author_id)
     AND (author_id=p_sender_id OR hoopcheck_follow_private.accepted(p_sender_id,author_id)
       OR (community_visible IS TRUE AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=sources.author_id AND p.profile_visibility='public')))
     AND (author_id=p_recipient_id OR hoopcheck_follow_private.accepted(p_recipient_id,author_id)),false)),false)
  FROM sources
 ) THEN RETURN 'invalid'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_sender_id::text,38191));
 IF EXISTS(SELECT 1 FROM public.hoopfeed_post_shares WHERE post_id=p_post_id AND sender_id=p_sender_id AND recipient_id=p_recipient_id)
 THEN RETURN 'duplicate'; END IF;
 SELECT count(*) INTO recent_count FROM public.hoopfeed_post_shares WHERE sender_id=p_sender_id AND created_at>=pg_catalog.now()-interval '1 minute';
 IF recent_count>=5 THEN RETURN 'rate_limited'; END IF;
 INSERT INTO public.hoopfeed_post_shares(post_id,sender_id,recipient_id) VALUES(p_post_id,p_sender_id,p_recipient_id);
 RETURN 'sent';
END $share$;
ALTER FUNCTION public.hoopfeed_send_canonical_share_atomic(uuid,uuid,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopfeed_send_canonical_share_atomic(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_send_canonical_share_atomic(uuid,uuid,uuid) TO service_role;
DO $post$ BEGIN
 IF has_function_privilege('anon','public.hoopfeed_send_canonical_share_atomic(uuid,uuid,uuid)','EXECUTE')
 OR has_function_privilege('authenticated','public.hoopfeed_send_canonical_share_atomic(uuid,uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.hoopfeed_send_canonical_share_atomic(uuid,uuid,uuid)','EXECUTE')
 OR public.hoopcheck_account_privacy_enabled() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Canonical share ACL or dark gate drift'; END IF;
END $post$;
ROLLBACK;
