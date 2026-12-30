-- Review only: #1934 production safety containment, exact observed catalog Dec 30.
-- Target ucbdceaieyenljcwlhnj only. This does not qualify or activate media.
-- Canonical serving archive's six-file overlay still lacks the five-line hold:
-- source SHA256 e5e3247ece854baab30ea71c8bb5b3fbd4a3fa12109e87f4ef7d8a57ad5486e9;
-- reviewed main b2aae6de0136511ac091c94df67a8fd08b86f0052371a48ff8aa36cfc38cb396.
-- Current DB has no independently effective ordinary-video INSERT hold. Preserve
-- existing receipt replay, existing video rows, exact previously approved shares,
-- independent reviewed Story guard and separate reviewed Reel playback.
-- INSERT only, no UPDATE/DELETE or historical cleanup. Known web edits reject
-- video fields and write body only; no permissive INSERT/UPDATE RLS policy.
-- Trusted service-role/owner UPDATE privileges are unchanged: this is the exact
-- new-ordinary-post hold, not a general privileged writer/UPDATE assertion.
-- No new data/provider calls; apply nothing outside an exclusive reviewed window.
BEGIN;
SET LOCAL statement_timeout='20s';
SET LOCAL lock_timeout='1s';
DO $owner$
BEGIN
 IF current_user <> 'postgres' OR current_database()<>'postgres'
    OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7690937582311211359'
 THEN RAISE EXCEPTION 'Ordinary Feed video hold project/owner'; END IF;
END;
$owner$;
LOCK TABLE public.feed_posts IN SHARE ROW EXCLUSIVE MODE NOWAIT;
DO $preflight$
BEGIN
 IF NOT EXISTS(SELECT FROM pg_class WHERE oid='public.feed_posts'::regclass AND pg_get_userbyid(relowner)='postgres'
   AND relrowsecurity AND NOT relforcerowsecurity
   AND relacl::text='{postgres=arwdDxtm/postgres,anon=m/postgres,authenticated=arwdm/postgres,service_role=arwdDxtm/postgres}')
 OR NOT EXISTS(SELECT FROM pg_namespace WHERE nspname='private' AND pg_get_userbyid(nspowner)='postgres'
   AND nspacl::text='{postgres=UC/postgres,authenticated=U/postgres,hoopcheck_pending_signup=U/postgres}')
 OR (SELECT md5(jsonb_agg(jsonb_build_array(attnum,attname,format_type(atttypid,atttypmod),attnotnull,attgenerated,attidentity)
      ORDER BY attnum)::text) FROM pg_attribute WHERE attrelid='public.feed_posts'::regclass AND attnum>0 AND NOT attisdropped)
      IS DISTINCT FROM '452d3a65d4c82135448804a123cbc934'
 OR (SELECT md5(jsonb_agg(jsonb_build_array(conname,pg_get_constraintdef(oid)) ORDER BY conname)::text)
      FROM pg_constraint WHERE conrelid='public.feed_posts'::regclass)
      IS DISTINCT FROM '74c33c9c1741aeb86f5fdaa61111274b'
 OR (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY policyname)::text)
      FROM pg_policies p WHERE schemaname='public' AND tablename='feed_posts')
      IS DISTINCT FROM '10eeb72d5e4ff90f76cea756e5cb3ef2'
 OR EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='feed_posts'
      AND permissive='PERMISSIVE' AND cmd IN ('INSERT','UPDATE','ALL'))
 OR (SELECT md5(jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid),md5(pg_get_functiondef(t.tgfoid)))
      ORDER BY t.tgname)::text) FROM pg_trigger t WHERE t.tgrelid='public.feed_posts'::regclass
      AND NOT t.tgisinternal)
      IS DISTINCT FROM '4d00bc8afb0e60defcb9dd748caa99b4'
 OR md5(pg_get_functiondef(to_regprocedure('public.hoopfeed_publish_once(uuid,uuid,text,jsonb)')))
      IS DISTINCT FROM '7896f2742c940c2f8fd3b20aa4f0d9fa'
 OR md5(pg_get_functiondef(to_regprocedure('private.publish_reviewed_story_video(uuid)')))
      IS DISTINCT FROM '2f03235ae840516d5289b01dfa87d7ce'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_reel_submission_private.source(uuid,uuid)')))
      IS DISTINCT FROM '786ec34a26758eb0247313a54092360d'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_reel_submission_private.current_source(uuid)')))
      IS DISTINCT FROM 'a8724a992614856c28ad093f58833373'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_reel_submission_private.storage_source_current(uuid)')))
      IS DISTINCT FROM 'ba58c63e9bdeb9d07bcc98f76397cbff'
 OR md5(pg_get_functiondef(to_regprocedure('public.hide_approved_reel_for_moderation(uuid,uuid,text,uuid)')))
      IS DISTINCT FROM '71f199a41132cb3cc79d0cbaa39a61c4'
 THEN RAISE EXCEPTION 'Ordinary Feed video hold catalog preimage drift'; END IF;
 IF to_regprocedure('private.hc_guard_new_ordinary_feed_video()') IS NOT NULL
 OR EXISTS(SELECT FROM pg_trigger WHERE tgname='hc_guard_new_ordinary_feed_video')
 OR EXISTS(SELECT FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace
    WHERE d.defaclobjtype='f' AND pg_get_userbyid(d.defaclrole)='postgres'
      AND (d.defaclnamespace=0 OR n.nspname='private'))
 THEN RAISE EXCEPTION 'Ordinary Feed video hold function/trigger/default ACL collision'; END IF;
END;
$preflight$;

CREATE FUNCTION private.hc_guard_new_ordinary_feed_video()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $video$
BEGIN
 IF NEW.video_url IS NULL OR NEW.post_kind='story' THEN
  RETURN NEW;
 END IF;
 IF NEW.post_kind='discussion' AND NEW.status='approved'
    AND NEW.expires_at IS NULL AND NEW.shared_post_id IS NOT NULL
    AND EXISTS(SELECT FROM public.feed_posts p
               WHERE p.id=NEW.shared_post_id AND p.status='approved'
                 AND p.expires_at IS NULL AND p.video_url=NEW.video_url) THEN
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'Video posts temporarily unavailable until moderation is verified' USING ERRCODE='42501';
END;
$video$;
REVOKE ALL ON FUNCTION private.hc_guard_new_ordinary_feed_video() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER hc_guard_new_ordinary_feed_video BEFORE INSERT ON public.feed_posts
FOR EACH ROW EXECUTE FUNCTION private.hc_guard_new_ordinary_feed_video();

DO $postimage$
BEGIN
 IF NOT EXISTS(SELECT FROM pg_class WHERE oid='public.feed_posts'::regclass AND pg_get_userbyid(relowner)='postgres'
   AND relrowsecurity AND NOT relforcerowsecurity
   AND relacl::text='{postgres=arwdDxtm/postgres,anon=m/postgres,authenticated=arwdm/postgres,service_role=arwdDxtm/postgres}')
 OR NOT EXISTS(SELECT FROM pg_namespace WHERE nspname='private' AND pg_get_userbyid(nspowner)='postgres'
   AND nspacl::text='{postgres=UC/postgres,authenticated=U/postgres,hoopcheck_pending_signup=U/postgres}')
 OR (SELECT md5(jsonb_agg(jsonb_build_array(attnum,attname,format_type(atttypid,atttypmod),attnotnull,attgenerated,attidentity)
      ORDER BY attnum)::text) FROM pg_attribute WHERE attrelid='public.feed_posts'::regclass AND attnum>0 AND NOT attisdropped)
      IS DISTINCT FROM '452d3a65d4c82135448804a123cbc934'
 OR (SELECT md5(jsonb_agg(jsonb_build_array(conname,pg_get_constraintdef(oid)) ORDER BY conname)::text)
      FROM pg_constraint WHERE conrelid='public.feed_posts'::regclass)
      IS DISTINCT FROM '74c33c9c1741aeb86f5fdaa61111274b'
 OR (SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY policyname)::text)
      FROM pg_policies p WHERE schemaname='public' AND tablename='feed_posts')
      IS DISTINCT FROM '10eeb72d5e4ff90f76cea756e5cb3ef2'
 OR EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='feed_posts'
      AND permissive='PERMISSIVE' AND cmd IN ('INSERT','UPDATE','ALL'))
 OR (SELECT md5(jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid),md5(pg_get_functiondef(t.tgfoid)))
      ORDER BY t.tgname)::text) FROM pg_trigger t WHERE t.tgrelid='public.feed_posts'::regclass
      AND NOT t.tgisinternal AND t.tgname<>'hc_guard_new_ordinary_feed_video')
      IS DISTINCT FROM '4d00bc8afb0e60defcb9dd748caa99b4'
 OR md5(pg_get_functiondef(to_regprocedure('public.hoopfeed_publish_once(uuid,uuid,text,jsonb)')))
      IS DISTINCT FROM '7896f2742c940c2f8fd3b20aa4f0d9fa'
 OR md5(pg_get_functiondef(to_regprocedure('private.publish_reviewed_story_video(uuid)')))
      IS DISTINCT FROM '2f03235ae840516d5289b01dfa87d7ce'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_reel_submission_private.source(uuid,uuid)')))
      IS DISTINCT FROM '786ec34a26758eb0247313a54092360d'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_reel_submission_private.current_source(uuid)')))
      IS DISTINCT FROM 'a8724a992614856c28ad093f58833373'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_reel_submission_private.storage_source_current(uuid)')))
      IS DISTINCT FROM 'ba58c63e9bdeb9d07bcc98f76397cbff'
 OR md5(pg_get_functiondef(to_regprocedure('public.hide_approved_reel_for_moderation(uuid,uuid,text,uuid)')))
      IS DISTINCT FROM '71f199a41132cb3cc79d0cbaa39a61c4'
 THEN RAISE EXCEPTION 'Ordinary Feed video hold catalog postimage drift'; END IF;
 IF NOT EXISTS(SELECT FROM pg_proc p JOIN pg_language l ON l.oid=p.prolang
    WHERE p.oid='private.hc_guard_new_ordinary_feed_video()'::regprocedure AND l.lanname='plpgsql'
      AND p.prorettype='pg_catalog.trigger'::regtype AND p.pronargs=0 AND p.prokind='f'
      AND pg_get_userbyid(p.proowner)='postgres' AND p.provolatile='v' AND p.proparallel='u'
      AND NOT p.prosecdef AND p.proconfig=ARRAY['search_path=""']::text[]
      AND p.proacl::text='{postgres=X/postgres}'
      AND md5(p.prosrc)='2b0a0a240946fbaf4ea7f14fe9d04fea')
 OR has_function_privilege('anon','private.hc_guard_new_ordinary_feed_video()','EXECUTE')
 OR has_function_privilege('authenticated','private.hc_guard_new_ordinary_feed_video()','EXECUTE')
 OR has_function_privilege('service_role','private.hc_guard_new_ordinary_feed_video()','EXECUTE')
 OR NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgrelid='public.feed_posts'::regclass
    AND t.tgname='hc_guard_new_ordinary_feed_video'
    AND t.tgfoid='private.hc_guard_new_ordinary_feed_video()'::regprocedure
    AND NOT t.tgisinternal AND t.tgenabled='O' AND t.tgtype=7
    AND t.tgnargs=0 AND t.tgargs=''::bytea AND t.tgqual IS NULL
    AND NOT t.tgdeferrable AND NOT t.tginitdeferred
    AND pg_get_triggerdef(t.oid)='CREATE TRIGGER hc_guard_new_ordinary_feed_video BEFORE INSERT ON public.feed_posts FOR EACH ROW EXECUTE FUNCTION private.hc_guard_new_ordinary_feed_video()')
 OR (SELECT count(*) FROM pg_trigger WHERE tgname='hc_guard_new_ordinary_feed_video')<>1
 OR (SELECT count(*) FROM pg_trigger WHERE tgfoid='private.hc_guard_new_ordinary_feed_video()'::regprocedure)<>1
 THEN RAISE EXCEPTION 'Ordinary Feed video hold postimage mismatch'; END IF;
END;
$postimage$;
ROLLBACK;
