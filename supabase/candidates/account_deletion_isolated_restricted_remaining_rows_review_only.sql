-- REVIEW ONLY / Test oibsppyngtbfaitlxlvl. Never install in production.
-- Exact one synthetic authored text post; all other restricted scopes must
-- be empty. No broad table grant, no provider operation, no implicit cascade.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='4s';

CREATE TABLE hoopcheck_deletion_private.isolated_restricted_remaining_permit(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 request_id uuid UNIQUE NOT NULL, owner_id uuid NOT NULL, post_id uuid NOT NULL,
 owner_email_sha256 text NOT NULL CHECK(owner_email_sha256 ~ '^[a-f0-9]{64}$'),
 owner_created_at timestamptz NOT NULL,
 policy_version text NOT NULL CHECK(policy_version='hoopcheck-deletion-v1-owner-approved'),
 expires_at timestamptz NOT NULL, erased_at timestamptz,
 CHECK(erased_at IS NULL OR erased_at<expires_at)
);
ALTER TABLE hoopcheck_deletion_private.isolated_restricted_remaining_permit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_deletion_private.isolated_restricted_remaining_permit FROM PUBLIC,anon,authenticated,service_role;
-- No permit is seeded. Exact approved synthetic owner/request/post and
-- confirmed identity metadata are pinned by the operator, not worker.

CREATE FUNCTION hoopcheck_deletion_private.isolated_restricted_remaining_step(
 p_request uuid,p_owner uuid,p_fence uuid,p_policy text,p_phase integer
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $f$
DECLARE v hoopcheck_deletion_private.isolated_restricted_remaining_permit%ROWTYPE;
 fk_n bigint; tr_n bigint; fk_hash text; tr_hash text; n bigint;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role'
 OR auth.jwt()->>'ref' IS DISTINCT FROM 'oibsppyngtbfaitlxlvl'
 OR auth.jwt()->>'iss' IS DISTINCT FROM 'supabase'
 OR p_request IS NULL OR p_owner IS NULL OR p_fence IS NULL
 OR p_policy IS DISTINCT FROM 'hoopcheck-deletion-v1-owner-approved'
 OR p_phase IS NULL OR p_phase NOT IN(8,10) THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text,17001));
 PERFORM 1 FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE w.request_id=p_request AND r.user_id=p_owner AND w.policy_version=p_policy AND w.fence=p_fence AND w.next_step=p_phase FOR UPDATE OF r,w;
 IF NOT FOUND OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts a WHERE a.request_id=p_request AND a.step_number=7 AND a.receipt='approved_storage_and_provider_media_absent')
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.owner_residual_approvals a WHERE a.request_id=p_request AND a.policy_version=p_policy AND a.owner_residuals_cleared AND a.dependency_review_cleared AND a.related_writes_frozen AND a.legal_hold_cleared)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.owner_residual_receipts a WHERE a.request_id=p_request AND a.policy_version=p_policy)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.shared_group_receipts a WHERE a.request_id=p_request AND a.policy_version=p_policy)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.feed_comment_receipts a WHERE a.request_id=p_request AND a.policy_version=p_policy)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.export_cleanup_receipts a WHERE a.request_id=p_request AND a.policy_version=p_policy)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.review_retention_receipts a WHERE a.request_id=p_request AND a.policy_version=p_policy)
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.private_rows_receipts a WHERE a.request_id=p_request AND a.policy_version=p_policy)
 THEN RETURN false; END IF;
 -- Hold the positive freeze/approval rows stable through the transaction.
 PERFORM 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM hoopcheck_deletion_private.owner_residual_approvals a WHERE a.request_id=p_request AND a.policy_version=p_policy
 AND a.owner_residuals_cleared AND a.dependency_review_cleared AND a.related_writes_frozen AND a.legal_hold_cleared FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO v FROM hoopcheck_deletion_private.isolated_restricted_remaining_permit a WHERE a.singleton AND a.request_id=p_request AND a.owner_id=p_owner AND a.policy_version=p_policy FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_phase=10 AND (v.erased_at IS NULL OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_receipts a WHERE a.request_id=p_request AND a.step_number=8 AND a.receipt='arena_and_approved_relational_erasure_verified')) THEN RETURN false; END IF;
 IF p_phase=8 AND v.erased_at IS NULL AND (
 v.expires_at<=clock_timestamp() OR v.expires_at>clock_timestamp()+interval '30 minutes'
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=p_owner AND u.created_at=v.owner_created_at AND encode(sha256(convert_to(lower(u.email),'UTF8')),'hex')=v.owner_email_sha256 AND u.email_confirmed_at IS NOT NULL)
 ) THEN RETURN false; END IF;
 IF p_phase=8 AND v.erased_at IS NULL THEN
  PERFORM 1 FROM auth.users u WHERE u.id=p_owner AND u.created_at=v.owner_created_at
   AND encode(sha256(convert_to(lower(u.email),'UTF8')),'hex')=v.owner_email_sha256 AND u.email_confirmed_at IS NOT NULL FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
 END IF;

 -- Exact reviewed Test relation set; NOWAIT denies contention rather than
 -- racing another writer. Target locks prevent concurrent FK/trigger DDL.
 LOCK TABLE public.feed_posts,public.fan_feed_posts,public.player_contact_requests,public.player_contact_messages,
 public.feed_post_archives,public.feed_post_checks,hoopcheck_reel_submission_private.requests,hoopcheck_reel_submission_private.approved_sources,
 public.feed_post_comments,private.story_reactions,hoopcheck_story_inspection.publications,private.story_checks,
 public.fan_feed_likes,public.fan_feed_comments,public.fan_feed_checks,public.fan_feed_archives,
 public.feed_poll_votes,public.feed_post_bookmarks,hoopcheck_chat_private.read_markers IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'
 AND c.relname IN('feed_posts','fan_feed_posts','player_contact_requests','player_contact_messages') AND
 (c.relkind<>'r' OR NOT c.relrowsecurity OR EXISTS(SELECT FROM pg_inherits i WHERE i.inhrelid=c.oid OR i.inhparent=c.oid) OR EXISTS(SELECT FROM pg_rewrite rw WHERE rw.ev_class=c.oid)))
 THEN RETURN false; END IF;
 WITH t AS(SELECT c.oid,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN('feed_posts','fan_feed_posts','player_contact_requests','player_contact_messages')),
 fk AS(SELECT jsonb_build_array(t.relname,sn.nspname,sc.relname,k.conname,pg_get_constraintdef(k.oid),k.convalidated,k.condeferrable,k.condeferred)::text line FROM t JOIN pg_constraint k ON k.confrelid=t.oid AND k.contype='f' JOIN pg_class sc ON sc.oid=k.conrelid JOIN pg_namespace sn ON sn.oid=sc.relnamespace),
 tr AS(SELECT jsonb_build_array(t.relname,g.tgname,pg_get_triggerdef(g.oid),g.tgenabled,md5(p.prosrc),pg_get_userbyid(p.proowner),p.prosecdef,p.proconfig,p.proacl::text)::text line FROM t JOIN pg_trigger g ON g.tgrelid=t.oid AND NOT g.tgisinternal JOIN pg_proc p ON p.oid=g.tgfoid)
 SELECT (SELECT count(*) FROM fk),(SELECT md5(string_agg(line,E'\n' ORDER BY line COLLATE "C")) FROM fk),(SELECT count(*) FROM tr),(SELECT md5(string_agg(line,E'\n' ORDER BY line COLLATE "C")) FROM tr)
 INTO fk_n,fk_hash,tr_n,tr_hash;
 IF fk_n<>17 OR fk_hash IS DISTINCT FROM 'e4640adb26ca257c9895473b4d438a2a' OR tr_n<>8 OR tr_hash IS DISTINCT FROM 'dc2b504cb349157d61471c5b02f27550' THEN RETURN false; END IF;
 -- The one DELETE trigger is reviewed only for an ordinary text post:
 -- exact references helper and strict empty media fields prohibit journal effects.
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_feed_media_cleanup.references_of(jsonb)') AND md5(p.prosrc)='a2485e8c7b3652a5140b9f5a9906f2b5' AND NOT p.prosecdef AND pg_get_userbyid(p.proowner)='postgres' AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_feed_media_cleanup.ordinary_owned_ref(text,uuid)') AND md5(p.prosrc)='d3f0f3144b4ea8a6b8e00c9d081d9583' AND NOT p.prosecdef AND pg_get_userbyid(p.proowner)='postgres' AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text='{postgres=X/postgres}')
 THEN RETURN false; END IF;

 -- Four restricted relations / five exact owner columns. No deletion,
 -- reassignment or cascade through the other three relations.
 IF EXISTS(SELECT FROM public.fan_feed_posts WHERE author_id=p_owner)
 OR EXISTS(SELECT FROM public.player_contact_requests WHERE requester_id=p_owner OR player_id=p_owner)
 OR EXISTS(SELECT FROM public.player_contact_messages WHERE sender_id=p_owner)
 THEN RETURN false; END IF;
 IF v.erased_at IS NOT NULL THEN
  RETURN NOT EXISTS(SELECT FROM public.feed_posts WHERE author_id=p_owner OR id=v.post_id)
   AND coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false);
 END IF;
 IF p_phase<>8 OR (SELECT count(*) FROM public.feed_posts WHERE author_id=p_owner)<>1
 OR NOT EXISTS(SELECT FROM public.feed_posts p WHERE p.id=v.post_id AND p.author_id=p_owner
   AND p.post_kind IN('discussion','news') AND p.shared_post_id IS NULL
   AND nullif(p.image_url,'') IS NULL AND nullif(p.video_url,'') IS NULL
   AND (p.image_urls IS NULL OR p.image_urls IN('[]'::jsonb,'null'::jsonb))
   AND NOT EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.references_of(to_jsonb(p))))
 THEN RETURN false; END IF;
 -- Any reference to the exact post holds; never erase or detach another
 -- person's content, votes, checks, archives, shares, or provider records.
 IF EXISTS(SELECT FROM public.feed_posts WHERE shared_post_id=v.post_id)
 OR EXISTS(SELECT FROM public.feed_post_archives WHERE post_id=v.post_id)
 OR EXISTS(SELECT FROM public.feed_post_checks WHERE post_id=v.post_id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE post_id=v.post_id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.approved_sources WHERE post_id=v.post_id)
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE post_id=v.post_id)
 OR EXISTS(SELECT FROM private.story_reactions WHERE post_id=v.post_id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.publications WHERE post_id=v.post_id)
 OR EXISTS(SELECT FROM private.story_checks WHERE post_id=v.post_id)
 OR EXISTS(SELECT FROM public.feed_poll_votes WHERE post_id=v.post_id)
 OR EXISTS(SELECT FROM public.feed_post_bookmarks WHERE post_id=v.post_id)
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RETURN false; END IF;
 IF v.expires_at<=clock_timestamp() THEN RETURN false; END IF;
 DELETE FROM public.feed_posts WHERE id=v.post_id AND author_id=p_owner;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF v.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Exact isolated remaining-row permit expired during erasure'; END IF;
 IF n<>1 OR EXISTS(SELECT FROM public.feed_posts WHERE author_id=p_owner OR id=v.post_id)
 OR EXISTS(SELECT FROM public.fan_feed_posts WHERE author_id=p_owner)
 OR EXISTS(SELECT FROM public.player_contact_requests WHERE requester_id=p_owner OR player_id=p_owner)
 OR EXISTS(SELECT FROM public.player_contact_messages WHERE sender_id=p_owner)
 OR NOT coalesce(public.assert_account_deletion_worker(p_request,p_owner,p_fence),false)
 THEN RAISE EXCEPTION 'Exact isolated remaining-row erasure held'; END IF;
 -- The CHECK also rejects clock crossing during receipt persistence.
 UPDATE hoopcheck_deletion_private.isolated_restricted_remaining_permit SET erased_at=clock_timestamp() WHERE singleton AND erased_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact isolated remaining-row permit not consumed'; END IF;
 RETURN true;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.isolated_restricted_remaining_step(uuid,uuid,uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.isolated_restricted_remaining_step(uuid,uuid,uuid,text,integer) TO service_role;
CREATE FUNCTION public.erase_isolated_approved_restricted_remaining_rows(p_request uuid,p_owner uuid,p_fence uuid,p_policy text)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.isolated_restricted_remaining_step(p_request,p_owner,p_fence,p_policy,8)
$f$;
CREATE FUNCTION public.verify_isolated_approved_restricted_remaining_rows_absent(p_request uuid,p_owner uuid,p_fence uuid,p_policy text)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT hoopcheck_deletion_private.isolated_restricted_remaining_step(p_request,p_owner,p_fence,p_policy,10)
$f$;
REVOKE ALL ON FUNCTION public.erase_isolated_approved_restricted_remaining_rows(uuid,uuid,uuid,text),public.verify_isolated_approved_restricted_remaining_rows_absent(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.erase_isolated_approved_restricted_remaining_rows(uuid,uuid,uuid,text),public.verify_isolated_approved_restricted_remaining_rows_absent(uuid,uuid,uuid,text) TO service_role;
ROLLBACK;
