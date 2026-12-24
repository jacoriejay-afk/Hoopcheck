-- Review-only ordinary discussion text comment/reply publication. Default-dark,
-- one-use signed actor claim + trusted service clean receipt + signed finalizer.
-- No notification or provider call from SQL; existing text route remains unchanged
-- with both gates off. Review D5/V9 and expiry scheduler before installation.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 IF to_regnamespace('hoopfeed_text_receipt_private') IS NOT NULL
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.can_use_unified_hoopfeed()')) IS DISTINCT FROM '3e79ff2a7d973f29e9100135a4216aee'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)')) IS DISTINCT FROM '7d34263290816772c2bb32a89aedd139'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.hoopfeed_can_read_author(uuid)')) IS DISTINCT FROM '92f7b69a06a0342dc8d023e84f37e399'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('private.post16_account_interaction_allowed(uuid)')) IS DISTINCT FROM 'f6ea37f5ba2f8ab667c2223119d64e6a'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.hoopfeed_validate_comment_parent()')) IS DISTINCT FROM '27b3638b690390203f5cb9ce43cbbb35'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.pair_lock(uuid,uuid)')) IS DISTINCT FROM 'bf68707b0e8e961e48bc8f186a3e65b9'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoop_dm_private.member_ok(uuid)')) IS DISTINCT FROM 'ee511a0b29c4a1f678aa56677bff4b78'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.active_caller_session()')) IS DISTINCT FROM '1361ba8ef698c8941d96aafaa067a4e0'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_security.mfa_satisfied()')) IS DISTINCT FROM 'a33b1ec1ad58e5d6539e8ba490b1392e'
 OR has_table_privilege('authenticated','public.feed_post_comments','INSERT')
 THEN RAISE EXCEPTION 'Exact text comment privacy baseline required'; END IF;
END $guard$;
CREATE SCHEMA hoopfeed_text_receipt_private;
REVOKE ALL ON SCHEMA hoopfeed_text_receipt_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopfeed_text_receipt_private.policy(singleton boolean PRIMARY KEY CHECK(singleton),enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoopfeed_text_receipt_private.policy VALUES(true,false);
CREATE TABLE hoopfeed_text_receipt_private.claim(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 session_id uuid NOT NULL,
 post_id uuid NOT NULL REFERENCES public.feed_posts(id) ON DELETE CASCADE,
 parent_id uuid REFERENCES public.feed_post_comments(id) ON DELETE CASCADE,
 text_sha text NOT NULL CHECK(text_sha ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 provider_sha text UNIQUE CHECK(provider_sha ~ '^[a-f0-9]{64}$'),
 clean_at timestamptz,
 comment_id uuid UNIQUE REFERENCES public.feed_post_comments(id) ON DELETE CASCADE,
 consumed_at timestamptz,
 CHECK((provider_sha IS NULL)=(clean_at IS NULL)),
 CHECK((comment_id IS NULL)=(consumed_at IS NULL)),
 CHECK(comment_id IS NULL OR clean_at IS NOT NULL)
);
CREATE INDEX text_claim_owner ON hoopfeed_text_receipt_private.claim(owner_id,expires_at);
CREATE INDEX text_claim_expiry ON hoopfeed_text_receipt_private.claim(expires_at);
CREATE INDEX text_claim_post ON hoopfeed_text_receipt_private.claim(post_id);
CREATE INDEX text_claim_parent ON hoopfeed_text_receipt_private.claim(parent_id);
ALTER TABLE hoopfeed_text_receipt_private.policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopfeed_text_receipt_private.claim ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopfeed_text_receipt_private FROM PUBLIC,anon,authenticated,service_role;

-- Genuine current caller only. This narrows to original non-video ordinary
-- discussion posts; current other approved comment paths are not reconfigured.
CREATE FUNCTION hoopfeed_text_receipt_private.target(p_post uuid,p_parent uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT public.confirm_active_account_session() IS TRUE
 AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND hoop_dm_private.member_ok(auth.uid())
 AND EXISTS(SELECT FROM auth.users u WHERE u.id=auth.uid() AND u.email_confirmed_at IS NOT NULL)
 AND public.can_use_unified_hoopfeed()
 AND EXISTS(SELECT FROM public.feed_posts p WHERE p.id=p_post AND p.status='approved'
 AND p.post_kind='discussion' AND p.shared_post_id IS NULL AND p.video_url IS NULL
 AND (p.expires_at IS NULL OR p.expires_at>now())
 AND hoop_dm_private.member_ok(p.author_id)
 AND private.hoopfeed_can_read_post_author(p.author_id,p.community_visible)
 AND private.post16_account_interaction_allowed(p.author_id))
 AND (p_parent IS NULL OR EXISTS(SELECT FROM public.feed_post_comments c
 WHERE c.id=p_parent AND c.post_id=p_post AND hoop_dm_private.member_ok(c.author_id)
 AND private.post16_account_interaction_allowed(c.author_id)));
$f$;
-- The owner hash is a request binding, not evidence of moderation. This does
-- not publish anything or allow the public to set clean_at/provider_sha.
CREATE FUNCTION public.hoopfeed_begin_text_comment_moderation(p_post uuid,p_parent uuid,p_text_sha text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); session uuid; result uuid; now_at timestamptz:=clock_timestamp();
BEGIN
 IF actor IS NULL OR p_post IS NULL OR p_text_sha IS NULL OR p_text_sha !~ '^[a-f0-9]{64}$'
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled)
 OR public.confirm_active_account_session() IS NOT TRUE THEN RETURN NULL; END IF;
 session:=(auth.jwt()->>'session_id')::uuid;
 -- Same owner advisory fence as the D5 frozen-account proof and finalizer.
 PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,17001));
 IF NOT hoopfeed_text_receipt_private.target(p_post,p_parent)
 OR (SELECT count(*) FROM hoopfeed_text_receipt_private.claim q WHERE q.owner_id=actor AND q.expires_at>now_at AND q.comment_id IS NULL)>=16
 OR (SELECT count(*) FROM hoopfeed_text_receipt_private.claim q WHERE q.owner_id=actor AND q.expires_at>now_at)>=100
 THEN RETURN NULL; END IF;
 INSERT INTO hoopfeed_text_receipt_private.claim(owner_id,session_id,post_id,parent_id,text_sha,expires_at)
 VALUES(actor,session,p_post,p_parent,p_text_sha,now_at+interval '5 minutes') RETURNING id INTO result;
 RETURN result;
END $f$;
-- Service may attest only an existing exact signed claim after authentic
-- provider clean. No self-attestation by signed caller, no raw text retained.
CREATE FUNCTION public.hoopfeed_record_text_comment_clean(p_claim uuid,p_owner uuid,p_text_sha text,p_provider_sha text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE q hoopfeed_text_receipt_private.claim;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_owner IS NULL OR p_claim IS NULL
 OR p_text_sha IS NULL OR p_text_sha !~ '^[a-f0-9]{64}$'
 OR p_provider_sha IS NULL OR p_provider_sha !~ '^[a-f0-9]{64}$'
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled)
 THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text,17001));
 SELECT * INTO q FROM hoopfeed_text_receipt_private.claim w WHERE w.id=p_claim AND w.owner_id=p_owner FOR UPDATE;
 IF NOT FOUND OR q.text_sha IS DISTINCT FROM p_text_sha OR q.comment_id IS NOT NULL OR q.expires_at<=clock_timestamp()
 OR NOT hoop_dm_private.member_ok(p_owner)
 OR NOT EXISTS(SELECT FROM auth.sessions s WHERE s.id=q.session_id AND s.user_id=q.owner_id AND (s.not_after IS NULL OR s.not_after>now()))
 THEN RETURN false; END IF;
 IF q.provider_sha IS NOT NULL THEN RETURN q.provider_sha=p_provider_sha; END IF;
 BEGIN
 UPDATE hoopfeed_text_receipt_private.claim SET provider_sha=p_provider_sha,clean_at=clock_timestamp() WHERE id=q.id;
 EXCEPTION WHEN unique_violation THEN RETURN false;
 END;
 RETURN true;
END $f$;
-- Final publication uses the *same signed user/session* from viewerDb, never
-- a service-role actor argument. Lock exact post and parent and existing block
-- pair fence before revalidating. Replaying the exact consumed claim returns
-- only the same still-eligible unchanged comment; it never creates a second.
CREATE FUNCTION public.hoopfeed_publish_text_comment_receipt(p_claim uuid,p_text text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); q hoopfeed_text_receipt_private.claim; result jsonb; author uuid; parent_author uuid; peer uuid; new_comment uuid;
BEGIN
 IF actor IS NULL OR p_claim IS NULL OR p_text IS NULL OR btrim(p_text)='' OR char_length(p_text)>1000
 OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled)
 OR public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
 THEN RETURN NULL; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,17001));
 SELECT * INTO q FROM hoopfeed_text_receipt_private.claim w WHERE w.id=p_claim AND w.owner_id=actor FOR UPDATE;
 IF NOT FOUND OR q.session_id::text IS DISTINCT FROM auth.jwt()->>'session_id'
 OR q.text_sha IS DISTINCT FROM encode(sha256(convert_to(p_text,'UTF8')),'hex')
 OR q.clean_at IS NULL OR q.provider_sha IS NULL OR q.expires_at<=clock_timestamp()
 THEN RETURN NULL; END IF;
 SELECT p.author_id INTO author FROM public.feed_posts p WHERE p.id=q.post_id FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF q.parent_id IS NOT NULL THEN
  SELECT c.author_id INTO parent_author FROM public.feed_post_comments c WHERE c.id=q.parent_id AND c.post_id=q.post_id FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 FOR peer IN SELECT DISTINCT u FROM unnest(ARRAY[author,parent_author]) AS u WHERE u IS NOT NULL AND u<>actor ORDER BY u
 LOOP PERFORM hoop_dm_private.pair_lock(actor,peer); END LOOP;
 IF NOT hoopfeed_text_receipt_private.target(q.post_id,q.parent_id) THEN RETURN NULL; END IF;
 IF q.comment_id IS NOT NULL THEN
  SELECT jsonb_build_object('id',c.id,'post_id',c.post_id,'body',c.body,'created_at',c.created_at,'author_id',c.author_id,'parent_id',c.parent_id)
  INTO result FROM public.feed_post_comments c WHERE c.id=q.comment_id AND c.post_id=q.post_id
  AND c.author_id=actor AND c.parent_id IS NOT DISTINCT FROM q.parent_id AND c.body=p_text;
  RETURN result;
 END IF;
 INSERT INTO public.feed_post_comments(post_id,author_id,parent_id,body)
 VALUES(q.post_id,actor,q.parent_id,p_text) RETURNING id INTO new_comment;
 UPDATE hoopfeed_text_receipt_private.claim SET comment_id=new_comment,consumed_at=clock_timestamp() WHERE id=q.id;
 SELECT jsonb_build_object('id',c.id,'post_id',c.post_id,'body',c.body,'created_at',c.created_at,'author_id',c.author_id,'parent_id',c.parent_id)
 INTO result FROM public.feed_post_comments c WHERE c.id=new_comment;
 RETURN result;
END $f$;
-- Bounded expiry, no deletion of actual comments or other data. A protected
-- scheduled route still required before enable; do not run this on production.
CREATE FUNCTION public.hoopfeed_expire_text_comment_receipts(p_limit int DEFAULT 100)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE n int;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RETURN 0; END IF;
 WITH due AS (SELECT id FROM hoopfeed_text_receipt_private.claim WHERE expires_at<=clock_timestamp() ORDER BY expires_at,id LIMIT p_limit FOR UPDATE SKIP LOCKED)
 DELETE FROM hoopfeed_text_receipt_private.claim q USING due WHERE q.id=due.id;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $f$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopfeed_text_receipt_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.hoopfeed_begin_text_comment_moderation(uuid,uuid,text),public.hoopfeed_record_text_comment_clean(uuid,uuid,text,text),public.hoopfeed_publish_text_comment_receipt(uuid,text),public.hoopfeed_expire_text_comment_receipts(int) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_begin_text_comment_moderation(uuid,uuid,text),public.hoopfeed_publish_text_comment_receipt(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hoopfeed_record_text_comment_clean(uuid,uuid,text,text),public.hoopfeed_expire_text_comment_receipts(int) TO service_role;
ROLLBACK;
