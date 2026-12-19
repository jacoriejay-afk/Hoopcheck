-- Review only, layered on hoopgroups_photo_pending_scope_review_only.sql.
-- No bytes, staging, URL, approval or public mutation. Quotas are proposals.
BEGIN;
SET LOCAL statement_timeout='15s';
SET LOCAL lock_timeout='3s';
DO $guard$ BEGIN
 IF to_regprocedure('hoopcheck_group_access.photo_pending_scope(uuid,uuid,uuid)') IS NULL
 THEN RAISE EXCEPTION 'HoopGroups photo admission guard required'; END IF;
END $guard$;
CREATE TABLE hoopcheck_group_access.photo_reservations (
 reservation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 post_id uuid NOT NULL UNIQUE REFERENCES public.hoop_group_posts(id) ON DELETE CASCADE,
 author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 space_id uuid NOT NULL REFERENCES public.hoop_group_spaces(id) ON DELETE CASCADE,
 channel_id uuid NOT NULL REFERENCES public.hoop_group_channels(id) ON DELETE CASCADE,
 request_id uuid NOT NULL,
 mime text NOT NULL CHECK(mime IN ('image/jpeg','image/png','image/webp')),
 byte_count integer NOT NULL CHECK(byte_count BETWEEN 12 AND 4194304),
 sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL CHECK(expires_at > created_at AND expires_at <= created_at+interval '15 minutes'),
 UNIQUE(author_id,request_id)
);
CREATE INDEX photo_reservation_author_quota ON hoopcheck_group_access.photo_reservations(author_id,created_at);
ALTER TABLE hoopcheck_group_access.photo_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_group_access.photo_reservations FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY photo_reservation_own_read ON hoopcheck_group_access.photo_reservations FOR SELECT TO authenticated
 USING(author_id=auth.uid());
CREATE POLICY photo_reservation_own_insert ON hoopcheck_group_access.photo_reservations FOR INSERT TO authenticated
 WITH CHECK(author_id=auth.uid());

-- Only this internal exact-row lock helper needs a table-owner capability.
-- It is not an entry point, performs no UPDATE, and accepts no caller identity.
CREATE FUNCTION hoopcheck_group_access.lock_own_pending_photo_post(p_space uuid,p_channel uuid,p_post uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $f$
DECLARE a uuid:=auth.uid();
BEGIN
 IF a IS NULL OR hoopcheck_group_access.active() IS NOT TRUE THEN RETURN false; END IF;
 PERFORM p.id FROM public.hoop_group_posts p
 JOIN public.hoop_group_channels c ON c.id=p.channel_id
 JOIN public.hoop_group_spaces s ON s.id=c.space_id
 JOIN public.profiles actor ON actor.id=p.author_id
 WHERE p.id=p_post AND c.id=p_channel AND s.id=p_space AND p.author_id=a
 AND p.moderation_status='pending' AND actor.moderation_status='normal'
 AND c.visibility='public' AND s.visibility='public'
 AND hoopcheck_group_access.post_visible(c.id,p.author_id) IS TRUE
 AND NOT hoopcheck_group_access.bilateral_block(a,s.owner_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_group_access.bans b WHERE b.space_id=s.id AND b.user_id=a)
 FOR UPDATE OF p;
 RETURN FOUND;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_group_access.lock_own_pending_photo_post(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_group_access.reserve_pending_photo(p_space uuid,p_channel uuid,p_post uuid,p_request uuid,p_mime text,p_bytes integer,p_sha256 text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $f$
DECLARE a uuid:=auth.uid(); t timestamptz; prior hoopcheck_group_access.photo_reservations%ROWTYPE; active_count integer; active_bytes bigint; daily_count integer;
BEGIN
 IF p_space IS NULL OR p_channel IS NULL OR p_post IS NULL OR p_request IS NULL OR p_mime IS NULL
 OR p_mime NOT IN ('image/jpeg','image/png','image/webp') OR p_bytes IS NULL OR p_bytes NOT BETWEEN 12 AND 4194304
 OR p_sha256 IS NULL OR p_sha256 !~ '^[0-9a-f]{64}$'
 THEN RAISE EXCEPTION 'Invalid photo request' USING ERRCODE='22023'; END IF;
 IF a IS NULL OR NOT row_security_active('hoopcheck_group_access.photo_reservations'::regclass)
 OR hoopcheck_group_access.photo_pending_scope(p_space,p_channel,p_post) IS NOT TRUE
 THEN RAISE EXCEPTION 'Photo reservation unavailable' USING ERRCODE='42501'; END IF;

 -- Serialize actor quotas and interlock with the existing moderation post row.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a::text,17028));
 IF hoopcheck_group_access.lock_own_pending_photo_post(p_space,p_channel,p_post) IS NOT TRUE
 OR hoopcheck_group_access.photo_pending_scope(p_space,p_channel,p_post) IS NOT TRUE
 THEN RAISE EXCEPTION 'Photo reservation unavailable' USING ERRCODE='42501'; END IF;
 t:=clock_timestamp();
 SELECT * INTO prior FROM hoopcheck_group_access.photo_reservations r WHERE r.author_id=a AND r.request_id=p_request;
 IF FOUND THEN
  IF prior.space_id IS DISTINCT FROM p_space OR prior.channel_id IS DISTINCT FROM p_channel OR prior.post_id IS DISTINCT FROM p_post
  OR prior.mime IS DISTINCT FROM p_mime OR prior.byte_count IS DISTINCT FROM p_bytes OR prior.sha256 IS DISTINCT FROM p_sha256
  THEN RAISE EXCEPTION 'Photo request conflict' USING ERRCODE='22023'; END IF;
  IF prior.expires_at<=t THEN RETURN jsonb_build_object('state','expired'); END IF;
 ELSE
  IF EXISTS(SELECT FROM hoopcheck_group_access.photo_reservations r WHERE r.post_id=p_post AND r.author_id=a)
  THEN RAISE EXCEPTION 'Photo request conflict' USING ERRCODE='22023'; END IF;
  SELECT count(*) FILTER(WHERE r.expires_at>t),coalesce(sum(r.byte_count) FILTER(WHERE r.expires_at>t),0),
    count(*) FILTER(WHERE r.created_at>t-interval '24 hours')
  INTO active_count,active_bytes,daily_count FROM hoopcheck_group_access.photo_reservations r WHERE r.author_id=a;
  IF active_count>=4 OR active_bytes+p_bytes>8388608 OR daily_count>=12
  THEN RAISE EXCEPTION 'Photo reservation limit' USING ERRCODE='54000'; END IF;
  INSERT INTO hoopcheck_group_access.photo_reservations(post_id,author_id,space_id,channel_id,request_id,mime,byte_count,sha256,created_at,expires_at)
  VALUES(p_post,a,p_space,p_channel,p_request,p_mime,p_bytes,p_sha256,t,t+interval '15 minutes') RETURNING * INTO prior;
 END IF;
 IF hoopcheck_group_access.photo_pending_scope(p_space,p_channel,p_post) IS NOT TRUE
 THEN RAISE EXCEPTION 'Photo reservation unavailable' USING ERRCODE='42501'; END IF;
 -- Opaque reservation identifier is never a provider credential.
 RETURN jsonb_build_object('state','reserved','reservationId',prior.reservation_id,'expiresAt',prior.expires_at);
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_group_access.reserve_pending_photo(uuid,uuid,uuid,uuid,text,integer,text) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
