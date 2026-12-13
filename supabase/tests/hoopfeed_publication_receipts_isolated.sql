\set ON_ERROR_STOP on
-- Disposable CI database only. Baseline objects are deliberately outside the candidate transaction.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE);
CREATE TABLE public.teams(id uuid PRIMARY KEY);
CREATE TABLE public.womens_teams(id uuid PRIMARY KEY);
CREATE TABLE public.leagues(id uuid PRIMARY KEY);
CREATE TABLE public.womens_leagues(id uuid PRIMARY KEY);
-- Column types, nullability, defaults and FK/check shapes transcribed from production
-- catalog on 2026-12-10, rechecked 2026-12-13. Referenced tables are synthetic
-- ID-only stubs; the current video trigger is mirrored below, not full production RLS.
CREATE TABLE public.feed_posts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 2000),
 status text NOT NULL DEFAULT 'pending', created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz, image_url text, location_country text,
 topic_tag text CHECK(topic_tag IS NULL OR topic_tag IN ('Practice','Game Day','Travel','Teammates','Culture','Win','Challenge')),
 game_day_team text, game_day_opponent text, game_day_score_for int, game_day_score_against int,
 shared_post_id uuid REFERENCES public.feed_posts(id) ON DELETE CASCADE,
 video_url text, post_kind text NOT NULL DEFAULT 'discussion', poll_options jsonb,
 image_urls jsonb NOT NULL DEFAULT '[]', is_pinned boolean NOT NULL DEFAULT false, pinned_at timestamptz,
 club_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
 womens_club_id uuid REFERENCES public.womens_teams(id) ON DELETE SET NULL,
 league_id uuid REFERENCES public.leagues(id) ON DELETE SET NULL,
 womens_league_id uuid REFERENCES public.womens_leagues(id) ON DELETE SET NULL,
 post_location text CHECK(char_length(post_location) BETWEEN 1 AND 100),
 community_pinned_at timestamptz, community_visible boolean NOT NULL DEFAULT false,
 CHECK(num_nonnulls(club_id,womens_club_id,league_id,womens_league_id)<=1),
 CHECK((game_day_team IS NULL AND game_day_opponent IS NULL) OR
       (game_day_team IS NOT NULL AND game_day_opponent IS NOT NULL AND length(btrim(game_day_team)) BETWEEN 1 AND 80 AND length(btrim(game_day_opponent)) BETWEEN 1 AND 80)),
 CHECK((game_day_score_for IS NULL AND game_day_score_against IS NULL) OR
       (game_day_score_for IS NOT NULL AND game_day_score_against IS NOT NULL AND game_day_score_for BETWEEN 0 AND 300 AND game_day_score_against BETWEEN 0 AND 300 AND game_day_team IS NOT NULL AND game_day_opponent IS NOT NULL))
);
-- Production trigger definition read from the catalog on 2026-12-13.
CREATE SCHEMA hoopcheck_story_inspection;
CREATE FUNCTION hoopcheck_story_inspection.guard_published_video()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $function$
BEGIN
 IF TG_OP='UPDATE' AND ((OLD.post_kind='story' AND OLD.video_url IS NOT NULL) OR coalesce(OLD.video_url,'') LIKE '%story-processed/%') THEN
  IF (to_jsonb(OLD)-'status') IS DISTINCT FROM (to_jsonb(NEW)-'status') OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status<>'rejected') THEN RAISE EXCEPTION 'Reviewed video immutable' USING ERRCODE='42501';END IF;
  RETURN NEW;
 END IF;
 IF (NEW.post_kind='story' AND NEW.video_url IS NOT NULL) OR coalesce(NEW.video_url,'') LIKE '%story-processed/%' THEN
  IF TG_OP<>'INSERT' OR current_user IN ('anon','authenticated','service_role') THEN RAISE EXCEPTION 'Use reviewed publication' USING ERRCODE='42501';END IF;
 END IF;
 RETURN NEW;
END
$function$;
CREATE TRIGGER reviewed_story_video_write_guard BEFORE INSERT OR UPDATE ON public.feed_posts FOR EACH ROW EXECUTE FUNCTION hoopcheck_story_inspection.guard_published_video();
INSERT INTO auth.users VALUES ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
INSERT INTO public.profiles SELECT id FROM auth.users;
INSERT INTO public.feed_posts(id,author_id,body) VALUES ('30000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','baseline');
BEGIN;
\ir ../candidates/hoopfeed_publication_receipts_review_only.sql
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
DO $test$
DECLARE a uuid:='00000000-0000-4000-8000-000000000001'; b uuid:='00000000-0000-4000-8000-000000000002'; k uuid:='10000000-0000-4000-8000-000000000001'; k2 uuid:='10000000-0000-4000-8000-000000000002'; payload jsonb; first jsonb; second jsonb;
BEGIN
 payload:=jsonb_build_object('author_id',a,'body','test','status','approved','post_kind','discussion','image_urls','[]'::jsonb);
 first:=public.hoopfeed_publish_once(a,k,repeat('a',64),payload);
 second:=public.hoopfeed_publish_once(a,k,repeat('a',64),payload);
 ASSERT first->>'state'='created' AND second->>'state'='replayed' AND first->>'post_id'=second->>'post_id';
 ASSERT (SELECT count(*) FROM public.feed_posts)=2;
 ASSERT public.hoopfeed_publish_once(a,k,repeat('b',64),payload)->>'state'='conflict';
 ASSERT public.hoopfeed_publication_receipt(b,k,false)->>'state'='missing';
 ASSERT public.hoopfeed_publication_receipt(a,k,true)->>'state'='published';
 ASSERT public.hoopfeed_publication_receipt(a,k2,false)->>'state'='missing';
 ASSERT public.hoopfeed_publication_receipt(a,k2,false)->>'state'='missing';
 ASSERT public.hoopfeed_publication_receipt(a,k2,true)->>'state'='cancelled';
 ASSERT public.hoopfeed_publish_once(a,k2,repeat('a',64),payload)->>'state'='cancelled';
 DELETE FROM public.feed_posts WHERE id=(first->>'post_id')::uuid;
 ASSERT public.hoopfeed_publish_once(a,k,repeat('a',64),payload)->>'state'='removed';
 ASSERT (SELECT count(*) FROM public.feed_posts)=1;
 ASSERT NOT has_function_privilege('authenticated','public.hoopfeed_publish_once(uuid,uuid,text,jsonb)','EXECUTE');
 ASSERT NOT has_table_privilege('authenticated','hoopcheck_feed_publication.receipts','SELECT');
 -- Check effective permissions, including grants inherited from PUBLIC.
 ASSERT NOT has_function_privilege('anon','public.hoopfeed_publication_receipt(uuid,uuid,boolean)','EXECUTE');
 ASSERT NOT has_function_privilege('authenticated','public.hoopfeed_publication_receipt(uuid,uuid,boolean)','EXECUTE');
 ASSERT NOT has_function_privilege('anon','public.hoopfeed_publish_once(uuid,uuid,text,jsonb)','EXECUTE');
 ASSERT has_function_privilege('service_role','public.hoopfeed_publication_receipt(uuid,uuid,boolean)','EXECUTE');
 ASSERT has_function_privilege('service_role','public.hoopfeed_publish_once(uuid,uuid,text,jsonb)','EXECUTE');
 ASSERT NOT has_table_privilege('service_role','hoopcheck_feed_publication.receipts','SELECT');
 ASSERT NOT has_table_privilege('service_role','hoopcheck_feed_publication.receipts','INSERT');
 ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid='hoopcheck_feed_publication.receipts'::regclass);
 BEGIN
  PERFORM public.hoopfeed_publish_once(a,'10000000-0000-4000-8000-000000000003',repeat('a',64),payload||jsonb_build_object('body',''));
  RAISE EXCEPTION 'empty body unexpectedly accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 ASSERT public.hoopfeed_publication_receipt(a,'10000000-0000-4000-8000-000000000003',false)->>'state'='missing';
END $test$;
-- Execute the actual function as service_role, not merely as a superuser with a fixture JWT.
SET LOCAL ROLE service_role;
DO $service$
DECLARE owner_id uuid:='00000000-0000-4000-8000-000000000001'; key_id uuid:='10000000-0000-4000-8000-000000000004'; payload jsonb; first jsonb;
BEGIN
 ASSERT public.hoopfeed_publication_receipt(owner_id,'10000000-0000-4000-8000-000000000002',false)->>'state'='cancelled';
 payload:=jsonb_build_object('author_id',owner_id,'body','service fixture','status','approved','post_kind','discussion','community_visible',true,'video_url','https://fixture.invalid/feed-videos/test.mp4');
 first:=public.hoopfeed_publish_once(owner_id,key_id,repeat('c',64),payload);
 ASSERT first->>'state'='created';
 ASSERT public.hoopfeed_publish_once(owner_id,key_id,repeat('c',64),payload)->>'state'='replayed';
 ASSERT public.hoopfeed_publication_receipt(owner_id,key_id,false)->>'post_id'=first->>'post_id';
END $service$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $denied$
BEGIN
 BEGIN
  PERFORM public.hoopfeed_publication_receipt('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',true);
  RAISE EXCEPTION 'authenticated receipt invocation unexpectedly succeeded';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $denied$;
RESET ROLE;
ROLLBACK;
-- Verify transactional abort restores baseline objects/data. This is NOT a
-- destructive post-activation rollback: live receipt history must be retained.
DO $rollback$
BEGIN
 ASSERT to_regnamespace('hoopcheck_feed_publication') IS NULL;
 ASSERT to_regprocedure('public.hoopfeed_publication_receipt(uuid,uuid,boolean)') IS NULL;
 ASSERT to_regprocedure('public.hoopfeed_publish_once(uuid,uuid,text,jsonb)') IS NULL;
 ASSERT (SELECT count(*) FROM public.feed_posts)=1;
 ASSERT EXISTS(SELECT 1 FROM public.feed_posts WHERE id='30000000-0000-4000-8000-000000000001' AND body='baseline');
END $rollback$;
