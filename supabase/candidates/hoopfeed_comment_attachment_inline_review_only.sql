-- REVIEW ONLY: transactional alternative to external object writes.
-- Requires the disabled journal and publication authorization baseline.
-- Never enable alongside the Storage transport. No provider request is made.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='15s';

DO $guard$ BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy
   WHERE singleton AND NOT lifecycle_accepted)
 THEN RAISE EXCEPTION 'External attachment transport must be disabled';
 END IF;
END $guard$;

ALTER TABLE hoopcheck_comment_attachment_private.journal ADD COLUMN inline_transport boolean NOT NULL DEFAULT false;
-- Auth erasure must remove the inline attempt and receipt metadata as well as
-- the bytes. Legacy external objects still require their explicit cleanup fence.
ALTER TABLE hoopcheck_comment_attachment_private.journal
 ADD COLUMN inline_owner uuid GENERATED ALWAYS AS (CASE WHEN inline_transport THEN owner END) STORED
 REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE INDEX comment_attachment_inline_owner ON hoopcheck_comment_attachment_private.journal(inline_owner)
 WHERE inline_owner IS NOT NULL;
CREATE TABLE hoopcheck_comment_attachment_private.inline_limits(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 accepted boolean NOT NULL DEFAULT false,
 account_max bigint NOT NULL DEFAULT 20971520 CHECK(account_max BETWEEN 1 AND 20971520),
 total_max bigint NOT NULL DEFAULT 268435456 CHECK(total_max BETWEEN 1 AND 268435456),
 used_bytes bigint NOT NULL DEFAULT 0 CHECK(used_bytes BETWEEN 0 AND total_max)
);
INSERT INTO hoopcheck_comment_attachment_private.inline_limits DEFAULT VALUES;
CREATE TABLE hoopcheck_comment_attachment_private.inline_media(
 admission_id uuid PRIMARY KEY REFERENCES hoopcheck_comment_attachment_private.journal(admission_id) ON DELETE CASCADE,
 owner uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 post_id uuid NOT NULL REFERENCES public.feed_posts(id) ON DELETE CASCADE,
 comment_id uuid NOT NULL UNIQUE REFERENCES public.feed_post_comments(id) ON DELETE CASCADE,
 parent_id uuid REFERENCES public.feed_post_comments(id) ON DELETE CASCADE,
 media_type text NOT NULL CHECK(media_type IN ('image/jpeg','image/png','image/gif')),
 canonical_sha text NOT NULL CHECK(canonical_sha ~ '^[0-9a-f]{64}$'),
 media bytea NOT NULL CHECK(octet_length(media) BETWEEN 1 AND 2097152),
 CONSTRAINT inline_exact_digest CHECK(pg_catalog.encode(pg_catalog.sha256(media),'hex')=canonical_sha)
);
CREATE INDEX inline_media_owner ON hoopcheck_comment_attachment_private.inline_media(owner);
CREATE INDEX inline_media_post ON hoopcheck_comment_attachment_private.inline_media(post_id);
CREATE INDEX inline_media_parent ON hoopcheck_comment_attachment_private.inline_media(parent_id) WHERE parent_id IS NOT NULL;
ALTER TABLE hoopcheck_comment_attachment_private.inline_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_comment_attachment_private.inline_media ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_comment_attachment_private.inline_limits,hoopcheck_comment_attachment_private.inline_media FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_comment_attachment_private.inline_allowed()
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $f$
 SELECT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.policy p,
 hoopcheck_comment_attachment_private.inline_limits l
 WHERE p.singleton AND l.singleton AND p.enabled AND NOT p.lifecycle_accepted AND l.accepted)
$f$;

-- Fix the transport at admission; old Storage receipts cannot be converted.
CREATE FUNCTION hoopcheck_comment_attachment_private.inline_admission_mode()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 NEW.inline_transport:=hoopcheck_comment_attachment_private.inline_allowed();
 RETURN NEW;
END $f$;
CREATE TRIGGER inline_admission_mode BEFORE INSERT ON hoopcheck_comment_attachment_private.journal
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_comment_attachment_private.inline_admission_mode();
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.inline_admission_mode() FROM PUBLIC,anon,authenticated,service_role;

-- Serialization of admitted writes uses the existing owner lock with deletion.
-- Global limit is a transactional singleton, also maintained by cascaded deletes.
CREATE FUNCTION hoopcheck_comment_attachment_private.inline_count()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF TG_OP='INSERT' THEN
  UPDATE hoopcheck_comment_attachment_private.inline_limits SET used_bytes=used_bytes+octet_length(NEW.media) WHERE singleton;
  RETURN NEW;
 END IF;
 UPDATE hoopcheck_comment_attachment_private.inline_limits SET used_bytes=used_bytes-octet_length(OLD.media) WHERE singleton;
 RETURN OLD;
END $f$;
CREATE TRIGGER inline_media_count AFTER INSERT OR DELETE ON hoopcheck_comment_attachment_private.inline_media
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_comment_attachment_private.inline_count();

CREATE FUNCTION hoopcheck_comment_attachment_private.inline_purge_withdrawn_post()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NEW.status IS DISTINCT FROM 'approved' OR NEW.expires_at IS NOT NULL OR NEW.post_kind IS DISTINCT FROM 'discussion' THEN
  DELETE FROM hoopcheck_comment_attachment_private.inline_media m WHERE m.post_id=NEW.id;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER inline_media_purge_withdrawn_post AFTER UPDATE OF status,expires_at,post_kind ON public.feed_posts
 FOR EACH ROW EXECUTE FUNCTION hoopcheck_comment_attachment_private.inline_purge_withdrawn_post();

CREATE FUNCTION public.hoopfeed_comment_attachment_inline_record_text(p_owner uuid,p_admission uuid,p_proof uuid,p_text_sha text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE j hoopcheck_comment_attachment_private.journal;
BEGIN
 IF p_owner IS NULL OR p_proof IS NULL OR p_text_sha IS NULL OR p_text_sha !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=p_owner AND w.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR NOT j.inline_transport OR NOT hoopcheck_comment_attachment_private.inline_allowed()
 OR NOT hoopcheck_comment_attachment_private.live(j.owner,j.session_id)
 OR j.stage<>'claimed' OR j.review_proof IS DISTINCT FROM p_proof OR j.expires_at<=statement_timestamp() THEN RETURN false; END IF;
 IF j.reviewed_text_sha IS NOT NULL THEN RETURN j.reviewed_text_sha=p_text_sha; END IF;
 UPDATE hoopcheck_comment_attachment_private.journal w SET reviewed_text_sha=p_text_sha WHERE w.admission_id=j.admission_id;
 RETURN true;
END $f$;

CREATE FUNCTION hoopcheck_comment_attachment_private.inline_owned_export(p_owner uuid,p_attachment uuid)
RETURNS TABLE(attachment_id uuid,post_id uuid,comment_id uuid,media_type text,canonical_sha text,media_base64 text)
LANGUAGE sql VOLATILE SET search_path='' AS $f$
 SELECT j.object_id,m.post_id,m.comment_id,m.media_type,m.canonical_sha,pg_catalog.encode(m.media,'base64')
 FROM hoopcheck_comment_attachment_private.inline_media m
 JOIN hoopcheck_comment_attachment_private.journal j ON j.admission_id=m.admission_id AND j.comment_id=m.comment_id
 JOIN public.feed_post_comments c ON c.id=m.comment_id AND c.post_id=m.post_id AND c.author_id=m.owner
   AND c.parent_id IS NOT DISTINCT FROM m.parent_id
 WHERE m.owner=p_owner AND j.owner=p_owner AND j.object_id=p_attachment AND j.stage='committed'
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner)
$f$;
REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.inline_owned_export(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.hoopfeed_comment_attachment_inline_record_text(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_inline_record_text(uuid,uuid,uuid,text) TO service_role;

-- Successful retry returns the same receipt even if no media was resent.
-- Unsuccessful transaction retains no bytes or partial published records.
CREATE FUNCTION public.hoopfeed_comment_attachment_inline_publish(
 p_admission uuid,p_post uuid,p_parent uuid,p_submission_sha text,p_text text,p_bytes text
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE actor uuid:=auth.uid(); j hoopcheck_comment_attachment_private.journal; b bytea; new_comment uuid;
 n int; lim hoopcheck_comment_attachment_private.inline_limits;
BEGIN
 IF actor IS NULL OR p_post IS NULL OR p_text IS NULL OR btrim(p_text)='' OR char_length(p_text)>1000
  OR p_submission_sha IS NULL OR (p_bytes IS NOT NULL AND octet_length(p_bytes)>2796204) THEN RETURN NULL; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,17001));
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal q WHERE q.owner=actor AND q.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR NOT j.inline_transport OR NOT hoopcheck_comment_attachment_private.inline_allowed()
   OR NOT hoopcheck_comment_attachment_private.live(j.owner,j.session_id)
   OR (auth.jwt()->>'session_id') IS DISTINCT FROM j.session_id::text
   OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=actor AND u.email_confirmed_at IS NOT NULL)
   OR j.post_id IS DISTINCT FROM p_post OR j.parent_id IS DISTINCT FROM p_parent OR j.submitted_sha IS DISTINCT FROM p_submission_sha
   OR j.reviewed_text_sha IS DISTINCT FROM pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_text,'UTF8')),'hex')
   OR public.hoopfeed_comment_attachment_target(j.post_id,j.parent_id) IS DISTINCT FROM true THEN RETURN NULL; END IF;
 IF j.stage='committed' THEN
  IF EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media m
   JOIN LATERAL public.hoopfeed_exact_comment(j.post_id,j.comment_id) c ON c.author_id=j.owner AND c.parent_id IS NOT DISTINCT FROM j.parent_id
   WHERE m.admission_id=j.admission_id AND m.comment_id=j.comment_id) THEN RETURN j.comment_id; END IF;
  RETURN NULL;
 END IF;
 IF p_bytes IS NULL OR j.stage<>'claimed' OR j.storage_version IS NOT NULL OR j.comment_id IS NOT NULL OR j.review_proof IS NULL
  OR j.expires_at<=statement_timestamp() THEN RETURN NULL; END IF;
 BEGIN
  b:=pg_catalog.decode(p_bytes,'base64');
 EXCEPTION WHEN invalid_parameter_value THEN RETURN NULL;
 END;
 n:=octet_length(b);
 IF n NOT BETWEEN 1 AND 2097152 OR pg_catalog.encode(pg_catalog.sha256(b),'hex') IS DISTINCT FROM j.canonical_sha THEN RETURN NULL; END IF;
 -- Post deapproval and parent removal serialize with this transaction.
 PERFORM 1 FROM public.feed_posts p WHERE p.id=p_post AND p.status='approved' AND p.post_kind='discussion' AND p.expires_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF p_parent IS NOT NULL THEN
  PERFORM 1 FROM public.feed_post_comments c WHERE c.id=p_parent AND c.post_id=p_post FOR KEY SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 SELECT * INTO lim FROM hoopcheck_comment_attachment_private.inline_limits WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT lim.accepted OR lim.used_bytes+n>lim.total_max OR
  n+(SELECT coalesce(sum(octet_length(m.media)),0) FROM hoopcheck_comment_attachment_private.inline_media m WHERE m.owner=actor)>lim.account_max
 THEN RETURN NULL; END IF;
 INSERT INTO public.feed_post_comments(post_id,author_id,parent_id,body)
 VALUES(j.post_id,j.owner,j.parent_id,p_text) RETURNING id INTO new_comment;
 INSERT INTO hoopcheck_comment_attachment_private.inline_media(admission_id,owner,post_id,comment_id,parent_id,media_type,canonical_sha,media)
 VALUES(j.admission_id,j.owner,j.post_id,new_comment,j.parent_id,j.media_type,j.canonical_sha,b);
 UPDATE hoopcheck_comment_attachment_private.journal SET stage='committed',comment_id=new_comment WHERE admission_id=j.admission_id;
 RETURN new_comment;
END $f$;

CREATE FUNCTION public.hoopfeed_comment_attachment_inline_read(p_post uuid,p_comment uuid)
RETURNS TABLE(media_type text,media_base64 text)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
 SELECT m.media_type,pg_catalog.encode(m.media,'base64')
 FROM hoopcheck_comment_attachment_private.inline_media m
 JOIN hoopcheck_comment_attachment_private.journal j ON j.admission_id=m.admission_id AND j.comment_id=m.comment_id AND j.stage='committed'
 JOIN LATERAL public.hoopfeed_exact_comment(p_post,m.comment_id) c ON c.author_id=m.owner AND c.parent_id IS NOT DISTINCT FROM m.parent_id
 WHERE m.post_id=p_post AND m.comment_id=p_comment
 AND hoopcheck_comment_attachment_private.inline_allowed()
 AND public.hoopfeed_comment_attachment_target(p_post,m.parent_id) IS TRUE
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=m.owner)
$f$;

REVOKE ALL ON FUNCTION hoopcheck_comment_attachment_private.inline_allowed(),hoopcheck_comment_attachment_private.inline_count(),
 hoopcheck_comment_attachment_private.inline_purge_withdrawn_post(),
 public.hoopfeed_comment_attachment_inline_publish(uuid,uuid,uuid,text,text,text),
 public.hoopfeed_comment_attachment_inline_read(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_inline_publish(uuid,uuid,uuid,text,text,text),
 public.hoopfeed_comment_attachment_inline_read(uuid,uuid) TO authenticated;
CREATE FUNCTION public.hoopfeed_comment_attachment_inline_claim(p_owner uuid,p_admission uuid,p_submitted_sha text,p_canonical_sha text,p_media_type text,p_proof uuid)
RETURNS TABLE(outcome text, object_id uuid, review_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE j hoopcheck_comment_attachment_private.journal;
BEGIN
 IF p_owner IS NULL OR p_admission IS NULL OR p_proof IS NULL OR p_submitted_sha IS NULL OR p_canonical_sha IS NULL
 OR p_media_type IS NULL OR p_canonical_sha !~ '^[0-9a-f]{64}$' OR p_media_type NOT IN ('image/jpeg','image/png','image/gif')
 THEN RETURN QUERY SELECT 'denied'::text,NULL::uuid,NULL::uuid;RETURN;END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 SELECT * INTO j FROM hoopcheck_comment_attachment_private.journal w WHERE w.owner=p_owner AND w.admission_id=p_admission FOR UPDATE;
 IF NOT FOUND OR NOT j.inline_transport OR NOT hoopcheck_comment_attachment_private.inline_allowed() OR NOT hoopcheck_comment_attachment_private.live(j.owner,j.session_id)
 OR j.expires_at<=statement_timestamp() OR j.stage NOT IN ('admitted','claimed') THEN RETURN QUERY SELECT 'denied'::text,NULL::uuid,NULL::uuid;RETURN;END IF;
 IF j.submitted_sha<>p_submitted_sha OR (j.stage='claimed' AND (j.canonical_sha<>p_canonical_sha OR j.media_type<>p_media_type))
 THEN RETURN QUERY SELECT 'conflict'::text,NULL::uuid,NULL::uuid;RETURN;END IF;
 IF j.stage='claimed' THEN RETURN QUERY SELECT 'existing'::text,j.object_id,j.review_proof;RETURN;END IF;
 UPDATE hoopcheck_comment_attachment_private.journal w SET stage='claimed', canonical_sha=p_canonical_sha,media_type=p_media_type,review_proof=p_proof
 WHERE w.admission_id=j.admission_id;
 RETURN QUERY SELECT 'claimed'::text,j.object_id,p_proof;
EXCEPTION WHEN unique_violation THEN RETURN QUERY SELECT 'conflict'::text,NULL::uuid,NULL::uuid;
END $f$;
CREATE FUNCTION public.hoopfeed_comment_attachment_inline_ready()
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
 SELECT hoopcheck_comment_attachment_private.inline_allowed()
$f$;
CREATE FUNCTION public.hoopfeed_comment_attachment_inline_presence(p_post uuid,p_ids uuid[])
RETURNS TABLE(comment_id uuid) LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
 SELECT m.comment_id FROM hoopcheck_comment_attachment_private.inline_media m
 JOIN hoopcheck_comment_attachment_private.journal j ON j.admission_id=m.admission_id AND j.comment_id=m.comment_id AND j.stage='committed'
 JOIN LATERAL public.hoopfeed_exact_comment(p_post,m.comment_id) c ON c.author_id=m.owner AND c.parent_id IS NOT DISTINCT FROM m.parent_id
 WHERE m.post_id=p_post AND cardinality(p_ids) BETWEEN 1 AND 100 AND m.comment_id=ANY(p_ids)
 AND hoopcheck_comment_attachment_private.inline_allowed()
 AND public.hoopfeed_comment_attachment_target(p_post,m.parent_id) IS TRUE
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=m.owner)
$f$;
CREATE FUNCTION public.hoopfeed_comment_attachment_inline_receipt(p_admission uuid)
RETURNS text LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
 SELECT CASE WHEN w.stage='removed' OR w.expires_at<=statement_timestamp() THEN 'closed' ELSE 'pending' END
 FROM hoopcheck_comment_attachment_private.journal w
 WHERE w.inline_transport AND w.owner=auth.uid() AND w.admission_id=p_admission
 AND w.session_id::text=auth.jwt()->>'session_id'
 AND hoopcheck_comment_attachment_private.inline_allowed() AND hoopcheck_comment_attachment_private.live(w.owner,w.session_id)
 AND public.hoopfeed_comment_attachment_target(w.post_id,w.parent_id) IS TRUE
$f$;
REVOKE ALL ON FUNCTION public.hoopfeed_comment_attachment_inline_claim(uuid,uuid,text,text,text,uuid),
 public.hoopfeed_comment_attachment_inline_ready(),public.hoopfeed_comment_attachment_inline_presence(uuid,uuid[]),
 public.hoopfeed_comment_attachment_inline_receipt(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_inline_claim(uuid,uuid,text,text,text,uuid),
 public.hoopfeed_comment_attachment_inline_ready() TO service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_inline_presence(uuid,uuid[]),
 public.hoopfeed_comment_attachment_inline_receipt(uuid) TO authenticated;
-- Restart recovery: callers must possess the exact scoped request ID and the
-- original live authenticated session; unknown/invalid/closed scopes look alike.
CREATE FUNCTION public.hoopfeed_comment_attachment_inline_lookup(p_post uuid,p_parent uuid,p_request uuid)
RETURNS TABLE(status text,comment_id uuid)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
 SELECT CASE WHEN j.stage='committed' THEN 'committed' ELSE 'pending' END,
 CASE WHEN j.stage='committed' THEN j.comment_id END
 FROM hoopcheck_comment_attachment_private.journal j
 WHERE j.owner=auth.uid() AND j.session_id::text=auth.jwt()->>'session_id'
 AND j.inline_transport AND j.request_id=p_request AND j.post_id=p_post AND j.parent_id IS NOT DISTINCT FROM p_parent
 AND j.expires_at>statement_timestamp()
 AND hoopcheck_comment_attachment_private.inline_allowed()
 AND hoopcheck_comment_attachment_private.live(j.owner,j.session_id)
 AND EXISTS(SELECT FROM auth.users u WHERE u.id=j.owner AND u.email_confirmed_at IS NOT NULL)
 AND public.hoopfeed_comment_attachment_target(p_post,p_parent) IS TRUE
 AND (
   (j.stage IN ('admitted','claimed') AND j.comment_id IS NULL)
   OR (j.stage='committed' AND EXISTS(
     SELECT FROM hoopcheck_comment_attachment_private.inline_media m
     JOIN LATERAL public.hoopfeed_exact_comment(p_post,m.comment_id) c
       ON c.author_id=j.owner AND c.parent_id IS NOT DISTINCT FROM j.parent_id
     WHERE m.admission_id=j.admission_id AND m.comment_id=j.comment_id AND m.owner=j.owner AND m.post_id=j.post_id
       AND m.parent_id IS NOT DISTINCT FROM j.parent_id
   ))
 )
$f$;
REVOKE ALL ON FUNCTION public.hoopfeed_comment_attachment_inline_lookup(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopfeed_comment_attachment_inline_lookup(uuid,uuid,uuid) TO authenticated;
COMMIT;